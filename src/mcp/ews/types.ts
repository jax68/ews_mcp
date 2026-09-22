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
  cc: 'message:CcRecipients',
  bcc: 'message:BccRecipients',
  sender: 'message:Sender',
  reply_to: 'message:ReplyTo',
  subject: 'message:Subject',
  body: 'item:Body',
  is_read: 'message:IsRead',
  is_draft: 'message:IsDraft',
  has_attachments: 'message:HasAttachments',
  size: 'item:Size',
  importance: 'item:Importance',
  categories: 'item:Categories',
  internet_message_id: 'message:InternetMessageId',
  in_reply_to: 'message:InReplyTo',
  conversation_id: 'item:ConversationId',
  folder_id: 'item:ParentFolderId',
  date: 'message:DateTimeReceived',
  sent_date: 'message:DateTimeSent',
  // Folder fields
  display_name: 'folder:DisplayName',
  folder_class: 'folder:FolderClass',
  parent_folder_id: 'folder:ParentFolderId',
  child_folder_count: 'folder:ChildFolderCount',
  total_count: 'folder:TotalCount',
  unread_count: 'folder:UnreadCount',
  effective_rights: 'folder:EffectiveRights',
};

/**
 * EWS BaseShape values for FindItem/GetItem.
 */
export type BaseShape = 'IdOnly' | 'Default' | 'AllProperties';

/**
 * Maps our sort field names to EWS OrderField FieldURI.
 */
export const SORT_FIELD_URI_MAP: Record<string, string> = {
  date: 'message:DateTimeReceived',
  subject: 'message:Subject',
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
