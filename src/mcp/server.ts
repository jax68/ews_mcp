import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { SoapClient } from './ews/soap-client.js';
import { FolderResolver } from './ews/folder-resolver.js';
import { FolderTools } from './tools/folder.js';
import { MessageTools } from './tools/message.js';
import { AttachmentTools } from './tools/attachment.js';
import { CategoryTools } from './tools/category.js';
import { Config } from './config.js';
import { VERSION } from './version.js';
import { logger } from './logger.js';
import {
  MESSAGE_ADDITIONAL_FIELDS,
  FOLDER_ADDITIONAL_FIELDS,
  FOLDER_DEFAULT_FIELDS,
  SEARCH_MESSAGE_DEFAULT_FIELDS,
  GET_MESSAGE_DEFAULT_FIELDS,
} from './utils/types.js';
import type {
  DeleteType,
  BodyType,
  Importance,
  MessageAdditionalField,
  FolderAdditionalField,
  SortBy,
} from './utils/types.js';

// Helper functions for consistent response formatting
type ToolResponse = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

function successResponse(data: any): ToolResponse {
  return {
    content: [{ type: 'text', text: JSON.stringify({ ok: true, ...data }, null, 2) }]
  };
}

function errorResponse(error: any): ToolResponse {
  let message: string;
  
  if (error instanceof z.ZodError) {
    message = error.issues.map((issue: any) => {
      const path = issue.path.length > 0 ? issue.path.join('.') + ': ' : '';
      return `${path}${issue.message}`;
    }).join('; ');
  } else {
    message = error.message || String(error);
  }
  
  return {
    content: [{ type: 'text', text: JSON.stringify({ ok: false, error: message }, null, 2) }]
  };
}

