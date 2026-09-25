import axios from 'axios';
import https from 'https';
// import { NtlmClient } from 'axios-ntlm'; // Commented out - may patch global axios
import { Config } from '../config.js';

/**
 * Minimal interface for our HTTP client — avoids type conflicts
 * between axios and axios-ntlm's bundled axios versions.
 */
interface HttpClient {
  post(url: string, data: any, config?: any): Promise<{ data: string; status?: number; statusText?: string; headers?: any }>;
}

/**
 * SOAP HTTP client for Exchange Web Services.
 * Supports Basic and NTLM authentication.
 */
export class SoapClient {
  private client: HttpClient | null = null;
  private ewsUrl: string;
  private authType: string;
  private username: string;
  private password: string;

  constructor(config: Config) {
    this.ewsUrl = config.ewsUrl;
    this.authType = config.ewsAuthType;
    this.username = config.ewsUsername;
    this.password = config.ewsPassword;

    console.error(`[SoapClient] Initializing with auth type: ${config.ewsAuthType}`);
    console.error(`[SoapClient] EWS URL: ${config.ewsUrl}`);
    console.error(`[SoapClient] Username: ${config.ewsUsername}`);

    if (config.ewsAuthType === 'ntlm') {
      // NTLM support - dynamic import to avoid axios patching
      console.error(`[SoapClient] NTLM auth requested but not implemented in this version`);
      console.error(`[SoapClient] Please use Basic auth instead`);
      throw new Error('NTLM auth not implemented. Please use Basic auth (EWS_AUTH_TYPE=basic)');
    } else {
      // Basic auth — use axios with preemptive Authorization header
      console.error(`[SoapClient] Using Basic auth with preemptive Authorization`);
      
      this.client = axios.create({
        timeout: 30000,
        httpsAgent: new https.Agent({
          rejectUnauthorized: false,
        }),
      });
      
      console.error(`[SoapClient] Basic auth client created`);
    }
  }

  /**
   * Send a SOAP request to EWS.
   * @param soapBody - The SOAP operation XML (e.g. <m:FindFolder>...</m:FindFolder>)
   * @param soapAction - The SOAPAction header value (REQUIRED by Exchange)
   * @param impersonatedMailbox - Optional mailbox for impersonation
   */
  async send(soapBody: string, soapAction: string, impersonatedMailbox?: string): Promise<string> {
    const envelope = this.wrapInEnvelope(soapBody, impersonatedMailbox);

    console.error(`[EWS] Sending request to ${this.ewsUrl}`);
    console.error(`[EWS] SOAPAction: ${soapAction}`);

    // Build headers
    const requestHeaders: Record<string, string> = {
      'Content-Type': 'text/xml; charset=utf-8',
      'SOAPAction': `"${soapAction}"`,  // SOAPAction MUST be in quotes!
      'User-Agent': 'curl/8.21.0',
    };

    if (this.authType === 'basic') {
      // Username from .env is already correct (single backslash)
      console.error(`[EWS] Username: ${this.username}`);
      console.error(`[EWS] Using axios with preemptive auth`);

      try {
        const response = await this.client!.post(this.ewsUrl, envelope, {
          headers: {
            'Content-Type': 'text/xml; charset=utf-8',
            'SOAPAction': `"${soapAction}"`,
            'Authorization': `Basic ${Buffer.from(`${this.username}:${this.password}`).toString('base64')}`,
          },
        });

        console.error(`[EWS] Response status: ${response.status}`);
        return response.data;
      } catch (error: any) {
        console.error(`[EWS] Error details:`, {
          message: error.message,
          status: error.response?.status,
          statusText: error.response?.statusText,
          headers: error.response?.headers,
          data: typeof error.response?.data === 'string' 
            ? error.response.data.substring(0, 300)
            : JSON.stringify(error.response?.data)?.substring(0, 300),
        });

        if (error.response) {
          const body = typeof error.response.data === 'string'
            ? error.response.data.substring(0, 500)
            : JSON.stringify(error.response.data)?.substring(0, 500);
          throw new Error(
            `EWS SOAP error (${error.response.status}): ${body || error.message}`
          );
        }
        throw new Error(`EWS connection error: ${error.message}`);
      }
    } else {
      // Use axios for NTLM (if implemented)
      if (!this.client) {
        throw new Error('NTLM auth not implemented');
      }

      console.error(`[EWS] Using axios`);
      console.error(`[EWS] All request headers:`, JSON.stringify(requestHeaders, null, 2));

      try {
        const response = await this.client.post(this.ewsUrl, envelope, {
          headers: requestHeaders,
        });
        
        console.error(`[EWS] Response status: ${response.status}`);
        return response.data;
      } catch (error: any) {
        console.error(`[EWS] Error details:`, {
          message: error.message,
          status: error.response?.status,
          statusText: error.response?.statusText,
          headers: error.response?.headers,
          data: typeof error.response?.data === 'string' 
            ? error.response.data.substring(0, 300)
            : JSON.stringify(error.response?.data)?.substring(0, 300),
        });

        if (error.response) {
          const body = typeof error.response.data === 'string'
            ? error.response.data.substring(0, 500)
            : JSON.stringify(error.response.data)?.substring(0, 500);
          throw new Error(
            `EWS SOAP error (${error.response.status}): ${body || error.message}`
          );
        }
        throw new Error(`EWS connection error: ${error.message}`);
      }
    }
  }

  private wrapInEnvelope(body: string, impersonatedMailbox?: string): string {
    let impersonationBlock = '';
    if (impersonatedMailbox) {
      impersonationBlock = `
        <t:ExchangeImpersonation>
          <t:ConnectingSID>
            <t:PrimarySmtpAddress>${escapeXml(impersonatedMailbox)}</t:PrimarySmtpAddress>
          </t:ConnectingSID>
        </t:ExchangeImpersonation>`;
    }

    return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"
               xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types"
               xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages">
  <soap:Header>
    <t:RequestServerVersion Version="Exchange2013_SP1"/>
    ${impersonationBlock}
  </soap:Header>
  <soap:Body>
    ${body}
  </soap:Body>
</soap:Envelope>`;
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
