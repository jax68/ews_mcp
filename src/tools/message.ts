import { SoapClient } from '../ews/soap-client.js';
import { FolderResolver } from '../ews/folder-resolver.js';
import { buildFindItem, buildGetItems, buildBatchGetItem, buildCreateAndSendMessage, buildBatchUpdateItem, buildDeleteItem, buildMoveItem, buildCopyItem, buildMarkAsJunk } from '../ews/soap-builder.js';
import { parseSoapResponse, extractResponseMessage, parseGetItemsResponse, parseCreatedItemIds, parseBatchGetItemResponse, parseBatchUpdateResponse, parseBatchOperationResponse } from '../ews/soap-parser.js';
import { getEnvelope, getBody, getBodyElement, getChild } from '../ews/xml-envelope.js';
import { IMPORTANCE_MAP, SOAP_ACTIONS } from '../ews/types.js';
import { SEARCH_MESSAGE_DEFAULT_FIELDS, GET_MESSAGE_DEFAULT_FIELDS } from '../types.js';
import type { MessageSummary, MessageAdditionalField, DeleteType, BodyType, Importance, SortBy } from '../types.js';
import { logger } from '../logger.js';

// Unified response format for batch message tools
export interface BatchError {
  id: string;
  error: string;
}

// Field order mirrors the JSON key order of tool responses:
// status first, then counters (failed_count right after the other counters),
// then lists (messages/ids), and errors last.
export interface BatchMessagesResult {
  ok: boolean;
  total_count: number;
  returned_count?: number;
  deleted_count?: number;
  copied_count?: number;
  moved_count?: number;
  updated_count?: number;
  failed_count?: number;
  messages?: MessageSummary[];
  deleted_ids?: string[];
  copied_ids?: Array<{ old: string; new: string }>;
  moved_ids?: Array<{ old: string; new: string }>;
  updated_ids?: string[];
  // Per-item failures; omitted entirely when there are no errors.
  errors?: BatchError[];
}

// Build the shared batch result fields: `errors` and `failed_count` are included
// only when at least one item failed.
function batchResultFields(errors: BatchError[]): { failed_count?: number; errors?: BatchError[] } {
  return errors.length > 0 ? { failed_count: errors.length, errors } : {};
}

// Normalize key order for batch responses so the JSON follows the convention:
// status (ok) first, then all counters (failed_count right after the other
// counters), then lists (messages/ids), and errors last. Unknown keys keep
// their relative order at the end.
function orderedBatchResult(result: BatchMessagesResult): BatchMessagesResult {
  const keyOrder = [
    'ok',
    'total_count', 'returned_count', 'deleted_count', 'copied_count', 'moved_count', 'updated_count', 'failed_count',
    'messages', 'deleted_ids', 'copied_ids', 'moved_ids', 'updated_ids',
    'errors',
  ];
  const out: Record<string, unknown> = {};
  for (const key of keyOrder) {
    if (key in result) out[key] = (result as Record<string, unknown>)[key];
  }
  for (const key of Object.keys(result)) {
    if (!(key in out)) out[key] = (result as Record<string, unknown>)[key];
  }
  return out as BatchMessagesResult;
}

export class MessageTools {
  constructor(private client: SoapClient, private resolver: FolderResolver) {}

  async searchMessages(args: { folder?: string; query?: string; additional_fields?: MessageAdditionalField[]; full_addresses?: boolean; body_type?: BodyType; limit?: number; offset?: number; sort_by?: SortBy; mailbox?: string }): Promise<{ total_count: number; returned_count: number; next_offset: number | null; messages: MessageSummary[] }> {
    const folderPath = args.folder || 'inbox';
    const folderId = await this.resolver.resolve(folderPath, args.mailbox);
    const requestedFields = args.additional_fields || SEARCH_MESSAGE_DEFAULT_FIELDS;
    const fullAddresses = args.full_addresses || false;
    const fieldsToRequest = [...requestedFields];
    if (requestedFields.includes('path') && !fieldsToRequest.includes('folder_id')) fieldsToRequest.push('folder_id');
    const limit = args.limit || 50;
    const offset = args.offset || 0;

    const findSoapBody = buildFindItem(folderId, fieldsToRequest, limit, offset, args.query, args.sort_by);
    const findResponse = await this.client.send(findSoapBody, SOAP_ACTIONS.FindItem);
    const findParsed = parseSoapResponse(findResponse);
    const findMsg = extractResponseMessage(findParsed, 'FindItem');
    
    const rootFolder = findMsg['m:RootFolder'];
    if (!rootFolder) return { messages: [], total_count: 0, returned_count: 0, next_offset: null };
    
    const totalCount = parseInt(rootFolder['@_TotalItemsInView'] || '0', 10);
    const includesLastItemInRange = rootFolder['@_IncludesLastItemInRange'] === 'true';
    const indexedPagingOffset = parseInt(rootFolder['@_IndexedPagingOffset'] || '0', 10);
    const nextOffset = includesLastItemInRange ? null : indexedPagingOffset;
    
    const items = rootFolder['t:Items']?.['t:Message'];
    if (!items) return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    
    const itemArray = Array.isArray(items) ? items : [items];
    const messageIds = itemArray.map((item: any) => item['t:ItemId']?.['@_Id']).filter(Boolean);
    if (messageIds.length === 0) return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };

