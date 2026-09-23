import { loadConfig } from './config.js';
import { createServer } from './server.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';


async function main() {
  console.error('EWS MCP Server v0.1.1');
  
  const config = loadConfig();

  // Log configuration (except password)
  console.error('=== Exchange EWS MCP Configuration ===');
  console.error(`EWS URL:        ${config.ewsUrl}`);
  console.error(`EWS Username:   ${config.ewsUsername}`);
  console.error(`EWS Password:   ${'*'.repeat(config.ewsPassword.length)}`);
  console.error(`EWS Auth Type:  ${config.ewsAuthType}`);
  console.error(`MCP Transport:  ${config.mcpTransport}`);
  console.error(`MCP Port:       ${config.mcpPort}`);
  console.error('======================================');

  if (config.mcpTransport === 'stdio') {
    const mcpServer = createServer(config);
    const transport = new StdioServerTransport();
    await mcpServer.connect(transport);
    console.error('Exchange EWS MCP server running on stdio');
  } else {
    // HTTP transport — support both Streamable HTTP and legacy SSE
    const app = express();

    // Trust proxy (for Docker networking)
    app.set('trust proxy', true);

    // Request logging middleware (before body parser)
    app.use((req, _res, next) => {
      console.error(`[HTTP] ${req.method} ${req.path} Content-Type: ${req.headers['content-type'] || 'none'}`);
      next();
    });

    // JSON body parser — strip BOM and handle encoding issues
    app.use((req, _res, next) => {
      if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          try {
            let raw = Buffer.concat(chunks).toString('utf8');
            // Strip BOM if present (PowerShell sometimes adds it)
            if (raw.charCodeAt(0) === 0xFEFF) {
              raw = raw.slice(1);
            }
            // Strip UTF-16 BOMs
            if (raw.charCodeAt(0) === 0xFFFE || raw.charCodeAt(0) === 0xFEFF) {
              raw = raw.slice(1);
            }
            (req as any).rawBody = raw;
            if (raw.trim()) {
              try {
                (req as any).body = JSON.parse(raw);
              } catch {
                // Let express.json handle it or leave body undefined
                (req as any).body = undefined;
              }
            } else {
              (req as any).body = undefined;
            }
          } catch (err) {
            console.error('[HTTP] Body read error:', err);
          }
          next();
        });
        req.on('error', (err) => {
          console.error('[HTTP] Stream error:', err);
          next(err);
        });
      } else {
        next();
      }
    });

    // ─── Streamable HTTP transport (new protocol) ─────────────────────
    // Endpoint: /mcp
    // Used by: Claude Desktop, modern MCP clients, n8n (newer versions)
    let streamableTransport: StreamableHTTPServerTransport | null = null;

    app.all('/mcp', async (req, res) => {
      console.error(`[Streamable HTTP] ${req.method} /mcp`);
      console.error(`[Streamable HTTP] Headers:`, JSON.stringify(req.headers));
      console.error(`[Streamable HTTP] Body:`, JSON.stringify((req as any).body));
      
      try {
        if (!streamableTransport) {
          console.error('[Streamable HTTP] Creating new transport...');
          streamableTransport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined, // stateless mode
          });
          const mcpServer = createServer(config);
          console.error('[Streamable HTTP] Connecting server to transport...');
          await mcpServer.connect(streamableTransport);
          console.error('[Streamable HTTP] Transport initialized');
        }
        console.error('[Streamable HTTP] Calling handleRequest...');
        await streamableTransport.handleRequest(req, res, (req as any).body);
        console.error('[Streamable HTTP] handleRequest completed');
      } catch (err: any) {
        console.error('[Streamable HTTP] Error:', err.message);
        console.error('[Streamable HTTP] Stack:', err.stack);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Internal server error', details: err.message });
        }
      }
    });

    // ─── Legacy SSE transport (old protocol) ──────────────────────────
    // Endpoint: /sse (GET for SSE stream, POST for messages)
    // Used by: n8n, OpenWebUI, older MCP clients
    const sseTransports = new Map<string, SSEServerTransport>();

    app.get('/sse', async (req, res) => {
      console.error('[SSE] New SSE connection from', req.ip);
      try {
        const transport = new SSEServerTransport('/messages', res);
        const sessionId = transport.sessionId;
        sseTransports.set(sessionId, transport);

        // Create a new MCP server instance for each SSE session
        const mcpServer = createServer(config);
        await mcpServer.connect(transport);

        console.error(`[SSE] Session ${sessionId} connected`);

        transport.onclose = () => {
          console.error(`[SSE] Session ${sessionId} closed`);
          sseTransports.delete(sessionId);
        };

        transport.onerror = (err) => {
          console.error(`[SSE] Session ${sessionId} error:`, err.message);
        };
      } catch (err) {
        console.error('[SSE] Error:', err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Internal server error' });
        }
      }
    });

    app.post('/messages', async (req, res) => {
      const sessionId = req.query.sessionId as string;
      console.error(`[SSE] POST /messages for session ${sessionId}`);
      console.error(`[SSE] Request body:`, JSON.stringify((req as any).body));

      if (!sessionId) {
        res.status(400).json({ error: 'Missing sessionId parameter' });
        return;
      }

      const transport = sseTransports.get(sessionId);
      if (!transport) {
        console.error(`[SSE] Session ${sessionId} not found`);
        res.status(404).json({ error: 'Session not found' });
        return;
      }

      try {
        console.error(`[SSE] Calling handlePostMessage...`);
        await transport.handlePostMessage(req, res, (req as any).body);
        console.error(`[SSE] handlePostMessage completed`);
      } catch (err: any) {
        console.error('[SSE] Error handling message:', err.message);
        console.error('[SSE] Stack:', err.stack);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Internal server error', details: err.message });
        }
      }
    });

    // ─── Health check ─────────────────────────────────────────────────
    app.get('/health', (_req, res) => {
      res.json({
        status: 'ok',
        service: 'exchange-ews-mcp',
        endpoints: {
          streamable_http: '/mcp',
          sse: '/sse',
          sse_messages: '/messages',
        },
      });
    });

    // ─── Root info ────────────────────────────────────────────────────
    app.get('/', (_req, res) => {
      res.json({
        name: 'Exchange EWS MCP Server',
        version: '1.0.0',
        endpoints: {
          streamable_http: '/mcp (new protocol)',
          sse: '/sse (legacy protocol)',
        },
      });
    });

    // ─── Error handling middleware (must be last) ─────────────────────
    app.use((err: any, _req: any, res: any, _next: any) => {
      console.error('[HTTP] Unhandled error:', err.message);
      console.error('[HTTP] Stack:', err.stack);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Internal server error', details: err.message });
      }
    });

    app.listen(config.mcpPort, '0.0.0.0', () => {
      console.error(`Exchange EWS MCP server running on HTTP port ${config.mcpPort}`);
      console.error(`  Streamable HTTP: http://0.0.0.0:${config.mcpPort}/mcp`);
      console.error(`  SSE (legacy):    http://0.0.0.0:${config.mcpPort}/sse`);
      console.error(`  Health check:    http://0.0.0.0:${config.mcpPort}/health`);
    });
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
