import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FileText,
  Image as ImageIcon,
  Film,
  Search,
  ExternalLink,
} from 'lucide-react';
import type { ScannedFile, ScannedFolderNode } from '../types/drive';
import { formatBytes, getFriendlyFileType } from '../services/driveApi';

interface FolderTreeViewProps {
  rootFolder: ScannedFolderNode;
}

function FileIcon({ mimeType }: { mimeType: string }) {
  if (mimeType.startsWith('image/')) {
    return <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />;
  }
  if (mimeType.startsWith('video/')) {
    return <Film className="w-4 h-4 text-slate-400 shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-slate-400 shrink-0" />;
}

interface TreeNodeProps {
  node: ScannedFolderNode;
  depth: number;
  expandedIds: Set<string>;
  onToggle: (id: string) => void;
  searchQuery: string;
}

function nodeMatchesSearch(node: ScannedFolderNode, q: string): boolean {
  if (!q) return true;
  if (node.name.toLowerCase().includes(q)) return true;
  if (node.files.some((f) => f.name.toLowerCase().includes(q))) return true;
  return node.subfolders.some((sf) => nodeMatchesSearch(sf, q));
}

const TreeNodeRow: React.FC<TreeNodeProps> = ({
  node,
  depth,
  expandedIds,
  onToggle,
  searchQuery,
}) => {
  const q = searchQuery.trim().toLowerCase();
  if (q && !nodeMatchesSearch(node, q)) {
    return null;
  }

  const isExpanded = q ? true : expandedIds.has(node.id);
  const visibleFiles: ScannedFile[] = q
    ? node.files.filter(
        (f) => f.name.toLowerCase().includes(q) || node.name.toLowerCase().includes(q)
      )
    : node.files;

  const hasChildren = node.subfolders.length > 0 || visibleFiles.length > 0;

  return (
    <div>
      <button
        type="button"
        onClick={() => onToggle(node.id)}
        className="w-full flex items-center justify-between gap-3 py-2 px-3 text-left hover:bg-slate-50 transition-colors border-b border-slate-100 group"
        style={{ paddingLeft: `${depth * 20 + 12}px` }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-4 h-4 flex items-center justify-center text-slate-400 shrink-0">
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )
            ) : null}
          </span>
          {isExpanded ? (
            <FolderOpen className="w-4 h-4 text-blue-600 shrink-0" />
          ) : (
            <Folder className="w-4 h-4 text-blue-600 shrink-0" />
          )}
          <span className="text-sm font-medium text-slate-900 truncate">{node.name}</span>
        </div>

        <div className="flex items-center gap-4 shrink-0 text-xs text-slate-500 font-mono tabular-nums">
          <span>
            {node.totalFilesRecursive} file
            {node.totalFoldersRecursive > 0 ? ` · ${node.totalFoldersRecursive} subfolder` : ''}
          </span>
          <span className="w-16 text-right">{formatBytes(node.totalSizeRecursive)}</span>
        </div>
      </button>

      {isExpanded && (
        <div>
          {node.subfolders.map((sub) => (
            <TreeNodeRow
              key={sub.id}
              node={sub}
              depth={depth + 1}
              expandedIds={expandedIds}
              onToggle={onToggle}
              searchQuery={searchQuery}
            />
          ))}

          {visibleFiles.map((file) => (
            <div
              key={`${node.id}-${file.id}`}
              className="flex items-center justify-between gap-3 py-1.5 px-3 hover:bg-slate-50/80 border-b border-slate-100/70 text-sm"
              style={{ paddingLeft: `${(depth + 1) * 20 + 32}px` }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileIcon mimeType={file.mimeType} />
                <span className="text-slate-700 truncate">{file.name}</span>
                {file.isShortcut && (
                  <span className="text-xs text-slate-400 shrink-0">· Shortcut</span>
                )}
              </div>

              <div className="flex items-center gap-4 shrink-0 text-xs text-slate-500">
                <span className="hidden sm:inline">{getFriendlyFileType(file.mimeType)}</span>
                <span className="font-mono tabular-nums w-16 text-right">
                  {formatBytes(file.size)}
                </span>
                {file.webViewLink ? (
                  <a
                    href={file.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Buka file sumber di Google Drive"
                    className="text-slate-400 hover:text-blue-600 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <span className="w-3.5" />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const FolderTreeView: React.FC<FolderTreeViewProps> = ({ rootFolder }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>([rootFolder.id]);
    for (const sub of rootFolder.subfolders.slice(0, 8)) {
      initial.add(sub.id);
    }
    return initial;
  });

  const allFolderIds = useMemo(() => {
    const ids: string[] = [];
    const collect = (n: ScannedFolderNode) => {
      ids.push(n.id);
      n.subfolders.forEach(collect);
    };
    collect(rootFolder);
    return ids;
  }, [rootFolder]);

  const handleToggle = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setExpandedIds(new Set(allFolderIds));
  const collapseAll = () => setExpandedIds(new Set([rootFolder.id]));

  return (
    <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari folder atau nama file..."
            className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="flex items-center gap-3 text-xs font-medium text-slate-600">
          <button
            type="button"
            onClick={expandAll}
            className="hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            Buka Semua
          </button>
          <span className="text-slate-300" aria-hidden="true">
            /
          </span>
          <button
            type="button"
            onClick={collapseAll}
            className="hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            Tutup Subfolder
          </button>
        </div>
      </div>

      <div className="max-h-[420px] overflow-y-auto">
        <TreeNodeRow
          node={rootFolder}
          depth={0}
          expandedIds={expandedIds}
          onToggle={handleToggle}
          searchQuery={searchQuery}
        />
      </div>
    </div>
  );
};
