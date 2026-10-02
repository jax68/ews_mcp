import { SoapClient } from '../ews/soap-client.js';
import { FolderResolver } from '../ews/folder-resolver.js';
import {
  buildFindItem,
  buildGetItem,
  buildGetItems,
  buildCreateAndSendMessage,
  buildUpdateItem,
  buildDeleteItem,
  buildMoveItem,
  buildCopyItem,
  buildMarkAsJunk,
  buildUpdateItemCategories,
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

  async updateMessages(args: {
    ids: string[];
    subject?: string;
    body?: string;
    body_type?: BodyType;
    to?: string[];
    cc?: string[];
    bcc?: string[];
    is_read?: boolean;
    mailbox?: string;
  }): Promise<{}> {
    // Process each message individually (EWS UpdateItem doesn't support batch)
    for (const messageId of args.ids) {
      const soapBody = buildUpdateItem(messageId, {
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
    }

    return {};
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

  async setMessagesCategories(args: {
    ids: string[];
    categories: string[];
    mode: 'replace' | 'add' | 'remove';
    auto_create?: boolean;
    mailbox?: string;
  }): Promise<{ success: boolean; created_categories?: string[] }> {
    logger.debug(`[MessageTools] setMessagesCategories called with mode: ${args.mode}`);

    const autoCreate = args.auto_create || false;
    const createdCategories: string[] = [];

    // Get current categories from master list
    const getUserConfigBody = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"
               xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types"
               xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages">
  <soap:Header>
    <t:RequestServerVersion Version="Exchange2013_SP1"/>
  </soap:Header>
  <soap:Body>
    <m:GetUserConfiguration>
      <m:UserConfigurationName Name="CategoryList">
        <t:DistinguishedFolderId Id="msgfolderroot"/>
      </m:UserConfigurationName>
      <m:UserConfigurationProperties>All</m:UserConfigurationProperties>
    </m:GetUserConfiguration>
  </soap:Body>
</soap:Envelope>`;

    const getUserConfigResponse = await this.client.send(getUserConfigBody, SOAP_ACTIONS.GetUserConfiguration);
    const parsedConfig = parseSoapResponse(getUserConfigResponse);
    const configMsg = extractResponseMessage(parsedConfig, 'GetUserConfiguration');
    
    // Parse existing categories from XmlData
    const xmlDataBase64 = configMsg['m:UserConfiguration']?.['m:XmlData'];
    let masterCategories: string[] = [];
    
    if (xmlDataBase64) {
      try {
        const xmlData = Buffer.from(xmlDataBase64, 'base64').toString('utf8');
        const categoryParser = new (require('fast-xml-parser').XMLParser)({
          ignoreAttributes: false,
          attributeNamePrefix: '@_',
        });
        const parsed = categoryParser.parse(xmlData);
        const categoryList = parsed?.['CategoryList']?.['Category'];
        if (categoryList) {
          const categories = Array.isArray(categoryList) ? categoryList : [categoryList];
          masterCategories = categories.map((cat: any) => cat['@_Name']).filter(Boolean);
        }
      } catch (error) {
        logger.error('[MessageTools] Failed to parse category list:', error);
      }
    }

    // Check if all requested categories exist
    const missingCategories = args.categories.filter(c => !masterCategories.includes(c));

    if (missingCategories.length > 0) {
      if (!autoCreate) {
        throw new Error(
          `Categories not found in master list: ${missingCategories.join(', ')}. ` +
          `Create them first using manage_categories or set auto_create=true.`
        );
      }

      // Auto-create missing categories
      logger.debug(`[MessageTools] Auto-creating categories: ${missingCategories.join(', ')}`);
      
      // Build updated category list XML
      const existingCategoriesXml = masterCategories.map(name => 
        `<Category Name="${name}" Color="None" Renamed="false" Guid="${require('crypto').randomUUID()}"/>`
      ).join('');
      
      const newCategoriesXml = missingCategories.map(name => 
        `<Category Name="${name}" Color="None" Renamed="false" Guid="${require('crypto').randomUUID()}"/>`
      ).join('');
      
      const updatedXmlData = `<?xml version="1.0" encoding="utf-8"?><CategoryList>${existingCategoriesXml}${newCategoriesXml}</CategoryList>`;
      const base64Data = Buffer.from(updatedXmlData, 'utf8').toString('base64');

      const setUserConfigBody = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"
               xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types"
               xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages">
  <soap:Header>
    <t:RequestServerVersion Version="Exchange2013_SP1"/>
  </soap:Header>
  <soap:Body>
    <m:SetUserConfiguration>
      <m:UserConfiguration>
        <m:UserConfigurationName Name="CategoryList">
          <t:DistinguishedFolderId Id="msgfolderroot"/>
        </m:UserConfigurationName>
        <m:XmlData>${base64Data}</m:XmlData>
      </m:UserConfiguration>
    </m:SetUserConfiguration>
  </soap:Body>
</soap:Envelope>`;

      await this.client.send(setUserConfigBody, SOAP_ACTIONS.SetUserConfiguration);
      createdCategories.push(...missingCategories);
    }

    // Update categories for each message
    for (const messageId of args.ids) {
      const soapBody = buildUpdateItemCategories(messageId, args.categories);
      await this.client.send(soapBody, SOAP_ACTIONS.UpdateItem);
    }

    return { 
      success: true, 
      created_categories: createdCategories.length > 0 ? createdCategories : undefined 
    };
  }
}
