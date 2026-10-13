# API Reference

## Overview

Exchange EWS MCP Server provides 18 tools for managing Exchange folders, messages, attachments, and categories.

All responses follow a standard format:
- **Success**: `{ "ok": true, ...data }`
- **Error**: `{ "ok": false, "error": "error message" }`

---

## Folder Tools

### list_folders

List child folders of a given folder path.

**Parameters:**
- `folder` (string, optional): Folder path (e.g., "inbox" or "Projects/2024"). Default: msgfolderroot
- `additional_fields` (array, optional): Additional folder properties. Available: [name, child_count, total_count, unread_count, class, parent_id, rights]. Default: [name, child_count, total_count, unread_count]
- `recursive` (boolean, optional): Recursively list all subfolders. Default: false

**Response:**
```json
{
  "ok": true,
  "total_count": 5,
  "returned_count": 5,
  "folders": [
    {
      "path": "inbox",
      "name": "Inbox",
      "child_count": 2,
      "total_count": 150,
      "unread_count": 23
    }
  ]
}
```

---

### create_folder

Create a folder at the specified path. Missing parent folders are created automatically.

**Parameters:**
- `folder` (string, required): Full folder path to create (e.g., "Projects/2024/Q1")

**Response:**
```json
{
  "ok": true,
  "folder_id": "AAMkADI1...",
  "path": "Projects/2024/Q1"
}
```

---

### rename_folder

Rename a folder (change its display name). Only the last segment of the path is renamed.

**Parameters:**
- `folder` (string, required): Current folder path
- `new_name` (string, required): New display name for the folder

**Response:**
```json
{
  "ok": true,
  "new_name": "New Folder Name"
}
```

---

### delete_folder

Delete a folder and optionally its contents.

**Parameters:**
- `folder` (string, required): Folder path to delete
- `delete_type` (enum, optional): How to delete. Values: HardDelete, SoftDelete, MoveToDeletedItems. Default: MoveToDeletedItems

**Response:**
```json
{
  "ok": true
}
```

---

### empty_folder

Remove all items from a folder. Optionally also remove subfolders.

**Parameters:**
- `folder` (string, required): Folder path to empty
- `delete_sub_folders` (boolean, optional): Also delete subfolders. Default: false
- `delete_type` (enum, optional): How to delete. Values: HardDelete, SoftDelete, MoveToDeletedItems. Default: MoveToDeletedItems

**Response:**
```json
{
  "ok": true
}
```

---

### move_folder

Move a folder to a destination path. Destination path is created recursively if it does not exist.

**Parameters:**
- `folder` (string, required): Source folder path
- `destination` (string, required): Destination folder path (created if needed)

**Response:**
```json
{
  "ok": true,
  "new_folder_id": "AAMkADI1..."
}
```

---

### copy_folder

Copy a folder to a destination path. Destination path is created recursively if it does not exist.

**Parameters:**
- `folder` (string, required): Source folder path
- `destination` (string, required): Destination folder path (created if needed)

**Response:**
```json
{
  "ok": true,
  "new_folder_id": "AAMkADI1..."
}
```

---

## Message Tools

### search_messages

Search messages in a folder using AQS (Advanced Query Syntax).

**Parameters:**
- `folder` (string, optional): Folder path to search in. Default: inbox
- `query` (string, optional): AQS query string (e.g., "from:john subject:report")
- `additional_fields` (array, optional): Additional message fields. Available: [subject, from, to, cc, bcc, reply_to, date, sent_date, body, body_preview, body_type, is_read, is_draft, has_attachments, attachments, size, importance, categories, message_id, in_reply_to, conversation_id, folder_id, path]. Default: [subject, from, date, is_read, has_attachments]
- `full_addresses` (boolean, optional): Return full address objects instead of formatted strings. Default: false
- `body_type` (enum, optional): Body format to request. Values: text, html. Default: text
- `limit` (number, optional): Maximum results to return. Default: 50
- `offset` (number, optional): Offset for pagination. Use next_offset from previous response. Default: 0
- `sort_by` (object, optional): Sort options. Fields: field (date|subject|from|size), order (asc|desc)

