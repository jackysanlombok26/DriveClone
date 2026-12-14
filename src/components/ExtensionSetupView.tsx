import React, { useMemo, useState } from 'react';
import {
  Download,
  Copy,
  Check,
  Keyboard,
  Bookmark,
  Layers,
  FolderOpen,
  ExternalLink,
} from 'lucide-react';
import {
  buildBookmarkletCode,
  generateChromeBraveExtensionZip,
  type ExtensionTargetFolder,
} from '../services/extensionBuilder';
import type { DefaultDestinationSettings, DestinationPreset } from '../types/drive';

interface ExtensionSetupViewProps {
  defaultDestination: DefaultDestinationSettings;
  presets: DestinationPreset[];
  isAuthenticated: boolean;
  onOpenDefaultFolderPicker: () => void;
  onRequireAuth: () => void;
}

export const ExtensionSetupView: React.FC<ExtensionSetupViewProps> = ({
  defaultDestination,
  presets,
  isAuthenticated,
  onOpenDefaultFolderPicker,
  onRequireAuth,
}) => {
  const [appUrl, setAppUrl] = useState(() => window.location.origin);
  const [defaultMode, setDefaultMode] = useState<'picked' | 'custom'>(defaultDestination.mode);
  const [destPath, setDestPath] = useState(
    () => defaultDestination.pathTemplate || 'Arsip Proyek / {SourceName}'
  );
  const [autoScan, setAutoScan] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);

  const defaultTargetFolder: ExtensionTargetFolder = useMemo(
    () => ({
      id: defaultDestination.folderId,
      name: defaultDestination.folderTrail.map((t) => t.name).join(' / '),
      webViewLink: defaultDestination.folderWebViewLink,
    }),
    [defaultDestination]
  );

  // Gather saved concrete target folders from Default + Presets so Extension dropdown is pre-populated
  const bundledTargetFolders: ExtensionTargetFolder[] = useMemo(() => {
    const map = new Map<string, ExtensionTargetFolder>();
    map.set(defaultTargetFolder.id, defaultTargetFolder);
    for (const preset of presets) {
      if (preset.baseFolderId && !map.has(preset.baseFolderId)) {
        map.set(preset.baseFolderId, {
          id: preset.baseFolderId,
          name: preset.baseFolderName,
          webViewLink:
            preset.baseFolderId === 'root'
              ? 'https://drive.google.com/drive/my-drive'
              : `https://drive.google.com/drive/folders/${preset.baseFolderId}`,
        });
      }
    }
    return Array.from(map.values());
  }, [defaultTargetFolder, presets]);

  const bookmarkletHref = useMemo(
    () => buildBookmarkletCode(appUrl, defaultMode, destPath, defaultTargetFolder),
    [appUrl, defaultMode, destPath, defaultTargetFolder]
  );

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const blob = await generateChromeBraveExtensionZip({
        appUrl,
        defaultMode,
        defaultDestPath: destPath,
        defaultTargetFolder,
        savedTargetFolders: bundledTargetFolders,
        autoScan,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'driveclone-chrome-brave-extension.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyBookmarklet = async () => {
    try {
      await navigator.clipboard.writeText(bookmarkletHref);
      setCopiedBookmarklet(true);
      setTimeout(() => setCopiedBookmarklet(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-8">
      <div className="max-w-3xl">
        <h2 className="text-xl font-bold text-slate-900 text-balance">
          Ekstensi Chrome & Brave dengan Menu Pilih Target Folder
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Ekstensi terbaru kini dilengkapi tab <strong>Jalur Tujuan dipilih</strong> (daftar target
          folder tersimpan, simpan folder Drive aktif sebagai target, tambah URL folder tujuan, dan
          tombol pilih via popup Web App) serta tab <strong>Ketik Jalur Kustom</strong> dan pintasan{' '}
          <span className="font-mono text-xs text-slate-800">Alt+Shift+C</span>.
        </p>
      </div>

      {/* Configuration & Download Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 border border-slate-200 rounded-xl bg-white p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="flex items-center gap-2.5">
              <Layers className="w-5 h-5 text-blue-600 shrink-0" />
              <h3 className="text-base font-bold text-slate-900">
                Pengaturan Awal Paket Ekstensi (Chrome / Brave)
              </h3>
            </div>

            {/* Default Mode inside Extension */}
            <div>
              <span className="block text-sm font-semibold text-slate-900 mb-2">
                Mode Tujuan Default di Popup Ekstensi
              </span>
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg w-full">
                <button
                  type="button"
                  onClick={() => setDefaultMode('picked')}
                  className={`flex-1 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    defaultMode === 'picked'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Jalur Tujuan dipilih
                </button>
                <button
                  type="button"
                  onClick={() => setDefaultMode('custom')}
                  className={`flex-1 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    defaultMode === 'custom'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ketik Jalur Kustom
                </button>
              </div>
            </div>

            {/* Default Target Folder Picker */}
            <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <FolderOpen className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500">Folder Tujuan Default (ikut dibundel ke Ekstensi)</div>
                    <div className="text-sm font-semibold text-slate-900 break-words">
                      {defaultTargetFolder.name}
                    </div>
                  </div>
                </div>
                {isAuthenticated ? (
                  <button
                    type="button"
                    onClick={onOpenDefaultFolderPicker}
                    className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    Pilih di Popup
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRequireAuth}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    Masuk untuk Pilih
                  </button>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-slate-600 truncate">
                  {defaultTargetFolder.webViewLink}
                </span>
                <a
                  href={defaultTargetFolder.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline shrink-0 whitespace-nowrap"
                >
                  Buka
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {/* Default Custom Path Template */}
            <div>
              <label htmlFor="ext-dest-path" className="block text-sm font-semibold text-slate-900 mb-1.5">
                Template Jalur Kustom Default
              </label>
              <input
                id="ext-dest-path"
                type="text"
                value={destPath}
                onChange={(e) => setDestPath(e.target.value)}
                placeholder="Arsip Proyek / {SourceName}"
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                Digunakan saat memilih tab <em>Ketik Jalur Kustom</em> di popup ekstensi.
              </p>
            </div>

            <div>
              <label htmlFor="ext-app-url" className="block text-sm font-semibold text-slate-900 mb-1.5">
                URL Aplikasi DriveClone Terhubung
              </label>
              <input
                id="ext-app-url"
                type="url"
                value={appUrl}
                onChange={(e) => setAppUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                Jika Anda nanti men-deploy ke custom domain sendiri, ganti URL di atas lalu unduh
                ulang ZIP ekstensi.
              </p>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoScan}
                onChange={(e) => setAutoScan(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Otomatis mulai memindai seluruh subfolder segera setelah tab terbuka</span>
            </label>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Keyboard className="w-4 h-4 text-slate-400 shrink-0" />
              <span>{bundledTargetFolders.length} target folder ikut dibundel · Alt+Shift+C</span>
            </div>
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={downloading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Menyiapkan ZIP...' : 'Unduh Ekstensi Terbaru (.zip)'}
            </button>
          </div>
        </div>

        {/* Installation & Upgrade Guide */}
        <div className="lg:col-span-5 border border-slate-200 rounded-xl bg-slate-50/70 p-6 flex flex-col justify-between space-y-6">
          <div>
            <h3 className="text-base font-bold text-slate-900 mb-4">
              Cara Memasang / Memperbarui di Chrome & Brave
            </h3>
            <ol className="space-y-3.5 text-sm text-slate-700">
              <li className="flex gap-3">
                <span className="font-mono text-xs font-semibold text-blue-700 mt-0.5 shrink-0">
                  01.
                </span>
                <span>
                  Unduh file <span className="font-mono text-xs">driveclone-chrome-brave-extension.zip</span>{' '}
                  lalu ekstrak (timpa folder lama jika Anda memperbarui ekstensi sebelumnya).
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-semibold text-blue-700 mt-0.5 shrink-0">
                  02.
                </span>
                <span>
                  Buka <span className="font-mono text-xs text-slate-900">chrome://extensions</span>{' '}
                  atau <span className="font-mono text-xs text-slate-900">brave://extensions</span>{' '}
                  dan pastikan <strong>Developer mode</strong> aktif.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-semibold text-blue-700 mt-0.5 shrink-0">
                  03.
                </span>
                <span>
                  Klik <strong>Load unpacked</strong> (atau klik ikon <strong>Reload</strong> pada
                  kartu ekstensi DriveClone jika sudah terpasang).
                </span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs font-semibold text-blue-700 mt-0.5 shrink-0">
                  04.
                </span>
                <span>
                  Di popup ekstensi, pilih folder tujuan dari dropdown, klik{' '}
                  <strong>+ Simpan Tab Ini sbg Target</strong> saat membuka folder tujuan di Drive,
                  atau klik <strong>Pilih Folder Tujuan via Popup Web App</strong>.
                </span>
              </li>
            </ol>
          </div>
        </div>
      </div>

      {/* Zero-Install Bookmarklet Alternative */}
      <div className="border border-slate-200 rounded-xl bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-slate-700 shrink-0" />
              <h3 className="text-base font-bold text-slate-900">
                Alternatif Tanpa Instalasi: Bookmarklet 1-Klik
              </h3>
            </div>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Tarik tombol di samping ke Bookmarks Bar Chrome atau Brave Anda. Bookmarklet ini
              otomatis memakai mode dan folder tujuan default yang Anda atur di atas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={bookmarkletHref}
              onClick={(e) => e.preventDefault()}
              draggable
              title="Tarik tombol ini ke Bookmarks Bar browser Anda"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-grab active:cursor-grabbing whitespace-nowrap"
            >
              Salin Folder Drive Ini
            </a>
            <button
              type="button"
              onClick={handleCopyBookmarklet}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              {copiedBookmarklet ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Kode Disalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Salin Kode
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
