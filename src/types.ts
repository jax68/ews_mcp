// Common types shared across tools

export interface Recipient {
  name: string;
  email: string;
}

export interface AttachmentMeta {
  id: string;
  file_name: string;
  content_type: string;
  size?: number;
}

export interface FileAttachment {
  type: 'file';
  id: string;
  file_name: string;
  content_type: string;
  content: string; // base64
}

export interface MessageAttachment {
  type: 'message';
  id: string;
  file_name: string;
  message: MessageSummary;
}

export type Attachment = FileAttachment | MessageAttachment;

export interface FolderInfo {
  path: string;
  name?: string;
  child_count?: number;
  total_count?: number;
  unread_count?: number;
  class?: string;
  parent_id?: string;
  rights?: string[];
}

export interface MessageSummary {
  id: string;
  subject?: string;
  from?: string | Recipient;
  to?: string | Recipient[];
  cc?: string | Recipient[];
  bcc?: string | Recipient[];
  reply_to?: string | Recipient[];
  date?: string;
  sent_date?: string;
  body?: string;
  body_preview?: string;
  body_type?: 'html' | 'text';
  is_read?: boolean;
  is_draft?: boolean;
  has_attachments?: boolean;
  attachments?: AttachmentMeta[];
  size?: number;
  importance?: 'low' | 'normal' | 'high';
  categories?: string[];
  message_id?: string;
  in_reply_to?: string;
  conversation_id?: string;
  folder_id?: string;
  path?: string;
}

export type DeleteType = 'HardDelete' | 'SoftDelete' | 'MoveToDeletedItems';

export type BodyType = 'html' | 'text';

export type Importance = 'Low' | 'Normal' | 'High';

/**
 * All additional fields that can be requested for messages.
 */
export const MESSAGE_ADDITIONAL_FIELDS = [
  'subject', 'from', 'to', 'cc', 'bcc', 'reply_to',
  'date', 'sent_date',
  'body', 'body_preview', 'body_type',
  'is_read', 'is_draft', 'has_attachments', 'attachments',
  'size', 'importance', 'categories',
  'message_id', 'in_reply_to', 'conversation_id', 'folder_id', 'path',
] as const;

export type MessageAdditionalField = typeof MESSAGE_ADDITIONAL_FIELDS[number];

/**
 * Default additional fields for search_messages (compact).
 */
export const SEARCH_MESSAGE_DEFAULT_FIELDS: MessageAdditionalField[] = [
  'subject', 'from', 'date', 'is_read', 'has_attachments',
];

/**
 * Default additional fields for get_message (full).
 */
export const GET_MESSAGE_DEFAULT_FIELDS: MessageAdditionalField[] = [
  'subject', 'from', 'date', 'is_read', 'has_attachments',
];

/**
 * Default additional fields for folders (when additional_fields is not specified).
 */
export const FOLDER_DEFAULT_FIELDS: FolderAdditionalField[] = [
  'name', 'child_count', 'total_count', 'unread_count',
];

/**
 * Additional fields for folders.
 */
export const FOLDER_ADDITIONAL_FIELDS = [
  'name', 'child_count', 'total_count', 'unread_count', 'class', 'parent_id', 'rights',
] as const;

export type FolderAdditionalField = typeof FOLDER_ADDITIONAL_FIELDS[number];

export interface SortBy {
  field: 'date' | 'subject' | 'from' | 'size';
  order: 'asc' | 'desc';
}
