import { XMLParser } from 'fast-xml-parser';
import type {
  FolderInfo,
  MessageSummary,
  Recipient,
  AttachmentMeta,
  FileAttachment,
  MessageAttachment,
} from '../types.js';
import { logger } from '../logger.js';
import { getEnvelope, getBody, getBodyElement, getChild, getChildAttr } from './xml-envelope.js';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  isArray: (name) => {
    const arrayElements = [
      'Folders', 'Folder', 'Items', 'Item', 'Message',
      'ToRecipients', 'CcRecipients', 'BccRecipients',
      'Mailbox', 'Attachment', 'FileAttachment',
      'Category', 'ResponseMessages', 'FindFolderResponseMessage',
      'FindItemResponseMessage', 'GetFolderResponseMessage',
      'GetItemResponseMessage', 'CreateFolderResponseMessage',
      'UpdateFolderResponseMessage', 'DeleteFolderResponseMessage',
      'EmptyFolderResponseMessage', 'MoveFolderResponseMessage',
      'CopyFolderResponseMessage', 'CreateItemResponseMessage',
      'UpdateItemResponseMessage', 'DeleteItemResponseMessage',
      'MoveItemResponseMessage', 'CopyItemResponseMessage',
      'MarkAsJunkResponseMessage', 'GetAttachmentResponseMessage',
      'CreateAttachmentResponseMessage', 'DeleteAttachmentResponseMessage',
    ];
    return arrayElements.includes(name);
  },
});

export function parseSoapResponse(xml: string): any {
  return parser.parse(xml);
}

export function extractResponseMessage(parsed: any, operationName: string): any {
  const envelope = getEnvelope(parsed);
  if (!envelope) {
    throw new Error('Invalid SOAP response: no Envelope');
  }

  const body = getBody(envelope);
  if (!body) {
    throw new Error('Invalid SOAP response: no Body');
  }

  const response = getBodyElement(body, `${operationName}Response`);
  if (!response) {
    throw new Error(`Invalid SOAP response: no ${operationName}Response`);
  }

  const responseMessages = getChild(response, 'ResponseMessages');
  if (!responseMessages) {
    throw new Error('No ResponseMessages in response');
  }

  const messageKey = Object.keys(responseMessages).find(k => k.endsWith('ResponseMessage'));
  if (!messageKey) {
    throw new Error('No ResponseMessage found');
  }

  const message = responseMessages[messageKey];
  const msgArray = Array.isArray(message) ? message : [message];
  const firstMsg = msgArray[0];

  if (firstMsg?.['@_ResponseClass'] === 'Error') {
    const errorMsg = getChild(firstMsg, 'MessageText') || 'Unknown EWS error';
    const errorCode = getChild(firstMsg, 'ResponseCode') || '';
    throw new Error(`EWS Error: ${errorCode} - ${errorMsg}`);
  }

  return firstMsg;
}

function formatRecipient(mailbox: any): string {
  if (!mailbox) return '';
  const name = mailbox['t:Name'] || '';
  const email = mailbox['t:EmailAddress'] || '';
  if (!email) return name;
  if (!name || name === email) return email;
  return `${name}<${email}>`;
}

function parseRecipient(mailbox: any): string {
  return formatRecipient(mailbox);
}

function parseRecipientObject(mailbox: any): Recipient {
  if (!mailbox) return { name: '', email: '' };
  return {
    name: mailbox['t:Name'] || '',
    email: mailbox['t:EmailAddress'] || '',
  };
}

function parseRecipients(recipients: any): string {
  if (!recipients) return '';
  const mailboxes = recipients['t:Mailbox'];
  if (!mailboxes) return '';
  const arr = Array.isArray(mailboxes) ? mailboxes : [mailboxes];
  return arr.map(formatRecipient).join(', ');
}

function parseRecipientsObject(recipients: any): Recipient[] {
  if (!recipients) return [];
  const mailboxes = recipients['t:Mailbox'];
  if (!mailboxes) return [];
  const arr = Array.isArray(mailboxes) ? mailboxes : [mailboxes];
  return arr.map(parseRecipientObject);
}

