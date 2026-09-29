import { useState } from 'react';

const tools = {
  folder: [
    { name: 'list_folders', desc: 'List child folders of a path', params: 'folder?, additional_fields?, mailbox?' },
    { name: 'create_folder', desc: 'Create folder (recursively creates parents)', params: 'folder, mailbox?' },
    { name: 'rename_folder', desc: 'Rename a folder', params: 'folder, new_name, mailbox?' },
    { name: 'delete_folder', desc: 'Delete a folder', params: 'folder, delete_type?, mailbox?' },
    { name: 'empty_folder', desc: 'Remove all items from a folder', params: 'folder, delete_sub_folders?, delete_type?, mailbox?' },
    { name: 'move_folder', desc: 'Move folder to destination', params: 'folder, destination, mailbox?' },
    { name: 'copy_folder', desc: 'Copy folder to destination', params: 'folder, destination, mailbox?' },
  ],
  message: [
    { name: 'search_messages', desc: 'Search messages using AQS query', params: 'folder?, query?, additional_fields?, max_results?, offset?, sort_by?, mailbox?' },
    { name: 'get_message', desc: 'Get full message by ID', params: 'message_id, additional_fields?, mailbox?' },
    { name: 'send_message', desc: 'Create and send message (or draft)', params: 'to, subject, body, body_type?, cc?, bcc?, importance?, just_draft?, mailbox?' },
    { name: 'update_message', desc: 'Update message fields', params: 'message_id, subject?, body?, body_type?, to?, cc?, bcc?, is_read?, mailbox?' },
    { name: 'delete_message', desc: 'Delete a message', params: 'message_id, delete_type?, mailbox?' },
    { name: 'move_message', desc: 'Move message to folder', params: 'message_id, destination, mailbox?' },
    { name: 'copy_message', desc: 'Copy message to folder', params: 'message_id, destination, mailbox?' },
    { name: 'mark_as_junk', desc: 'Mark messages as junk/not junk', params: 'message_ids, is_junk?, move_item?, mailbox?' },
  ],
  attachment: [
    { name: 'get_attachment', desc: 'Download attachment (base64)', params: 'attachment_id, mailbox?' },
    { name: 'create_attachment', desc: 'Add attachments to a message', params: 'parent_item_id, attachments[], mailbox?' },
    { name: 'delete_attachment', desc: 'Remove attachments', params: 'attachment_ids[], mailbox?' },
  ],
};

const aliases = [
  { alias: 'inbox', ews: 'inbox' },
  { alias: 'sent_items', ews: 'sentitems' },
  { alias: 'drafts', ews: 'drafts' },
  { alias: 'deleted_items', ews: 'deleteditems' },
  { alias: 'junk_email', ews: 'junkemail' },
  { alias: 'outbox', ews: 'outbox' },
  { alias: 'calendar', ews: 'calendar' },
  { alias: 'contacts', ews: 'contacts' },
  { alias: 'tasks', ews: 'tasks' },
  { alias: 'msgfolderroot', ews: 'msgfolderroot' },
  { alias: 'root', ews: 'root' },
  { alias: 'search_folders', ews: 'searchfolders' },
];

