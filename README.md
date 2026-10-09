# Exchange EWS MCP Server

![version](https://img.shields.io/github/package-json/v/jax68/ews_mcp)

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

For convenience, use the provided Makefile:

```bash
make dev          # Full rebuild + start + follow logs (most common during development)
make rebuild      # Rebuild without cache
make logs         # Show last 50 log lines
make logs-follow  # Follow logs in real-time
make help         # Show all available commands
```

### Local development

```bash
npm install

# Set environment variables
export EWS_URL=https://your-exchange/EWS/Exchange.asmx
export EWS_USERNAME=DOMAIN\\user
export EWS_PASSWORD=secret
export EWS_AUTH_TYPE=ntlm

# Build and run via stdio
npm run build && npm start

# Or run via HTTP
MCP_TRANSPORT=http npm start
```

## Configuration

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `EWS_URL` | ✅ | — | Exchange EWS endpoint URL |
| `EWS_USERNAME` | ✅ | — | Username (use `DOMAIN\\user` for NTLM) |
| `EWS_PASSWORD` | ✅ | — | Password |
| `EWS_AUTH_TYPE` | ❌ | `ntlm` | `basic` or `ntlm` |
| `EWS_MAILBOX` | ❌ | — | Target mailbox email address (for delegated access) |
| `MCP_TRANSPORT` | ❌ | `stdio` | `stdio` or `http` |
| `MCP_PORT` | ❌ | `3000` | HTTP port (when transport=http) |
| `LOG_LEVEL` | ❌ | `info` | Log level: `error`, `info`, or `debug` |

## Available Tools

Detailed API documentation is available in [docs/API.md](docs/API.md).

### Folder Tools (7)

| Tool | Description |
|------|-------------|
| [list_folders](docs/API.md#list_folders) | List child folders of a path |
| [create_folder](docs/API.md#create_folder) | Create folder (recursively creates parents) |
| [rename_folder](docs/API.md#rename_folder) | Rename a folder |
| [delete_folder](docs/API.md#delete_folder) | Delete a folder |
| [empty_folder](docs/API.md#empty_folder) | Remove all items from a folder |
| [move_folder](docs/API.md#move_folder) | Move folder to destination |
| [copy_folder](docs/API.md#copy_folder) | Copy folder to destination |

### Message Tools (8)

| Tool | Description |
|------|-------------|
| [search_messages](docs/API.md#search_messages) | Search messages using AQS query |
| [get_messages](docs/API.md#get_messages) | Get one or more messages by IDs |
| [send_message](docs/API.md#send_message) | Create and send message (or draft) |
| [update_messages](docs/API.md#update_messages) | Update one or more messages |
| [delete_messages](docs/API.md#delete_messages) | Delete one or more messages |
| [move_messages](docs/API.md#move_messages) | Move messages to folder |
| [copy_messages](docs/API.md#copy_messages) | Copy messages to folder |
| [mark_as_junk](docs/API.md#mark_as_junk) | Mark messages as junk/not junk |

### Attachment Tools (3)

| Tool | Description |
|------|-------------|
| [get_attachment](docs/API.md#get_attachment) | Download attachment (base64) |
| [create_attachment](docs/API.md#create_attachment) | Add attachments to a message |
| [delete_attachment](docs/API.md#delete_attachment) | Remove attachments |

### Category Tools (1)

| Tool | Description |
|------|-------------|
| [manage_categories](docs/API.md#manage_categories) | Manage master category list (list, add, remove, rename, change color) |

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

The server exposes Streamable HTTP endpoint:

```
MCP Endpoint URL: http://host.docker.internal:3000/mcp
Authentication: None
```

**Note:** n8n requires `Accept: application/json, text/event-stream` header for Streamable HTTP. If connection fails, check n8n MCP Client node settings.

## License

MIT
