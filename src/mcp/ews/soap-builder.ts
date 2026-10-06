import {
  FIELD_URI_MAP,
  BaseShape,
  SORT_FIELD_URI_MAP,
} from './types.js';
import { parseFolderPath, isWellKnown, getWellKnownId, isSingleWellKnown } from '../utils/well-known.js';
import type { SortBy, DeleteType, BodyType, Importance } from '../utils/types.js';
import { logger } from '../logger.js';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ─── Folder ID resolution ───────────────────────────────────────────

/**
 * Build a FolderId element from a path string.
 * If the path is a single well-known alias, use DistinguishedFolderId.
 * Otherwise, caller must resolve the path to a real ID first.
 */
export function buildFolderIdRef(folderPathOrId: string, mailbox?: string): string {
  if (isSingleWellKnown(folderPathOrId)) {
    const segments = parseFolderPath(folderPathOrId);
    const distinguished = getWellKnownId(segments[0])!;
    if (mailbox) {
      return `<t:DistinguishedFolderId Id="${distinguished}">
        <t:Mailbox>
          <t:EmailAddress>${escapeXml(mailbox)}</t:EmailAddress>
        </t:Mailbox>
      </t:DistinguishedFolderId>`;
    }
    return `<t:DistinguishedFolderId Id="${distinguished}"/>`;
  }
  // Assume it's a real EWS folder ID
  return `<t:FolderId Id="${escapeXml(folderPathOrId)}"/>`;
}

/**
 * Build a FolderId ref for use in operations that need a resolved folder.
 * This version expects an already-resolved EWS folder ID.
 */
export function buildResolvedFolderId(folderId: string): string {
  return `<t:FolderId Id="${escapeXml(folderId)}"/>`;
}

// ─── Property requests ──────────────────────────────────────────────

/**
 * Build AdditionalProperties element from field names.
 */
export function buildAdditionalProperties(fields: string[]): string {
  if (fields.length === 0) return '';

  const props = fields
    .map(f => {
      const uri = FIELD_URI_MAP[f];
      if (!uri) {
        logger.error(`[Builder] Field "${f}" not found in FIELD_URI_MAP`);
        return null;
      }
      return `<t:FieldURI FieldURI="${uri}"/>`;
    })
    .filter(Boolean)
    .join('\n        ');

  return `<t:AdditionalProperties>
        ${props}
      </t:AdditionalProperties>`;
}

// ─── Folder operations ──────────────────────────────────────────────

export function buildFindFolder(parentFolderId: string, additionalFields: string[] = [], mailbox?: string, recursive: boolean = false): string {
  const traversal = recursive ? 'Deep' : 'Shallow';
  // Always request 'name' for path building, even if not in additional_fields
  const fieldsToRequest = additionalFields.includes('name') 
    ? additionalFields 
    : ['name', ...additionalFields];
  const props = buildAdditionalProperties(fieldsToRequest);

  return `<m:FindFolder Traversal="${traversal}">
    <m:FolderShape>
      <t:BaseShape>IdOnly</t:BaseShape>
      ${props}
    </m:FolderShape>
    <m:ParentFolderIds>
      ${buildFolderIdRef(parentFolderId, mailbox)}
    </m:ParentFolderIds>
  </m:FindFolder>`;
}

export function buildGetFolder(folderId: string, additionalFields: string[] = []): string {
  const props = buildAdditionalProperties(['name', ...additionalFields]);

  return `<m:GetFolder>
    <m:FolderShape>
      <t:BaseShape>IdOnly</t:BaseShape>
      ${props}
    </m:FolderShape>
    <m:FolderIds>
      ${buildResolvedFolderId(folderId)}
    </m:FolderIds>
  </m:GetFolder>`;
}

/**
 * Build GetFolder request using a DistinguishedFolderId.
 */
export function buildGetDistinguishedFolder(distinguishedId: string, additionalFields: string[] = [], mailbox?: string): string {
  const props = buildAdditionalProperties(['name', ...additionalFields]);
  
  let folderIdElement: string;
  if (mailbox) {
    folderIdElement = `<t:DistinguishedFolderId Id="${distinguishedId}">
        <t:Mailbox>
          <t:EmailAddress>${escapeXml(mailbox)}</t:EmailAddress>
        </t:Mailbox>
      </t:DistinguishedFolderId>`;
  } else {
    folderIdElement = `<t:DistinguishedFolderId Id="${distinguishedId}"/>`;
  }

  return `<m:GetFolder>
    <m:FolderShape>
      <t:BaseShape>IdOnly</t:BaseShape>
      ${props}
    </m:FolderShape>
    <m:FolderIds>
      ${folderIdElement}
    </m:FolderIds>
  </m:GetFolder>`;
}

