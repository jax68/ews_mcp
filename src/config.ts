export interface Config {
  ewsUrl: string;
  ewsUsername: string;
  ewsPassword: string;
  ewsAuthType: 'basic' | 'ntlm';
  ewsMailbox?: string;
  mcpTransport: 'stdio' | 'http';
  mcpPort: number;
}

export function loadConfig(): Config {
  const ewsUrl = process.env.EWS_URL;
  const ewsUsername = process.env.EWS_USERNAME;
  const ewsPassword = process.env.EWS_PASSWORD;

  if (!ewsUrl) throw new Error('EWS_URL environment variable is required');
  if (!ewsUsername) throw new Error('EWS_USERNAME environment variable is required');
  if (!ewsPassword) throw new Error('EWS_PASSWORD environment variable is required');

  return {
    ewsUrl,
    ewsUsername,
    ewsPassword,
    ewsAuthType: (process.env.EWS_AUTH_TYPE as 'basic' | 'ntlm') || 'ntlm',
    ewsMailbox: process.env.EWS_MAILBOX,
    mcpTransport: (process.env.MCP_TRANSPORT as 'stdio' | 'http') || 'stdio',
    mcpPort: parseInt(process.env.MCP_PORT || '3000', 10),
  };
}