**Response:**
```json
{
  "ok": true,
  "total_count": 150,
  "returned_count": 10,
  "next_offset": 10,
  "messages": [
    {
      "id": "AAMkADI1...",
      "subject": "Meeting Tomorrow",
      "from": "John Doe <john@example.com>",
      "date": "2024-01-15T10:30:00Z",
      "is_read": false,
      "has_attachments": true
    }
  ]
}
```

---

### get_messages

Get one or more messages by their IDs with full details.

**Parameters:**
- `ids` (array, required): Message IDs
- `additional_fields` (array, optional): Additional message fields. Default: [subject, from, date, is_read, has_attachments]
- `full_addresses` (boolean, optional): Return full address objects instead of formatted strings. Default: false
- `body_type` (enum, optional): Body format to request. Values: text, html. Default: text

**Response:**
```json
{
  "ok": false,
  "total_count": 3,
  "returned_count": 1,
  "failed_count": 2,
  "messages": [
    {
      "id": "AAMkADI1...",
      "subject": "Meeting Tomorrow",
      "from": "John Doe <john@example.com>",
      "to": "Jane Smith <jane@example.com>",
      "date": "2024-01-15T10:30:00Z",
      "body": "Hi Jane,\n\nLet's meet tomorrow at 2 PM.",
      "is_read": false,
      "has_attachments": true,
      "attachments": [
        {
          "id": "AAMkADI1...",
          "file_name": "agenda.pdf",
          "content_type": "application/pdf",
          "size": 12345
        }
      ]
    }
  ],
  "errors": [
    { "id": "AAMkADI2...", "error": "ErrorItemNotFound: The item cannot be found" },
    { "id": "AAMkADI3...", "error": "ErrorAccessDenied: Access is denied" }
  ]
}
```
`ok` is `true` only when all requested messages were returned (`errors` is empty).
The `failed_count` and `errors` fields are present only when at least one item failed; on full success both are omitted from the response.
All batch tools (get/update/delete/move/copy_messages) return fields in this order: status (`ok`), then counters (`total_count`, success count, `failed_count`), then arrays (`messages`/`*_ids`), then `errors`.

---

### send_message

Create and send an email message.

**Parameters:**
- `to` (array, required): Recipient email addresses
- `subject` (string, optional): Message subject
- `body` (string, optional): Message body
- `body_type` (enum, optional): Body format. Values: html, text. Default: html
- `cc` (array, optional): CC recipients
- `bcc` (array, optional): BCC recipients
- `importance` (enum, optional): Message importance. Values: Low, Normal, High. Default: Normal
- `just_draft` (boolean, optional): If true, save as draft only without sending. Default: true

**Response:**
```json
{
  "ok": true,
  "message_id": "AAMkADI1...",
  "sent": false
}
```

---

### update_messages

Update one or more existing messages.

**Parameters:**
- `ids` (array, required): Message IDs to update
- `subject` (string, optional): New subject
- `body` (string, optional): New body
- `body_type` (enum, optional): Body format. Values: html, text
- `to` (array, optional): New To recipients
- `cc` (array, optional): New CC recipients
- `bcc` (array, optional): New BCC recipients
- `is_read` (boolean, optional): Mark as read/unread
- `categories` (array, optional): Category names
- `categories_action` (enum, optional): How to apply categories. Values: replace, append, remove. Default: replace

**Response:**
```json
{
  "ok": false,
  "total_count": 3,
  "updated_count": 1,
  "failed_count": 2,
  "updated_ids": ["AAMkADI1..."],
  "errors": [
    { "id": "AAMkADI2...", "error": "ErrorInvalidIdMalformed: Id is malformed." },
    { "id": "AAMkADI3...", "error": "ErrorChangeKeyConflict: ChangeKey is wrong" }
  ]
}
```

Note: update_messages first runs a batch GetItem to fetch ChangeKeys; failed items are reported in `errors` with the real EWS response code (e.g. `ErrorInvalidIdMalformed`, `ErrorItemNotFound`) correlated with the requested ID.

---

### delete_messages

Delete one or more messages.

**Parameters:**
- `ids` (array, required): Message IDs to delete
- `delete_type` (enum, optional): How to delete. Values: HardDelete, SoftDelete, MoveToDeletedItems. Default: MoveToDeletedItems

