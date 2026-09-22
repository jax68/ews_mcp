import { loadConfig } from './config.js';
import { createServer } from './server.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

async function main() {
  const config = loadConfig();

  if (config.mcpTransport === 'stdio') {
    const mcpServer = createServer(config);
    const transport = new StdioServerTransport();
    await mcpServer.connect(transport);
    console.error('Exchange EWS MCP server running on stdio');
  } else {
    // HTTP transport — support both Streamable HTTP and legacy SSE
    const app = express();
    app.use(express.json({ limit: '50mb' }));

    // ─── Streamable HTTP transport (new protocol) ─────────────────────
    // Endpoint: /mcp
    // Used by: Claude Desktop, modern MCP clients
    let streamableTransport: StreamableHTTPServerTransport | null = null;

    app.all('/mcp', async (req, res) => {
      console.error(`[Streamable HTTP] ${req.method} ${req.path}`);
      try {
        if (!streamableTransport) {
          streamableTransport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined, // stateless mode
          });
          const mcpServer = createServer(config);
          await mcpServer.connect(streamableTransport);
          console.error('[Streamable HTTP] Transport initialized');
        }
        await streamableTransport.handleRequest(req, res, req.body);
      } catch (err) {
        console.error('[Streamable HTTP] Error:', err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Internal server error' });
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
        await transport.handlePostMessage(req, res, req.body);
      } catch (err) {
        console.error('[SSE] Error handling message:', err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Internal server error' });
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
