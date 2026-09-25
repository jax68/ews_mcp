import { loadConfig } from './config.js';
import { createServer } from './server.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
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
    // HTTP transport with Streamable HTTP + SSE fallback
    let streamableTransport: StreamableHTTPServerTransport | null = null;
    const sseTransports = new Map<string, SSEServerTransport>();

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

      // MCP endpoint - GET for SSE fallback, POST for Streamable HTTP
      if (url.pathname === '/mcp') {
        console.log(`[MCP] ${req.method} /mcp`);

        // GET request → SSE fallback (for n8n and old clients)
        if (req.method === 'GET') {
          console.log(`[MCP] GET request - creating SSE transport`);
          try {
            const sseTransport = new SSEServerTransport('/mcp', res);
            const sessionId = sseTransport.sessionId;
            sseTransports.set(sessionId, sseTransport);
            console.log(`[MCP] SSE transport created, sessionId: ${sessionId}`);

            const mcpServer = createServer(config);
            console.log(`[MCP] MCP server created, connecting to SSE transport...`);
            await mcpServer.connect(sseTransport);
            console.log(`[MCP] MCP server connected to SSE transport`);

            console.log(`[MCP] SSE session ${sessionId} connected`);

            sseTransport.onclose = () => {
              console.log(`[MCP] SSE session ${sessionId} closed`);
              sseTransports.delete(sessionId);
            };

            sseTransport.onerror = (err) => {
              console.error(`[MCP] SSE session ${sessionId} error:`, err.message);
            };
          } catch (err: any) {
            console.error('[MCP] SSE Error:', err.message);
            console.error('[MCP] SSE Error stack:', err.stack);
            if (!res.headersSent) {
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Internal server error', details: err.message }));
            }
          }
          return;
        }

        // POST request → route to SSE or Streamable HTTP based on sessionId
        if (req.method === 'POST') {
          const sessionId = url.searchParams.get('sessionId');

          // If sessionId present → route to SSE transport
          if (sessionId && sseTransports.has(sessionId)) {
            const sseTransport = sseTransports.get(sessionId)!;
            console.log(`[MCP] Routing POST to SSE session ${sessionId}`);
            
            // Read body manually and pass to handlePostMessage
            const chunks: Buffer[] = [];
            let bodyReadError = false;
            
            req.on('data', (chunk: Buffer) => {
              chunks.push(chunk);
            });
            
            req.on('end', async () => {
              if (bodyReadError) return;
              
              try {
                const bodyStr = Buffer.concat(chunks).toString('utf8');
                console.log(`[MCP] SSE POST raw body length: ${bodyStr.length}`);
                
                if (!bodyStr.trim()) {
                  console.error(`[MCP] SSE POST empty body`);
                  if (!res.headersSent) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Empty request body' }));
                  }
                  return;
                }
                
                let parsedBody: any;
                try {
                  parsedBody = JSON.parse(bodyStr);
                  console.log(`[MCP] SSE POST parsed body:`, JSON.stringify(parsedBody).substring(0, 200));
                } catch (parseErr: any) {
                  console.error(`[MCP] SSE POST JSON parse error:`, parseErr.message);
                  if (!res.headersSent) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Invalid JSON' }));
                  }
                  return;
                }
                
                await sseTransport.handlePostMessage(req, res, parsedBody);
                console.log(`[MCP] SSE POST handled successfully`);
              } catch (err: any) {
                console.error(`[MCP] SSE POST error:`, err.message);
                console.error(`[MCP] SSE POST stack:`, err.stack);
                if (!res.headersSent) {
                  res.writeHead(500, { 'Content-Type': 'application/json' });
                  res.end(JSON.stringify({ error: 'Internal server error', details: err.message }));
                }
              }
            });
            
            req.on('error', (err) => {
              bodyReadError = true;
              console.error(`[MCP] SSE POST stream error:`, err.message);
              if (!res.headersSent) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Stream error', details: err.message }));
              }
            });
            
            return;
          }

          // Otherwise → Streamable HTTP
          console.log('[MCP] Streamable HTTP POST request');
          
          // Read body from request stream
          const chunks: Buffer[] = [];
          req.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
          });
          
          req.on('end', async () => {
            try {
              const bodyStr = Buffer.concat(chunks).toString('utf8');
              console.log(`[MCP] Streamable HTTP POST body length: ${bodyStr.length}`);
              
              let parsedBody: any = undefined;
              if (bodyStr.trim()) {
                try {
                  parsedBody = JSON.parse(bodyStr);
                  console.log(`[MCP] Streamable HTTP POST parsed body:`, JSON.stringify(parsedBody).substring(0, 200));
                } catch (parseErr: any) {
                  console.error(`[MCP] Streamable HTTP POST JSON parse error:`, parseErr.message);
                  if (!res.headersSent) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Invalid JSON' }));
                  }
                  return;
                }
              }
              
              if (!streamableTransport) {
                console.log('[MCP] Creating Streamable HTTP transport...');
                streamableTransport = new StreamableHTTPServerTransport({
                  sessionIdGenerator: undefined,
                });
                const mcpServer = createServer(config);
                await mcpServer.connect(streamableTransport);
                console.log('[MCP] Streamable HTTP transport initialized');
              }

              console.log('[MCP] Calling handleRequest with parsed body...');
              await streamableTransport.handleRequest(req, res, parsedBody);
              console.log('[MCP] Streamable HTTP POST handled successfully');
            } catch (err: any) {
              console.error('[MCP] Streamable HTTP Error:', err.message);
              console.error('[MCP] Streamable HTTP Error stack:', err.stack);
              if (!res.headersSent) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Internal server error', details: err.message }));
              }
            }
          });
          
          req.on('error', (err) => {
            console.error('[MCP] Streamable HTTP POST stream error:', err.message);
            if (!res.headersSent) {
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Stream error', details: err.message }));
            }
          });
          
          return;
        }

        // Other methods → 405
        res.writeHead(405, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Method not allowed' }));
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