export function parseFolderInfo(folder: any, path: string, requestedFields: string[] = []): FolderInfo {
  const info: FolderInfo = { path: path };
  if (requestedFields.includes('name')) info.name = folder['t:DisplayName'] || '';
  if (requestedFields.includes('child_count') && folder['t:ChildFolderCount'] !== undefined) info.child_count = parseInt(folder['t:ChildFolderCount'], 10);
  if (requestedFields.includes('total_count') && folder['t:TotalCount'] !== undefined) info.total_count = parseInt(folder['t:TotalCount'], 10);
  if (requestedFields.includes('unread_count') && folder['t:UnreadCount'] !== undefined) info.unread_count = parseInt(folder['t:UnreadCount'], 10);
  if (requestedFields.includes('class') && folder['t:FolderClass'] !== undefined) info.class = folder['t:FolderClass'];
  if (requestedFields.includes('parent_id') && folder['t:ParentFolderId']) info.parent_id = folder['t:ParentFolderId']['@_Id'];
  if (requestedFields.includes('rights') && folder['t:EffectiveRights']) {
    const rights = folder['t:EffectiveRights'];
    const rightsList: string[] = [];
    for (const [key, value] of Object.entries(rights)) {
      if (value === 'true' || value === true) rightsList.push(key.replace('t:', ''));
    }
    info.rights = rightsList;
  }
  return info;
}

export function parseMessageInfo(item: any, requestedFields: string[], fullAddresses: boolean = false): MessageSummary {
  const msg: MessageSummary = { id: item['t:ItemId']?.['@_Id'] || '' };

  if (requestedFields.includes('subject')) msg.subject = item['t:Subject'] || '';
  if (requestedFields.includes('from') && item['t:From']) msg.from = fullAddresses ? parseRecipientObject(item['t:From']['t:Mailbox']) : parseRecipient(item['t:From']['t:Mailbox']);
  if (requestedFields.includes('to') && item['t:ToRecipients']) msg.to = fullAddresses ? parseRecipientsObject(item['t:ToRecipients']) : parseRecipients(item['t:ToRecipients']);
  if (requestedFields.includes('cc') && item['t:CcRecipients']) msg.cc = fullAddresses ? parseRecipientsObject(item['t:CcRecipients']) : parseRecipients(item['t:CcRecipients']);
  if (requestedFields.includes('bcc') && item['t:BccRecipients']) msg.bcc = fullAddresses ? parseRecipientsObject(item['t:BccRecipients']) : parseRecipients(item['t:BccRecipients']);
  if (requestedFields.includes('reply_to') && item['t:ReplyTo']) msg.reply_to = fullAddresses ? parseRecipientsObject(item['t:ReplyTo']) : parseRecipients(item['t:ReplyTo']);
  if (requestedFields.includes('date') && item['t:DateTimeReceived']) msg.date = item['t:DateTimeReceived'];
  if (requestedFields.includes('sent_date') && item['t:DateTimeSent']) msg.sent_date = item['t:DateTimeSent'];
  if (requestedFields.includes('body') && item['t:Body']) msg.body = typeof item['t:Body'] === 'object' ? item['t:Body']['#text'] || '' : item['t:Body'];
  if (requestedFields.includes('body_preview') && item['t:Body']) {
    const fullBody = typeof item['t:Body'] === 'object' ? item['t:Body']['#text'] || '' : item['t:Body'];
    msg.body_preview = fullBody.substring(0, 255);
  }
  if (requestedFields.includes('body_type') && item['t:Body']) {
    msg.body_type = typeof item['t:Body'] === 'object' ? (item['t:Body']['@_BodyType']?.toLowerCase() === 'html' ? 'html' : 'text') : 'text';
  }
  if (requestedFields.includes('is_read') && item['t:IsRead'] !== undefined) msg.is_read = item['t:IsRead'] === 'true' || item['t:IsRead'] === true;
  if (requestedFields.includes('is_draft') && item['t:IsDraft'] !== undefined) msg.is_draft = item['t:IsDraft'] === 'true' || item['t:IsDraft'] === true;
  if (requestedFields.includes('has_attachments') && item['t:HasAttachments'] !== undefined) msg.has_attachments = item['t:HasAttachments'] === 'true' || item['t:HasAttachments'] === true;
  if (requestedFields.includes('attachments') && item['t:Attachments']) msg.attachments = parseAttachments(item['t:Attachments']);
  if (requestedFields.includes('size') && item['t:Size'] !== undefined) msg.size = parseInt(item['t:Size'], 10);
  if (requestedFields.includes('importance') && item['t:Importance']) {
    const imp = item['t:Importance'].toLowerCase();
    msg.importance = imp === 'high' ? 'high' : imp === 'low' ? 'low' : 'normal';
  }
  if (requestedFields.includes('categories') && item['t:Categories']) {
    const cats = item['t:Categories']['t:String'];
    msg.categories = cats ? (Array.isArray(cats) ? cats : [cats]) : [];
  }
  if (requestedFields.includes('message_id') && item['t:InternetMessageId']) msg.message_id = item['t:InternetMessageId'];
  if (requestedFields.includes('in_reply_to') && item['t:InReplyTo']) msg.in_reply_to = item['t:InReplyTo'];
  if (requestedFields.includes('conversation_id') && item['t:ConversationId']) msg.conversation_id = item['t:ConversationId']['@_Id'] || '';
  if (requestedFields.includes('folder_id') && item['t:ParentFolderId']) msg.folder_id = item['t:ParentFolderId']['@_Id'] || '';

  return msg;
}

