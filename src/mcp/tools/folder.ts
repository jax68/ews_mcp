import { SoapClient } from '../ews/soap-client.js';
import { FolderResolver } from '../ews/folder-resolver.js';
import {
  buildUpdateFolderDisplayName,
  buildDeleteFolder,
  buildEmptyFolder,
  buildMoveFolder,
  buildCopyFolder,
} from '../ews/soap-builder.js';
import {
  parseSoapResponse,
  extractResponseMessage,
  parseMovedFolderId,
} from '../ews/soap-parser.js';
import { SOAP_ACTIONS } from '../ews/types.js';
import type { DeleteType, FolderAdditionalField, FolderInfo } from '../utils/types.js';
import { FOLDER_DEFAULT_FIELDS } from '../utils/types.js';

export class FolderTools {
  constructor(
    private client: SoapClient,
    private resolver: FolderResolver
  ) {}

  async listFolders(args: {
    folder?: string;
    additional_fields?: FolderAdditionalField[];
    recursive?: boolean;
    mailbox?: string;
  }): Promise<{ folders: FolderInfo[]; total_count: number; returned_count: number }> {
    const parentPath = args.folder || 'msgfolderroot';
    const recursive = args.recursive || false;
    
    // Determine which fields to request
    let additionalFields: string[];
    if (args.additional_fields === undefined) {
      // Use default fields when additional_fields is not specified
      additionalFields = FOLDER_DEFAULT_FIELDS;
    } else {
      // Use explicitly specified fields (can be empty array)
      additionalFields = args.additional_fields;
    }
    
    const children = await this.resolver.listChildren(parentPath, args.mailbox, additionalFields, recursive);

    return {
      folders: children,
      total_count: children.length,
      returned_count: children.length,
    };
  }

  async createFolder(args: {
    folder: string;
    mailbox?: string;
  }): Promise<{ folder_id: string; path: string }> {
    const id = await this.resolver.resolveOrCreate(args.folder, args.mailbox);
    return {
      folder_id: id,
      path: args.folder,
    };
  }

  async renameFolder(args: {
    folder: string;
    new_name: string;
    mailbox?: string;
  }): Promise<{ success: boolean; new_name: string }> {
    const folderId = await this.resolver.resolve(args.folder, args.mailbox);
    const soapBody = buildUpdateFolderDisplayName(folderId, args.new_name);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.UpdateFolder);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'UpdateFolder');

    this.resolver.clearCache();

    return { success: true, new_name: args.new_name };
  }

  async deleteFolder(args: {
    folder: string;
    delete_type?: DeleteType;
    mailbox?: string;
  }): Promise<{ success: boolean }> {
    const folderId = await this.resolver.resolve(args.folder, args.mailbox);
    const deleteType = args.delete_type || 'MoveToDeletedItems';
    const soapBody = buildDeleteFolder(folderId, deleteType);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.DeleteFolder);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'DeleteFolder');

    this.resolver.clearCache();

    return { success: true };
  }

  async emptyFolder(args: {
    folder: string;
    delete_sub_folders?: boolean;
    delete_type?: DeleteType;
    mailbox?: string;
  }): Promise<{ success: boolean }> {
    const folderId = await this.resolver.resolve(args.folder, args.mailbox);
    const deleteType = args.delete_type || 'MoveToDeletedItems';
    const deleteSubFolders = args.delete_sub_folders || false;
    const soapBody = buildEmptyFolder(folderId, deleteType, deleteSubFolders);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.EmptyFolder);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'EmptyFolder');

    return { success: true };
  }

  async moveFolder(args: {
    folder: string;
    destination: string;
    mailbox?: string;
  }): Promise<{ success: boolean; new_folder_id: string }> {
    const folderId = await this.resolver.resolve(args.folder, args.mailbox);
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const soapBody = buildMoveFolder(folderId, destId);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.MoveFolder);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'MoveFolder');
    const newId = parseMovedFolderId(msg);

    this.resolver.clearCache();

    return { success: true, new_folder_id: newId };
  }

  async copyFolder(args: {
    folder: string;
    destination: string;
    mailbox?: string;
  }): Promise<{ success: boolean; new_folder_id: string }> {
    const folderId = await this.resolver.resolve(args.folder, args.mailbox);
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const soapBody = buildCopyFolder(folderId, destId);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.CopyFolder);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'CopyFolder');
    const newId = parseMovedFolderId(msg);

    return { success: true, new_folder_id: newId };
  }
}
