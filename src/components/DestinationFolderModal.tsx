import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  Folder,
  FolderPlus,
  ChevronRight,
  Search,
  RefreshCw,
  Link2,
  Check,
  ExternalLink,
  Loader2,
  AlertCircle,
  ArrowLeft,
} from 'lucide-react';
import type { DriveItem } from '../types/drive';
import {
  extractFolderId,
  findOrCreateFolder,
  getFolderBreadcrumbTrail,
  listMyDriveFolders,
  searchMyDriveFolders,
} from '../services/driveApi';

export interface PickedFolderSelection {
  id: string;
  name: string;
  webViewLink: string;
  trail: { id: string; name: string; webViewLink: string }[];
}

interface DestinationFolderModalProps {
  isOpen: boolean;
  accessToken: string | null;
  initialSelection: PickedFolderSelection;
  onSelect: (selection: PickedFolderSelection) => void;
  onClose: () => void;
}

export const DestinationFolderModal: React.FC<DestinationFolderModalProps> = ({
  isOpen,
  accessToken,
  initialSelection,
  onSelect,
  onClose,
}) => {
  const [trail, setTrail] = useState<{ id: string; name: string; webViewLink: string }[]>(
    initialSelection.trail
  );
  const [folders, setFolders] = useState<DriveItem[]>([]);
  const [highlightedFolder, setHighlightedFolder] = useState<DriveItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Search & URL jump state
  const [searchText, setSearchText] = useState('');
  const [isSearchMode, setIsSearchMode] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [resolvingUrl, setResolvingUrl] = useState(false);

  // Create new folder inside current folder
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [savingNewFolder, setSavingNewFolder] = useState(false);

  const currentCrumb = trail[trail.length - 1] ?? {
    id: 'root',
    name: 'My Drive',
    webViewLink: 'https://drive.google.com/drive/my-drive',
  };

  const loadFolderChildren = useCallback(
    async (parentId: string) => {
      if (!accessToken) return;
      setLoading(true);
      setError(null);
      setHighlightedFolder(null);
      try {
        const list = await listMyDriveFolders(accessToken, parentId);
        setFolders(list);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Gagal memuat daftar folder Google Drive Anda.'
        );
      } finally {
        setLoading(false);
      }
    },
    [accessToken]
  );

  // Reset modal state when opened
  useEffect(() => {
    if (!isOpen) return;
    setTrail(initialSelection.trail);
    setSearchText('');
    setIsSearchMode(false);
    setUrlInput('');
    setCreatingFolder(false);
    setNewFolderName('');
    setError(null);
    const activeParentId = initialSelection.trail[initialSelection.trail.length - 1]?.id ?? 'root';
    loadFolderChildren(activeParentId);
  }, [isOpen, initialSelection, loadFolderChildren]);

  if (!isOpen) return null;

  const handleOpenFolder = (folder: DriveItem) => {
    const link = folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;
    if (isSearchMode) {
      // Jump to exact breadcrumb hierarchy of the searched folder
      handleJumpToFolderId(folder.id);
      return;
    }
    const nextTrail = [...trail, { id: folder.id, name: folder.name, webViewLink: link }];
    setTrail(nextTrail);
    loadFolderChildren(folder.id);
  };

  const handleClickBreadcrumb = (idx: number) => {
    const nextTrail = trail.slice(0, idx + 1);
    setTrail(nextTrail);
    setIsSearchMode(false);
    setSearchText('');
    loadFolderChildren(nextTrail[nextTrail.length - 1].id);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    if (!searchText.trim()) {
      setIsSearchMode(false);
      loadFolderChildren(currentCrumb.id);
      return;
    }
    setLoading(true);
    setError(null);
    setIsSearchMode(true);
    setHighlightedFolder(null);
    try {
      const results = await searchMyDriveFolders(accessToken, searchText);
      setFolders(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencari folder.');
    } finally {
      setLoading(false);
    }
  };

  const handleJumpToFolderId = async (folderId: string) => {
    if (!accessToken) return;
    setResolvingUrl(true);
    setError(null);
    try {
      const resolvedTrail = await getFolderBreadcrumbTrail(accessToken, folderId);
      setTrail(resolvedTrail);
      setIsSearchMode(false);
      setSearchText('');
      setUrlInput('');
      await loadFolderChildren(resolvedTrail[resolvedTrail.length - 1].id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'URL folder tujuan tidak ditemukan atau tidak dapat diakses.'
      );
    } finally {
      setResolvingUrl(false);
    }
  };

  const handleJumpByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractFolderId(urlInput);
    if (!id) {
      setError('Masukkan URL folder Google Drive yang valid (misal: https://drive.google.com/drive/folders/...).');
      return;
    }
    await handleJumpToFolderId(id);
  };

  const handleCreateNewFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !newFolderName.trim()) return;
    setSavingNewFolder(true);
    setError(null);
    try {
      const created = await findOrCreateFolder(accessToken, currentCrumb.id, newFolderName.trim());
      const nextTrail = [
        ...trail,
        { id: created.id, name: newFolderName.trim(), webViewLink: created.webViewLink },
      ];
      setTrail(nextTrail);
      setCreatingFolder(false);
      setNewFolderName('');
      await loadFolderChildren(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat folder baru di Google Drive.');
    } finally {
      setSavingNewFolder(false);
    }
  };

  const activeTarget = highlightedFolder
    ? {
        id: highlightedFolder.id,
        name: highlightedFolder.name,
        webViewLink:
          highlightedFolder.webViewLink ||
          `https://drive.google.com/drive/folders/${highlightedFolder.id}`,
      }
    : currentCrumb;

  const handleConfirmSelection = async () => {
    if (highlightedFolder) {
      const link =
        highlightedFolder.webViewLink ||
        `https://drive.google.com/drive/folders/${highlightedFolder.id}`;
      if (isSearchMode && accessToken) {
        try {
          const resolvedTrail = await getFolderBreadcrumbTrail(accessToken, highlightedFolder.id);
          onSelect({
            id: highlightedFolder.id,
            name: highlightedFolder.name,
            webViewLink: link,
            trail: resolvedTrail,
          });
          return;
        } catch {
          // fallback below
        }
      }
      onSelect({
        id: highlightedFolder.id,
        name: highlightedFolder.name,
        webViewLink: link,
        trail: [...trail, { id: highlightedFolder.id, name: highlightedFolder.name, webViewLink: link }],
      });
      return;
    }

    onSelect({
      id: currentCrumb.id,
      name: currentCrumb.name,
      webViewLink: currentCrumb.webViewLink,
      trail,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dest-picker-modal-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col max-h-[88vh] overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="dest-picker-modal-title" className="text-base font-bold text-slate-900">
              Pilih Folder Tujuan di Google Drive Anda
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Jelajahi struktur folder My Drive Anda atau tempel URL folder tujuan secara langsung.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors"
            aria-label="Tutup popup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Direct URL Jump Controls */}
        <div className="px-6 py-3.5 bg-slate-50/70 border-b border-slate-200 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <form onSubmit={handleSearch} className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Cari folder di My Drive..."
                className="w-full pl-9 pr-16 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="submit"
                className="absolute right-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
              >
                Cari
              </button>
            </form>

            <form onSubmit={handleJumpByUrl} className="relative flex items-center">
              <Link2 className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Tempel URL folder tujuan..."
                className="w-full pl-9 pr-16 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="submit"
                disabled={resolvingUrl || !urlInput.trim()}
                className="absolute right-1.5 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors disabled:opacity-45"
              >
                {resolvingUrl ? '...' : 'Buka'}
              </button>
            </form>
          </div>

          {/* Breadcrumb Trail & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1 text-xs text-slate-600 overflow-x-auto min-w-0">
              {trail.length > 1 && !isSearchMode && (
                <button
                  type="button"
                  onClick={() => handleClickBreadcrumb(trail.length - 2)}
                  className="mr-1 p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors shrink-0"
                  title="Naik 1 level"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              )}
              {isSearchMode ? (
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900">
                    Hasil pencarian "{searchText}"
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSearchMode(false);
                      setSearchText('');
                      loadFolderChildren(currentCrumb.id);
                    }}
                    className="text-blue-600 hover:underline font-medium"
                  >
                    Kembali ke direktori
                  </button>
                </div>
              ) : (
                trail.map((crumb, idx) => (
                  <React.Fragment key={crumb.id}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                    <button
                      type="button"
                      onClick={() => handleClickBreadcrumb(idx)}
                      className={`px-1.5 py-0.5 rounded hover:bg-slate-200/70 transition-colors whitespace-nowrap ${
                        idx === trail.length - 1
                          ? 'font-semibold text-slate-900'
                          : 'text-slate-600'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!isSearchMode && (
                <button
                  type="button"
                  onClick={() => setCreatingFolder((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  Folder Baru
                </button>
              )}
              <button
                type="button"
                onClick={() => loadFolderChildren(currentCrumb.id)}
                disabled={loading}
                title="Muat ulang folder"
                className="p-1.5 text-slate-500 hover:text-slate-900 bg-white border border-slate-300 rounded-md transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Inline Create Folder Bar */}
          {creatingFolder && (
            <form
              onSubmit={handleCreateNewFolder}
              className="flex items-center gap-2 pt-2 border-t border-slate-200"
            >
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder={`Nama folder baru di dalam "${currentCrumb.name}"...`}
                autoFocus
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="submit"
                disabled={savingNewFolder || !newFolderName.trim()}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
              >
                {savingNewFolder ? 'Membuat...' : 'Buat & Buka'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingFolder(false);
                  setNewFolderName('');
                }}
                className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
            </form>
          )}
        </div>

        {/* Error Message */}
        {error && (
          <div className="mx-6 mt-3 flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Directory List */}
        <div className="flex-1 overflow-y-auto min-h-[240px] divide-y divide-slate-100">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              <span>Memuat struktur folder Google Drive...</span>
            </div>
          ) : folders.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-800">
                {isSearchMode
                  ? 'Tidak ditemukan folder yang cocok.'
                  : `Tidak ada subfolder di dalam "${currentCrumb.name}".`}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Anda tetap bisa memilih <strong>{currentCrumb.name}</strong> sebagai folder tujuan
                atau membuat folder baru di atas.
              </p>
            </div>
          ) : (
            folders.map((folder) => {
              const isSelected = highlightedFolder?.id === folder.id;
              return (
                <div
                  key={folder.id}
                  onClick={() => setHighlightedFolder(isSelected ? null : folder)}
                  onDoubleClick={() => handleOpenFolder(folder)}
                  className={`flex items-center justify-between gap-3 px-6 py-2.5 cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <Folder
                      className={`w-4 h-4 shrink-0 ${
                        isSelected ? 'text-blue-600' : 'text-slate-400'
                      }`}
                    />
                    <span
                      className={`text-sm truncate ${
                        isSelected ? 'font-semibold text-blue-950' : 'text-slate-800'
                      }`}
                    >
                      {folder.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenFolder(folder);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-md transition-colors whitespace-nowrap"
                    >
                      Buka
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer with Selected Folder URL & Confirm CTA */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 space-y-3">
          <div className="flex items-start justify-between gap-3 text-xs">
            <div className="min-w-0">
              <div className="text-slate-500">
                Folder terpilih:{' '}
                <span className="font-semibold text-slate-900">{activeTarget.name}</span>
              </div>
              <div className="mt-0.5 font-mono text-slate-600 truncate">
                {activeTarget.webViewLink}
              </div>
            </div>
            <a
              href={activeTarget.webViewLink}
              target="_blank"
              rel="noopener noreferrer"
              title="Pratinjau folder tujuan di Google Drive"
              className="inline-flex items-center gap-1 text-blue-600 hover:underline shrink-0 whitespace-nowrap"
            >
              Buka URL
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleConfirmSelection}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              Pilih "{activeTarget.name}"
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