export function buildCreateFolder(displayName: string, parentFolderId: string): string {
  return `<m:CreateFolder>
    <m:ParentFolderId>
      ${buildResolvedFolderId(parentFolderId)}
    </m:ParentFolderId>
    <m:Folders>
      <t:Folder>
        <t:DisplayName>${escapeXml(displayName)}</t:DisplayName>
      </t:Folder>
    </m:Folders>
  </m:CreateFolder>`;
}

export function buildUpdateFolderDisplayName(folderId: string, newDisplayName: string): string {
  return `<m:UpdateFolder>
    <m:FolderChanges>
      <t:FolderChange>
        <t:FolderId Id="${escapeXml(folderId)}"/>
        <t:Updates>
          <t:SetFolderField>
            <t:FieldURI FieldURI="folder:DisplayName"/>
            <t:Folder>
              <t:DisplayName>${escapeXml(newDisplayName)}</t:DisplayName>
            </t:Folder>
          </t:SetFolderField>
        </t:Updates>
      </t:FolderChange>
    </m:FolderChanges>
  </m:UpdateFolder>`;
}

export function buildDeleteFolder(folderId: string, deleteType: DeleteType): string {
  return `<m:DeleteFolder DeleteType="${deleteType}">
    <m:FolderIds>
      ${buildResolvedFolderId(folderId)}
    </m:FolderIds>
  </m:DeleteFolder>`;
}

export function buildEmptyFolder(
  folderId: string,
  deleteType: DeleteType,
  deleteSubFolders: boolean
): string {
  return `<m:EmptyFolder DeleteType="${deleteType}" DeleteSubFolders="${deleteSubFolders}">
    <m:FolderIds>
      ${buildResolvedFolderId(folderId)}
    </m:FolderIds>
  </m:EmptyFolder>`;
}

export function buildMoveFolder(folderId: string, destinationFolderId: string): string {
  return `<m:MoveFolder>
    <m:ToFolderId>
      ${buildResolvedFolderId(destinationFolderId)}
    </m:ToFolderId>
    <m:FolderIds>
      ${buildResolvedFolderId(folderId)}
    </m:FolderIds>
  </m:MoveFolder>`;
}

export function buildCopyFolder(folderId: string, destinationFolderId: string): string {
  return `<m:CopyFolder>
    <m:ToFolderId>
      ${buildResolvedFolderId(destinationFolderId)}
    </m:ToFolderId>
    <m:FolderIds>
      ${buildResolvedFolderId(folderId)}
    </m:FolderIds>
  </m:CopyFolder>`;
}

// ─── Message operations ─────────────────────────────────────────────

export function buildFindItem(
  folderId: string,
  additionalFields: string[],
  maxResults: number,
  offset: number,
  queryString?: string,
  sortBy?: SortBy
): string {
  let sortClause = '';
  if (sortBy) {
    const fieldUri = SORT_FIELD_URI_MAP[sortBy.field] || 'message:DateTimeReceived';
    const order = sortBy.order === 'asc' ? 'Ascending' : 'Descending';
    sortClause = `<m:SortOrder>
        <t:FieldOrder Order="${order}">
          <t:FieldURI FieldURI="${fieldUri}"/>
        </t:FieldOrder>
      </m:SortOrder>`;
  }

  // QueryString goes AFTER IndexedPageItemView (AQS search)
  let queryStringXml = '';
  if (queryString) {
    queryStringXml = `<m:QueryString>${escapeXml(queryString)}</m:QueryString>`;
  }

  return `<m:FindItem Traversal="Shallow">
    <m:ItemShape>
      <t:BaseShape>IdOnly</t:BaseShape>
    </m:ItemShape>
    ${sortClause}
    <m:IndexedPageItemView MaxEntriesReturned="${maxResults}" Offset="${offset}" BasePoint="Beginning"/>
    ${queryStringXml}
    <m:ParentFolderIds>
      ${buildResolvedFolderId(folderId)}
    </m:ParentFolderIds>
  </m:FindItem>`;
}