**Response:**
```json
{
  "ok": false,
  "total_count": 3,
  "deleted_count": 1,
  "failed_count": 2,
  "deleted_ids": ["AAMkADI1..."],
  "errors": [
    { "id": "AAMkADI2...", "error": "ErrorItemNotFound: The item cannot be found" },
    { "id": "AAMkADI3...", "error": "ErrorAccessDenied: Access is denied" }
  ]
}
```

---

### move_messages

Move one or more messages to a destination folder.

**Parameters:**
- `ids` (array, required): Message IDs to move
- `destination` (string, required): Destination folder path (created if needed)

**Response:**
```json
{
  "ok": false,
  "total_count": 3,
  "moved_count": 1,
  "failed_count": 2,
  "moved_ids": [
    { "old": "AAMkADI1...", "new": "AAMkADI9..." }
  ],
  "errors": [
    { "id": "AAMkADI2...", "error": "ErrorItemNotFound: The item cannot be found" },
    { "id": "AAMkADI3...", "error": "ErrorAccessDenied: Access is denied" }
  ]
}
```

---

### copy_messages

Copy one or more messages to a destination folder.

**Parameters:**
- `ids` (array, required): Message IDs to copy
- `destination` (string, required): Destination folder path (created if needed)

**Response:**
```json
{
  "ok": false,
  "total_count": 3,
  "copied_count": 1,
  "failed_count": 2,
  "copied_ids": [
    { "old": "AAMkADI1...", "new": "AAMkADI9..." }
  ],
  "errors": [
    { "id": "AAMkADI2...", "error": "ErrorItemNotFound: The item cannot be found" },
    { "id": "AAMkADI3...", "error": "ErrorAccessDenied: Access is denied" }
  ]
}
```

---

### mark_as_junk

Mark one or more messages as junk (spam) or not junk.

**Parameters:**
- `message_ids` (array, required): Message IDs to mark
- `is_junk` (boolean, optional): True to mark as junk, false to unmark. Default: true
- `move_item` (boolean, optional): Move to Junk folder. Default: true

**Response:**
```json
{
  "ok": true
}
```

---

## Attachment Tools

### get_attachment

Download an attachment by its ID. Returns different structures based on attachment type.

**Parameters:**
- `attachment_id` (string, required): The attachment ID

**Response for file attachments:**
```json
{
  "ok": true,
  "type": "file",
  "id": "AAMkADI1...",
  "file_name": "document.pdf",
  "content_type": "application/pdf",
  "content": "JVBERi0xLjQKJeL..."
}
```

**Response for message attachments (embedded emails):**
```json
{
  "ok": true,
  "type": "message",
  "id": "AAMkADI2...",
  "file_name": "Meeting Discussion",
  "message": {
    "id": "AAMkADI3...",
    "subject": "Meeting Discussion",
    "from": "John Doe <john@example.com>",
    "to": "Jane Smith <jane@example.com>",
    "date": "2024-01-15T10:30:00Z",
    "body": "Let's discuss the project...",
    "is_read": true,
    "has_attachments": false,
    "attachments": []
  }
}
```

**Notes:**
- The `type` field indicates whether the attachment is a file or an embedded message
- For file attachments: `content` contains base64-encoded file data, `content_type` specifies MIME type
- For message attachments: `message` contains structured email data (same format as `get_messages`), no `content` or `content_type` fields
- Message attachments can be recursively processed - if the embedded message has its own attachments, they will be listed in `message.attachments`

---

### create_attachment

Add file attachments or attach existing messages to a message/item. For files, content must be base64-encoded. For messages, provide message_ids and subjects will be fetched automatically.

**Parameters:**
- `parent_item_id` (string, required): The message/item ID to attach files to
- `attachments` (array, optional): File attachments to add
  - `file_name` (string, required): File name
  - `content` (string, required): Base64-encoded file content
  - `content_type` (string, optional): MIME type (e.g., application/pdf)
- `message_ids` (array, optional): Message IDs to attach as embedded messages (subjects will be fetched automatically)