export function createServer(config: Config): McpServer {
  logger.debug(`[Server] Creating MCP server...`);
  const server = new McpServer({
    name: 'exchange-ews-mcp',
    version: VERSION,
  });

  const client = new SoapClient(config);
  const resolver = new FolderResolver(client);
  const folderTools = new FolderTools(client, resolver);
  const messageTools = new MessageTools(client, resolver);
  const categoryTools = new CategoryTools(client);
  const attachmentTools = new AttachmentTools(client, categoryTools);
  logger.debug(`[Server] All tools initialized`);

  // ─── Folder Tools ───────────────────────────────────────────────────

  server.tool(
    'list_folders',
    'List child folders of a given folder path. Use well-known aliases (inbox, sent_items, drafts, etc.) or a path like "Parent/Child". Default parent is msgfolderroot.',
    {
      folder: z.string().optional().describe('Folder path (e.g. "inbox" or "Projects/2024"). Default: msgfolderroot'),
      additional_fields: z.array(z.enum(FOLDER_ADDITIONAL_FIELDS)).default(FOLDER_DEFAULT_FIELDS).describe('Additional folder properties. Available: [name, child_count, total_count, unread_count, class, parent_id, rights]'),
      recursive: z.boolean().default(false).describe('Recursively list all subfolders'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await folderTools.listFolders(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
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
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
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
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  server.tool(
    'delete_folder',
    'Delete a folder and optionally its contents.',
    {
      folder: z.string().describe('Folder path to delete'),
      delete_type: z.enum(['HardDelete', 'SoftDelete', 'MoveToDeletedItems']).default('MoveToDeletedItems').describe('How to delete'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await folderTools.deleteFolder(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  server.tool(
    'empty_folder',
    'Remove all items from a folder. Optionally also remove subfolders.',
    {
      folder: z.string().describe('Folder path to empty'),
      delete_sub_folders: z.boolean().default(false).describe('Also delete subfolders'),
      delete_type: z.enum(['HardDelete', 'SoftDelete', 'MoveToDeletedItems']).default('MoveToDeletedItems').describe('How to delete'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await folderTools.emptyFolder(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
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
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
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
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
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
      additional_fields: z.array(z.enum(MESSAGE_ADDITIONAL_FIELDS)).default(SEARCH_MESSAGE_DEFAULT_FIELDS).describe('Additional message fields. Use "path" to get folder path.'),
      full_addresses: z.boolean().default(false).describe('Return full address objects instead of formatted strings'),
      body_type: z.enum(['text', 'html']).default('text').describe('Body format to request'),
      limit: z.number().default(50).describe('Maximum results to return'),
      offset: z.number().default(0).describe('Offset for pagination. Use next_offset from previous response to get next page'),
      sort_by: z.object({
        field: z.enum(['date', 'subject', 'from', 'size']).describe('Field to sort by'),
        order: z.enum(['asc', 'desc']).describe('Sort order'),
      }).optional().describe('Sort options'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.searchMessages(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  server.tool(
    'get_messages',
    'Get one or more messages by their IDs with full details.',
    {
      ids: z.array(z.string()).describe('Message IDs'),
      additional_fields: z.array(z.enum(MESSAGE_ADDITIONAL_FIELDS)).default(GET_MESSAGE_DEFAULT_FIELDS).describe('Additional message fields. Use "path" to get folder path.'),
      full_addresses: z.boolean().default(false).describe('Return full address objects instead of formatted strings'),
      body_type: z.enum(['text', 'html']).default('text').describe('Body format to request'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.getMessages(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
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
      body_type: z.enum(['html', 'text']).default('html').describe('Body format'),
      cc: z.array(z.string()).optional().describe('CC recipients'),
      bcc: z.array(z.string()).optional().describe('BCC recipients'),
      importance: z.enum(['Low', 'Normal', 'High']).default('Normal').describe('Message importance'),
      just_draft: z.boolean().default(true).describe('If true, save as draft only without sending. Set to false to send.'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.sendMessage(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  server.tool(
    'update_messages',
    'Update one or more existing messages (draft or sent). Only specified fields are updated.',
    {
      ids: z.array(z.string()).describe('Message IDs to update'),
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
        const result = await messageTools.updateMessages(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  server.tool(
    'delete_messages',
    'Delete one or more messages.',
    {
      ids: z.array(z.string()).describe('Message IDs to delete'),
      delete_type: z.enum(['HardDelete', 'SoftDelete', 'MoveToDeletedItems']).default('MoveToDeletedItems').describe('How to delete'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.deleteMessages(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  server.tool(
    'move_messages',
    'Move one or more messages to a destination folder. Destination path is created recursively if it does not exist.',
    {
      ids: z.array(z.string()).describe('Message IDs to move'),
      destination: z.string().describe('Destination folder path (created if needed)'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.moveMessages(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  server.tool(
    'copy_messages',
    'Copy one or more messages to a destination folder. Destination path is created recursively if it does not exist.',
    {
      ids: z.array(z.string()).describe('Message IDs to copy'),
      destination: z.string().describe('Destination folder path (created if needed)'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.copyMessages(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  server.tool(
    'mark_as_junk',
    'Mark one or more messages as junk (spam) or not junk.',
    {
      message_ids: z.array(z.string()).describe('Message IDs to mark'),
      is_junk: z.boolean().default(true).describe('True to mark as junk, false to unmark'),
      move_item: z.boolean().default(true).describe('Move to Junk folder'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.markAsJunk(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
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
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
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
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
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
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  // ─── Category Tools ───────────────────────────────────────────────

  server.tool(
    'manage_categories',
    'Manage master category list: list, add, remove, rename, or change color of categories.',
    {
      action: z.enum(['list', 'add', 'remove', 'rename', 'change_color']).describe('Action to perform'),
      category_name: z.string().optional().describe('Category name (required for add, remove, rename, change_color)'),
      new_name: z.string().optional().describe('New name for category (required for rename)'),
      color: z.enum(['None', 'Red', 'Orange', 'Brown', 'Yellow', 'Green', 'Teal', 'Olive', 'Blue', 'Purple', 'Cranberry', 'Steel', 'DarkSteel', 'Gray', 'DarkGray', 'Black', 'DarkRed', 'DarkOrange', 'DarkBrown', 'DarkYellow', 'DarkGreen', 'DarkTeal', 'DarkOlive', 'DarkBlue', 'DarkPurple', 'DarkCranberry']).optional().describe('Category color (required for add, change_color)'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        if (args.action === 'list') {
          const result = await categoryTools.listCategories(args.mailbox);
          return successResponse(result);
        } else {
          const result = await categoryTools.manageCategories(args as any);
          return successResponse(result);
        }
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  server.tool(
    'set_messages_categories',
    'Set categories for one or more messages. Can add, remove, or replace categories. Optionally auto-create missing categories in master list.',
    {
      ids: z.array(z.string()).describe('Message IDs'),
      categories: z.array(z.string()).describe('Category names'),
      mode: z.enum(['replace', 'add', 'remove']).default('replace').describe('How to apply categories: replace (set exactly these), add (add to existing), remove (remove from existing)'),
      auto_create: z.boolean().default(false).describe('Auto-create missing categories in master list'),
      mailbox: z.string().optional().describe('Target mailbox email address'),
    },
    async (args) => {
      try {
        const result = await messageTools.setMessagesCategories(args);
        return successResponse(result);
      } catch (e: any) {
        return errorResponse(e);
      }
    }
  );

  return server;
}