    if (requestedFields.length === 0) {
      const messages = messageIds.map(id => ({ id, subject: '' }));
      return { total_count: totalCount, returned_count: messages.length, next_offset: nextOffset, messages };
    }

    const bodyType = args.body_type || 'text';
    const getSoapBody = buildGetItems(messageIds, fieldsToRequest, bodyType);
    const getResponse = await this.client.send(getSoapBody, SOAP_ACTIONS.GetItem);
    const getParsed = parseSoapResponse(getResponse);
    
    const envelope = getEnvelope(getParsed);
    if (!envelope) return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    const body = getBody(envelope);
    if (!body) return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    const getItemResponse = getBodyElement(body, 'GetItemResponse');
    if (!getItemResponse) return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    const responseMessages = getChild(getItemResponse, 'ResponseMessages');
    if (!responseMessages) return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    
    const messages: MessageSummary[] = [];
    const getItemResponseMessages = getChild(responseMessages, 'GetItemResponseMessage');
    const responseMsgArray = Array.isArray(getItemResponseMessages) ? getItemResponseMessages : [getItemResponseMessages];
    for (const respMsg of responseMsgArray) {
      if (respMsg['@_ResponseClass'] === 'Success') {
        const parsedMessages = parseGetItemsResponse(respMsg, fieldsToRequest, fullAddresses);
        messages.push(...parsedMessages);
      }
    }

    if (requestedFields.includes('path')) {
      for (const message of messages) {
        if (message.folder_id) {
          try { message.path = await this.resolver.getFolderPath(message.folder_id, args.mailbox); }
          catch (err) { logger.error(`[MessageTools] Failed to resolve folder path for message ${message.id}:`, err); }
        }
      }
    }

    for (const message of messages) {
      if (!requestedFields.includes('folder_id')) delete message.folder_id;
      if (!requestedFields.includes('path')) delete message.path;
    }

