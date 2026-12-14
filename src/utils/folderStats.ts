import type { CopyQueueItem, ScannedFolderNode, ScanSummary } from '../types/drive';

export interface DirectoryStatRow {
  id: string;
  relativeKey: string;
  name: string;
  displayPath: string;
  depth: number;
  directFiles: number;
  directBytes: number;
  recursiveFiles: number;
  recursiveBytes: number;
  hasSubfolders: boolean;
}

export interface DirectoryComparisonRow {
  relativeKey: string;
  displayPath: string;
  depth: number;
  sourceFiles: number;
  sourceBytes: number;
  copiedFiles: number;
  copiedBytes: number;
  skippedFiles: number;
  skippedBytes: number;
  failedFiles: number;
  failedBytes: number;
  matchStatus: 'match' | 'match_with_skip' | 'mismatch';
}

export interface ComparisonTotals {
  sourceFolders: number;
  sourceFiles: number;
  sourceBytes: number;
  destFolders: number;
  copiedFiles: number;
  copiedBytes: number;
  skippedFiles: number;
  skippedBytes: number;
  failedFiles: number;
  failedBytes: number;
  accountedFiles: number;
  accountedBytes: number;
  isFullyMatched: boolean;
}

/**
 * Flattens a ScannedFolderNode tree into an ordered list of directories with
 * direct file counts, direct byte sizes, and recursive totals.
 */
export function buildDirectoryStats(rootFolder: ScannedFolderNode): DirectoryStatRow[] {
  const rows: DirectoryStatRow[] = [];

  function traverse(node: ScannedFolderNode, depth: number) {
    const relativeKey = node.relativePath.join('/');
    const directBytes = node.files.reduce((sum, f) => sum + (f.size || 0), 0);

    rows.push({
      id: node.id,
      relativeKey,
      name: node.name,
      displayPath:
        depth === 0 ? `${node.name} (Folder Induk)` : node.relativePath.join(' / '),
      depth,
      directFiles: node.files.length,
      directBytes,
      recursiveFiles: node.totalFilesRecursive,
      recursiveBytes: node.totalSizeRecursive,
      hasSubfolders: node.subfolders.length > 0,
    });

    for (const sub of node.subfolders) {
      traverse(sub, depth + 1);
    }
  }

  traverse(rootFolder, 0);
  return rows;
}

/**
 * Builds a directory-by-directory SUMBER vs TUJUAN comparison and grand totals
 * from the scanned source summary and the live/completed copy queue items.
 */
export function buildSourceDestinationComparison(
  scanSummary: ScanSummary,
  items: CopyQueueItem[],
  destFoldersCreated: number
): { rows: DirectoryComparisonRow[]; totals: ComparisonTotals } {
  const dirStats = buildDirectoryStats(scanSummary.rootFolder);

  const destByDir = new Map<
    string,
    {
      copiedFiles: number;
      copiedBytes: number;
      skippedFiles: number;
      skippedBytes: number;
      failedFiles: number;
      failedBytes: number;
    }
  >();

  for (const item of items) {
    const key = item.file.relativeFolderPath.join('/');
    let bucket = destByDir.get(key);
    if (!bucket) {
      bucket = {
        copiedFiles: 0,
        copiedBytes: 0,
        skippedFiles: 0,
        skippedBytes: 0,
        failedFiles: 0,
        failedBytes: 0,
      };
      destByDir.set(key, bucket);
    }

    const sz = item.file.size || 0;
    if (item.status === 'copied') {
      bucket.copiedFiles += 1;
      bucket.copiedBytes += sz;
    } else if (item.status === 'skipped') {
      bucket.skippedFiles += 1;
      bucket.skippedBytes += sz;
    } else if (item.status === 'failed') {
      bucket.failedFiles += 1;
      bucket.failedBytes += sz;
    }
  }

  const rows: DirectoryComparisonRow[] = dirStats.map((dir) => {
    const dest = destByDir.get(dir.relativeKey) ?? {
      copiedFiles: 0,
      copiedBytes: 0,
      skippedFiles: 0,
      skippedBytes: 0,
      failedFiles: 0,
      failedBytes: 0,
    };

    let matchStatus: DirectoryComparisonRow['matchStatus'] = 'mismatch';
    if (dest.failedFiles === 0 && dest.copiedFiles === dir.directFiles) {
      matchStatus = 'match';
    } else if (
      dest.failedFiles === 0 &&
      dest.copiedFiles + dest.skippedFiles === dir.directFiles
    ) {
      matchStatus = 'match_with_skip';
    }

    return {
      relativeKey: dir.relativeKey,
      displayPath: dir.displayPath,
      depth: dir.depth,
      sourceFiles: dir.directFiles,
      sourceBytes: dir.directBytes,
      copiedFiles: dest.copiedFiles,
      copiedBytes: dest.copiedBytes,
      skippedFiles: dest.skippedFiles,
      skippedBytes: dest.skippedBytes,
      failedFiles: dest.failedFiles,
      failedBytes: dest.failedBytes,
      matchStatus,
    };
  });

  let copiedFiles = 0;
  let copiedBytes = 0;
  let skippedFiles = 0;
  let skippedBytes = 0;
  let failedFiles = 0;
  let failedBytes = 0;

  for (const r of rows) {
    copiedFiles += r.copiedFiles;
    copiedBytes += r.copiedBytes;
    skippedFiles += r.skippedFiles;
    skippedBytes += r.skippedBytes;
    failedFiles += r.failedFiles;
    failedBytes += r.failedBytes;
  }

  const accountedFiles = copiedFiles + skippedFiles;
  const accountedBytes = copiedBytes + skippedBytes;
  const isFullyMatched =
    failedFiles === 0 &&
    accountedFiles === scanSummary.totalFiles &&
    destFoldersCreated === scanSummary.totalFolders;

  return {
    rows,
    totals: {
      sourceFolders: scanSummary.totalFolders,
      sourceFiles: scanSummary.totalFiles,
      sourceBytes: scanSummary.totalBytes,
      destFolders: destFoldersCreated,
      copiedFiles,
      copiedBytes,
      skippedFiles,
      skippedBytes,
      failedFiles,
      failedBytes,
      accountedFiles,
      accountedBytes,
      isFullyMatched,
    },
  };
}