export function buildGetItem(itemId: string, additionalFields: string[], bodyType: BodyType = 'text'): string {
  const props = buildAdditionalProperties(additionalFields);

  const bodyTypeXml = bodyType === 'html' ? 'HTML' : 'Text';

  return `<m:GetItem>
    <m:ItemShape>
      <t:BaseShape>IdOnly</t:BaseShape>
      <t:BodyType>${bodyTypeXml}</t:BodyType>
      ${props}
    </m:ItemShape>
    <m:ItemIds>
      <t:ItemId Id="${escapeXml(itemId)}"/>
    </m:ItemIds>
  </m:GetItem>`;
}

export function buildGetItems(itemIds: string[], additionalFields: string[], bodyType: BodyType = 'text'): string {
  const props = buildAdditionalProperties(additionalFields);
  const bodyTypeXml = bodyType === 'html' ? 'HTML' : 'Text';
  
  const itemIdsXml = itemIds.map(id => `<t:ItemId Id="${escapeXml(id)}"/>`).join('\n      ');

  return `<m:GetItem>
    <m:ItemShape>
      <t:BaseShape>IdOnly</t:BaseShape>
      <t:BodyType>${bodyTypeXml}</t:BodyType>
      ${props}
    </m:ItemShape>
    <m:ItemIds>
      ${itemIdsXml}
    </m:ItemIds>
  </m:GetItem>`;
}

export function buildCreateAndSendMessage(
  to: string[],
  subject: string,
  body: string,
  bodyType: BodyType,
  cc?: string[],
  bcc?: string[],
  importance?: Importance,
  sendIt: boolean = true
): string {
  const ewsBodyType = bodyType === 'html' ? 'HTML' : 'Text';

  let recipientsXml = '';
  if (to.length > 0) {
    recipientsXml += `<t:ToRecipients>${to.map(addr => `<t:Mailbox><t:EmailAddress>${escapeXml(addr)}</t:EmailAddress></t:Mailbox>`).join('')}</t:ToRecipients>`;
  }
  if (cc && cc.length > 0) {
    recipientsXml += `<t:CcRecipients>${cc.map(addr => `<t:Mailbox><t:EmailAddress>${escapeXml(addr)}</t:EmailAddress></t:Mailbox>`).join('')}</t:CcRecipients>`;
  }
  if (bcc && bcc.length > 0) {
    recipientsXml += `<t:BccRecipients>${bcc.map(addr => `<t:Mailbox><t:EmailAddress>${escapeXml(addr)}</t:EmailAddress></t:Mailbox>`).join('')}</t:BccRecipients>`;
  }

  let importanceXml = '';
  if (importance) {
    importanceXml = `<t:Importance>${importance}</t:Importance>`;
  }

  const saveToSentItems = sendIt ? '<m:SaveItemToFolder>true</m:SaveItemToFolder>' : '';

  if (sendIt) {
    return `<m:CreateItem MessageDisposition="SendAndSaveCopy">
    <m:SavedItemFolderId>
      <t:DistinguishedFolderId Id="sentitems"/>
    </m:SavedItemFolderId>
    <m:Items>
      <t:Message>
        <t:ItemClass>IPM.Note</t:ItemClass>
        <t:Subject>${escapeXml(subject)}</t:Subject>
        <t:Body BodyType="${ewsBodyType}">${escapeXml(body)}</t:Body>
        ${recipientsXml}
        ${importanceXml}
      </t:Message>
    </m:Items>
  </m:CreateItem>`;
  } else {
    // Just save as draft
    return `<m:CreateItem MessageDisposition="SaveOnly">
    <m:SavedItemFolderId>
      <t:DistinguishedFolderId Id="drafts"/>
    </m:SavedItemFolderId>
    <m:Items>
      <t:Message>
        <t:ItemClass>IPM.Note</t:ItemClass>
        <t:Subject>${escapeXml(subject)}</t:Subject>
        <t:Body BodyType="${ewsBodyType}">${escapeXml(body)}</t:Body>
        ${recipientsXml}
        ${importanceXml}
      </t:Message>
    </m:Items>
  </m:CreateItem>`;
  }
}