function App() {
  const [activeTab, setActiveTab] = useState<'overview' | 'tools' | 'config' | 'examples'>('overview');

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      {/* Header */}
      <header className="border-b border-gray-800 bg-gray-900/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white font-bold text-lg">
              E
            </div>
            <div>
              <h1 className="text-xl font-bold">Exchange EWS MCP</h1>
              <p className="text-xs text-gray-400">Model Context Protocol Server for Microsoft Exchange</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-1 text-xs rounded bg-green-900/50 text-green-400 border border-green-800">v0.3.12</span>
            <span className="px-2 py-1 text-xs rounded bg-blue-900/50 text-blue-400 border border-blue-800">18 tools</span>
          </div>
        </div>
      </header>

      {/* Navigation */}
      <nav className="border-b border-gray-800 bg-gray-900/40">
        <div className="max-w-6xl mx-auto px-6 flex gap-1">
          {(['overview', 'tools', 'config', 'examples'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab
                  ? 'border-blue-500 text-blue-400'
                  : 'border-transparent text-gray-400 hover:text-gray-200'
              }`}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      </nav>

      {/* Content */}
      <main className="max-w-6xl mx-auto px-6 py-8">
        {activeTab === 'overview' && <OverviewTab />}
        {activeTab === 'tools' && <ToolsTab />}
        {activeTab === 'config' && <ConfigTab />}
        {activeTab === 'examples' && <ExamplesTab />}
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-800 py-6 text-center text-sm text-gray-500">
        Exchange EWS MCP Server — SOAP-based Exchange integration for LLM tools
      </footer>
    </div>
  );
}

function OverviewTab() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-4">📋 Overview</h2>
        <p className="text-gray-300 leading-relaxed mb-4">
          MCP server providing LLM tools for Microsoft Exchange Web Services (EWS).
          Manage folders, messages, and attachments through natural language via the Model Context Protocol.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
          <FeatureCard icon="📁" title="7 Folder Tools" desc="List, create, rename, delete, empty, move, copy" />
          <FeatureCard icon="📧" title="8 Message Tools" desc="Search (AQS), get, send, update, delete, move, copy, junk" />
          <FeatureCard icon="📎" title="3 Attachment Tools" desc="Get (base64), create, delete" />
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-4">✨ Key Features</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Feature icon="🗂️" title="Path-based Navigation" desc='Use "Projects/2024/Q1" instead of opaque IDs' />
          <Feature icon="🔍" title="AQS Search" desc='Powerful Exchange query syntax: "from:john hasAttachments:true"' />
          <Feature icon="🏗️" title="Auto-create Paths" desc="Move/copy operations create missing folders automatically" />
          <Feature icon="🔐" title="NTLM + Basic Auth" desc="Support for both authentication methods" />
          <Feature icon="🌐" title="Streamable HTTP" desc="Modern HTTP transport for n8n, OpenWebUI, etc." />
          <Feature icon="👤" title="Impersonation" desc="Access delegated mailboxes via mailbox parameter" />
          <Feature icon="⚡" title="Server-side Filtering" desc="All filtering on Exchange — no unnecessary data transfer" />
          <Feature icon="🐳" title="Docker Ready" desc="Multi-stage build, health checks, production-ready" />
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-4">🚀 Quick Start</h2>
        <div className="bg-gray-900 rounded-lg border border-gray-800 p-6">
          <pre className="text-sm text-gray-300 overflow-x-auto">
{`# 1. Configure environment
cp .env.example .env
# Edit .env with your Exchange credentials

# 2. Build and run
docker compose up -d

# Server available at http://localhost:3000/mcp`}
          </pre>
        </div>
      </section>
    </div>
  );
}

function ToolsTab() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-2">📁 Folder Tools</h2>
        <p className="text-gray-400 mb-4">Manage Exchange folder hierarchy</p>
        <ToolTable tools={tools.folder} />
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-2">📧 Message Tools</h2>
        <p className="text-gray-400 mb-4">Search, read, send, and organize messages</p>
        <ToolTable tools={tools.message} />
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-2">📎 Attachment Tools</h2>
        <p className="text-gray-400 mb-4">Handle file attachments on messages</p>
        <ToolTable tools={tools.attachment} />
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-4">🌐 Endpoints</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-gray-900 rounded border border-gray-800 p-4">
            <code className="text-blue-400 text-sm block mb-1">/mcp</code>
            <span className="text-gray-400 text-xs">Streamable HTTP — n8n, OpenWebUI, modern clients</span>
          </div>
          <div className="bg-gray-900 rounded border border-gray-800 p-4">
            <code className="text-blue-400 text-sm block mb-1">/health</code>
            <span className="text-gray-400 text-xs">Health check endpoint</span>
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-4">🏷️ Well-known Folder Aliases</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
          {aliases.map(a => (
            <div key={a.alias} className="bg-gray-900 rounded border border-gray-800 px-3 py-2">
              <code className="text-blue-400 text-sm">{a.alias}</code>
              <span className="text-gray-500 text-xs ml-2">→ {a.ews}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function ConfigTab() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-4">⚙️ Environment Variables</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-800 text-left">
                <th className="py-3 px-4 text-gray-400 font-medium">Variable</th>
                <th className="py-3 px-4 text-gray-400 font-medium">Required</th>
                <th className="py-3 px-4 text-gray-400 font-medium">Default</th>
                <th className="py-3 px-4 text-gray-400 font-medium">Description</th>
              </tr>
            </thead>
            <tbody>
              {[
                { v: 'EWS_URL', r: '✅', d: '—', desc: 'Exchange EWS endpoint URL' },
                { v: 'EWS_USERNAME', r: '✅', d: '—', desc: 'Username (DOMAIN\\user for NTLM)' },
                { v: 'EWS_PASSWORD', r: '✅', d: '—', desc: 'Password' },
                { v: 'EWS_AUTH_TYPE', r: '', d: 'ntlm', desc: 'basic or ntlm' },
                { v: 'MCP_TRANSPORT', r: '', d: 'stdio', desc: 'stdio or http' },
                { v: 'MCP_PORT', r: '', d: '3000', desc: 'HTTP port (when transport=http)' },
              ].map(row => (
                <tr key={row.v} className="border-b border-gray-800/50">
                  <td className="py-3 px-4"><code className="text-blue-400">{row.v}</code></td>
                  <td className="py-3 px-4 text-green-400">{row.r}</td>
                  <td className="py-3 px-4 text-gray-400">{row.d}</td>
                  <td className="py-3 px-4 text-gray-300">{row.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-4">🐳 Docker Compose</h2>
        <div className="bg-gray-900 rounded-lg border border-gray-800 p-6">
          <pre className="text-sm text-gray-300 overflow-x-auto">
{`services:
  exchange-ews-mcp:
    build: .
    ports:
      - "\${MCP_PORT:-3000}:3000"
    environment:
      - EWS_URL=\${EWS_URL}
      - EWS_USERNAME=\${EWS_USERNAME}
      - EWS_PASSWORD=\${EWS_PASSWORD}
      - EWS_AUTH_TYPE=\${EWS_AUTH_TYPE:-ntlm}
      - MCP_TRANSPORT=http
      - MCP_PORT=3000
    restart: unless-stopped`}
          </pre>
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-4">🔌 Claude Desktop Config (stdio)</h2>
        <div className="bg-gray-900 rounded-lg border border-gray-800 p-6">
          <pre className="text-sm text-gray-300 overflow-x-auto">
{`{
  "mcpServers": {
    "exchange": {
      "command": "docker",
      "args": ["run", "-i", "--rm",
        "-e", "EWS_URL=https://your-exchange/EWS/Exchange.asmx",
        "-e", "EWS_USERNAME=DOMAIN\\\\user",
        "-e", "EWS_PASSWORD=secret",
        "-e", "EWS_AUTH_TYPE=ntlm",
        "-e", "MCP_TRANSPORT=stdio",
        "exchange-ews-mcp"]
    }
  }
}`}
          </pre>
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-4">🔌 n8n / OpenWebUI Config (HTTP)</h2>
        <div className="bg-gray-900 rounded-lg border border-gray-800 p-6">
          <pre className="text-sm text-gray-300 overflow-x-auto">
{`MCP Endpoint URL: http://host.docker.internal:3000/mcp
Authentication: None

# docker-compose.yml
environment:
  - MCP_TRANSPORT=http
  - MCP_PORT=3000`}
          </pre>
        </div>
      </section>
    </div>
  );
}

function ExamplesTab() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-4">💬 Example Usage</h2>

        <div className="space-y-6">
          <ExampleBlock
            title="Search for unread messages with attachments"
            code={`search_messages({
  folder: "inbox",
  query: "hasAttachments:true isRead:false",
  additional_fields: ["from", "date", "subject", "has_attachments"],
  max_results: 10,
  sort_by: { field: "date", order: "desc" }
})`}
          />

          <ExampleBlock
            title="List subfolders"
            code={`list_folders({
  folder: "msgfolderroot"
})`}
          />

          <ExampleBlock
            title="Create nested folder structure"
            code={`create_folder({
  folder: "Projects/2024/Q1/Reports"
})
// Creates Projects → 2024 → Q1 → Reports automatically`}
          />

          <ExampleBlock
            title="Send an email (save as draft)"
            code={`send_message({
  to: ["john@company.com"],
  subject: "Weekly Report",
  body: "<h1>Weekly Report</h1><p>Please find attached...</p>",
  body_type: "html",
  just_draft: true
})`}
          />

          <ExampleBlock
            title="Move message to archive"
            code={`move_message({
  message_id: "AAMkADNhMj...AAA=",
  destination: "Archive/2024/March"
})
// Creates Archive/2024/March if it doesn't exist`}
          />

          <ExampleBlock
            title="Get message with full details"
            code={`get_message({
  message_id: "AAMkADNhMj...AAA=",
  additional_fields: [
    "from", "to", "cc", "date", "body",
    "is_read", "has_attachments", "attachments",
    "importance", "categories"
  ]
})`}
          />

          <ExampleBlock
            title="Download attachment"
            code={`get_attachment({
  attachment_id: "AAMkAD...ATT1"
})
// Returns: { id, file_name, content_type, size, content (base64) }`}
          />

          <ExampleBlock
            title="Access delegated mailbox"
            code={`search_messages({
  folder: "inbox",
  query: "from:ceo@company.com",
  mailbox: "shared-team@company.com"
})`}
          />
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold mb-4">🔍 AQS Query Examples</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            { q: 'from:john@company.com', desc: 'Messages from John' },
            { q: 'subject:"quarterly report"', desc: 'Subject contains phrase' },
            { q: 'hasAttachments:true', desc: 'With attachments' },
            { q: 'isRead:false', desc: 'Unread messages' },
            { q: 'received:2024-01-01..2024-12-31', desc: 'Date range' },
            { q: 'from:boss subject:urgent', desc: 'Combined conditions' },
            { q: 'category:important', desc: 'By category' },
            { q: 'size>1000000', desc: 'Larger than 1MB' },
          ].map(ex => (
            <div key={ex.q} className="bg-gray-900 rounded border border-gray-800 p-4">
              <code className="text-blue-400 text-sm block mb-1">{ex.q}</code>
              <span className="text-gray-400 text-xs">{ex.desc}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ─── Components ─────────────────────────────────────────────────────

function FeatureCard({ icon, title, desc }: { icon: string; title: string; desc: string }) {
  return (
    <div className="bg-gray-900 rounded-lg border border-gray-800 p-5 hover:border-gray-700 transition-colors">
      <div className="text-3xl mb-3">{icon}</div>
      <h3 className="font-semibold text-lg mb-1">{title}</h3>
      <p className="text-gray-400 text-sm">{desc}</p>
    </div>
  );
}

function Feature({ icon, title, desc }: { icon: string; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-3 bg-gray-900/50 rounded-lg border border-gray-800/50 p-4">
      <span className="text-xl">{icon}</span>
      <div>
        <h4 className="font-medium text-sm">{title}</h4>
        <p className="text-gray-400 text-xs mt-0.5">{desc}</p>
      </div>
    </div>
  );
}

function ToolTable({ tools }: { tools: Array<{ name: string; desc: string; params: string }> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-800 text-left">
            <th className="py-3 px-4 text-gray-400 font-medium">Tool</th>
            <th className="py-3 px-4 text-gray-400 font-medium">Description</th>
            <th className="py-3 px-4 text-gray-400 font-medium">Parameters</th>
          </tr>
        </thead>
        <tbody>
          {tools.map(tool => (
            <tr key={tool.name} className="border-b border-gray-800/50 hover:bg-gray-900/30">
              <td className="py-3 px-4"><code className="text-blue-400 font-medium">{tool.name}</code></td>
              <td className="py-3 px-4 text-gray-300">{tool.desc}</td>
              <td className="py-3 px-4"><code className="text-gray-500 text-xs">{tool.params}</code></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ExampleBlock({ title, code }: { title: string; code: string }) {
  return (
    <div className="bg-gray-900 rounded-lg border border-gray-800 overflow-hidden">
      <div className="px-4 py-2 border-b border-gray-800 bg-gray-900/80">
        <span className="text-sm font-medium text-gray-300">{title}</span>
      </div>
      <pre className="p-4 text-sm text-gray-300 overflow-x-auto">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default App;
