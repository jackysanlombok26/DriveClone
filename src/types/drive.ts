export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  size?: number;
  modifiedTime?: string;
  webViewLink?: string;
  iconLink?: string;
  owners?: { displayName?: string; emailAddress?: string }[];
  parents?: string[];
  driveId?: string;
  shortcutDetails?: {
    targetId: string;
    targetMimeType: string;
  };
}

export interface SharedDriveInfo {
  id: string;
  name: string;
}

export interface ScannedFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime?: string;
  webViewLink?: string;
  /** Relative folder path inside the source root (empty array means directly inside root) */
  relativeFolderPath: string[];
  /** Display path including file name */
  relativeFullPath: string;
  sourceFolderId: string;
  isShortcut?: boolean;
}

export interface ScannedFolderNode {
  id: string;
  name: string;
  webViewLink?: string;
  relativePath: string[];
  subfolders: ScannedFolderNode[];
  files: ScannedFile[];
  totalFilesRecursive: number;
  totalFoldersRecursive: number;
  totalSizeRecursive: number;
}

export interface ScanSummary {
  rootFolder: ScannedFolderNode;
  allFolders: {
    id: string;
    name: string;
    relativePath: string[];
  }[];
  allFiles: ScannedFile[];
  totalFolders: number;
  totalFiles: number;
  totalBytes: number;
  ownerName: string;
  scannedAt: string;
}

export type DuplicatePolicy = 'skip' | 'rename' | 'overwrite';

export type CopyItemStatus = 'queued' | 'copying' | 'copied' | 'skipped' | 'failed';

export interface CopyQueueItem {
  file: ScannedFile;
  status: CopyItemStatus;
  copiedFileId?: string;
  copiedWebViewLink?: string;
  errorMessage?: string;
  attempts: number;
  completedAt?: number;
}

export interface CopyJobState {
  status: 'idle' | 'preparing' | 'running' | 'paused' | 'completed' | 'cancelled' | 'error';
  startedAt: number | null;
  finishedAt: number | null;
  destinationRootId: string | null;
  destinationRootLink: string | null;
  resolvedDestinationPath: string;
  foldersCreated: number;
  foldersTotal: number;
  items: CopyQueueItem[];
  sourceSummary?: ScanSummary;
  fatalError?: string;
}

export interface DestinationPreset {
  id: string;
  label: string;
  baseFolderId: string;
  baseFolderName: string;
  pathTemplate: string;
  includeRootFolder: boolean;
  duplicatePolicy: DuplicatePolicy;
}

export interface DefaultDestinationSettings {
  mode: 'picked' | 'custom';
  folderId: string;
  folderName: string;
  folderWebViewLink: string;
  folderTrail: { id: string; name: string; webViewLink: string }[];
  pathTemplate: string;
  includeRootFolder: boolean;
  duplicatePolicy: DuplicatePolicy;
}

export interface TransferHistoryEntry {
  id: string;
  sourceFolderId: string;
  sourceFolderName: string;
  destinationPath: string;
  destinationFolderId: string;
  destinationWebViewLink: string;
  totalFolders: number;
  copiedFiles: number;
  skippedFiles: number;
  failedFiles: number;
  totalBytes: number;
  status: 'completed' | 'partial' | 'cancelled';
  timestamp: string;
}

export type WorkspaceTab = 'cloner' | 'shared' | 'extension' | 'history';
