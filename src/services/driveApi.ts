import type {
  DriveItem,
  DuplicatePolicy,
  ScannedFile,
  ScannedFolderNode,
  ScanSummary,
  SharedDriveInfo,
} from '../types/drive';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';
export const SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';

export class DriveApiError extends Error {
  status: number;
  reason?: string;

  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.reason = reason;
  }
}

/**
 * Extracts a Google Drive folder ID from any standard Drive URL or raw ID string.
 */
export function extractFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match /folders/<id>
  const folderPathMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderPathMatch?.[1]) return folderPathMatch[1];

  // Match ?id=<id> or &id=<id>
  const queryIdMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryIdMatch?.[1]) return queryIdMatch[1];

  // Match /d/<id>
  const filePathMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (filePathMatch?.[1]) return filePathMatch[1];

  // Match raw folder ID (alphanumeric, -, _)
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Parses custom destination path template with dynamic tokens.
 * Example: "Client Projects / {YYYY-MM-DD} / {SourceName}"
 */
export function resolvePathSegments(
  pathTemplate: string,
  sourceFolderName: string,
  includeRootFolder: boolean
): string[] {
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const dateStr = `${yyyy}-${mm}-${dd}`;

  const replaced = pathTemplate
    .replace(/\{SourceName\}/gi, sourceFolderName)
    .replace(/\{YYYY-MM-DD\}/gi, dateStr)
    .replace(/\{YYYY\}/gi, yyyy)
    .replace(/\{MM\}/gi, mm)
    .replace(/\{DD\}/gi, dd);

  const segments = replaced
    .split(/[\\/]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.' && s !== '..');

  const alreadyContainsSource = /\{SourceName\}/i.test(pathTemplate);
  if (includeRootFolder && !alreadyContainsSource) {
    segments.push(sourceFolderName);
  }

  return segments;
}

async function driveFetch<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) {
    let message = `Google Drive API error (${response.status})`;
    let reason: string | undefined;
    try {
      const errBody = await response.json();
      if (errBody?.error?.message) {
        message = errBody.error.message;
      }
      if (errBody?.error?.errors?.[0]?.reason) {
        reason = errBody.error.errors[0].reason;
      }
    } catch {
      // ignore json parse failure
    }
    throw new DriveApiError(message, response.status, reason);
  }

  if (response.status === 204) {
    return {} as T;
  }

  return (await response.json()) as T;
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function getDriveFileMetadata(
  token: string,
  fileId: string,
  signal?: AbortSignal
): Promise<DriveItem> {
  const fields =
    'id,name,mimeType,size,modifiedTime,webViewLink,iconLink,owners(displayName,emailAddress),parents,driveId,shortcutDetails(targetId,targetMimeType)';
  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=${encodeURIComponent(
    fields
  )}&supportsAllDrives=true`;
  const data = await driveFetch<DriveItem>(url, token, { signal });
  return {
    ...data,
    size: data.size ? Number(data.size) : 0,
  };
}

export async function listSharedFolders(
  token: string,
  searchQuery = ''
): Promise<DriveItem[]> {
  const filters = [
    `mimeType = '${FOLDER_MIME}'`,
    'trashed = false',
    'sharedWithMe = true',
  ];
  if (searchQuery.trim()) {
    filters.push(`name contains '${escapeDriveQueryValue(searchQuery.trim())}'`);
  }

  const params = new URLSearchParams({
    q: filters.join(' and '),
    fields:
      'files(id,name,mimeType,modifiedTime,webViewLink,owners(displayName,emailAddress),shortcutDetails(targetId,targetMimeType))',
    pageSize: '60',
    orderBy: 'modifiedTime desc',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await driveFetch<{ files?: DriveItem[] }>(
    `${DRIVE_API_BASE}/files?${params.toString()}`,
    token
  );
  return data.files ?? [];
}

export async function listSharedDrives(token: string): Promise<SharedDriveInfo[]> {
  try {
    const params = new URLSearchParams({
      pageSize: '30',
      fields: 'drives(id,name)',
    });
    const data = await driveFetch<{ drives?: SharedDriveInfo[] }>(
      `${DRIVE_API_BASE}/drives?${params.toString()}`,
      token
    );
    return data.drives ?? [];
  } catch {
    // Personal Google accounts without Shared Drives may return empty or 403
    return [];
  }
}

export async function listMyDriveFolders(
  token: string,
  parentId = 'root'
): Promise<DriveItem[]> {
  const q = `'${escapeDriveQueryValue(parentId)}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
    pageSize: '100',
    orderBy: 'name',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await driveFetch<{ files?: DriveItem[] }>(
    `${DRIVE_API_BASE}/files?${params.toString()}`,
    token
  );
  return data.files ?? [];
}