**Response:**
```json
{
  "ok": true,
  "attachments": [
    {
      "id": "AAMkADI1...",
      "file_name": "document.pdf",
      "content_type": "application/pdf",
      "size": 12345
    },
    {
      "id": "AAMkADI2...",
      "file_name": "Meeting Discussion",
      "content_type": "message/rfc822",
      "size": 0
    }
  ]
}
```

**Example - Attach files:**
```json
{
  "parent_item_id": "AAMkADI1...",
  "attachments": [
    {
      "file_name": "report.pdf",
      "content": "JVBERi0xLjQK...",
      "content_type": "application/pdf"
    }
  ]
}
```

**Example - Attach messages:**
```json
{
  "parent_item_id": "AAMkADI1...",
  "message_ids": ["AAMkADI2...", "AAMkADI3..."]
}
```

**Example - Attach both files and messages:**
```json
{
  "parent_item_id": "AAMkADI1...",
  "attachments": [
    {
      "file_name": "notes.txt",
      "content": "SGVsbG8gV29ybGQ=",
      "content_type": "text/plain"
    }
  ],
  "message_ids": ["AAMkADI2..."]
}
```

---

### delete_attachment

Delete one or more attachments by their IDs.

**Parameters:**
- `attachment_ids` (array, required): Attachment IDs to delete

**Response:**
```json
{
  "ok": true
}
```

---

## Category Tools

### manage_categories

Manage master category list.

**Parameters:**
- `action` (enum, required): Action to perform. Values: list, add, remove, rename, change_color
- `category_name` (string, optional): Category name (required for add, remove, rename, change_color)
- `new_name` (string, optional): New name for category (required for rename)
- `color` (enum, optional): Category color (required for add, change_color). Values: None, Red, Orange, Peach, Yellow, Green, Teal, Olive, Blue, Purple, Maroon, Steel, Dark Steel, Gray, Dark Gray, Black, Dark Red, Dark Orange, Dark Peach, Dark Yellow, Dark Green, Dark Teal, Dark Olive, Dark Blue, Dark Purple, Dark Maroon

**Response (action=list):**
```json
{
  "ok": true,
  "categories": [
    {
      "name": "Important",
      "color": "Red"
    },
    {
      "name": "Follow Up",
      "color": "Yellow"
    }
  ]
}
```

**Response (action=add):**
```json
{
  "ok": true,
  "category": {
    "name": "New Category",
    "color": "Blue"
  }
}
```

**Response (action=remove):**
```json
{
  "ok": true,
  "old_name": "Old Category"
}
```

**Response (action=rename):**
```json
{
  "ok": true,
  "old_name": "Old Name",
  "new_name": "New Name"
}
```

**Response (action=change_color):**
```json
{
  "ok": true,
  "name": "Category Name",
  "old_color": "Red",
  "new_color": "Blue"
}
```

---

## Well-Known Folder Aliases

The following aliases can be used instead of full paths:

- `inbox` → Inbox
- `sent_items` → Sent Items
- `drafts` → Drafts
- `deleted_items` → Deleted Items
- `junk_email` → Junk Email
- `outbox` → Outbox
- `calendar` → Calendar
- `contacts` → Contacts
- `tasks` → Tasks
- `msgfolderroot` → Top of Information Store (root folder)
- `root` → Root
- `search_folders` → Search Folders

---

## AQS Query Syntax

The `search_messages` tool supports Exchange AQS (Advanced Query Syntax):

**Examples:**
- `from:john@company.com` - Messages from John
- `subject:"quarterly report"` - Subject contains phrase
- `hasAttachments:true` - With attachments
- `isRead:false` - Unread messages
- `received:2024-01-01..2024-12-31` - Date range
- `from:boss@company.com subject:urgent` - Combined conditions
- `category:important` - By category
- `size>1000000` - Larger than 1MB

---

## Error Handling

All errors are returned in a consistent format:

```json
{
  "ok": false,
  "error": "Error description message"
}
```

Common error types:
- **Authentication errors**: Invalid credentials or insufficient permissions
- **Not found errors**: Folder or message does not exist
- **Validation errors**: Invalid parameters or missing required fields
- **EWS errors**: Exchange server returned an error