    return { total_count: totalCount, returned_count: messages.length, next_offset: nextOffset, messages };
  }

  async getMessages(args: { ids: string[]; additional_fields?: MessageAdditionalField[]; full_addresses?: boolean; body_type?: BodyType; mailbox?: string }): Promise<BatchMessagesResult> {
    const requestedFields = args.additional_fields || GET_MESSAGE_DEFAULT_FIELDS;
    const fullAddresses = args.full_addresses || false;
    const fieldsToRequest = [...requestedFields];
    if (requestedFields.includes('path') && !fieldsToRequest.includes('folder_id')) fieldsToRequest.push('folder_id');
    const bodyType = args.body_type || 'text';
    const soapBody = buildGetItems(args.ids, fieldsToRequest, bodyType);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.GetItem);
    const parsed = parseSoapResponse(response);

    const messages: MessageSummary[] = [];
    const errors: BatchError[] = [];

    const envelope = getEnvelope(parsed);
    const body = getBody(envelope);
    const getItemResponse = getBodyElement(body, 'GetItemResponse');
    const responseMessages = getChild(getItemResponse, 'ResponseMessages');
    const getItemResponseMessages = getChild(responseMessages, 'GetItemResponseMessage');

    if (!getItemResponseMessages) {
      // Malformed or unexpected response — report every requested id as failed
      for (const id of args.ids) errors.push({ id, error: 'Invalid GetItem response' });
      return { ok: false, total_count: args.ids.length, returned_count: 0, messages, ...batchResultFields(errors) };
    }

    const responseMsgArray = Array.isArray(getItemResponseMessages) ? getItemResponseMessages : [getItemResponseMessages];
    responseMsgArray.forEach((respMsg: any, index: number) => {
      if (respMsg['@_ResponseClass'] === 'Success') {
        const parsedMessages = parseGetItemsResponse(respMsg, fieldsToRequest, fullAddresses);
        messages.push(...parsedMessages);
      } else {
        const errorCode = getChild(respMsg, 'ResponseCode') || 'Unknown error';
        const errorMessage = getChild(respMsg, 'MessageText') || '';
        const id = args.ids[index] || '';
        errors.push({ id, error: errorMessage ? `${errorCode}: ${errorMessage}` : errorCode });
      }
    });

    if (requestedFields.includes('path')) {
      for (const message of messages) {
        if (message.folder_id) {
          try { message.path = await this.resolver.getFolderPath(message.folder_id, args.mailbox); }
          catch (err) { logger.error(`[MessageTools] Failed to resolve folder path for message ${message.id}:`, err); }
        }
      }
    }

    for (const message of messages) {
      if (!requestedFields.includes('folder_id')) delete message.folder_id;
      if (!requestedFields.includes('path')) delete message.path;
    }

    return { ok: errors.length === 0, total_count: args.ids.length, returned_count: messages.length, messages, ...batchResultFields(errors) };
  }

  async sendMessage(args: { to: string[]; subject?: string; body?: string; body_type?: BodyType; cc?: string[]; bcc?: string[]; importance?: Importance; just_draft?: boolean; mailbox?: string }): Promise<{ message_id: string; sent: boolean }> {
    const bodyType = args.body_type || 'html';
    const justDraft = args.just_draft !== undefined ? args.just_draft : true;
    const importance = args.importance ? (IMPORTANCE_MAP[args.importance.toLowerCase()] as Importance) || args.importance : undefined;
    const sendIt = !justDraft;

    const soapBody = buildCreateAndSendMessage(args.to, args.subject || '', args.body || '', bodyType, args.cc, args.bcc, importance, sendIt);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.CreateItem);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'CreateItem');
    const ids = parseCreatedItemIds(msg);

    return { message_id: ids[0] || '', sent: sendIt };
  }

  async updateMessages(args: { ids: string[]; subject?: string; body?: string; body_type?: BodyType; to?: string[]; cc?: string[]; bcc?: string[]; is_read?: boolean; categories?: string[]; categories_action?: 'replace' | 'append' | 'remove'; mailbox?: string }): Promise<BatchMessagesResult> {
    const needCategories = args.categories && (args.categories_action === 'remove' || args.categories_action === 'append');
    const additionalFields = needCategories ? ['categories'] : [];
    
    const getItemSoapBody = buildBatchGetItem(args.ids, additionalFields);
    const getItemResponse = await this.client.send(getItemSoapBody, SOAP_ACTIONS.GetItem);
    const getItemParsed = parseSoapResponse(getItemResponse);
    // EWS returns one ResponseMessage per requested item (in request order), so
    // failed items are correlated with their original IDs by position.
    const { succeeded: itemsWithKeys, errors: getErrors } = parseBatchGetItemResponse(getItemParsed, args.ids);
    const errors: BatchError[] = [...getErrors];
    
    if (itemsWithKeys.length === 0) {
      return { ok: false, total_count: args.ids.length, updated_count: 0, updated_ids: [], ...batchResultFields(errors) };
    }

    let finalCategories: string[] | undefined;
    let categoriesAction: 'replace' | 'append' | undefined;

    if (args.categories) {
      const action = args.categories_action || 'replace';
      if (action === 'remove' || action === 'append') {
        finalCategories = undefined;
        categoriesAction = undefined;
      } else {
        finalCategories = args.categories;
        categoriesAction = action;
      }
    }

    const updatedIds: string[] = [];

    if (args.categories && (args.categories_action === 'remove' || args.categories_action === 'append')) {
      for (const item of itemsWithKeys) {
        try {
          const currentCategories = item.categories || [];
          let finalCategoriesForItem: string[];

          if (args.categories_action === 'remove') {
            const categoriesToRemove = new Set(args.categories!.map(c => c.toLowerCase()));
            finalCategoriesForItem = currentCategories.filter(c => !categoriesToRemove.has(c.toLowerCase()));
          } else if (args.categories_action === 'append') {
            const existingLower = new Set(currentCategories.map(c => c.toLowerCase()));
            const newCategories = args.categories!.filter(c => !existingLower.has(c.toLowerCase()));
            finalCategoriesForItem = [...currentCategories, ...newCategories];
          } else {
            finalCategoriesForItem = currentCategories;
          }

          const soapBody = buildBatchUpdateItem([{ id: item.id, changeKey: item.changeKey }], { subject: args.subject, body: args.body, bodyType: args.body_type, to: args.to, cc: args.cc, bcc: args.bcc, isRead: args.is_read, categories: finalCategoriesForItem, categoriesAction: 'replace' });
          const response = await this.client.send(soapBody, SOAP_ACTIONS.UpdateItem);
          const parsed = parseSoapResponse(response);
          const updateResults = parseBatchUpdateResponse(parsed, [item.id]);

          if (updateResults[0]?.success) updatedIds.push(item.id);
          else errors.push({ id: item.id, error: updateResults[0]?.error || 'Unknown error' });
        } catch (error: any) {
          errors.push({ id: item.id, error: error.message });
        }
      }
    } else {
      const soapBody = buildBatchUpdateItem(itemsWithKeys, { subject: args.subject, body: args.body, bodyType: args.body_type, to: args.to, cc: args.cc, bcc: args.bcc, isRead: args.is_read, categories: finalCategories, categoriesAction: categoriesAction });
      const response = await this.client.send(soapBody, SOAP_ACTIONS.UpdateItem);
      const parsed = parseSoapResponse(response);
      const updateResults = parseBatchUpdateResponse(parsed, itemsWithKeys.map(i => i.id));

      for (const result of updateResults) {
        if (result.success) updatedIds.push(result.itemId);
        else errors.push({ id: result.itemId, error: result.error || 'Unknown error' });
      }
    }

    return { ok: errors.length === 0, total_count: args.ids.length, updated_count: updatedIds.length, updated_ids: updatedIds, ...batchResultFields(errors) };
  }

  async deleteMessages(args: { ids: string[]; delete_type?: DeleteType; mailbox?: string }): Promise<BatchMessagesResult> {
    const deleteType = args.delete_type || 'MoveToDeletedItems';
    const soapBody = buildDeleteItem(args.ids, deleteType);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.DeleteItem);
    const parsed = parseSoapResponse(response);
    const { succeeded, errors } = parseBatchOperationResponse(parsed, 'Delete', args.ids);
    const deletedIds = succeeded.map(s => s.itemId);

    return { ok: errors.length === 0, total_count: args.ids.length, deleted_count: deletedIds.length, deleted_ids: deletedIds, ...batchResultFields(errors) };
  }

  async moveMessages(args: { ids: string[]; destination: string; mailbox?: string }): Promise<BatchMessagesResult> {
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const soapBody = buildMoveItem(args.ids, destId);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.MoveItem);
    const parsed = parseSoapResponse(response);
    const { succeeded, errors } = parseBatchOperationResponse(parsed, 'Move', args.ids);
    const movedIds = succeeded.map(s => ({ old: s.itemId, new: s.newItemId || s.itemId }));

    return { ok: errors.length === 0, total_count: args.ids.length, moved_count: movedIds.length, moved_ids: movedIds, ...batchResultFields(errors) };
  }

  async copyMessages(args: { ids: string[]; destination: string; mailbox?: string }): Promise<BatchMessagesResult> {
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const soapBody = buildCopyItem(args.ids, destId);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.CopyItem);
    const parsed = parseSoapResponse(response);
    const { succeeded, errors } = parseBatchOperationResponse(parsed, 'Copy', args.ids);
    const copiedIds = succeeded.map(s => ({ old: s.itemId, new: s.newItemId || s.itemId }));

    return { ok: errors.length === 0, total_count: args.ids.length, copied_count: copiedIds.length, copied_ids: copiedIds, ...batchResultFields(errors) };
  }

  async markAsJunk(args: { message_ids: string[]; is_junk?: boolean; move_item?: boolean; mailbox?: string }): Promise<{}> {
    const isJunk = args.is_junk !== undefined ? args.is_junk : true;
    const moveItem = args.move_item !== undefined ? args.move_item : true;
    const soapBody = buildMarkAsJunk(args.message_ids, isJunk, moveItem);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.MarkAsJunk);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'MarkAsJunk');
    return {};
  }
}