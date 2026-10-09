import { SoapClient } from '../ews/soap-client.js';
import { FolderResolver } from '../ews/folder-resolver.js';
import { buildFindItem, buildGetItems, buildBatchGetItem, buildCreateAndSendMessage, buildBatchUpdateItem, buildDeleteItem, buildMoveItem, buildCopyItem, buildMarkAsJunk } from '../ews/soap-builder.js';
import { parseSoapResponse, extractResponseMessage, parseGetItemsResponse, parseCreatedItemIds, parseMovedItemId, parseBatchGetItemResponse, parseBatchUpdateResponse } from '../ews/soap-parser.js';
import { IMPORTANCE_MAP, SOAP_ACTIONS } from '../ews/types.js';
import { SEARCH_MESSAGE_DEFAULT_FIELDS, GET_MESSAGE_DEFAULT_FIELDS } from '../types.js';
import type { MessageSummary, MessageAdditionalField, DeleteType, BodyType, Importance, SortBy } from '../types.js';
import { logger } from '../logger.js';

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
    
    const envelope = getParsed['s:Envelope'];
    if (!envelope) return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    const body = envelope['s:Body'];
    if (!body) return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    const getItemResponse = body['m:GetItemResponse'];
    if (!getItemResponse) return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    const responseMessages = getItemResponse['m:ResponseMessages'];
    if (!responseMessages) return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    
    const messages: MessageSummary[] = [];
    const getItemResponseMessages = responseMessages['m:GetItemResponseMessage'];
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

  async getMessages(args: { ids: string[]; additional_fields?: MessageAdditionalField[]; full_addresses?: boolean; body_type?: BodyType; mailbox?: string }): Promise<{
    ok: boolean;
    total_count: number;
    returned_count: number;
    failed_count: number;
    messages: MessageSummary[];
    errors: Array<{ id: string; error: string }>;
  }> {
    const requestedFields = args.additional_fields || GET_MESSAGE_DEFAULT_FIELDS;
    const fullAddresses = args.full_addresses || false;
    const fieldsToRequest = [...requestedFields];
    if (requestedFields.includes('path') && !fieldsToRequest.includes('folder_id')) fieldsToRequest.push('folder_id');
    const bodyType = args.body_type || 'text';
    const soapBody = buildGetItems(args.ids, fieldsToRequest, bodyType);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.GetItem);
    const parsed = parseSoapResponse(response);
    
    const envelope = parsed['s:Envelope'];
    if (!envelope) {
      return {
        ok: false,
        total_count: args.ids.length,
        returned_count: 0,
        failed_count: args.ids.length,
        messages: [],
        errors: args.ids.map(id => ({ id, error: 'No SOAP envelope' })),
      };
    }
    const body = envelope['s:Body'];
    if (!body) {
      return {
        ok: false,
        total_count: args.ids.length,
        returned_count: 0,
        failed_count: args.ids.length,
        messages: [],
        errors: args.ids.map(id => ({ id, error: 'No SOAP body' })),
      };
    }
    const getItemResponse = body['m:GetItemResponse'];
    if (!getItemResponse) {
      return {
        ok: false,
        total_count: args.ids.length,
        returned_count: 0,
        failed_count: args.ids.length,
        messages: [],
        errors: args.ids.map(id => ({ id, error: 'No GetItemResponse' })),
      };
    }
    const responseMessages = getItemResponse['m:ResponseMessages'];
    if (!responseMessages) {
      return {
        ok: false,
        total_count: args.ids.length,
        returned_count: 0,
        failed_count: args.ids.length,
        messages: [],
        errors: args.ids.map(id => ({ id, error: 'No response messages' })),
      };
    }
    
    const messages: MessageSummary[] = [];
    const errors: Array<{ id: string; error: string }> = [];
    const getItemResponseMessages = responseMessages['m:GetItemResponseMessage'];
    const responseMsgArray = Array.isArray(getItemResponseMessages) ? getItemResponseMessages : [getItemResponseMessages];
    
    for (let i = 0; i < responseMsgArray.length; i++) {
      const respMsg = responseMsgArray[i];
      const id = args.ids[i] || 'unknown';
      
      if (respMsg['@_ResponseClass'] === 'Success') {
        const parsedMessages = parseGetItemsResponse(respMsg, fieldsToRequest, fullAddresses);
        messages.push(...parsedMessages);
      } else {
        const errorCode = respMsg['m:ResponseCode'] || 'Unknown error';
        const errorMessage = respMsg['m:MessageText'] || '';
        errors.push({ id, error: `${errorCode}: ${errorMessage}` });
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

    return {
      ok: errors.length === 0,
      total_count: args.ids.length,
      returned_count: messages.length,
      failed_count: errors.length,
      messages,
      errors,
    };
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

  async updateMessages(args: { ids: string[]; subject?: string; body?: string; body_type?: BodyType; to?: string[]; cc?: string[]; bcc?: string[]; is_read?: boolean; categories?: string[]; categories_action?: 'replace' | 'append' | 'remove'; mailbox?: string }): Promise<{
    ok: boolean;
    total_count: number;
    updated_count: number;
    failed_count: number;
    updated_ids: string[];
    errors: Array<{ id: string; error: string }>;
  }> {
    const needCategories = args.categories && (args.categories_action === 'remove' || args.categories_action === 'append');
    const additionalFields = needCategories ? ['categories'] : [];
    
    const getItemSoapBody = buildBatchGetItem(args.ids, additionalFields);
    const getItemResponse = await this.client.send(getItemSoapBody, SOAP_ACTIONS.GetItem);
    const getItemParsed = parseSoapResponse(getItemResponse);
    const itemsWithKeys = parseBatchGetItemResponse(getItemParsed);
    
    const validIds = new Set(itemsWithKeys.map(item => item.id));
    const invalidIds = args.ids.filter(id => !validIds.has(id));
    
    if (itemsWithKeys.length === 0) {
      const errors = invalidIds.map(id => ({ id, error: 'Invalid ID or access denied' }));
      return { ok: false, total_count: args.ids.length, updated_count: 0, failed_count: invalidIds.length, updated_ids: [], errors };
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

    if (args.categories && (args.categories_action === 'remove' || args.categories_action === 'append')) {
      const results: Array<{ id: string; ok: boolean; error?: string }> = [];
      let updatedCount = 0;
      let failedCount = 0;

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

          if (updateResults[0]?.success) { results.push({ id: item.id, ok: true }); updatedCount++; }
          else { results.push({ id: item.id, ok: false, error: updateResults[0]?.error }); failedCount++; }
        } catch (error: any) {
          results.push({ id: item.id, ok: false, error: error.message });
          failedCount++;
        }
      }

      for (const invalidId of invalidIds) {
        results.push({ id: invalidId, ok: false, error: 'Invalid ID or access denied' });
        failedCount++;
      }

      return { ok: failedCount === 0, updated_count: updatedCount, failed_count: failedCount, results };
    } else {
      const soapBody = buildBatchUpdateItem(itemsWithKeys, { subject: args.subject, body: args.body, bodyType: args.body_type, to: args.to, cc: args.cc, bcc: args.bcc, isRead: args.is_read, categories: finalCategories, categoriesAction: categoriesAction });
      const response = await this.client.send(soapBody, SOAP_ACTIONS.UpdateItem);
      const parsed = parseSoapResponse(response);
      const updateResults = parseBatchUpdateResponse(parsed, itemsWithKeys.map(i => i.id));

      const results: Array<{ id: string; ok: boolean; error?: string }> = [];
      let updatedCount = 0;
      let failedCount = 0;

      for (const result of updateResults) {
        results.push({ id: result.itemId, ok: result.success, error: result.error });
        if (result.success) updatedCount++;
        else failedCount++;
      }

      for (const invalidId of invalidIds) {
        results.push({ id: invalidId, ok: false, error: 'Invalid ID or access denied' });
        failedCount++;
      }

      return { ok: failedCount === 0, updated_count: updatedCount, failed_count: failedCount, results };
    }
  }

  async deleteMessages(args: { ids: string[]; delete_type?: DeleteType; mailbox?: string }): Promise<{
    ok: boolean;
    total_count: number;
    deleted_count: number;
    failed_count: number;
    deleted_ids: string[];
    errors: Array<{ id: string; error: string }>;
  }> {
    const deleteType = args.delete_type || 'MoveToDeletedItems';
    const deletedIds: string[] = [];
    const errors: Array<{ id: string; error: string }> = [];

    for (const messageId of args.ids) {
      try {
        const soapBody = buildDeleteItem(messageId, deleteType);
        const response = await this.client.send(soapBody, SOAP_ACTIONS.DeleteItem);
        const parsed = parseSoapResponse(response);
        const msg = extractResponseMessage(parsed, 'DeleteItem');
        
        if (msg['@_ResponseClass'] === 'Success') {
          deletedIds.push(messageId);
        } else {
          const errorCode = msg['m:ResponseCode'] || 'Unknown error';
          const errorMessage = msg['m:MessageText'] || '';
          errors.push({ id: messageId, error: `${errorCode}: ${errorMessage}` });
        }
      } catch (error: any) {
        errors.push({ id: messageId, error: error.message });
      }
    }

    return {
      ok: errors.length === 0,
      total_count: args.ids.length,
      deleted_count: deletedIds.length,
      failed_count: errors.length,
      deleted_ids: deletedIds,
      errors,
    };
  }

  async moveMessages(args: { ids: string[]; destination: string; mailbox?: string }): Promise<{
    ok: boolean;
    total_count: number;
    moved_count: number;
    failed_count: number;
    moved_ids: Array<{ old: string; new: string }>;
    errors: Array<{ id: string; error: string }>;
  }> {
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const movedIds: Array<{ old: string; new: string }> = [];
    const errors: Array<{ id: string; error: string }> = [];

    for (const oldId of args.ids) {
      try {
        const soapBody = buildMoveItem(oldId, destId);
        const response = await this.client.send(soapBody, SOAP_ACTIONS.MoveItem);
        const parsed = parseSoapResponse(response);
        const msg = extractResponseMessage(parsed, 'MoveItem');
        
        if (msg['@_ResponseClass'] === 'Success') {
          const newId = parseMovedItemId(msg);
          if (newId && newId !== oldId) {
            movedIds.push({ old: oldId, new: newId });
          } else {
            errors.push({ id: oldId, error: 'No new ID returned' });
          }
        } else {
          const errorCode = msg['m:ResponseCode'] || 'Unknown error';
          const errorMessage = msg['m:MessageText'] || '';
          errors.push({ id: oldId, error: `${errorCode}: ${errorMessage}` });
        }
      } catch (error: any) {
        errors.push({ id: oldId, error: error.message });
      }
    }

    return {
      ok: errors.length === 0,
      total_count: args.ids.length,
      moved_count: movedIds.length,
      failed_count: errors.length,
      moved_ids: movedIds,
      errors,
    };
  }

  async copyMessages(args: { ids: string[]; destination: string; mailbox?: string }): Promise<{
    ok: boolean;
    total_count: number;
    copied_count: number;
    failed_count: number;
    copied_ids: Array<{ old: string; new: string }>;
    errors: Array<{ id: string; error: string }>;
  }> {
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const copiedIds: Array<{ old: string; new: string }> = [];
    const errors: Array<{ id: string; error: string }> = [];

    for (const oldId of args.ids) {
      try {
        const soapBody = buildCopyItem(oldId, destId);
        const response = await this.client.send(soapBody, SOAP_ACTIONS.CopyItem);
        const parsed = parseSoapResponse(response);
        const msg = extractResponseMessage(parsed, 'CopyItem');
        
        if (msg['@_ResponseClass'] === 'Success') {
          const newId = parseMovedItemId(msg);
          if (newId && newId !== oldId) {
            copiedIds.push({ old: oldId, new: newId });
          } else {
            errors.push({ id: oldId, error: 'No new ID returned' });
          }
        } else {
          const errorCode = msg['m:ResponseCode'] || 'Unknown error';
          const errorMessage = msg['m:MessageText'] || '';
          errors.push({ id: oldId, error: `${errorCode}: ${errorMessage}` });
        }
      } catch (error: any) {
        errors.push({ id: oldId, error: error.message });
      }
    }

    return {
      ok: errors.length === 0,
      total_count: args.ids.length,
      copied_count: copiedIds.length,
      failed_count: errors.length,
      copied_ids: copiedIds,
      errors,
    };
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