export function buildUpdateItem(
  itemId: string,
  updates: {
    subject?: string;
    body?: string;
    bodyType?: BodyType;
    to?: string[];
    cc?: string[];
    bcc?: string[];
    isRead?: boolean;
  }
): string {
  let updateFields = '';

  if (updates.subject !== undefined) {
    updateFields += `<t:SetItemField>
            <t:FieldURI FieldURI="message:Subject"/>
            <t:Message>
              <t:Subject>${escapeXml(updates.subject)}</t:Subject>
            </t:Message>
          </t:SetItemField>`;
  }

  if (updates.body !== undefined) {
    const bodyType = updates.bodyType === 'text' ? 'Text' : 'HTML';
    updateFields += `<t:SetItemField>
            <t:FieldURI FieldURI="item:Body"/>
            <t:Message>
              <t:Body BodyType="${bodyType}">${escapeXml(updates.body)}</t:Body>
            </t:Message>
          </t:SetItemField>`;
  }

  if (updates.to !== undefined) {
    updateFields += `<t:SetItemField>
            <t:FieldURI FieldURI="message:ToRecipients"/>
            <t:Message>
              <t:ToRecipients>${updates.to.map(addr => `<t:Mailbox><t:EmailAddress>${escapeXml(addr)}</t:EmailAddress></t:Mailbox>`).join('')}</t:ToRecipients>
            </t:Message>
          </t:SetItemField>`;
  }

  if (updates.cc !== undefined) {
    updateFields += `<t:SetItemField>
            <t:FieldURI FieldURI="message:CcRecipients"/>
            <t:Message>
              <t:CcRecipients>${updates.cc.map(addr => `<t:Mailbox><t:EmailAddress>${escapeXml(addr)}</t:EmailAddress></t:Mailbox>`).join('')}</t:CcRecipients>
            </t:Message>
          </t:SetItemField>`;
  }

  if (updates.bcc !== undefined) {
    updateFields += `<t:SetItemField>
            <t:FieldURI FieldURI="message:BccRecipients"/>
            <t:Message>
              <t:BccRecipients>${updates.bcc.map(addr => `<t:Mailbox><t:EmailAddress>${escapeXml(addr)}</t:EmailAddress></t:Mailbox>`).join('')}</t:BccRecipients>
            </t:Message>
          </t:SetItemField>`;
  }

  if (updates.isRead !== undefined) {
    updateFields += `<t:SetItemField>
            <t:FieldURI FieldURI="message:IsRead"/>
            <t:Message>
              <t:IsRead>${updates.isRead}</t:IsRead>
            </t:Message>
          </t:SetItemField>`;
  }

  return `<m:UpdateItem ConflictResolution="AutoResolve" MessageDisposition="SaveOnly">
    <m:ItemChanges>
      <t:ItemChange>
        <t:ItemId Id="${escapeXml(itemId)}"/>
        <t:Updates>
          ${updateFields}
        </t:Updates>
      </t:ItemChange>
    </m:ItemChanges>
  </m:UpdateItem>`;
}

export function buildDeleteItem(itemId: string, deleteType: DeleteType): string {
  return `<m:DeleteItem DeleteType="${deleteType}">
    <m:ItemIds>
      <t:ItemId Id="${escapeXml(itemId)}"/>
    </m:ItemIds>
  </m:DeleteItem>`;
}

export function buildMoveItem(itemId: string, destinationFolderId: string): string {
  return `<m:MoveItem>
    <m:ToFolderId>
      ${buildResolvedFolderId(destinationFolderId)}
    </m:ToFolderId>
    <m:ItemIds>
      <t:ItemId Id="${escapeXml(itemId)}"/>
    </m:ItemIds>
  </m:MoveItem>`;
}

export function buildCopyItem(itemId: string, destinationFolderId: string): string {
  return `<m:CopyItem>
    <m:ToFolderId>
      ${buildResolvedFolderId(destinationFolderId)}
    </m:ToFolderId>
    <m:ItemIds>
      <t:ItemId Id="${escapeXml(itemId)}"/>
    </m:ItemIds>
  </m:CopyItem>`;
}

export function buildMarkAsJunk(itemIds: string[], isJunk: boolean, moveItem: boolean): string {
  const ids = itemIds.map(id => `<t:ItemId Id="${escapeXml(id)}"/>`).join('');

  return `<m:MarkAsJunk IsJunk="${isJunk}" MoveItem="${moveItem}">
    <m:ItemIds>
      ${ids}
    </m:ItemIds>
  </m:MarkAsJunk>`;
}

