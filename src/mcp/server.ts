import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { SoapClient } from './ews/soap-client.js';
import { FolderResolver } from './ews/folder-resolver.js';
import { FolderTools } from './tools/folder.js';
import { MessageTools } from './tools/message.js';
import { AttachmentTools } from './tools/attachment.js';
import { Config } from './config.js';
import { VERSION } from './version.js';
import {
  MESSAGE_ADDITIONAL_FIELDS,
  FOLDER_ADDITIONAL_FIELDS,
} from './utils/types.js';
import type {
  DeleteType,
  BodyType,
  Importance,
  MessageAdditionalField,
  FolderAdditionalField,
  SortBy,
} from './utils/types.js';

export function createServer(config: Config): McpServer {
  console.error(`[Server] Creating MCP server...`);
  const server = new McpServer({
    name: 'exchange-ews-mcp',
    version: VERSION,
  });

  console.error(`[Server] Creating SoapClient with auth: ${config.ewsAuthType}`);
  const client = new SoapClient(config);
  const resolver = new FolderResolver(client);
  const folderTools = new FolderTools(client, resolver);
  const messageTools = new MessageTools(client, resolver);
  const attachmentTools = new AttachmentTools(client);
  console.error(`[Server] All tools initialized`);

  // ─── Folder Tools ───────────────────────────────────────────────────

  server.tool(
    'list_folders',
    'List child folders of a given folder path. Use well-known aliases (inbox, sent_items, drafts, etc.) or a path like "Parent/Child". Default parent is msgfolderroot.',
    {
      folder: z.string().optional().describe('Folder path (e.g. "inbox" or "Projects/2024"). Default: msgfolderroot'),
      additional_fields: z.array(z.enum(FOLDER_ADDITIONAL_FIELDS)).optional().describe('Additional folder properties. Default (when not specified): [path, child_count, total_count, unread_count]. Available: [path, child_count, total_count, unread_count, class, parent_id, rights]'),
      recursive: z.boolean().optional().describe('Recursively list all subfolders. Default: false'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await folderTools.listFolders(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'create_folder',
    'Create a folder at the specified path. Missing parent folders are created automatically. Example: "Projects/2024/Q1" creates all three levels.',
    {
      folder: z.string().describe('Full folder path to create (e.g. "Projects/2024/Q1")'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await folderTools.createFolder(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'rename_folder',
    'Rename a folder (change its display name). Only the last segment of the path is renamed.',
    {
      folder: z.string().describe('Current folder path'),
      new_name: z.string().describe('New display name for the folder'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await folderTools.renameFolder(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'delete_folder',
    'Delete a folder and optionally its contents.',
    {
      folder: z.string().describe('Folder path to delete'),
      delete_type: z.enum(['HardDelete', 'SoftDelete', 'MoveToDeletedItems']).optional().describe('How to delete. Default: MoveToDeletedItems'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await folderTools.deleteFolder(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'empty_folder',
    'Remove all items from a folder. Optionally also remove subfolders.',
    {
      folder: z.string().describe('Folder path to empty'),
      delete_sub_folders: z.boolean().optional().describe('Also delete subfolders. Default: false'),
      delete_type: z.enum(['HardDelete', 'SoftDelete', 'MoveToDeletedItems']).optional().describe('How to delete. Default: MoveToDeletedItems'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await folderTools.emptyFolder(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'move_folder',
    'Move a folder to a destination path. Destination path is created recursively if it does not exist.',
    {
      folder: z.string().describe('Source folder path'),
      destination: z.string().describe('Destination folder path (created if needed)'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await folderTools.moveFolder(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'copy_folder',
    'Copy a folder to a destination path. Destination path is created recursively if it does not exist.',
    {
      folder: z.string().describe('Source folder path'),
      destination: z.string().describe('Destination folder path (created if needed)'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await folderTools.copyFolder(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  // ─── Message Tools ──────────────────────────────────────────────────

  server.tool(
    'search_messages',
    'Search messages in a folder using AQS (Advanced Query Syntax). Examples: "from:john subject:report", "hasAttachments:true received:2024-01-01..2024-12-31". Returns next_offset for pagination if more results are available.',
    {
      folder: z.string().optional().describe('Folder path to search in. Default: inbox'),
      query: z.string().optional().describe('AQS query string (e.g. "from:john subject:report")'),
      additional_fields: z.array(z.enum(MESSAGE_ADDITIONAL_FIELDS)).optional().describe('Additional message fields. Default: [subject, from, date, is_read, has_attachments]. Use "path" to get folder path.'),
      full_addresses: z.boolean().optional().describe('Return full address objects instead of formatted strings. Default: false'),
      max_results: z.number().optional().describe('Maximum results to return. Default: 50'),
      offset: z.number().optional().describe('Offset for pagination. Use next_offset from previous response to get next page. Default: 0'),
      sort_by: z.object({
        field: z.enum(['date', 'subject', 'from', 'size']).describe('Field to sort by'),
        order: z.enum(['asc', 'desc']).describe('Sort order'),
      }).optional().describe('Sort options'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.searchMessages(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'get_message',
    'Get a single message by its ID with full details.',
    {
      message_id: z.string().describe('The unique message ID'),
      additional_fields: z.array(z.enum(MESSAGE_ADDITIONAL_FIELDS)).optional().describe('Additional message fields. Default: [subject, from, date, is_read, has_attachments]. Use "path" to get folder path.'),
      full_addresses: z.boolean().optional().describe('Return full address objects instead of formatted strings. Default: false'),
      body_type: z.enum(['text', 'html']).optional().describe('Body format to request. Default: text'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.getMessage(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'send_message',
    'Create and send an email message. By default saves as draft only (just_draft=true). Set just_draft=false to actually send.',
    {
      to: z.array(z.string()).describe('Recipient email addresses'),
      subject: z.string().describe('Message subject'),
      body: z.string().describe('Message body'),
      body_type: z.enum(['html', 'text']).optional().describe('Body format. Default: html'),
      cc: z.array(z.string()).optional().describe('CC recipients'),
      bcc: z.array(z.string()).optional().describe('BCC recipients'),
      importance: z.enum(['Low', 'Normal', 'High']).optional().describe('Message importance. Default: Normal'),
      just_draft: z.boolean().optional().describe('If true (default), save as draft only without sending. Set to false to send.'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.sendMessage(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'update_message',
    'Update an existing message (draft or sent). Only specified fields are updated.',
    {
      message_id: z.string().describe('The message ID to update'),
      subject: z.string().optional().describe('New subject'),
      body: z.string().optional().describe('New body'),
      body_type: z.enum(['html', 'text']).optional().describe('Body format'),
      to: z.array(z.string()).optional().describe('New To recipients'),
      cc: z.array(z.string()).optional().describe('New CC recipients'),
      bcc: z.array(z.string()).optional().describe('New BCC recipients'),
      is_read: z.boolean().optional().describe('Mark as read/unread'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.updateMessage(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'delete_message',
    'Delete a message.',
    {
      message_id: z.string().describe('The message ID to delete'),
      delete_type: z.enum(['HardDelete', 'SoftDelete', 'MoveToDeletedItems']).optional().describe('How to delete. Default: MoveToDeletedItems'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.deleteMessage(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'move_message',
    'Move a message to a destination folder. Destination path is created recursively if it does not exist.',
    {
      message_id: z.string().describe('The message ID to move'),
      destination: z.string().describe('Destination folder path (created if needed)'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.moveMessage(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'copy_message',
    'Copy a message to a destination folder. Destination path is created recursively if it does not exist.',
    {
      message_id: z.string().describe('The message ID to copy'),
      destination: z.string().describe('Destination folder path (created if needed)'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.copyMessage(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'mark_as_junk',
    'Mark one or more messages as junk (spam) or not junk.',
    {
      message_ids: z.array(z.string()).describe('Message IDs to mark'),
      is_junk: z.boolean().optional().describe('True to mark as junk, false to unmark. Default: true'),
      move_item: z.boolean().optional().describe('Move to Junk folder. Default: true'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.markAsJunk(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  // ─── Attachment Tools ───────────────────────────────────────────────

  server.tool(
    'get_attachment',
    'Download an attachment by its ID. Returns base64-encoded content.',
    {
      attachment_id: z.string().describe('The attachment ID'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await attachmentTools.getAttachment(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'create_attachment',
    'Add one or more file attachments to a message/item. Content must be base64-encoded.',
    {
      parent_item_id: z.string().describe('The message/item ID to attach files to'),
      attachments: z.array(z.object({
        file_name: z.string().describe('File name'),
        content: z.string().describe('Base64-encoded file content'),
        content_type: z.string().optional().describe('MIME type (e.g. application/pdf)'),
      })).describe('Attachments to add'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await attachmentTools.createAttachment(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  server.tool(
    'delete_attachment',
    'Delete one or more attachments by their IDs.',
    {
      attachment_ids: z.array(z.string()).describe('Attachment IDs to delete'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await attachmentTools.deleteAttachment(args);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (e: any) {
        return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
      }
    }
  );

  return server;
}
