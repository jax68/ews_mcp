# Update MCP server files to latest version
# Run this script from the project root directory

Write-Host "Updating MCP server files..." -ForegroundColor Cyan

# Create version.ts
Write-Host "Creating src/mcp/version.ts..." -ForegroundColor Yellow
@'
export const VERSION = '0.1.2';
'@ | Out-File -FilePath "src\mcp\version.ts" -Encoding UTF8

# Create index.ts (Streamable HTTP only, no SSE)
Write-Host "Creating src/mcp/index.ts..." -ForegroundColor Yellow
@'
import { loadConfig } from './config.js';
import { createServer } from './server.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import http from 'http';
import { VERSION } from './version.js';

async function main() {
  console.log(`EWS MCP Server v${VERSION}`);
  
  const config = loadConfig();

  // Log configuration (except password)
  console.log('=== Exchange EWS MCP Configuration ===');
  console.log(`EWS URL:        ${config.ewsUrl}`);
  console.log(`EWS Username:   ${config.ewsUsername}`);
  console.log(`EWS Password:   ${'*'.repeat(config.ewsPassword.length)}`);
  console.log(`EWS Auth Type:  ${config.ewsAuthType}`);
  console.log(`MCP Transport:  ${config.mcpTransport}`);
  console.log(`MCP Port:       ${config.mcpPort}`);
  console.log('======================================');

  if (config.mcpTransport === 'stdio') {
    const mcpServer = createServer(config);
    const transport = new StdioServerTransport();
    await mcpServer.connect(transport);
    console.error('Exchange EWS MCP server running on stdio');
  } else {
    // HTTP transport with Streamable HTTP support using native http server
    let streamableTransport: StreamableHTTPServerTransport | null = null;

    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url || '/', `http://${req.headers.host}`);

      // Health check endpoint
      if (url.pathname === '/health' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'ok',
          service: 'exchange-ews-mcp',
          endpoints: {
            streamable_http: '/mcp',
          },
        }));
        return;
      }

      // Root info endpoint
      if (url.pathname === '/' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          name: 'Exchange EWS MCP Server',
          version: VERSION,
          endpoints: {
            streamable_http: '/mcp',
          },
        }));
        return;
      }

      // Streamable HTTP MCP endpoint
      if (url.pathname === '/mcp') {
        console.log(`[Streamable HTTP] ${req.method} /mcp`);

        try {
          if (!streamableTransport) {
            console.log('[Streamable HTTP] Creating new transport...');
            streamableTransport = new StreamableHTTPServerTransport({
              sessionIdGenerator: undefined, // stateless mode
            });
            const mcpServer = createServer(config);
            await mcpServer.connect(streamableTransport);
            console.log('[Streamable HTTP] Transport initialized');
          }

          await streamableTransport.handleRequest(req, res);
        } catch (err: any) {
          console.error('[Streamable HTTP] Error:', err.message);
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Internal server error' }));
          }
        }
        return;
      }

      // 404 for other routes
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });

    server.listen(config.mcpPort, '0.0.0.0', () => {
      console.log(`Exchange EWS MCP server running on HTTP port ${config.mcpPort}`);
      console.log(`  Streamable HTTP: http://0.0.0.0:${config.mcpPort}/mcp`);
      console.log(`  Health check:    http://0.0.0.0:${config.mcpPort}/health`);
    });
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
'@ | Out-File -FilePath "src\mcp\index.ts" -Encoding UTF8

Write-Host "Files updated successfully!" -ForegroundColor Green
Write-Host "Now run: make dev" -ForegroundColor Cyan