function parseAttachments(attachments: any): AttachmentMeta[] {
  const result: AttachmentMeta[] = [];
  const fileAttachments = attachments['t:FileAttachment'];
  if (fileAttachments) {
    const arr = Array.isArray(fileAttachments) ? fileAttachments : [fileAttachments];
    for (const att of arr) {
      result.push({
        id: att['t:AttachmentId']?.['@_Id'] || '',
        file_name: att['t:Name'] || '',
        content_type: att['t:ContentType'] || 'application/octet-stream',
        size: parseInt(att['t:Size'] || '0', 10),
      });
    }
  }
  const itemAttachments = attachments['t:ItemAttachment'];
  if (itemAttachments) {
    const arr = Array.isArray(itemAttachments) ? itemAttachments : [itemAttachments];
    for (const att of arr) {
      result.push({
        id: att['t:AttachmentId']?.['@_Id'] || '',
        file_name: att['t:Name'] || '',
        content_type: 'message/rfc822',
        size: parseInt(att['t:Size'] || '0', 10),
      });
    }
  }
  return result;
}

export function parseFolders(responseMessage: any, parentPath: string = '', requestedFields: string[] = []): FolderInfo[] {
  const rootFolder = responseMessage['m:RootFolder'];
  if (!rootFolder) return [];
  const folders = rootFolder['t:Folders']?.['t:Folder'];
  if (!folders) return [];
  const arr = Array.isArray(folders) ? folders : [folders];
  return arr.map(f => {
    const name = f['t:DisplayName'] || '';
    const path = parentPath ? `${parentPath}/${name}` : name;
    return parseFolderInfo(f, path, requestedFields);
  });
}

export function parseMessages(responseMessage: any, requestedFields: string[], fullAddresses: boolean = false): { messages: MessageSummary[]; totalCount: number; nextOffset: number | null } {
  const rootFolder = responseMessage['m:RootFolder'];
  if (!rootFolder) return { messages: [], totalCount: 0, nextOffset: null };
  const totalCount = parseInt(rootFolder['@_TotalItemsInView'] || '0', 10);
  const includesLastItemInRange = rootFolder['@_IncludesLastItemInRange'] === 'true';
  const indexedPagingOffset = parseInt(rootFolder['@_IndexedPagingOffset'] || '0', 10);
  const nextOffset = includesLastItemInRange ? null : indexedPagingOffset;
  const items = rootFolder['t:Items']?.['t:Message'];
  if (!items) return { messages: [], totalCount, nextOffset };
  const arr = Array.isArray(items) ? items : [items];
  const messages = arr.map(item => parseMessageInfo(item, requestedFields, fullAddresses));
  return { messages, totalCount, nextOffset };
}

export function parseGetItemResponse(responseMessage: any, requestedFields: string[], fullAddresses: boolean = false): MessageSummary {
  const items = responseMessage['m:Items'];
  if (!items) throw new Error('No Items in GetItem response');
  const message = items['t:Message'];
  if (!message) throw new Error('No Message in GetItem response');
  const msgArray = Array.isArray(message) ? message : [message];
  return parseMessageInfo(msgArray[0], requestedFields, fullAddresses);
}