export async function searchMyDriveFolders(
  token: string,
  query: string
): Promise<DriveItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return listMyDriveFolders(token, 'root');

  const q = `mimeType = '${FOLDER_MIME}' and trashed = false and 'me' in owners and name contains '${escapeDriveQueryValue(
    trimmed
  )}'`;
  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink,parents)',
    pageSize: '50',
    orderBy: 'modifiedTime desc',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await driveFetch<{ files?: DriveItem[] }>(
    `${DRIVE_API_BASE}/files?${params.toString()}`,
    token
  );
  return data.files ?? [];
}

export async function getFolderBreadcrumbTrail(
  token: string,
  folderId: string
): Promise<{ id: string; name: string; webViewLink: string }[]> {
  if (!folderId || folderId === 'root') {
    return [{ id: 'root', name: 'My Drive', webViewLink: 'https://drive.google.com/drive/my-drive' }];
  }

  const chain: { id: string; name: string; webViewLink: string }[] = [];
  const visited = new Set<string>();
  let currentId: string | undefined = folderId;

  // Walk up parent chain safely (max 12 levels)
  for (let depth = 0; depth < 12 && currentId; depth += 1) {
    if (visited.has(currentId)) break;
    visited.add(currentId);

    const meta = await getDriveFileMetadata(token, currentId);
    if (depth === 0 && meta.mimeType !== FOLDER_MIME) {
      throw new Error(`Item "${meta.name}" bukan sebuah folder Google Drive.`);
    }

    // Stop if we reached the user's My Drive root folder
    if (!meta.parents || meta.parents.length === 0) {
      if (meta.name === 'My Drive' || meta.name === 'Drive Saya') {
        break;
      }
      chain.unshift({
        id: meta.id,
        name: meta.name,
        webViewLink: meta.webViewLink || `https://drive.google.com/drive/folders/${meta.id}`,
      });
      break;
    }

    chain.unshift({
      id: meta.id,
      name: meta.name,
      webViewLink: meta.webViewLink || `https://drive.google.com/drive/folders/${meta.id}`,
    });
    currentId = meta.parents[0];
  }

  return [
    { id: 'root', name: 'My Drive', webViewLink: 'https://drive.google.com/drive/my-drive' },
    ...chain,
  ];
}

