import { SoapClient } from './soap-client.js';
import {
  buildFindFolder,
  buildGetDistinguishedFolder,
  buildGetFolder,
  buildCreateFolder,
} from './soap-builder.js';
import {
  parseSoapResponse,
  extractResponseMessage,
  parseFolders,
  parseFolderInfo,
} from './soap-parser.js';
import { parseFolderPath, getWellKnownId, isSingleWellKnown } from '../utils/well-known.js';
import { SOAP_ACTIONS } from './types.js';
import type { FolderInfo } from '../utils/types.js';

/**
 * Resolves folder paths to EWS folder IDs and creates paths recursively.
 * Includes an in-memory cache with TTL.
 */
export class FolderResolver {
  private cache = new Map<string, { id: string; expiresAt: number }>();
  private cacheTtlMs = 5 * 60 * 1000; // 5 minutes

  constructor(private client: SoapClient) {}

  /**
   * Resolve a folder path to an EWS folder ID.
   * Throws if the path does not exist.
   */
  async resolve(folderPath: string, mailbox?: string): Promise<string> {
    // Check cache
    const cacheKey = `${mailbox || ''}:${folderPath}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.id;
    }

    // Single well-known alias
    if (isSingleWellKnown(folderPath)) {
      const segments = parseFolderPath(folderPath);
      const distinguished = getWellKnownId(segments[0])!;
      // Resolve distinguished folder to a real ID
      const id = await this.resolveDistinguishedFolder(distinguished, mailbox);
      this.setCache(cacheKey, id);
      return id;
    }

    // Multi-segment path: traverse from msgfolderroot
    const segments = parseFolderPath(folderPath);
    let currentId = await this.resolveDistinguishedFolder('msgfolderroot', mailbox);

    for (const segment of segments) {
      const childId = await this.findChildFolder(currentId, segment, mailbox);
      if (!childId) {
        throw new Error(`Folder path not found: "${folderPath}" (segment "${segment}" not found)`);
      }
      currentId = childId;
    }

    this.setCache(cacheKey, currentId);
    return currentId;
  }

  /**
   * Resolve a folder path, creating it recursively if it doesn't exist.
   * Used for destination paths in move/copy operations.
   */
  async resolveOrCreate(folderPath: string, mailbox?: string): Promise<string> {
    // Check cache
    const cacheKey = `${mailbox || ''}:${folderPath}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.id;
    }

    // Single well-known alias
    if (isSingleWellKnown(folderPath)) {
      const segments = parseFolderPath(folderPath);
      const distinguished = getWellKnownId(segments[0])!;
      const id = await this.resolveDistinguishedFolder(distinguished, mailbox);
      this.setCache(cacheKey, id);
      return id;
    }

    // Multi-segment path: traverse from msgfolderroot, creating as needed
    const segments = parseFolderPath(folderPath);
    let currentId = await this.resolveDistinguishedFolder('msgfolderroot', mailbox);
    let builtPath = '';

    for (const segment of segments) {
      builtPath = builtPath ? `${builtPath}/${segment}` : segment;
      let childId = await this.findChildFolder(currentId, segment, mailbox);

      if (!childId) {
        // Create this segment
        childId = await this.createChildFolder(currentId, segment, mailbox);
        // Invalidate cache for parent path
        this.invalidateCacheForPrefix(`${mailbox || ''}:${builtPath}`);
      }

      currentId = childId;
    }

