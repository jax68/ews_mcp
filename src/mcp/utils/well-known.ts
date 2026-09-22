/**
 * Maps user-friendly folder aliases to EWS DistinguishedFolderId values.
 * Single-component paths that match these aliases are resolved without traversal.
 */
export const WELL_KNOWN_FOLDERS: Record<string, string> = {
  inbox: 'inbox',
  sent_items: 'sentitems',
  drafts: 'drafts',
  deleted_items: 'deleteditems',
  junk_email: 'junkemail',
  outbox: 'outbox',
  calendar: 'calendar',
  contacts: 'contacts',
  tasks: 'tasks',
  msgfolderroot: 'msgfolderroot',
  root: 'root',
  search_folders: 'searchfolders',
};

export function isWellKnown(name: string): boolean {
  return name.toLowerCase() in WELL_KNOWN_FOLDERS;
}

export function getWellKnownId(name: string): string | undefined {
  return WELL_KNOWN_FOLDERS[name.toLowerCase()];
}

/**
 * Parse a folder path like "Подразделения/Отдел кадров" into segments.
 */
export function parseFolderPath(path: string): string[] {
  return path.split('/').filter(s => s.length > 0);
}

/**
 * Check if a path is a single well-known alias.
 */
export function isSingleWellKnown(path: string): boolean {
  const segments = parseFolderPath(path);
  return segments.length === 1 && isWellKnown(segments[0]);
}
