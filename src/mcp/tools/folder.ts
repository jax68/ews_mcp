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
import type { DeleteType, FolderAdditionalField, FolderInfo } from '../utils/types.js';

export class FolderTools {
  constructor(
    private client: SoapClient,
    private resolver: FolderResolver
  ) {}

  /**
   * list_folders: List child folders of a given path.
   */
  async listFolders(args: {
    folder?: string;
    additional_fields?: FolderAdditionalField[];
    mailbox?: string;
  }): Promise<{ folders: FolderInfo[]; total_count: number; returned_count: number }> {
    console.error(`[FolderTools] listFolders called with:`, JSON.stringify(args));
    const parentPath = args.folder || 'msgfolderroot';
    console.error(`[FolderTools] Resolving parent path: ${parentPath}`);
    const children = await this.resolver.listChildren(parentPath, args.mailbox);
    console.error(`[FolderTools] Found ${children.length} children`);

    return {
      folders: children,
      total_count: children.length,
      returned_count: children.length,
    };
  }

  /**
   * create_folder: Create a folder (recursively creates missing parents).
   */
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

  /**
   * rename_folder: Rename a folder (change its display name).
   */
  async renameFolder(args: {
    folder: string;
    new_name: string;
    mailbox?: string;
  }): Promise<{ success: boolean; new_name: string }> {
    const folderId = await this.resolver.resolve(args.folder, args.mailbox);
    const soapBody = buildUpdateFolderDisplayName(folderId, args.new_name);
    const response = await this.client.send(soapBody, args.mailbox);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'UpdateFolder');

    // Invalidate cache for this path
    this.resolver.clearCache();

    return { success: true, new_name: args.new_name };
  }

  /**
   * delete_folder: Delete a folder.
   */
  async deleteFolder(args: {
    folder: string;
    delete_type?: DeleteType;
    mailbox?: string;
  }): Promise<{ success: boolean }> {
    const folderId = await this.resolver.resolve(args.folder, args.mailbox);
    const deleteType = args.delete_type || 'MoveToDeletedItems';
    const soapBody = buildDeleteFolder(folderId, deleteType);
    const response = await this.client.send(soapBody, args.mailbox);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'DeleteFolder');

    this.resolver.clearCache();

    return { success: true };
  }

  /**
   * empty_folder: Remove all items (and optionally subfolders) from a folder.
   */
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
    const response = await this.client.send(soapBody, args.mailbox);
    const parsed = parseSoapResponse(response);
    extractResponseMessage(parsed, 'EmptyFolder');

    return { success: true };
  }

  /**
   * move_folder: Move a folder to a destination path (creates destination if needed).
   */
  async moveFolder(args: {
    folder: string;
    destination: string;
    mailbox?: string;
  }): Promise<{ success: boolean; new_folder_id: string }> {
    const folderId = await this.resolver.resolve(args.folder, args.mailbox);
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const soapBody = buildMoveFolder(folderId, destId);
    const response = await this.client.send(soapBody, args.mailbox);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'MoveFolder');
    const newId = parseMovedFolderId(msg);

    this.resolver.clearCache();

    return { success: true, new_folder_id: newId };
  }

  /**
   * copy_folder: Copy a folder to a destination path (creates destination if needed).
   */
  async copyFolder(args: {
    folder: string;
    destination: string;
    mailbox?: string;
  }): Promise<{ success: boolean; new_folder_id: string }> {
    const folderId = await this.resolver.resolve(args.folder, args.mailbox);
    const destId = await this.resolver.resolveOrCreate(args.destination, args.mailbox);
    const soapBody = buildCopyFolder(folderId, destId);
    const response = await this.client.send(soapBody, args.mailbox);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'CopyFolder');
    const newId = parseMovedFolderId(msg);

    return { success: true, new_folder_id: newId };
  }
}
