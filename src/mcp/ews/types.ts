// EWS SOAP types

export const EWS_NAMESPACE = 'http://schemas.microsoft.com/exchange/services/2006/messages';
export const EWS_TYPES_NAMESPACE = 'http://schemas.microsoft.com/exchange/services/2006/types';
export const EWS_MESSAGES_NAMESPACE = 'http://schemas.microsoft.com/exchange/services/2006/messages';

export interface EwsFolderId {
  Id: string;
  ChangeKey?: string;
}

export interface EwsItemId {
  Id: string;
  ChangeKey?: string;
}

export interface EwsAttachmentId {
  Id: string;
  RootItemId?: string;
  RootItemChangeKey?: string;
}

/**
 * Maps our snake_case field names to EWS FieldURI values.
 */
export const FIELD_URI_MAP: Record<string, string> = {
  // Message fields
  from: 'message:From',
  to: 'message:ToRecipients',
  display_to: 'item:DisplayTo',
  cc: 'message:CcRecipients',
  display_cc: 'item:DisplayCc',
  bcc: 'message:BccRecipients',
  display_bcc: 'item:DisplayBcc',
  sender: 'message:Sender',
  reply_to: 'message:ReplyTo',
  subject: 'item:Subject',
  body: 'item:Body',
  is_read: 'message:IsRead',
  is_draft: 'item:IsDraft',
  has_attachments: 'item:HasAttachments',
  attachments: 'item:Attachments',
  size: 'item:Size',
  importance: 'item:Importance',
  categories: 'item:Categories',
  message_id: 'message:InternetMessageId',
  in_reply_to: 'item:InReplyTo',
  conversation_id: 'item:ConversationId',
  folder_id: 'item:ParentFolderId',
  date: 'item:DateTimeReceived',
  sent_date: 'item:DateTimeSent',
  // Folder fields
  name: 'folder:DisplayName',
  class: 'folder:FolderClass',
  parent_id: 'folder:ParentFolderId',
  child_count: 'folder:ChildFolderCount',
  total_count: 'folder:TotalCount',
  unread_count: 'folder:UnreadCount',
  rights: 'folder:EffectiveRights',
};

/**
 * EWS BaseShape values for FindItem/GetItem.
 */
export type BaseShape = 'IdOnly' | 'Default' | 'AllProperties';

/**
 * Maps our sort field names to EWS OrderField FieldURI.
 */
export const SORT_FIELD_URI_MAP: Record<string, string> = {
  date: 'item:DateTimeReceived',
  subject: 'item:Subject',
  from: 'message:From',
  size: 'item:Size',
};

/**
 * Maps our importance values to EWS values.
 */
export const IMPORTANCE_MAP: Record<string, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
};

/**
 * SOAPAction header values for each EWS operation.
 * Exchange REQUIRES this header for every SOAP request.
 */
export const SOAP_ACTIONS = {
  FindFolder: 'http://schemas.microsoft.com/exchange/services/2006/messages/FindFolder',
  GetFolder: 'http://schemas.microsoft.com/exchange/services/2006/messages/GetFolder',
  CreateFolder: 'http://schemas.microsoft.com/exchange/services/2006/messages/CreateFolder',
  UpdateFolder: 'http://schemas.microsoft.com/exchange/services/2006/messages/UpdateFolder',
  DeleteFolder: 'http://schemas.microsoft.com/exchange/services/2006/messages/DeleteFolder',
  EmptyFolder: 'http://schemas.microsoft.com/exchange/services/2006/messages/EmptyFolder',
  MoveFolder: 'http://schemas.microsoft.com/exchange/services/2006/messages/MoveFolder',
  CopyFolder: 'http://schemas.microsoft.com/exchange/services/2006/messages/CopyFolder',
  FindItem: 'http://schemas.microsoft.com/exchange/services/2006/messages/FindItem',
  GetItem: 'http://schemas.microsoft.com/exchange/services/2006/messages/GetItem',
  CreateItem: 'http://schemas.microsoft.com/exchange/services/2006/messages/CreateItem',
  UpdateItem: 'http://schemas.microsoft.com/exchange/services/2006/messages/UpdateItem',
  DeleteItem: 'http://schemas.microsoft.com/exchange/services/2006/messages/DeleteItem',
  MoveItem: 'http://schemas.microsoft.com/exchange/services/2006/messages/MoveItem',
  CopyItem: 'http://schemas.microsoft.com/exchange/services/2006/messages/CopyItem',
  MarkAsJunk: 'http://schemas.microsoft.com/exchange/services/2006/messages/MarkAsJunk',
  GetAttachment: 'http://schemas.microsoft.com/exchange/services/2006/messages/GetAttachment',
  CreateAttachment: 'http://schemas.microsoft.com/exchange/services/2006/messages/CreateAttachment',
  DeleteAttachment: 'http://schemas.microsoft.com/exchange/services/2006/messages/DeleteAttachment',
  GetUserConfiguration: 'http://schemas.microsoft.com/exchange/services/2006/messages/GetUserConfiguration',
  SetUserConfiguration: 'http://schemas.microsoft.com/exchange/services/2006/messages/SetUserConfiguration',
  UpdateUserConfiguration: 'http://schemas.microsoft.com/exchange/services/2006/messages/UpdateUserConfiguration',
} as const;