export function parseGetItemsResponse(responseMessage: any, requestedFields: string[], fullAddresses: boolean = false): MessageSummary[] {
  const items = responseMessage['m:Items'];
  if (!items) { logger.error('[Parser] No m:Items in GetItemResponseMessage'); return []; }
  const message = items['t:Message'];
  if (!message) { logger.error('[Parser] No t:Message in m:Items'); return []; }
  const msgArray = Array.isArray(message) ? message : [message];
  return msgArray.map(item => parseMessageInfo(item, requestedFields, fullAddresses));
}

export function parseCreatedItemIds(responseMessage: any): string[] {
  const items = responseMessage['m:Items'];
  if (!items) return [];
  const message = items['t:Message'];
  if (!message) return [];
  const arr = Array.isArray(message) ? message : [message];
  return arr.map(m => m['t:ItemId']?.['@_Id'] || '').filter(Boolean);
}

export function parseAttachment(responseMessage: any): FileAttachment | MessageAttachment {
  const attachments = responseMessage['m:Attachments'];
  if (!attachments) throw new Error('No Attachments in response');
  
  // Try FileAttachment first
  const fileAtt = attachments['t:FileAttachment'];
  if (fileAtt) {
    const arr = Array.isArray(fileAtt) ? fileAtt : [fileAtt];
    const att = arr[0];
    return {
      type: 'file',
      id: att['t:AttachmentId']?.['@_Id'] || '',
      file_name: att['t:Name'] || '',
      content_type: att['t:ContentType'] || 'application/octet-stream',
      content: att['t:Content'] || '',
    };
  }
  
  // Try ItemAttachment (for embedded messages like .eml)
  const itemAtt = attachments['t:ItemAttachment'];
  if (itemAtt) {
    const arr = Array.isArray(itemAtt) ? itemAtt : [itemAtt];
    const att = arr[0];
    const embeddedItem = att['t:Message'] || att['t:Item'];
    
    if (!embeddedItem) {
      throw new Error('ItemAttachment has no embedded Message or Item');
    }
    
    // Parse embedded message using parseMessageInfo with full fields
    const allFields = ['subject', 'from', 'to', 'cc', 'bcc', 'date', 'sent_date', 'body', 'is_read', 'has_attachments', 'attachments', 'size', 'importance', 'categories', 'message_id', 'in_reply_to', 'conversation_id'];
    const parsedMessage = parseMessageInfo(embeddedItem, allFields, true);
    
    return {
      type: 'message',
      id: att['t:AttachmentId']?.['@_Id'] || '',
      file_name: att['t:Name'] || '',
      message: parsedMessage,
    };
  }
  
  throw new Error('No FileAttachment or ItemAttachment in response');
}

export function parseCreatedAttachmentIds(responseMessage: any): AttachmentMeta[] {
  const attachments = responseMessage['m:Attachments'];
  if (!attachments) return [];
  const result: AttachmentMeta[] = [];
  const fileAtts = attachments['t:FileAttachment'];
  if (fileAtts) {
    const arr = Array.isArray(fileAtts) ? fileAtts : [fileAtts];
    for (const att of arr) {
      result.push({
        id: att['t:AttachmentId']?.['@_Id'] || '',
        file_name: att['t:Name'] || '',
        content_type: att['t:ContentType'] || 'application/octet-stream',
        size: parseInt(att['t:Size'] || '0', 10),
      });
    }
  }
  return result;
}

export function parseMovedItemId(responseMessage: any): string {
  const items = responseMessage['m:Items'];
  if (!items) return '';
  const message = items['t:Message'];
  if (!message) return '';
  const arr = Array.isArray(message) ? message : [message];
  return arr[0]?.['t:ItemId']?.['@_Id'] || '';
}

export function parseUpdatedItemId(responseMessage: any): string {
  const items = responseMessage['m:Items'];
  if (!items) return '';
  const message = items['t:Message'];
  if (!message) return '';
  const arr = Array.isArray(message) ? message : [message];
  return arr[0]?.['t:ItemId']?.['@_Id'] || '';
}