export async function listChildrenOfFolder(
  token: string,
  folderId: string,
  signal?: AbortSignal
): Promise<DriveItem[]> {
  const allItems: DriveItem[] = [];
  let pageToken: string | undefined;

  do {
    if (signal?.aborted) {
      throw new DOMException('Pemindaian dibatalkan', 'AbortError');
    }

    const q = `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`;
    const params = new URLSearchParams({
      q,
      fields:
        'nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink,iconLink,shortcutDetails(targetId,targetMimeType))',
      pageSize: '1000',
      orderBy: 'folder,name',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    const res = await driveFetch<{ files?: DriveItem[]; nextPageToken?: string }>(
      `${DRIVE_API_BASE}/files?${params.toString()}`,
      token,
      { signal }
    );

    if (res.files) {
      for (const item of res.files) {
        allItems.push({
          ...item,
          size: item.size ? Number(item.size) : 0,
        });
      }
    }
    pageToken = res.nextPageToken;
  } while (pageToken);

  return allItems;
}

export interface ScanProgressUpdate {
  foldersScanned: number;
  filesFound: number;
  currentFolderName: string;
}

/**
 * Recursively scans an entire Google Drive folder tree, including all nested subfolders
 * and resolving Google Drive shortcuts safely without infinite cycles.
 */
export async function scanFolderTree(
  token: string,
  inputFolderId: string,
  onProgress?: (progress: ScanProgressUpdate) => void,
  signal?: AbortSignal
): Promise<ScanSummary> {
  let rootMeta = await getDriveFileMetadata(token, inputFolderId, signal);

  // Follow shortcut if root itself is a shortcut to a folder
  if (
    rootMeta.mimeType === SHORTCUT_MIME &&
    rootMeta.shortcutDetails?.targetMimeType === FOLDER_MIME &&
    rootMeta.shortcutDetails.targetId
  ) {
    rootMeta = await getDriveFileMetadata(token, rootMeta.shortcutDetails.targetId, signal);
  }

  if (rootMeta.mimeType !== FOLDER_MIME) {
    throw new Error(
      `Item "${rootMeta.name}" bukan sebuah folder Google Drive. Masukkan tautan atau ID folder induk.`
    );
  }

  const visitedFolderIds = new Set<string>();
  const allFolders: { id: string; name: string; relativePath: string[] }[] = [];
  const allFiles: ScannedFile[] = [];
  let foldersScanned = 0;

  async function walk(
    folderId: string,
    folderName: string,
    webViewLink: string | undefined,
    relativePath: string[]
  ): Promise<ScannedFolderNode> {
    if (signal?.aborted) {
      throw new DOMException('Pemindaian dibatalkan', 'AbortError');
    }

    visitedFolderIds.add(folderId);
    foldersScanned += 1;

    if (relativePath.length > 0) {
      allFolders.push({ id: folderId, name: folderName, relativePath });
    }

    onProgress?.({
      foldersScanned,
      filesFound: allFiles.length,
      currentFolderName: folderName,
    });

    const children = await listChildrenOfFolder(token, folderId, signal);
    const subfolders: ScannedFolderNode[] = [];
    const files: ScannedFile[] = [];

    for (const child of children) {
      if (signal?.aborted) {
        throw new DOMException('Pemindaian dibatalkan', 'AbortError');
      }

      // Direct subfolder
      if (child.mimeType === FOLDER_MIME) {
        if (!visitedFolderIds.has(child.id)) {
          const childNode = await walk(child.id, child.name, child.webViewLink, [
            ...relativePath,
            child.name,
          ]);
          subfolders.push(childNode);
        }
        continue;
      }

      // Shortcut pointing to folder or file
      if (child.mimeType === SHORTCUT_MIME && child.shortcutDetails?.targetId) {
        const targetId = child.shortcutDetails.targetId;
        const targetMime = child.shortcutDetails.targetMimeType;

        if (targetMime === FOLDER_MIME) {
          if (!visitedFolderIds.has(targetId)) {
            const childNode = await walk(targetId, child.name, child.webViewLink, [
              ...relativePath,
              child.name,
            ]);
            subfolders.push(childNode);
          }
          continue;
        }

        // Shortcut to a file: resolve metadata so we copy the actual target file
        try {
          const targetMeta = await getDriveFileMetadata(token, targetId, signal);
          const scannedFile: ScannedFile = {
            id: targetMeta.id,
            name: child.name || targetMeta.name,
            mimeType: targetMeta.mimeType,
            size: targetMeta.size ?? 0,
            modifiedTime: targetMeta.modifiedTime,
            webViewLink: targetMeta.webViewLink,
            relativeFolderPath: relativePath,
            relativeFullPath: [...relativePath, child.name || targetMeta.name].join('/'),
            sourceFolderId: folderId,
            isShortcut: true,
          };
          files.push(scannedFile);
          allFiles.push(scannedFile);
        } catch {
          // If shortcut target is inaccessible, skip gracefully
        }
        continue;
      }

      // Regular file or Google Workspace doc
      const scannedFile: ScannedFile = {
        id: child.id,
        name: child.name,
        mimeType: child.mimeType,
        size: child.size ?? 0,
        modifiedTime: child.modifiedTime,
        webViewLink: child.webViewLink,
        relativeFolderPath: relativePath,
        relativeFullPath: [...relativePath, child.name].join('/'),
        sourceFolderId: folderId,
      };
      files.push(scannedFile);
      allFiles.push(scannedFile);
    }

    onProgress?.({
      foldersScanned,
      filesFound: allFiles.length,
      currentFolderName: folderName,
    });

    const totalFilesRecursive =
      files.length + subfolders.reduce((acc, sf) => acc + sf.totalFilesRecursive, 0);
    const totalFoldersRecursive =
      subfolders.length + subfolders.reduce((acc, sf) => acc + sf.totalFoldersRecursive, 0);
    const totalSizeRecursive =
      files.reduce((acc, f) => acc + f.size, 0) +
      subfolders.reduce((acc, sf) => acc + sf.totalSizeRecursive, 0);

    return {
      id: folderId,
      name: folderName,
      webViewLink,
      relativePath,
      subfolders,
      files,
      totalFilesRecursive,
      totalFoldersRecursive,
      totalSizeRecursive,
    };
  }

  const rootFolder = await walk(rootMeta.id, rootMeta.name, rootMeta.webViewLink, []);

  return {
    rootFolder,
    allFolders,
    allFiles,
    totalFolders: rootFolder.totalFoldersRecursive + 1, // include root itself
    totalFiles: allFiles.length,
    totalBytes: rootFolder.totalSizeRecursive,
    ownerName:
      rootMeta.owners?.[0]?.displayName ||
      rootMeta.owners?.[0]?.emailAddress ||
      'Shared Drive / Tim',
    scannedAt: new Date().toISOString(),
  };
}

/**
 * Finds an existing subfolder by exact name inside parentId, or creates it if missing.
 */
export async function findOrCreateFolder(
  token: string,
  parentId: string,
  folderName: string,
  signal?: AbortSignal
): Promise<{ id: string; webViewLink: string; created: boolean }> {
  const q = `'${escapeDriveQueryValue(parentId)}' in parents and name = '${escapeDriveQueryValue(
    folderName
  )}' and mimeType = '${FOLDER_MIME}' and trashed = false`;

  const searchParams = new URLSearchParams({
    q,
    fields: 'files(id,name,webViewLink)',
    pageSize: '1',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const existing = await driveFetch<{ files?: { id: string; webViewLink?: string }[] }>(
    `${DRIVE_API_BASE}/files?${searchParams.toString()}`,
    token,
    { signal }
  );

  if (existing.files && existing.files.length > 0) {
    const found = existing.files[0];
    return {
      id: found.id,
      webViewLink: found.webViewLink || `https://drive.google.com/drive/folders/${found.id}`,
      created: false,
    };
  }

  const created = await driveFetch<{ id: string; webViewLink?: string }>(
    `${DRIVE_API_BASE}/files?fields=id,webViewLink&supportsAllDrives=true`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        name: folderName,
        mimeType: FOLDER_MIME,
        parents: [parentId],
      }),
      signal,
    }
  );

  return {
    id: created.id,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
    created: true,
  };
}

/**
 * Resolves a sequence of folder names starting from baseParentId, creating any missing folders.
 */
export async function ensureFolderPath(
  token: string,
  baseParentId: string,
  segments: string[],
  signal?: AbortSignal
): Promise<{ id: string; webViewLink: string }> {
  let currentId = baseParentId || 'root';
  let currentLink =
    currentId === 'root'
      ? 'https://drive.google.com/drive/my-drive'
      : `https://drive.google.com/drive/folders/${currentId}`;

  for (const segment of segments) {
    if (signal?.aborted) {
      throw new DOMException('Proses dibatalkan', 'AbortError');
    }
    const folder = await findOrCreateFolder(token, currentId, segment, signal);
    currentId = folder.id;
    currentLink = folder.webViewLink;
  }

  return { id: currentId, webViewLink: currentLink };
}

/**
 * Lists existing non-folder filenames inside a destination folder to detect duplicates quickly.
 */
export async function listExistingFilesMap(
  token: string,
  folderId: string,
  signal?: AbortSignal
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  let pageToken: string | undefined;

  do {
    const q = `'${escapeDriveQueryValue(folderId)}' in parents and mimeType != '${FOLDER_MIME}' and trashed = false`;
    const params = new URLSearchParams({
      q,
      fields: 'nextPageToken,files(id,name)',
      pageSize: '1000',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const res = await driveFetch<{ files?: { id: string; name: string }[]; nextPageToken?: string }>(
      `${DRIVE_API_BASE}/files?${params.toString()}`,
      token,
      { signal }
    );
    for (const f of res.files ?? []) {
      map.set(f.name, f.id);
    }
    pageToken = res.nextPageToken;
  } while (pageToken);

  return map;
}

function buildRenamedFileName(originalName: string, existingNames: Map<string, string>): string {
  const dotIndex = originalName.lastIndexOf('.');
  const hasExt = dotIndex > 0 && dotIndex < originalName.length - 1;
  const base = hasExt ? originalName.slice(0, dotIndex) : originalName;
  const ext = hasExt ? originalName.slice(dotIndex) : '';

  let counter = 1;
  let candidate = `${base} (copy)${ext}`;
  while (existingNames.has(candidate)) {
    counter += 1;
    candidate = `${base} (copy ${counter})${ext}`;
  }
  return candidate;
}

async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Proses dibatalkan', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Proses dibatalkan', 'AbortError'));
      },
      { once: true }
    );
  });
}