    this.setCache(cacheKey, currentId);
    return currentId;
  }

  /**
   * List child folders of a given path.
   */
  async listChildren(folderPath: string, mailbox?: string, additionalFields: string[] = [], recursive: boolean = false): Promise<FolderInfo[]> {
    console.error(`[FolderResolver] listChildren called for: ${folderPath}, recursive: ${recursive}`);
    let parentId: string;

    if (isSingleWellKnown(folderPath)) {
      const segments = parseFolderPath(folderPath);
      const distinguished = getWellKnownId(segments[0])!;
      console.error(`[FolderResolver] Resolving well-known folder: ${distinguished}`);
      parentId = await this.resolveDistinguishedFolder(distinguished, mailbox);
    } else {
      console.error(`[FolderResolver] Resolving path: ${folderPath}`);
      parentId = await this.resolve(folderPath, mailbox);
    }

    console.error(`[FolderResolver] Parent ID resolved: ${parentId}`);
    
    // For recursive search, we need parent_folder_id to build correct paths
    const fieldsForRequest = recursive && !additionalFields.includes('parent_id')
      ? [...additionalFields, 'parent_id']
      : additionalFields;
    
    const soapBody = buildFindFolder(parentId, fieldsForRequest, mailbox, recursive);
    console.error(`[FolderResolver] Sending FindFolder request`);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.FindFolder);
    console.error(`[FolderResolver] Response received, parsing...`);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'FindFolder');
    const parentPath = folderPath === 'msgfolderroot' ? '' : folderPath;
    
    // For recursive search, build a folder map and resolve paths correctly
    if (recursive) {
      return this.parseFoldersRecursive(msg, parentPath, parentId, additionalFields);
    }
    
    return parseFolders(msg, parentPath, additionalFields);
  }

  /**
   * Parse folders recursively with correct path building.
   */
  private parseFoldersRecursive(responseMessage: any, parentPath: string, rootFolderId: string, requestedFields: string[]): FolderInfo[] {
    const rootFolder = responseMessage['m:RootFolder'];
    if (!rootFolder) return [];

    const folders = rootFolder['t:Folders']?.['t:Folder'];
    if (!folders) return [];

    const arr = Array.isArray(folders) ? folders : [folders];
    
    // Build a map of folder ID -> folder data
    const folderMap = new Map<string, any>();
    for (const f of arr) {
      const id = f['t:FolderId']?.['@_Id'];
      if (id) {
        folderMap.set(id, f);
      }
    }
    
    // Add root folder to map
    folderMap.set(rootFolderId, {
      't:FolderId': { '@_Id': rootFolderId },
      't:DisplayName': parentPath.split('/').pop() || '',
    });
    
    // Build paths for all folders
    const pathCache = new Map<string, string>();
    pathCache.set(rootFolderId, parentPath);
    
    const buildPath = (folderId: string): string => {
      if (pathCache.has(folderId)) {
        return pathCache.get(folderId)!;
      }
      
      const folder = folderMap.get(folderId);
      if (!folder) return '';
      
      const parentId = folder['t:ParentFolderId']?.['@_Id'];
      if (!parentId) return '';
      
      const parentPath = buildPath(parentId);
      const name = folder['t:DisplayName'] || '';
      const fullPath = parentPath ? `${parentPath}/${name}` : name;
      
      pathCache.set(folderId, fullPath);
      return fullPath;
    };
    
    // Parse all folders with correct paths
    return arr.map(f => {
      const id = f['t:FolderId']?.['@_Id'];
      const path = id ? buildPath(id) : '';
      // Use original requestedFields - don't add 'name' to response unless explicitly requested
      return parseFolderInfo(f, path, requestedFields);
    });
  }

  /**
   * Get the root folder ID (msgfolderroot) and cache it.
   * This is used to detect when we've reached the root while building paths.
   */
  private async getRootFolderId(mailbox?: string): Promise<string> {
    const cacheKey = `${mailbox || ''}:__root_folder_id__`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.id;
    }

    console.error(`[FolderResolver] Fetching msgfolderroot ID`);
    const rootId = await this.resolveDistinguishedFolder('msgfolderroot', mailbox);
    this.setCache(cacheKey, rootId);
    console.error(`[FolderResolver] Cached msgfolderroot ID: ${rootId}`);
    return rootId;
  }

  /**
   * Get the path of a folder by its ID.
   * Returns the full path from root to the folder.
   */
  async getFolderPath(folderId: string, mailbox?: string): Promise<string> {
    console.error(`[FolderResolver] getFolderPath called for ID: ${folderId}`);
    
    // Check cache
    const cacheKey = `${mailbox || ''}:__path__:${folderId}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      console.error(`[FolderResolver] Using cached path`);
      return cached.id; // id field stores the path in this case
    }

    const pathParts: string[] = [];
    let currentId = folderId;
    const visitedIds = new Set<string>();
    
    // Walk up the folder hierarchy
    while (currentId && !visitedIds.has(currentId)) {
      visitedIds.add(currentId);
      
      const soapBody = buildGetFolder(currentId, ['parent_id', 'name']);
      const response = await this.client.send(soapBody, SOAP_ACTIONS.GetFolder);
      const parsed = parseSoapResponse(response);
      const msg = extractResponseMessage(parsed, 'GetFolder');
      
      const folders = msg['m:Folders'];
      if (!folders) break;
      
      const folder = folders['t:Folder'];
      const arr = Array.isArray(folder) ? folder : [folder];
      const folderData = arr[0];
      
      if (!folderData) {
        console.error(`[FolderResolver] No folder data found`);
        break;
      }
      
      console.error(`[FolderResolver] Folder data keys:`, Object.keys(folderData));
      
      const displayName = folderData['t:DisplayName'];
      const parentId = folderData['t:ParentFolderId']?.['@_Id'];
      
      console.error(`[FolderResolver] displayName: "${displayName}", parentId: ${parentId}`);
      
      // Stop if displayName is empty or parentId equals currentId (self-referencing root)
      if (!displayName || parentId === currentId) {
        console.error(`[FolderResolver] Reached root, stopping path resolution`);
        break;
      }
      
      // Stop if we reached the msgfolderroot (cached root folder ID)
      const rootFolderId = await this.getRootFolderId(mailbox);
      if (currentId === rootFolderId) {
        console.error(`[FolderResolver] Reached msgfolderroot, stopping path resolution`);
        break;
      }
      
      pathParts.unshift(displayName);
      
      if (!parentId) break;
      
      currentId = parentId;
    }
    
    const path = pathParts.join('/');
    console.error(`[FolderResolver] Resolved path: ${path}`);
    
    // Cache the result
    this.setCache(cacheKey, path);
    
    return path;
  }

  private async resolveDistinguishedFolder(distinguishedId: string, mailbox?: string): Promise<string> {
    console.error(`[FolderResolver] resolveDistinguishedFolder: ${distinguishedId}`);
    const cacheKey = `${mailbox || ''}:__distinguished__:${distinguishedId}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      console.error(`[FolderResolver] Using cached ID`);
      return cached.id;
    }

    const soapBody = buildGetDistinguishedFolder(distinguishedId, [], mailbox);
    console.error(`[FolderResolver] Sending GetFolder request`);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.GetFolder);
    console.error(`[FolderResolver] GetFolder response received`);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'GetFolder');

    const folders = msg['m:Folders'];
    if (!folders) throw new Error(`Cannot resolve distinguished folder: ${distinguishedId}`);

    const folder = folders['t:Folder'];
    const arr = Array.isArray(folder) ? folder : [folder];
    const id = arr[0]?.['t:FolderId']?.['@_Id'];
    if (!id) throw new Error(`Cannot resolve distinguished folder: ${distinguishedId}`);

    console.error(`[FolderResolver] Resolved to ID: ${id}`);
    this.setCache(cacheKey, id);
    return id;
  }

  private async findChildFolder(parentId: string, childName: string, mailbox?: string): Promise<string | null> {
    const soapBody = buildFindFolder(parentId, [], mailbox);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.FindFolder);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'FindFolder');

    const rootFolder = msg['m:RootFolder'];
    if (!rootFolder) return null;

    const folders = rootFolder['t:Folders']?.['t:Folder'];
    if (!folders) return null;

    const arr = Array.isArray(folders) ? folders : [folders];
    // Case-insensitive comparison for folder names
    const childNameLower = childName.toLowerCase();
    for (const f of arr) {
      const displayName = f['t:DisplayName'];
      if (displayName && displayName.toLowerCase() === childNameLower) {
        return f['t:FolderId']?.['@_Id'] || null;
      }
    }

    return null;
  }

  private async createChildFolder(parentId: string, name: string, mailbox?: string): Promise<string> {
    const soapBody = buildCreateFolder(name, parentId);
    const response = await this.client.send(soapBody, SOAP_ACTIONS.CreateFolder);
    const parsed = parseSoapResponse(response);
    const msg = extractResponseMessage(parsed, 'CreateFolder');

    const folders = msg['m:Folders'];
    if (!folders) throw new Error(`Failed to create folder: ${name}`);

    const folder = folders['t:Folder'];
    const arr = Array.isArray(folder) ? folder : [folder];
    const id = arr[0]?.['t:FolderId']?.['@_Id'];
    if (!id) throw new Error(`Failed to create folder: ${name}`);

    return id;
  }

  private setCache(key: string, id: string): void {
    this.cache.set(key, { id, expiresAt: Date.now() + this.cacheTtlMs });
  }

  private invalidateCacheForPrefix(prefix: string): void {
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
      }
    }
  }

  /**
   * Clear the entire cache.
   */
  clearCache(): void {
    this.cache.clear();
  }
}
