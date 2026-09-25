import axios from 'axios';
import https from 'https';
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
        const parts = username.split('\\', 2); // Limit to 2 parts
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
          timeout: 30000, // 30 seconds timeout
          headers: {
            'Content-Type': 'text/xml; charset=utf-8',
          },
        }
      ) as unknown as HttpClient;

      console.error(`[SoapClient] NTLM client created`);
    } else {
      // Basic auth — preemptive (Authorization header added in send())
      console.error(`[SoapClient] Using Basic auth (preemptive)`);

      this.client = axios.create({
        timeout: 30000, // 30 seconds timeout
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
        },
        httpsAgent: new https.Agent({
          rejectUnauthorized: false, // Ignore SSL certificate errors (like curl -k)
        }),
      });
      console.error(`[SoapClient] Basic auth client created (with SSL ignore)`);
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

    try {
      // Build headers explicitly - axios doesn't merge headers from create() with request config
      const requestHeaders: Record<string, string> = {
        'Content-Type': 'text/xml; charset=utf-8',
        'SOAPAction': `"${soapAction}"`,  // SOAPAction MUST be in quotes!
      };

      // Add Authorization for Basic auth (preemptive)
      if (this.authType === 'basic') {
        const base64Credentials = Buffer.from(
          `${this.username}:${this.password}`
        ).toString('base64');
        requestHeaders['Authorization'] = `Basic ${base64Credentials}`;
        
        console.error(`[EWS] Username: ${this.username}`);
        console.error(`[EWS] Base64 credentials: ${base64Credentials}`);
        console.error(`[EWS] Authorization header: ${requestHeaders['Authorization']}`);
      }

      console.error(`[EWS] All request headers:`, JSON.stringify(requestHeaders, null, 2));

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