export interface BatchGetItemResult {
  succeeded: Array<{ id: string; changeKey: string; categories?: string[] }>;
  // Errors are correlated with the requested IDs by position in the response,
  // as EWS returns one ResponseMessage per requested item (in request order).
  errors: Array<{ id: string; error: string }>;
}

export function parseBatchGetItemResponse(parsed: any, originalIds: string[]): BatchGetItemResult {
  const succeeded: BatchGetItemResult['succeeded'] = [];
  const errors: BatchGetItemResult['errors'] = [];

  const envelope = getEnvelope(parsed);
  const body = getBody(envelope);
  const getItemResponse = getBodyElement(body, 'GetItemResponse');
  const responseMessages = getChild(getItemResponse, 'ResponseMessages');
  const getItemResponseMessages = getChild(responseMessages, 'GetItemResponseMessage');

  if (!getItemResponseMessages) {
    for (const id of originalIds) errors.push({ id, error: 'Invalid GetItem response' });
    return { succeeded, errors };
  }

  // EWS returns one ResponseMessage per requested item, in the same order as the
  // request (per [MS-WSOXAD] / Exchange Web Services batch operation contract),
  // so succeeded items are correlated with their original IDs by position.
  const messageArray = Array.isArray(getItemResponseMessages) ? getItemResponseMessages : [getItemResponseMessages];
  messageArray.forEach((msg: any, index: number) => {
    const itemId = originalIds[index] || '';
    if (msg['@_ResponseClass'] === 'Success') {
      const items = getChild(msg, 'Items');
      const message = getChild(items, 'Message');
      if (!message) {
        errors.push({ id: itemId, error: 'ErrorInternalServerError: No item in response' });
        return;
      }
      const msgArray = Array.isArray(message) ? message : [message];
      const item = msgArray[0];
      if (!item) {
        errors.push({ id: itemId, error: 'ErrorInternalServerError: No item in response' });
        return;
      }
      const id = getChildAttr(item, 'ItemId', '_Id') || itemId;
      const changeKey = getChildAttr(item, 'ItemId', '_ChangeKey') || '';
      let categories: string[] | undefined;
      const itemCategories = getChild(item, 'Categories');
      if (itemCategories) {
        const categoryStrings = getChild(itemCategories, 'String');
        if (categoryStrings) categories = Array.isArray(categoryStrings) ? categoryStrings : [categoryStrings];
      }
      succeeded.push({ id, changeKey, categories });
    } else {
      const errorCode = getChild(msg, 'ResponseCode') || 'Unknown error';
      const errorMessage = getChild(msg, 'MessageText') || '';
      errors.push({ id: itemId, error: errorMessage ? `${errorCode}: ${errorMessage}` : errorCode });
    }
  });

  return { succeeded, errors };
}

export function parseBatchUpdateResponse(parsed: any, originalIds: string[]): Array<{ itemId: string; success: boolean; error?: string }> {
  const envelope = getEnvelope(parsed);
  if (!envelope) return originalIds.map(id => ({ itemId: id, success: false, error: 'No SOAP envelope' }));
  const body = getBody(envelope);
  if (!body) return originalIds.map(id => ({ itemId: id, success: false, error: 'No SOAP body' }));
  const updateItemResponse = getBodyElement(body, 'UpdateItemResponse');
  if (!updateItemResponse) return originalIds.map(id => ({ itemId: id, success: false, error: 'No UpdateItemResponse' }));
  const responseMessages = getChild(updateItemResponse, 'ResponseMessages');
  if (!responseMessages) return originalIds.map(id => ({ itemId: id, success: false, error: 'No response messages' }));
  const updateItemResponseMessages = getChild(responseMessages, 'UpdateItemResponseMessage');
  if (!updateItemResponseMessages) return originalIds.map(id => ({ itemId: id, success: false, error: 'No update response messages' }));
  const messageArray = Array.isArray(updateItemResponseMessages) ? updateItemResponseMessages : [updateItemResponseMessages];
  // Per the EWS batch operation contract (confirmed against the live server), the
  // response contains exactly one ResponseMessage per requested ItemChange, in the
  // same order as they were sent. So positional correlation with originalIds is valid.
  return messageArray.map((msg: any, index: number) => {
    const itemId = originalIds[index] || '';
    const isSuccess = msg['@_ResponseClass'] === 'Success';
    if (isSuccess) return { itemId, success: true };
    else {
      const errorCode = getChild(msg, 'ResponseCode') || 'Unknown error';
      const errorMessage = getChild(msg, 'MessageText') || '';
      return { itemId, success: false, error: `${errorCode}: ${errorMessage}` };
    }
  });
}

