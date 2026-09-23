# Exchange EWS MCP Server

MCP (Model Context Protocol) server for Microsoft Exchange Web Services (EWS). Provides LLM tools for managing Exchange folders, messages, and attachments via SOAP protocol.

## Features

- **Folder management**: list, create, rename, delete, empty, move, copy folders
- **Message operations**: search (AQS), get, send, update, delete, move, copy, mark as junk
- **Attachment handling**: get (base64), create, delete
- **Path-based navigation**: use human-readable paths like `"Projects/2024/Q1"` instead of opaque IDs
- **Well-known aliases**: `inbox`, `sent_items`, `drafts`, `deleted_items`, `junk_email`, etc.
- **Auto-create destinations**: move/copy operations create missing parent folders automatically
- **Server-side filtering**: all filtering happens on Exchange server
- **Mailbox impersonation**: access delegated mailboxes
- **Authentication**: NTLM and Basic auth
- **Transport**: stdio (local) or Streamable HTTP (remote)

## Quick Start

### Docker (recommended)

```bash
# Copy and configure environment
cp .env.example .env
# Edit .env with your Exchange credentials

# Build and run
docker compose up -d
```

The server will be available at `http://localhost:3000/mcp`.

### Helper Scripts

For convenience, use the provided helper scripts:

**Linux/macOS (Makefile):**
```bash
make dev          # Full rebuild + start + follow logs (most common during development)
make rebuild      # Rebuild without cache
make logs         # Show last 50 log lines
make logs-follow  # Follow logs in real-time
make help         # Show all available commands
```

**Windows (PowerShell):**
```powershell
.\make.ps1 dev          # Full rebuild + start + follow logs
.\make.ps1 rebuild      # Rebuild without cache
.\make.ps1 logs         # Show last 50 log lines
.\make.ps1 logs-follow  # Follow logs in real-time
.\make.ps1 help         # Show all available commands
```

### Local development

```bash
npm install

# Set environment variables
export EWS_URL=https://your-exchange/EWS/Exchange.asmx
export EWS_USERNAME=DOMAIN\\user
export EWS_PASSWORD=secret
export EWS_AUTH_TYPE=ntlm

# Run via stdio
npx tsc -p tsconfig.mcp.json && node dist/mcp/index.js

# Or run via HTTP
MCP_TRANSPORT=http node dist/mcp/index.js
```

## Configuration

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `EWS_URL` | ✅ | — | Exchange EWS endpoint URL |
| `EWS_USERNAME` | ✅ | — | Username (use `DOMAIN\\user` for NTLM) |
| `EWS_PASSWORD` | ✅ | — | Password |
| `EWS_AUTH_TYPE` | ❌ | `ntlm` | `basic` or `ntlm` |
| `MCP_TRANSPORT` | ❌ | `stdio` | `stdio` or `http` |
| `MCP_PORT` | ❌ | `3000` | HTTP port (when transport=http) |

## Available Tools

### Folder Tools (7)

| Tool | Description |
|------|-------------|
| `list_folders` | List child folders of a path |
| `create_folder` | Create folder (recursively creates parents) |
| `rename_folder` | Rename a folder |
| `delete_folder` | Delete a folder |
| `empty_folder` | Remove all items from a folder |
| `move_folder` | Move folder to destination |
| `copy_folder` | Copy folder to destination |

### Message Tools (8)

| Tool | Description |
|------|-------------|
| `search_messages` | Search messages using AQS query |
| `get_message` | Get full message by ID |
| `send_message` | Create and send message (or draft) |
| `update_message` | Update message fields |
| `delete_message` | Delete a message |
| `move_message` | Move message to folder |
| `copy_message` | Copy message to folder |
| `mark_as_junk` | Mark messages as junk/not junk |

### Attachment Tools (3)

| Tool | Description |
|------|-------------|
| `get_attachment` | Download attachment (base64) |
| `create_attachment` | Add attachments to a message |
| `delete_attachment` | Remove attachments |

## Folder Paths

Instead of opaque EWS folder IDs, this server uses human-readable paths:

```
inbox                          → Inbox
sent_items                     → Sent Items
drafts                         → Drafts
deleted_items                  → Deleted Items
junk_email                     → Junk Email
msgfolderroot                  → Top of mailbox
Projects/2024/Q1              → Nested folder path
```

- **Source paths** (list, search, etc.): must exist, error if not found
- **Destination paths** (move, copy): created automatically if missing

## AQS Query Syntax

The `search_messages` tool uses Exchange AQS (Advanced Query Syntax):

```
from:john@company.com
subject:quarterly report
hasAttachments:true
received:2024-01-01..2024-12-31
from:boss@company.com subject:urgent
category:important isRead:false
```

## Integration

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "exchange": {
      "command": "docker",
      "args": ["run", "-i", "--rm",
        "-e", "EWS_URL=https://your-exchange/EWS/Exchange.asmx",
        "-e", "EWS_USERNAME=DOMAIN\\user",
        "-e", "EWS_PASSWORD=secret",
        "-e", "EWS_AUTH_TYPE=ntlm",
        "exchange-ews-mcp"]
    }
  }
}
```

### n8n / OpenWebUI

The server exposes two HTTP endpoints:

| Endpoint | Protocol | Use with |
|----------|----------|----------|
| `/mcp` | Streamable HTTP (new) | Claude Desktop, modern MCP clients |
| `/sse` | SSE (legacy) | n8n, OpenWebUI, older clients |

**For n8n**, use the SSE endpoint:

```
MCP SSE Endpoint URL: http://host.docker.internal:3000/sse
Authentication: None
```

**For OpenWebUI**, try both:

```
# Try Streamable HTTP first:
http://host.docker.internal:3000/mcp

# If that doesn't work, use SSE:
http://host.docker.internal:3000/sse
```

## License

MIT