/**
 * Copies a single file to targetParentId with duplicate handling and exponential backoff retry.
 */
export async function copySingleFile(
  token: string,
  file: ScannedFile,
  targetParentId: string,
  duplicatePolicy: DuplicatePolicy,
  existingFilesMap: Map<string, string>,
  signal?: AbortSignal
): Promise<{
  status: 'copied' | 'skipped';
  copiedFileId?: string;
  copiedWebViewLink?: string;
  attempts: number;
}> {
  let targetName = file.name;
  const existingId = existingFilesMap.get(file.name);

  if (existingId) {
    if (duplicatePolicy === 'skip') {
      return { status: 'skipped', attempts: 1 };
    }
    if (duplicatePolicy === 'rename') {
      targetName = buildRenamedFileName(file.name, existingFilesMap);
    } else if (duplicatePolicy === 'overwrite') {
      // Move old duplicate to trash before copying replacement
      await driveFetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(existingId)}?supportsAllDrives=true`,
        token,
        {
          method: 'PATCH',
          body: JSON.stringify({ trashed: true }),
          signal,
        }
      );
      existingFilesMap.delete(file.name);
    }
  }

  const maxAttempts = 4;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (signal?.aborted) {
      throw new DOMException('Proses dibatalkan', 'AbortError');
    }

    try {
      const copied = await driveFetch<{ id: string; webViewLink?: string }>(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(
          file.id
        )}/copy?fields=id,webViewLink&supportsAllDrives=true`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            name: targetName,
            parents: [targetParentId],
          }),
          signal,
        }
      );

      existingFilesMap.set(targetName, copied.id);
      return {
        status: 'copied',
        copiedFileId: copied.id,
        copiedWebViewLink:
          copied.webViewLink || `https://drive.google.com/file/d/${copied.id}/view`,
        attempts: attempt,
      };
    } catch (err) {
      lastError = err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }

      const isRetryable =
        err instanceof DriveApiError &&
        (err.status === 429 ||
          err.status >= 500 ||
          (err.status === 403 &&
            (err.reason === 'rateLimitExceeded' ||
              err.reason === 'userRateLimitExceeded' ||
              err.reason === 'sharingRateLimitExceeded')));

      if (!isRetryable || attempt === maxAttempts) {
        throw err;
      }

      const backoffMs = Math.min(8000, 600 * Math.pow(2, attempt - 1)) + Math.random() * 400;
      await sleepWithAbort(backoffMs, signal);
    }
  }

  throw lastError;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function getFriendlyFileType(mimeType: string): string {
  if (mimeType === FOLDER_MIME) return 'Folder';
  if (mimeType.startsWith('image/')) return 'Foto';
  if (mimeType.startsWith('video/')) return 'Video';
  if (mimeType.startsWith('audio/')) return 'Audio';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Docs';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheets';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType.includes('zip') || mimeType.includes('rar') || mimeType.includes('tar')) return 'Arsip';
  return 'File';
}