export interface BatchOperationResult {
  succeeded: Array<{ itemId: string; newItemId?: string }>;
  errors: Array<{ id: string; error: string }>;
}

// Parses batch operation responses (DeleteItem / MoveItem / CopyItem) that contain
// one ResponseMessage per requested item, correlating them with the original IDs by position.
export function parseBatchOperationResponse(parsed: any, operationName: string, originalIds: string[]): BatchOperationResult {
  const succeeded: Array<{ itemId: string; newItemId?: string }> = [];
  const errors: Array<{ id: string; error: string }> = [];

  const envelope = getEnvelope(parsed);
  const body = getBody(envelope);
  const response = getBodyElement(body, `${operationName}ItemResponse`);
  const responseMessages = getChild(response, 'ResponseMessages');
  const messages = getChild(responseMessages, `${operationName}ItemResponseMessage`);

  if (!messages) {
    for (const id of originalIds) errors.push({ id, error: `Invalid ${operationName} response` });
    return { succeeded, errors };
  }

  const messageArray = Array.isArray(messages) ? messages : [messages];
  messageArray.forEach((msg: any, index: number) => {
    const itemId = originalIds[index] || '';
    if (msg['@_ResponseClass'] === 'Success') {
      let newItemId = '';
      const items = getChild(msg, 'Items');
      const itemMessage = getChild(items, 'Message');
      if (itemMessage) {
        const arr = Array.isArray(itemMessage) ? itemMessage : [itemMessage];
        newItemId = arr[0]?.['t:ItemId']?.['@_Id'] || '';
      }
      succeeded.push({ itemId, newItemId: newItemId || undefined });
    } else {
      const errorCode = getChild(msg, 'ResponseCode') || 'Unknown error';
      const errorMessage = getChild(msg, 'MessageText') || '';
      errors.push({ id: itemId, error: errorMessage ? `${errorCode}: ${errorMessage}` : errorCode });
    }
  });

  return { succeeded, errors };
}

export function parseMovedFolderId(responseMessage: any): string {
  const folders = responseMessage['m:Folders'];
  if (!folders) return '';
  const folder = folders['t:Folder'];
  if (!folder) return '';
  const arr = Array.isArray(folder) ? folder : [folder];
  return arr[0]?.['t:FolderId']?.['@_Id'] || '';
}

export function parseCategoryList(responseMessage: any): {
  categories: Array<{ name: string; color: number; guid: string; usageCount?: number; lastSessionUsed?: number; lastTimeUsed?: string; lastTimeUsedNotes?: string; lastTimeUsedJournal?: string; lastTimeUsedContacts?: string; lastTimeUsedTasks?: string; lastTimeUsedCalendar?: string; lastTimeUsedMail?: string; keyboardShortcut?: number; renameOnFirstUse?: number }>;
  lastSavedSession: number;
  lastSavedTime: string;
} {
  const userConfig = responseMessage['m:UserConfiguration'];
  if (!userConfig) return { categories: [], lastSavedSession: 0, lastSavedTime: '' };
  const xmlDataBase64 = userConfig['t:XmlData'] || userConfig['m:XmlData'];
  if (!xmlDataBase64) return { categories: [], lastSavedSession: 0, lastSavedTime: '' };
  try {
    const xmlData = Buffer.from(xmlDataBase64, 'base64').toString('utf8');
    const parsed = parser.parse(xmlData);
    const categoriesRoot = parsed?.['categories'];
    if (!categoriesRoot) return { categories: [], lastSavedSession: 0, lastSavedTime: '' };
    const lastSavedSession = parseInt(categoriesRoot['@_lastSavedSession'] || '0', 10);
    const lastSavedTime = categoriesRoot['@_lastSavedTime'] || '';
    const categories = categoriesRoot['category'];
    if (!categories) return { categories: [], lastSavedSession, lastSavedTime };
    const categoryArray = Array.isArray(categories) ? categories : [categories];
    const parsedCategories = categoryArray.map((cat: any) => ({
      name: cat['@_name'] || '',
      color: parseInt(cat['@_color'] || '-1', 10),
      guid: cat['@_guid'] || '',
      usageCount: cat['@_usageCount'] ? parseInt(cat['@_usageCount'], 10) : undefined,
      lastSessionUsed: cat['@_lastSessionUsed'] ? parseInt(cat['@_lastSessionUsed'], 10) : undefined,
      lastTimeUsed: cat['@_lastTimeUsed'],
      lastTimeUsedNotes: cat['@_lastTimeUsedNotes'],
      lastTimeUsedJournal: cat['@_lastTimeUsedJournal'],
      lastTimeUsedContacts: cat['@_lastTimeUsedContacts'],
      lastTimeUsedTasks: cat['@_lastTimeUsedTasks'],
      lastTimeUsedCalendar: cat['@_lastTimeUsedCalendar'],
      lastTimeUsedMail: cat['@_lastTimeUsedMail'],
      keyboardShortcut: cat['@_keyboardShortcut'] ? parseInt(cat['@_keyboardShortcut'], 10) : undefined,
      renameOnFirstUse: cat['@_renameOnFirstUse'] ? parseInt(cat['@_renameOnFirstUse'], 10) : undefined,
    }));
    return { categories: parsedCategories, lastSavedSession, lastSavedTime };
  } catch (error) {
    logger.error('[Parser] Failed to parse category list:', error);
    return { categories: [], lastSavedSession: 0, lastSavedTime: '' };
  }
}

