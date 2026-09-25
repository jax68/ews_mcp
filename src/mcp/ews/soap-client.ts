import axios from 'axios';
import https from 'https';
import { Config } from '../config.js';

/**
 * SOAP HTTP client for Exchange Web Services.
 * Based on working script example.
 */
export class SoapClient {
  private client: any;
  private ewsUrl: string;
  private authType: string;
  private username: string;
  private password: string;
  private ntlmCredentials?: { username: string; password: string; domain: string };

  constructor(config: Config) {
    this.ewsUrl = config.ewsUrl;
    this.authType = config.ewsAuthType;
    this.username = config.ewsUsername;
    this.password = config.ewsPassword;

    console.error(`[SoapClient] Initializing with auth type: ${config.ewsAuthType}`);
    console.error(`[SoapClient] EWS URL: ${config.ewsUrl}`);
    console.error(`[SoapClient] Username: ${config.ewsUsername}`);

    // Create client based on auth type
    if (config.ewsAuthType === 'ntlm') {
      console.error(`[SoapClient] NTLM auth requested - will use dynamic import`);
      
      // Parse username for domain (format: DOMAIN\username or just username)
      let domain = '';
      let username = config.ewsUsername;
      if (username.includes('\\')) {
        const parts = username.split('\\');
        domain = parts[0];
        username = parts[1];
      }
      
      // Store credentials for later use
      this.ntlmCredentials = {
        username,
        password: config.ewsPassword,
        domain,
      };
      
      // Create basic axios client (NTLM will be added dynamically)
      this.client = axios.create({
        httpsAgent: new https.Agent({
          rejectUnauthorized: false,
        }),
        timeout: 30000,
      });
      
      console.error(`[SoapClient] Basic client created for NTLM (domain: ${domain}, username: ${username})`);
    } else {
      // Basic auth - use axios with HTTPS agent (ignore SSL errors like curl -k)
      console.error(`[SoapClient] Creating Basic auth client`);
      this.client = axios.create({
        httpsAgent: new https.Agent({
          rejectUnauthorized: false,
        }),
        timeout: 30000,
      });
      console.error(`[SoapClient] Basic auth client created`);
    }
  }

  /**
   * Send a SOAP request to EWS.
   */
  async send(soapBody: string, soapAction: string, impersonatedMailbox?: string): Promise<string> {
    const envelope = this.wrapInEnvelope(soapBody, impersonatedMailbox);

    console.error(`[EWS] Sending request to ${this.ewsUrl}`);
    console.error(`[EWS] SOAPAction: ${soapAction}`);
    console.error(`[EWS] Full envelope:\n${envelope}`);

    // Build request config (like working script)
    const config: any = {
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        'SOAPAction': `"${soapAction}"`,  // SOAPAction MUST be in quotes!
      },
    };

    // Add auth based on type
    if (this.authType === 'basic') {
      // Use username as-is from .env (no escaping needed)
      config.auth = {
        username: this.username,
        password: this.password,
      };
      console.error(`[EWS] Using Basic auth`);
    } else if (this.authType === 'ntlm') {
      // Dynamic import axios-ntlm only when needed
      console.error(`[EWS] Using NTLM auth (dynamic import)`);
      const { NtlmClient } = await import('axios-ntlm');
      
      const httpsAgent = new https.Agent({
        rejectUnauthorized: false,
      });
      
      // Create NTLM client dynamically
      const ntlmClient = NtlmClient(
        {
          username: this.ntlmCredentials!.username,
          password: this.ntlmCredentials!.password,
          domain: this.ntlmCredentials!.domain,
          workstation: '',
        },
        {
          httpsAgent,
          timeout: 30000,
        }
      );
      
      // Use NTLM client for this request
      try {
        const response = await ntlmClient.post(this.ewsUrl, envelope, config);
        console.error(`[EWS] Response status: ${response.status}`);
        console.error(`[EWS] Response data (first 500 chars):`, typeof response.data === 'string' ? response.data.substring(0, 500) : JSON.stringify(response.data).substring(0, 500));
        return response.data;
      } catch (error: any) {
        console.error(`[EWS] NTLM Error:`, {
          message: error.message,
          status: error.response?.status,
          statusText: error.response?.statusText,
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

    try {
      const response = await this.client.post(this.ewsUrl, envelope, config);
      
      console.error(`[EWS] Response status: ${response.status}`);
      console.error(`[EWS] Response data (first 500 chars):`, typeof response.data === 'string' ? response.data.substring(0, 500) : JSON.stringify(response.data).substring(0, 500));
      return response.data;
    } catch (error: any) {
      console.error(`[EWS] Error:`, {
        message: error.message,
        status: error.response?.status,
        statusText: error.response?.statusText,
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
