import axios from 'axios';
import { NtlmClient } from 'axios-ntlm';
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
  private client: HttpClient;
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
      // Extract domain from username if format is DOMAIN\user
      let domain = '';
      let username = config.ewsUsername;
      if (username.includes('\\')) {
        const parts = username.split('\\');
        domain = parts[0];
        username = parts[1];
      }

      console.error(`[SoapClient] NTLM - Domain: "${domain}", Username: "${username}"`);

      this.client = NtlmClient(
        {
          username,
          password: config.ewsPassword,
          domain,
        },
        {
          headers: {
            'Content-Type': 'text/xml; charset=utf-8',
          },
        }
      ) as unknown as HttpClient;

      console.error(`[SoapClient] NTLM client created`);
    } else {
      // Basic auth — preemptive (send Authorization header immediately)
      console.error(`[SoapClient] Using Basic auth (preemptive)`);
      const base64Credentials = Buffer.from(
        `${config.ewsUsername}:${config.ewsPassword}`
      ).toString('base64');

      this.client = axios.create({
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          'Authorization': `Basic ${base64Credentials}`,
        },
      });
      console.error(`[SoapClient] Basic auth client created (preemptive)`);
    }
  }

  /**
   * Send a SOAP request to EWS.
   */
  async send(soapBody: string, impersonatedMailbox?: string): Promise<string> {
    const envelope = this.wrapInEnvelope(soapBody, impersonatedMailbox);

    console.error(`[EWS] Sending request to ${this.ewsUrl}`);
    console.error(`[EWS] Auth type: ${this.authType}`);

    try {
      // For Basic auth, ensure Authorization header is present
      const requestHeaders: any = {
        'Content-Type': 'text/xml; charset=utf-8',
      };
      
      console.error(`[EWS] Checking auth type: "${this.authType}" (length: ${this.authType.length})`);
      
      // If using Basic auth with preemptive mode, add Authorization header
      if (this.authType === 'basic') {
        console.error(`[EWS] Adding Basic auth header`);
        const base64Credentials = Buffer.from(
          `${this.username}:${this.password}`
        ).toString('base64');
        requestHeaders['Authorization'] = `Basic ${base64Credentials}`;
        console.error(`[EWS] Basic auth header added: ${requestHeaders['Authorization'].substring(0, 20)}...`);
      } else {
        console.error(`[EWS] NOT adding Basic auth header (authType is not 'basic')`);
      }
      
      console.error(`[EWS] Sending POST request with headers:`, JSON.stringify(requestHeaders));
      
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