export function buildCategoryListXml(
  categories: Array<{ name: string; color: number; guid: string; usageCount?: number; lastSessionUsed?: number; lastTimeUsed?: string; lastTimeUsedNotes?: string; lastTimeUsedJournal?: string; lastTimeUsedContacts?: string; lastTimeUsedTasks?: string; lastTimeUsedCalendar?: string; lastTimeUsedMail?: string; keyboardShortcut?: number; renameOnFirstUse?: number }>,
  lastSavedSession: number,
  lastSavedTime: string
): string {
  const escapeXml = (str: string): string => str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const categoryXml = categories.map(cat => {
    const usageCount = cat.usageCount ?? 0;
    const lastSessionUsed = cat.lastSessionUsed ?? 0;
    const lastTimeUsed = cat.lastTimeUsed || '1601-01-01T00:00:00.000';
    const lastTimeUsedNotes = cat.lastTimeUsedNotes || '1601-01-01T00:00:00.000';
    const lastTimeUsedJournal = cat.lastTimeUsedJournal || '1601-01-01T00:00:00.000';
    const lastTimeUsedContacts = cat.lastTimeUsedContacts || '1601-01-01T00:00:00.000';
    const lastTimeUsedTasks = cat.lastTimeUsedTasks || '1601-01-01T00:00:00.000';
    const lastTimeUsedCalendar = cat.lastTimeUsedCalendar || '1601-01-01T00:00:00.000';
    const lastTimeUsedMail = cat.lastTimeUsedMail || '1601-01-01T00:00:00.000';
    const keyboardShortcut = cat.keyboardShortcut ?? 0;
    const renameOnFirstUse = cat.renameOnFirstUse ?? 1;
    return `\t<category usageCount="${usageCount}" lastSessionUsed="${lastSessionUsed}" renameOnFirstUse="${renameOnFirstUse}" name="${escapeXml(cat.name)}" color="${cat.color}" keyboardShortcut="${keyboardShortcut}" lastTimeUsedNotes="${lastTimeUsedNotes}" lastTimeUsedJournal="${lastTimeUsedJournal}" lastTimeUsedContacts="${lastTimeUsedContacts}" lastTimeUsedTasks="${lastTimeUsedTasks}" lastTimeUsedCalendar="${lastTimeUsedCalendar}" lastTimeUsedMail="${lastTimeUsedMail}" lastTimeUsed="${lastTimeUsed}" guid="${escapeXml(cat.guid)}"/>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>\n<categories default="" lastSavedSession="${lastSavedSession}" lastSavedTime="${lastSavedTime}" xmlns="CategoryList.xsd">\n${categoryXml}\n</categories>`;
}