// ─── Attachment operations ──────────────────────────────────────────

export function buildGetAttachment(attachmentId: string): string {
  return `<m:GetAttachment>
    <m:AttachmentShape>
      <t:IncludeMimeContent>true</t:IncludeMimeContent>
    </m:AttachmentShape>
    <m:AttachmentIds>
      <t:AttachmentId Id="${escapeXml(attachmentId)}"/>
    </m:AttachmentIds>
  </m:GetAttachment>`;
}

export function buildCreateAttachment(
  parentItemId: string,
  attachments: Array<{ file_name: string; content: string; content_type?: string }>
): string {
  const attachmentXmls = attachments
    .map(att => {
      const contentType = att.content_type || 'application/octet-stream';
      return `<t:FileAttachment>
          <t:Name>${escapeXml(att.file_name)}</t:Name>
          <t:ContentType>${escapeXml(contentType)}</t:ContentType>
          <t:Content>${att.content}</t:Content>
        </t:FileAttachment>`;
    })
    .join('\n');

  return `<m:CreateAttachment>
    <m:ParentItemId Id="${escapeXml(parentItemId)}"/>
    <m:Attachments>
      ${attachmentXmls}
    </m:Attachments>
  </m:CreateAttachment>`;
}

export function buildDeleteAttachment(attachmentIds: string[]): string {
  const ids = attachmentIds
    .map(id => `<t:AttachmentId Id="${escapeXml(id)}"/>`)
    .join('\n');

  return `<m:DeleteAttachment>
    <m:AttachmentIds>
      ${ids}
    </m:AttachmentIds>
  </m:DeleteAttachment>`;
}

// ─── Category operations ────────────────────────────────────────────

export function buildGetUserConfiguration(mailbox?: string): string {
  const folderIdRef = mailbox 
    ? `<t:DistinguishedFolderId Id="calendar">
        <t:Mailbox>
          <t:EmailAddress>${escapeXml(mailbox)}</t:EmailAddress>
        </t:Mailbox>
      </t:DistinguishedFolderId>`
    : `<t:DistinguishedFolderId Id="calendar"/>`;

  return `<m:GetUserConfiguration>
    <m:UserConfigurationName Name="CategoryList">
      ${folderIdRef}
    </m:UserConfigurationName>
    <m:UserConfigurationProperties>All</m:UserConfigurationProperties>
  </m:GetUserConfiguration>`;
}

export function buildUpdateUserConfiguration(xmlData: string, mailbox?: string): string {
  const folderIdRef = mailbox 
    ? `<t:DistinguishedFolderId Id="calendar">
        <t:Mailbox>
          <t:EmailAddress>${escapeXml(mailbox)}</t:EmailAddress>
        </t:Mailbox>
      </t:DistinguishedFolderId>`
    : `<t:DistinguishedFolderId Id="calendar"/>`;

  return `<m:UpdateUserConfiguration>
    <m:UserConfiguration>
      <t:UserConfigurationName Name="CategoryList">
        ${folderIdRef}
      </t:UserConfigurationName>
      <t:XmlData>${xmlData}</t:XmlData>
    </m:UserConfiguration>
  </m:UpdateUserConfiguration>`;
}

/**
 * Build batch GetItem request to retrieve ChangeKeys and current categories
 */
export function buildBatchGetItem(itemIds: string[], additionalFields: string[] = []): string {
  const props = buildAdditionalProperties(additionalFields);
  
  const itemIdsXml = itemIds.map(id => `<t:ItemId Id="${escapeXml(id)}"/>`).join('\n      ');

  return `<m:GetItem>
    <m:ItemShape>
      <t:BaseShape>IdOnly</t:BaseShape>
      ${props}
    </m:ItemShape>
    <m:ItemIds>
      ${itemIdsXml}
    </m:ItemIds>
  </m:GetItem>`;
}

/**
 * Build batch UpdateItem request with support for categories operations
 */
