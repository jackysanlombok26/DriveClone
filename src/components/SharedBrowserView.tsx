import React, { useEffect, useState } from 'react';
import { Folder, Search, RefreshCw, ArrowRight, HardDrive, ExternalLink } from 'lucide-react';
import type { DriveItem, SharedDriveInfo } from '../types/drive';
import { listSharedDrives, listSharedFolders } from '../services/driveApi';

interface SharedBrowserViewProps {
  accessToken: string | null;
  onSelectFolder: (folderId: string) => void;
  onRequireAuth: () => void;
}

export const SharedBrowserView: React.FC<SharedBrowserViewProps> = ({
  accessToken,
  onSelectFolder,
  onRequireAuth,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sharedFolders, setSharedFolders] = useState<DriveItem[]>([]);
  const [sharedDrives, setSharedDrives] = useState<SharedDriveInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async (query = '') => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [folders, drives] = await Promise.all([
        listSharedFolders(accessToken, query),
        query ? Promise.resolve(sharedDrives) : listSharedDrives(accessToken),
      ]);
      setSharedFolders(folders);
      if (!query) setSharedDrives(drives);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat daftar folder bersama dari Google Drive.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (accessToken) {
      loadData('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadData(searchQuery);
  };

  if (!accessToken) {
    return (
      <div className="border border-slate-200 rounded-xl p-10 text-center bg-white">
        <h2 className="text-lg font-bold text-slate-900">Hubungkan Akun Google Drive Anda</h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
          Masuk dengan akun Google Anda untuk melihat seluruh folder yang dibagikan oleh klien atau
          tim Anda dan menyalinnya dalam satu klik.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
        >
          Masuk dengan Google
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Search & Refresh Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div className="relative flex-1 min-w-[240px] max-w-lg">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari folder bersama (contoh: Day-1 Foto)..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            Cari
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              loadData('');
            }}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
        </div>
      </form>

      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Shared Drives (if available on user's Workspace account) */}
      {sharedDrives.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Drive Bersama (Shared Drives)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {sharedDrives.map((drive) => (
              <button
                key={drive.id}
                type="button"
                onClick={() => onSelectFolder(drive.id)}
                className="flex items-center justify-between gap-3 p-4 text-left border border-slate-200 rounded-lg bg-white hover:border-blue-400 hover:bg-slate-50/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <HardDrive className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="text-sm font-medium text-slate-900 truncate">{drive.name}</span>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Shared With Me Folders Table */}
      <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Dibagikan Kepada Saya ({sharedFolders.length} folder)
          </h3>
          <span className="text-xs text-slate-500">Klik folder untuk memindai seluruh isinya</span>
        </div>

        {loading ? (
          <div className="divide-y divide-slate-100">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="px-5 py-3.5 flex items-center justify-between animate-pulse">
                <div className="h-4 w-56 bg-slate-200 rounded" />
                <div className="h-4 w-28 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : sharedFolders.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              Tidak ditemukan folder bersama yang cocok.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Anda juga dapat langsung menempelkan tautan folder Google Drive pada tab Salin Folder.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-white">
                <tr>
                  <th className="py-2.5 pl-5 pr-3">Nama Folder</th>
                  <th className="py-2.5 px-3 hidden sm:table-cell">Pemilik</th>
                  <th className="py-2.5 px-3 hidden md:table-cell text-right">Terakhir Diubah</th>
                  <th className="py-2.5 pl-3 pr-5 text-right w-40">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {sharedFolders.map((folder) => {
                  const owner =
                    folder.owners?.[0]?.displayName || folder.owners?.[0]?.emailAddress || '—';
                  const modified = folder.modifiedTime
                    ? new Date(folder.modifiedTime).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : '—';
                  return (
                    <tr key={folder.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pl-5 pr-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Folder className="w-4 h-4 text-blue-600 shrink-0" />
                          <span className="font-medium text-slate-900 truncate max-w-xs sm:max-w-md">
                            {folder.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 hidden sm:table-cell truncate max-w-[180px]">
                        {owner}
                      </td>
                      <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-500 text-right hidden md:table-cell whitespace-nowrap">
                        {modified}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center justify-end gap-3">
                          {folder.webViewLink && (
                            <a
                              href={folder.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Buka di Google Drive"
                              className="text-slate-400 hover:text-slate-700 transition-colors"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectFolder(folder.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
                          >
                            Pilih & Pindai
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
