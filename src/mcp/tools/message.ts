import { SoapClient } from '../ews/soap-client.js';
import { FolderResolver } from '../ews/folder-resolver.js';
import {
  buildFindItem,
  buildGetItem,
  buildGetItems,
  buildBatchGetItem,
  buildCreateAndSendMessage,
  buildUpdateItem,
  buildBatchUpdateItem,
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
  parseGetItemsResponse,
  parseCreatedItemIds,
  parseMovedItemId,
  parseUpdatedItemId,
  parseBatchGetItemResponse,
  parseBatchUpdateResponse,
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
import { logger } from '../logger.js';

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
    body_type?: BodyType;
    limit?: number;
    offset?: number;
    sort_by?: SortBy;
    mailbox?: string;
  }): Promise<{ total_count: number; returned_count: number; next_offset: number | null; messages: MessageSummary[] }> {
    const folderPath = args.folder || 'inbox';
    const folderId = await this.resolver.resolve(folderPath, args.mailbox);
    const requestedFields = args.additional_fields || SEARCH_MESSAGE_DEFAULT_FIELDS;
    const fullAddresses = args.full_addresses || false;
    
    // Build fields to request from Exchange
    const fieldsToRequest = [...requestedFields];
    
    // Ensure folder_id is requested to build path (if path was requested)
    if (requestedFields.includes('path') && !fieldsToRequest.includes('folder_id')) {
      fieldsToRequest.push('folder_id');
    }
    
    const limit = args.limit || 50;
    const offset = args.offset || 0;

    // Stage 1: FindItem - get message IDs only
    const findSoapBody = buildFindItem(
      folderId,
      fieldsToRequest,
      limit,
      offset,
      args.query,
      args.sort_by
    );
    const findResponse = await this.client.send(findSoapBody, SOAP_ACTIONS.FindItem);
    const findParsed = parseSoapResponse(findResponse);
    const findMsg = extractResponseMessage(findParsed, 'FindItem');
    
    // Extract message IDs from FindItem response
    const rootFolder = findMsg['m:RootFolder'];
    if (!rootFolder) {
      return { messages: [], total_count: 0, returned_count: 0, next_offset: null };
    }
    
    const totalCount = parseInt(rootFolder['@_TotalItemsInView'] || '0', 10);
    const includesLastItemInRange = rootFolder['@_IncludesLastItemInRange'] === 'true';
    const indexedPagingOffset = parseInt(rootFolder['@_IndexedPagingOffset'] || '0', 10);
    const nextOffset = includesLastItemInRange ? null : indexedPagingOffset;
    
    const items = rootFolder['t:Items']?.['t:Message'];
    if (!items) {
      return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    }
    
    const itemArray = Array.isArray(items) ? items : [items];
    const messageIds = itemArray.map((item: any) => item['t:ItemId']?.['@_Id']).filter(Boolean);
    
    if (messageIds.length === 0) {
      return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    }
    
    logger.debug(`[MessageTools] Found ${messageIds.length} message IDs, fetching full details...`);
    logger.debug(`[MessageTools] Requested fields:`, fieldsToRequest);

    // Optimization: if no additional fields requested, skip GetItems stage
    if (requestedFields.length === 0) {
      logger.debug(`[MessageTools] No additional fields requested, returning IDs only`);
      const messages = messageIds.map(id => ({ id, subject: '' }));
      return {
        total_count: totalCount,
        returned_count: messages.length,
        next_offset: nextOffset,
        messages,
      };
    }

    // Stage 2: GetItems - fetch full details for all messages
    const bodyType = args.body_type || 'text';
    const getSoapBody = buildGetItems(messageIds, fieldsToRequest, bodyType);
    const getResponse = await this.client.send(getSoapBody, SOAP_ACTIONS.GetItem);
    const getParsed = parseSoapResponse(getResponse);
    
    // GetItem returns ResponseMessages with multiple GetItemResponseMessage
    const envelope = getParsed['s:Envelope'];
    if (!envelope) {
      return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    }
    
    const body = envelope['s:Body'];
    if (!body) {
      return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    }
    
    const getItemResponse = body['m:GetItemResponse'];
    if (!getItemResponse) {
      return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    }
    
    const responseMessages = getItemResponse['m:ResponseMessages'];
    if (!responseMessages) {
      return { messages: [], total_count: totalCount, returned_count: 0, next_offset: nextOffset };
    }
    
    const messages: MessageSummary[] = [];
    const getItemResponseMessages = responseMessages['m:GetItemResponseMessage'];
    const responseMsgArray = Array.isArray(getItemResponseMessages) 
      ? getItemResponseMessages 
      : [getItemResponseMessages];
    
    for (const respMsg of responseMsgArray) {
      if (respMsg['@_ResponseClass'] === 'Success') {
        const parsedMessages = parseGetItemsResponse(respMsg, fieldsToRequest, fullAddresses);
        messages.push(...parsedMessages);
      }
    }

    // Resolve folder paths for all messages if requested
    if (requestedFields.includes('path')) {
      for (const message of messages) {
        if (message.folder_id) {
          try {
            message.path = await this.resolver.getFolderPath(message.folder_id, args.mailbox);
          } catch (err) {
            logger.error(`[MessageTools] Failed to resolve folder path for message ${message.id}:`, err);
          }
        }
      }
    }

    // Remove folder_id and path from response if they weren't explicitly requested
    for (const message of messages) {
      if (!requestedFields.includes('folder_id')) {
        delete message.folder_id;
      }
      if (!requestedFields.includes('path')) {
        delete message.path;
      }
    }

    return {
      total_count: totalCount,
      returned_count: messages.length,
      next_offset: nextOffset,
      messages,
    };
  }

  async getMessages(args: {
    ids: string[];
    additional_fields?: MessageAdditionalField[];
    full_addresses?: boolean;
    body_type?: BodyType;
    mailbox?: string;
  }): Promise<{ messages: MessageSummary[] }> {
    const requestedFields = args.additional_fields || GET_MESSAGE_DEFAULT_FIELDS;
    const fullAddresses = args.full_addresses || false;
    
    // Build fields to request from Exchange
    const fieldsToRequest = [...requestedFields];
    
    // Ensure folder_id is requested to build path (if path was requested)
    if (requestedFields.includes('path') && !fieldsToRequest.includes('folder_id')) {
      fieldsToRequest.push('folder_id');
    }
    
    const bodyType = args.body_type || 'text';
    const soapBody = buildGetItems(args.ids, fieldsToRequest, bodyType);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.GetItem);
    const parsed = parseSoapResponse(response);
    
    // GetItem returns ResponseMessages with multiple GetItemResponseMessage
    const envelope = parsed['s:Envelope'];
    if (!envelope) {
      return { messages: [] };
    }
    
    const body = envelope['s:Body'];
    if (!body) {
      return { messages: [] };
    }
    
    const getItemResponse = body['m:GetItemResponse'];
    if (!getItemResponse) {
      return { messages: [] };
    }
    
    const responseMessages = getItemResponse['m:ResponseMessages'];
    if (!responseMessages) {
      return { messages: [] };
    }
    
    const messages: MessageSummary[] = [];
    const getItemResponseMessages = responseMessages['m:GetItemResponseMessage'];
    const responseMsgArray = Array.isArray(getItemResponseMessages) 
      ? getItemResponseMessages 
      : [getItemResponseMessages];
    
    for (const respMsg of responseMsgArray) {
      if (respMsg['@_ResponseClass'] === 'Success') {
        const parsedMessages = parseGetItemsResponse(respMsg, fieldsToRequest, fullAddresses);
        messages.push(...parsedMessages);
      }
    }

    // Resolve folder paths for all messages if requested
    if (requestedFields.includes('path')) {
      for (const message of messages) {
        if (message.folder_id) {
          try {
            message.path = await this.resolver.getFolderPath(message.folder_id, args.mailbox);
          } catch (err) {
            logger.error(`[MessageTools] Failed to resolve folder path for message ${message.id}:`, err);
          }
        }
      }
    }

    // Remove folder_id and path from response if they weren't explicitly requested
    for (const message of messages) {
      if (!requestedFields.includes('folder_id')) {
        delete message.folder_id;
      }
      if (!requestedFields.includes('path')) {
        delete message.path;
      }
    }

    return { messages };
  }

  async sendMessage(args: {
    to: string[];
    subject?: string;
    body?: string;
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
      args.subject || '',
      args.body || '',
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

  async updateMessages(args: {
    ids: string[];
    subject?: string;
    clear_subject?: boolean;
    body?: string;
    clear_body?: boolean;
    body_type?: BodyType;
    to?: string[];
    cc?: string[];
    bcc?: string[];
    is_read?: boolean;
    categories?: string[];
    categories_action?: 'replace' | 'append' | 'remove';
    mailbox?: string;
  }): Promise<{
    ok: boolean;
    updated_count: number;
    failed_count: number;
    results: Array<{
      id: string;
      ok: boolean;
      error?: string;
    }>;
  }> {
    logger.debug(`[MessageTools] updateMessages called for ${args.ids.length} messages`);
    logger.debug(`[MessageTools] updateMessages args.body: ${JSON.stringify(args.body)}, type: ${typeof args.body}`);
    logger.debug(`[MessageTools] updateMessages args.clear_body: ${args.clear_body}`);
    logger.debug(`[MessageTools] updateMessages args.subject: ${JSON.stringify(args.subject)}, type: ${typeof args.subject}`);
    logger.debug(`[MessageTools] updateMessages args.clear_subject: ${args.clear_subject}`);

    // Step 1: Get ChangeKeys (and current categories if needed) via batch GetItem
    const needCategories = args.categories && (args.categories_action === 'remove' || args.categories_action === 'append');
    const additionalFields = needCategories ? ['categories'] : [];
    
    const getItemSoapBody = buildBatchGetItem(args.ids, additionalFields);
    const getItemResponse = await this.client.send(getItemSoapBody, SOAP_ACTIONS.GetItem);
    const getItemParsed = parseSoapResponse(getItemResponse);
    
    const itemsWithKeys = parseBatchGetItemResponse(getItemParsed);
    
    // Separate valid and invalid IDs
    const validIds = new Set(itemsWithKeys.map(item => item.id));
    const invalidIds = args.ids.filter(id => !validIds.has(id));
    
    logger.debug(`[MessageTools] Valid IDs: ${itemsWithKeys.length}, Invalid IDs: ${invalidIds.length}`);
    
    if (itemsWithKeys.length === 0) {
      // All IDs are invalid
      const results = invalidIds.map(id => ({
        id,
        ok: false,
        error: 'Invalid ID or access denied',
      }));
      
      return {
        ok: false,
        updated_count: 0,
        failed_count: invalidIds.length,
        results,
      };
    }

    // Step 2: Prepare categories based on action
    let finalCategories: string[] | undefined;
    let categoriesAction: 'replace' | 'append' | undefined;

    if (args.categories) {
      const action = args.categories_action || 'replace';
      
      if (action === 'remove' || action === 'append') {
        // For remove and append, we need to get current categories first
        // This will be handled in the batch update loop below
        finalCategories = undefined;
        categoriesAction = undefined;
      } else {
        finalCategories = args.categories;
        categoriesAction = action;
      }
    }

    // Step 2.5: Handle clear flags for subject and body
    const finalSubject = args.clear_subject ? '' : args.subject;
    const finalBody = args.clear_body ? '' : args.body;
    
    logger.debug(`[MessageTools] finalSubject: ${JSON.stringify(finalSubject)}, finalBody: ${JSON.stringify(finalBody)}`);

    // Step 3: Build batch UpdateItem request
    // For 'remove' and 'append' actions, we need to process each message separately
    if (args.categories && (args.categories_action === 'remove' || args.categories_action === 'append')) {
      // Process each message individually for remove/append action
      const results: Array<{ id: string; ok: boolean; error?: string }> = [];
      let updatedCount = 0;
      let failedCount = 0;

      for (const item of itemsWithKeys) {
        try {
          // Get current categories
          const currentCategories = item.categories || [];
          let finalCategoriesForItem: string[];

          if (args.categories_action === 'remove') {
            // Remove specified categories (case-insensitive)
            const categoriesToRemove = new Set(args.categories!.map(c => c.toLowerCase()));
            finalCategoriesForItem = currentCategories.filter(c => !categoriesToRemove.has(c.toLowerCase()));
          } else if (args.categories_action === 'append') {
            // Add new categories (case-insensitive check for duplicates)
            const existingLower = new Set(currentCategories.map(c => c.toLowerCase()));
            const newCategories = args.categories!.filter(c => !existingLower.has(c.toLowerCase()));
            finalCategoriesForItem = [...currentCategories, ...newCategories];
          } else {
            finalCategoriesForItem = currentCategories;
          }

          const soapBody = buildBatchUpdateItem(
            [{ id: item.id, changeKey: item.changeKey }],
            {
              subject: finalSubject,
              body: finalBody,
              bodyType: args.body_type,
              to: args.to,
              cc: args.cc,
              bcc: args.bcc,
              isRead: args.is_read,
              categories: finalCategoriesForItem,
              categoriesAction: 'replace',
            }
          );

          const response = await this.client.send(soapBody, SOAP_ACTIONS.UpdateItem);
          const parsed = parseSoapResponse(response);
          const updateResults = parseBatchUpdateResponse(parsed, [item.id]);

          if (updateResults[0]?.success) {
            results.push({ id: item.id, ok: true });
            updatedCount++;
          } else {
            results.push({ id: item.id, ok: false, error: updateResults[0]?.error });
            failedCount++;
          }
        } catch (error: any) {
          results.push({ id: item.id, ok: false, error: error.message });
          failedCount++;
        }
      }

      // Add invalid IDs to results
      for (const invalidId of invalidIds) {
        results.push({ id: invalidId, ok: false, error: 'Invalid ID or access denied' });
        failedCount++;
      }

      return {
        ok: failedCount === 0,
        updated_count: updatedCount,
        failed_count: failedCount,
        results,
      };
    } else {
      // For replace/append actions, we can do a single batch update
      const soapBody = buildBatchUpdateItem(
        itemsWithKeys,
        {
          subject: finalSubject,
          body: finalBody,
          bodyType: args.body_type,
          to: args.to,
          cc: args.cc,
          bcc: args.bcc,
          isRead: args.is_read,
          categories: finalCategories,
          categoriesAction: categoriesAction,
        }
      );

      const response = await this.client.send(soapBody, SOAP_ACTIONS.UpdateItem);
      const parsed = parseSoapResponse(response);
      
      const updateResults = parseBatchUpdateResponse(parsed, itemsWithKeys.map(i => i.id));

      // Build results array
      const results: Array<{ id: string; ok: boolean; error?: string }> = [];
      let updatedCount = 0;
      let failedCount = 0;

      for (const result of updateResults) {
        results.push({
          id: result.itemId,
          ok: result.success,
          error: result.error,
        });
        if (result.success) {
          updatedCount++;
        } else {
          failedCount++;
        }
      }

      // Add invalid IDs to results
      for (const invalidId of invalidIds) {
        results.push({ id: invalidId, ok: false, error: 'Invalid ID or access denied' });
        failedCount++;
      }

      return {
        ok: failedCount === 0,
        updated_count: updatedCount,
        failed_count: failedCount,
        results,
      };
    }
  }

  async deleteMessages(args: {
    ids: string[];
    delete_type?: DeleteType;
    mailbox?: string;
  }): Promise<{}> {
    const deleteType = args.delete_type || 'MoveToDeletedItems';
    // Process each message individually (EWS DeleteItem supports batch but we keep it simple)
    for (const messageId of args.ids) {
      const soapBody = buildDeleteItem(messageId, deleteType);
      const response = await this.client.send(soapBody, SOAP_ACTIONS.DeleteItem);
      const parsed = parseSoapResponse(response);
      extractResponseMessage(parsed, 'DeleteItem');
    }

    return {};
  }

  async moveMessages(args: {
    ids: string[];
    destination: string;
    mailbox?: string;
  }): Promise<{ moved: Array<{ old_message_id: string; new_message_id: string }> }> {
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const moved: Array<{ old_message_id: string; new_message_id: string }> = [];
    
    for (const oldId of args.ids) {
      const soapBody = buildMoveItem(oldId, destId);
      const response = await this.client.send(soapBody, SOAP_ACTIONS.MoveItem);
      const parsed = parseSoapResponse(response);
      const msg = extractResponseMessage(parsed, 'MoveItem');
      const newId = parseMovedItemId(msg);

      if (newId && newId !== oldId) {
        moved.push({ old_message_id: oldId, new_message_id: newId });
      }
    }

    return { moved };
  }

  async copyMessages(args: {
    ids: string[];
    destination: string;
    mailbox?: string;
  }): Promise<{ copied: Array<{ old_message_id: string; new_message_id: string }> }> {
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const copied: Array<{ old_message_id: string; new_message_id: string }> = [];
    
    for (const oldId of args.ids) {
      const soapBody = buildCopyItem(oldId, destId);
      const response = await this.client.send(soapBody, SOAP_ACTIONS.CopyItem);
      const parsed = parseSoapResponse(response);
      const msg = extractResponseMessage(parsed, 'CopyItem');
      const newId = parseMovedItemId(msg);

      if (newId && newId !== oldId) {
        copied.push({ old_message_id: oldId, new_message_id: newId });
      }
    }

    return { copied };
  }

  async markAsJunk(args: {
    message_ids: string[];
    is_junk?: boolean;
    move_item?: boolean;
    mailbox?: string;
  }): Promise<{}> {
    const isJunk = args.is_junk !== undefined ? args.is_junk : true;
    const moveItem = args.move_item !== undefined ? args.move_item : true;
    const soapBody = buildMarkAsJunk(args.message_ids, isJunk, moveItem);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.MarkAsJunk);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'MarkAsJunk');

    return {};
  }
}
