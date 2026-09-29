import { SoapClient } from '../ews/soap-client.js';
import { FolderResolver } from '../ews/folder-resolver.js';
import {
  buildFindItem,
  buildGetItem,
  buildCreateAndSendMessage,
  buildUpdateItem,
  buildDeleteItem,
  buildMoveItem,
  buildCopyItem,
  buildMarkAsJunk,
} from '../ews/soap-builder.js';
import {
  parseSoapResponse,
  extractResponseMessage,
  parseMessages,
  parseGetItemResponse,
  parseCreatedItemIds,
  parseMovedItemId,
} from '../ews/soap-parser.js';
import { IMPORTANCE_MAP, SOAP_ACTIONS } from '../ews/types.js';
import {
  SEARCH_MESSAGE_DEFAULT_FIELDS,
  GET_MESSAGE_DEFAULT_FIELDS,
} from '../utils/types.js';
import type {
  MessageSummary,
  MessageAdditionalField,
  DeleteType,
  BodyType,
  Importance,
  SortBy,
} from '../utils/types.js';

export class MessageTools {
  constructor(
    private client: SoapClient,
    private resolver: FolderResolver
  ) {}

  async searchMessages(args: {
    folder?: string;
    query?: string;
    additional_fields?: MessageAdditionalField[];
    full_addresses?: boolean;
    max_results?: number;
    offset?: number;
    sort_by?: SortBy;
    mailbox?: string;
  }): Promise<{ messages: MessageSummary[]; total_count: number; returned_count: number }> {
    const folderPath = args.folder || 'inbox';
    const folderId = await this.resolver.resolve(folderPath, args.mailbox);
    const fields = args.additional_fields || SEARCH_MESSAGE_DEFAULT_FIELDS;
    const fullAddresses = args.full_addresses || false;
    
    // Ensure folder_id is requested to build path
    if (!fields.includes('folder_id')) {
      fields.push('folder_id');
    }
    
    const maxResults = args.max_results || 50;
    const offset = args.offset || 0;

    const soapBody = buildFindItem(
      folderId,
      fields,
      maxResults,
      offset,
      args.query,
      args.sort_by
    );
    const response = await this.client.send(soapBody, SOAP_ACTIONS.FindItem);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'FindItem');
    const { messages, totalCount } = parseMessages(msg, fields, fullAddresses);

    // Resolve folder paths for all messages
    for (const message of messages) {
      if (message.folder_id) {
        try {
          message.path = await this.resolver.getFolderPath(message.folder_id, args.mailbox);
        } catch (err) {
          console.error(`[MessageTools] Failed to resolve folder path for message ${message.id}:`, err);
        }
      }
    }

    return {
      messages,
      total_count: totalCount,
      returned_count: messages.length,
    };
  }

  async getMessage(args: {
    message_id: string;
    additional_fields?: MessageAdditionalField[];
    full_addresses?: boolean;
    body_type?: BodyType;
    mailbox?: string;
  }): Promise<MessageSummary> {
    const fields = args.additional_fields || GET_MESSAGE_DEFAULT_FIELDS;
    const fullAddresses = args.full_addresses || false;
    // Ensure folder_id is requested to build path
    if (!fields.includes('folder_id')) {
      fields.push('folder_id');
    }
    
    const bodyType = args.body_type || 'text';
    const soapBody = buildGetItem(args.message_id, fields, bodyType);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.GetItem);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'GetItem');
    const message = parseGetItemResponse(msg, fields, fullAddresses);
    
    // Resolve folder path if folder_id is present
    if (message.folder_id) {
      try {
        message.path = await this.resolver.getFolderPath(message.folder_id, args.mailbox);
      } catch (err) {
        console.error(`[MessageTools] Failed to resolve folder path:`, err);
      }
    }
    
    return message;
  }

  async sendMessage(args: {
    to: string[];
    subject: string;
    body: string;
    body_type?: BodyType;
    cc?: string[];
    bcc?: string[];
    importance?: Importance;
    just_draft?: boolean;
    mailbox?: string;
  }): Promise<{ message_id: string; sent: boolean }> {
    const bodyType = args.body_type || 'html';
    const justDraft = args.just_draft !== undefined ? args.just_draft : true;
    const importance = args.importance ? (IMPORTANCE_MAP[args.importance.toLowerCase()] as Importance) || args.importance : undefined;
    const sendIt = !justDraft;

    const soapBody = buildCreateAndSendMessage(
      args.to,
      args.subject,
      args.body,
      bodyType,
      args.cc,
      args.bcc,
      importance,
      sendIt
    );
    const response = await this.client.send(soapBody, SOAP_ACTIONS.CreateItem);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'CreateItem');
    const ids = parseCreatedItemIds(msg);

    return {
      message_id: ids[0] || '',
      sent: sendIt,
    };
  }

  async updateMessage(args: {
    message_id: string;
    subject?: string;
    body?: string;
    body_type?: BodyType;
    to?: string[];
    cc?: string[];
    bcc?: string[];
    is_read?: boolean;
    mailbox?: string;
  }): Promise<{ success: boolean }> {
    const soapBody = buildUpdateItem(args.message_id, {
      subject: args.subject,
      body: args.body,
      bodyType: args.body_type,
      to: args.to,
      cc: args.cc,
      bcc: args.bcc,
      isRead: args.is_read,
    });
    const response = await this.client.send(soapBody, SOAP_ACTIONS.UpdateItem);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'UpdateItem');

    return { success: true };
  }

  async deleteMessage(args: {
    message_id: string;
    delete_type?: DeleteType;
    mailbox?: string;
  }): Promise<{ success: boolean }> {
    const deleteType = args.delete_type || 'MoveToDeletedItems';
    const soapBody = buildDeleteItem(args.message_id, deleteType);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.DeleteItem);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'DeleteItem');

    return { success: true };
  }

  async moveMessage(args: {
    message_id: string;
    destination: string;
    mailbox?: string;
  }): Promise<{ success: boolean; new_message_id: string }> {
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const soapBody = buildMoveItem(args.message_id, destId);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.MoveItem);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'MoveItem');
    const newId = parseMovedItemId(msg);

    return { success: true, new_message_id: newId };
  }

  async copyMessage(args: {
    message_id: string;
    destination: string;
    mailbox?: string;
  }): Promise<{ success: boolean; new_message_id: string }> {
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const soapBody = buildCopyItem(args.message_id, destId);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.CopyItem);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'CopyItem');
    const newId = parseMovedItemId(msg);

    return { success: true, new_message_id: newId };
  }

  async markAsJunk(args: {
    message_ids: string[];
    is_junk?: boolean;
    move_item?: boolean;
    mailbox?: string;
  }): Promise<{ success: boolean }> {
    const isJunk = args.is_junk !== undefined ? args.is_junk : true;
    const moveItem = args.move_item !== undefined ? args.move_item : true;
    const soapBody = buildMarkAsJunk(args.message_ids, isJunk, moveItem);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.MarkAsJunk);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'MarkAsJunk');

    return { success: true };
  }
}