export function buildBatchUpdateItem(
  items: Array<{ id: string; changeKey: string }>,
  updates: {
    subject?: string;
    body?: string;
    bodyType?: BodyType;
    to?: string[];
    cc?: string[];
    bcc?: string[];
    isRead?: boolean;
    categories?: string[];
    categoriesAction?: 'replace' | 'append';
  }
): string {
  const itemChanges = items.map(item => {
    const updateBlocks: string[] = [];

    // Subject update (always SetItemField)
    if (updates.subject !== undefined) {
      updateBlocks.push(`<t:SetItemField>
            <t:FieldURI FieldURI="message:Subject"/>
            <t:Message>
              <t:Subject>${escapeXml(updates.subject)}</t:Subject>
            </t:Message>
          </t:SetItemField>`);
    }

    // Body update (always SetItemField)
    if (updates.body !== undefined) {
      const bodyType = updates.bodyType === 'text' ? 'Text' : 'HTML';
      updateBlocks.push(`<t:SetItemField>
            <t:FieldURI FieldURI="item:Body"/>
            <t:Message>
              <t:Body BodyType="${bodyType}">${escapeXml(updates.body)}</t:Body>
            </t:Message>
          </t:SetItemField>`);
    }

    // To recipients (always SetItemField)
    if (updates.to !== undefined) {
      const toXml = updates.to.map(addr => `<t:Mailbox><t:EmailAddress>${escapeXml(addr)}</t:EmailAddress></t:Mailbox>`).join('');
      updateBlocks.push(`<t:SetItemField>
            <t:FieldURI FieldURI="message:ToRecipients"/>
            <t:Message>
              <t:ToRecipients>${toXml}</t:ToRecipients>
            </t:Message>
          </t:SetItemField>`);
    }

    // CC recipients (always SetItemField)
    if (updates.cc !== undefined) {
      const ccXml = updates.cc.map(addr => `<t:Mailbox><t:EmailAddress>${escapeXml(addr)}</t:EmailAddress></t:Mailbox>`).join('');
      updateBlocks.push(`<t:SetItemField>
            <t:FieldURI FieldURI="message:CcRecipients"/>
            <t:Message>
              <t:CcRecipients>${ccXml}</t:CcRecipients>
            </t:Message>
          </t:SetItemField>`);
    }

    // BCC recipients (always SetItemField)
    if (updates.bcc !== undefined) {
      const bccXml = updates.bcc.map(addr => `<t:Mailbox><t:EmailAddress>${escapeXml(addr)}</t:EmailAddress></t:Mailbox>`).join('');
      updateBlocks.push(`<t:SetItemField>
            <t:FieldURI FieldURI="message:BccRecipients"/>
            <t:Message>
              <t:BccRecipients>${bccXml}</t:BccRecipients>
            </t:Message>
          </t:SetItemField>`);
    }

    // IsRead (always SetItemField)
    if (updates.isRead !== undefined) {
      updateBlocks.push(`<t:SetItemField>
            <t:FieldURI FieldURI="message:IsRead"/>
            <t:Message>
              <t:IsRead>${updates.isRead}</t:IsRead>
            </t:Message>
          </t:SetItemField>`);
    }

    // Categories update (depends on categoriesAction)
    if (updates.categories !== undefined) {
      const categoriesXml = updates.categories
        .map(cat => `<t:String>${escapeXml(cat)}</t:String>`)
        .join('');

      if (updates.categoriesAction === 'append') {
        updateBlocks.push(`<t:AppendToItemField>
            <t:FieldURI FieldURI="item:Categories"/>
            <t:Message>
              <t:Categories>
                ${categoriesXml}
              </t:Categories>
            </t:Message>
          </t:AppendToItemField>`);
      } else {
        // replace (default)
        updateBlocks.push(`<t:SetItemField>
            <t:FieldURI FieldURI="item:Categories"/>
            <t:Message>
              <t:Categories>
                ${categoriesXml}
              </t:Categories>
            </t:Message>
          </t:SetItemField>`);
      }
    }

    return `<t:ItemChange>
        <t:ItemId Id="${escapeXml(item.id)}" ChangeKey="${escapeXml(item.changeKey)}"/>
        <t:Updates>
          ${updateBlocks.join('\n          ')}
        </t:Updates>
      </t:ItemChange>`;
  }).join('\n    ');

  return `<m:UpdateItem ConflictResolution="AutoResolve" MessageDisposition="SaveOnly" SendMeetingInvitationsOrCancellations="SendToNone">
    <m:ItemChanges>
    ${itemChanges}
    </m:ItemChanges>
  </m:UpdateItem>`;
}
