import { loadConfig } from './config.js';
import { createServer } from './server.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import http from 'http';
import { logger } from './logger.js';
import pkg from '../package.json' with { type: 'json' };

const VERSION = pkg.version;

async function main() {
  logger.info(`EWS MCP Server v${VERSION}`);
  
  const config = loadConfig();

  // Log configuration (except password)
  logger.info('=== Exchange EWS MCP Configuration ===');
  logger.info(`EWS URL:        ${config.ewsUrl}`);
  logger.info(`EWS Username:   ${config.ewsUsername}`);
  logger.info(`EWS Password:   ${'*'.repeat(config.ewsPassword.length)}`);
  logger.info(`EWS Auth Type:  ${config.ewsAuthType}`);
  logger.info(`MCP Transport:  ${config.mcpTransport}`);
  logger.info(`MCP Port:       ${config.mcpPort}`);
  logger.info('======================================');

  if (config.mcpTransport === 'stdio') {
    const mcpServer = createServer(config);
    const transport = new StdioServerTransport();
    await mcpServer.connect(transport);
    console.error('Exchange EWS MCP server running on stdio');
  } else {
    // HTTP transport with Streamable HTTP (stateless mode)
    // In stateless mode, create NEW McpServer for EACH request
    logger.info('[MCP] Stateless mode: creating new server per request');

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

      // MCP endpoint - POST only (Streamable HTTP)
      if (url.pathname === '/mcp' && req.method === 'POST') {
        logger.debug(`[MCP] POST /mcp`);

        try {
          // Read and parse body
          const chunks: Buffer[] = [];
          req.on('data', (chunk: Buffer) => chunks.push(chunk));
          
          await new Promise<void>((resolve, reject) => {
            req.on('end', resolve);
            req.on('error', reject);
          });

          const bodyStr = Buffer.concat(chunks).toString('utf8');
          let parsedBody: any = undefined;
          
          if (bodyStr.trim()) {
            try {
              parsedBody = JSON.parse(bodyStr);
              logger.debug(`[MCP] Request body:`, JSON.stringify(parsedBody).substring(0, 200));
            } catch (parseErr: any) {
              logger.error(`[MCP] JSON parse error:`, parseErr.message);
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Invalid JSON' }));
              return;
            }
          }

          // Create NEW McpServer for THIS request (stateless mode)
          const mcpServer = createServer(config);

          // Create NEW transport for THIS request (stateless mode)
          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined, // stateless mode
          });

          // Connect this server to this transport
          await mcpServer.connect(transport);

          // Handle the request
          await transport.handleRequest(req, res, parsedBody);

          // Clean up after response is closed
          res.on('close', () => {
            transport.close();
            mcpServer.close();
          });
        } catch (err: any) {
          logger.error('[MCP] Error:', err.message);
          logger.debug('[MCP] Stack:', err.stack);
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Internal server error', details: err.message }));
          }
        }
        return;
      }

      // 404 for other routes
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });

    server.listen(config.mcpPort, '0.0.0.0', () => {
      logger.info(`Exchange EWS MCP server running on HTTP port ${config.mcpPort}`);
      logger.info(`  Streamable HTTP: http://0.0.0.0:${config.mcpPort}/mcp`);
      logger.info(`  Health check:    http://0.0.0.0:${config.mcpPort}/health`);
    });
  }
}

main().catch((err) => {
  logger.error('Fatal error:', err);
  process.exit(1);
});
