import { loadConfig } from './config.js';
import { createServer } from './server.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

async function main() {
  const config = loadConfig();
  const mcpServer = createServer(config);

  if (config.mcpTransport === 'stdio') {
    const transport = new StdioServerTransport();
    await mcpServer.connect(transport);
    console.error('Exchange EWS MCP server running on stdio');
  } else {
    // Streamable HTTP transport
    const app = express();
    app.use(express.json());

    let transport: StreamableHTTPServerTransport | null = null;

    app.all('/mcp', async (req, res) => {
      // For SSE/Streamable HTTP, we create a transport per session
      if (!transport) {
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
        });
        await mcpServer.connect(transport);
      }
      await transport.handleRequest(req, res, req.body);
    });

    // Health check
    app.get('/health', (_req, res) => {
      res.json({ status: 'ok', service: 'exchange-ews-mcp' });
    });

    app.listen(config.mcpPort, () => {
      console.error(`Exchange EWS MCP server running on HTTP port ${config.mcpPort}`);
      console.error(`  Endpoint: http://localhost:${config.mcpPort}/mcp`);
    });
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
