import React, { useState } from 'react';
import { Folder, FolderOpen, BookmarkPlus, ExternalLink } from 'lucide-react';
import type { DuplicatePolicy } from '../types/drive';
import { resolvePathSegments } from '../services/driveApi';
import type { PickedFolderSelection } from './DestinationFolderModal';

export type DestinationMode = 'picked' | 'custom';

interface DestinationPathPickerProps {
  sourceFolderName: string;
  destinationMode: DestinationMode;
  pickedFolder: PickedFolderSelection;
  pathTemplate: string;
  includeRootFolder: boolean;
  duplicatePolicy: DuplicatePolicy;
  concurrency: number;
  onDestinationModeChange: (mode: DestinationMode) => void;
  onOpenFolderPopup: () => void;
  onPathTemplateChange: (val: string) => void;
  onIncludeRootFolderChange: (val: boolean) => void;
  onDuplicatePolicyChange: (policy: DuplicatePolicy) => void;
  onConcurrencyChange: (workers: number) => void;
  onSavePreset: (label: string) => void;
  onSaveAsDefault: () => void;
}

export const DestinationPathPicker: React.FC<DestinationPathPickerProps> = ({
  sourceFolderName,
  destinationMode,
  pickedFolder,
  pathTemplate,
  includeRootFolder,
  duplicatePolicy,
  concurrency,
  onDestinationModeChange,
  onOpenFolderPopup,
  onPathTemplateChange,
  onIncludeRootFolderChange,
  onDuplicatePolicyChange,
  onConcurrencyChange,
  onSavePreset,
  onSaveAsDefault,
}) => {
  const [presetSavedNotice, setPresetSavedNotice] = useState(false);
  const [defaultSavedNotice, setDefaultSavedNotice] = useState(false);

  const effectiveTemplate = destinationMode === 'picked' ? '' : pathTemplate;
  const previewSegments = resolvePathSegments(
    effectiveTemplate,
    sourceFolderName || 'Day-1 Foto',
    includeRootFolder
  );

  const trailNames = pickedFolder.trail.map((t) => t.name);
  const fullResolvedDisplay = [...trailNames, ...previewSegments].join(' / ');

  const insertToken = (token: string) => {
    const trimmed = pathTemplate.trim();
    if (!trimmed) {
      onPathTemplateChange(token);
      return;
    }
    const separator = trimmed.endsWith('/') ? ' ' : ' / ';
    onPathTemplateChange(`${trimmed}${separator}${token}`);
  };

  const handleSelectMode = (mode: DestinationMode) => {
    onDestinationModeChange(mode);
    if (mode === 'picked') {
      onOpenFolderPopup();
    }
  };

  const handleSaveCurrentPreset = () => {
    const label =
      destinationMode === 'picked'
        ? trailNames.join(' / ')
        : pathTemplate.trim() || `${pickedFolder.name} / {SourceName}`;
    onSavePreset(label);
    setPresetSavedNotice(true);
    setTimeout(() => setPresetSavedNotice(false), 2200);
  };

  const handleSaveDefaultClick = () => {
    onSaveAsDefault();
    setDefaultSavedNotice(true);
    setTimeout(() => setDefaultSavedNotice(false), 2200);
  };

  return (
    <div className="space-y-5">
      {/* Mode Selector: Jalur Tujuan dipilih vs Ketik Jalur Kustom */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold text-slate-700">Metode Penentuan Tujuan</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleSaveDefaultClick}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap"
            >
              {defaultSavedNotice ? 'Default Tersimpan' : 'Jadikan Default'}
            </button>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={handleSaveCurrentPreset}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              {presetSavedNotice ? 'Tersimpan' : 'Preset'}
            </button>
          </div>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg w-full">
          <button
            type="button"
            onClick={() => handleSelectMode('picked')}
            className={`flex-1 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              destinationMode === 'picked'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Jalur Tujuan dipilih
          </button>
          <button
            type="button"
            onClick={() => handleSelectMode('custom')}
            className={`flex-1 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              destinationMode === 'custom'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ketik Jalur Kustom
          </button>
        </div>
      </div>

      {/* Mode 1: Jalur Tujuan dipilih (Popup Picker) */}
      {destinationMode === 'picked' ? (
        <div className="space-y-3">
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <FolderOpen className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">Folder tujuan terpilih</div>
                  <div className="text-sm font-semibold text-slate-900 break-words">
                    {trailNames.join(' / ')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenFolderPopup}
                className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Pilih di Popup
              </button>
            </div>

            <div className="pt-2.5 border-t border-slate-200/80 flex items-center justify-between gap-2 text-xs">
              <span className="font-mono text-slate-600 truncate" title={pickedFolder.webViewLink}>
                {pickedFolder.webViewLink}
              </span>
              <a
                href={pickedFolder.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 hover:underline shrink-0 whitespace-nowrap"
              >
                Buka
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeRootFolder}
              onChange={(e) => onIncludeRootFolderChange(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span>
              Buat folder induk <strong className="font-semibold">{sourceFolderName || 'Day-1 Foto'}</strong> di dalam folder tujuan ini
            </span>
          </label>
        </div>
      ) : (
        /* Mode 2: Ketik Jalur Kustom */
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Folder Induk Awal (My Drive)
              </label>
              <button
                type="button"
                onClick={onOpenFolderPopup}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap"
              >
                Pilih via Popup
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 border border-slate-200 rounded-lg bg-slate-50/60">
              <div className="flex items-center gap-2 min-w-0">
                <Folder className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-xs font-medium text-slate-800 truncate">
                  {trailNames.join(' / ')}
                </span>
              </div>
              <span className="text-xs font-mono text-slate-400 shrink-0 hidden sm:inline">
                {pickedFolder.id === 'root' ? 'root' : `${pickedFolder.id.slice(0, 8)}...`}
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="custom-dest-path" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Jalur Subdirektori Kustom
            </label>
            <input
              id="custom-dest-path"
              type="text"
              value={pathTemplate}
              onChange={(e) => onPathTemplateChange(e.target.value)}
              placeholder="Contoh: Proyek Client / Lombok 2026 / {SourceName}"
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span>Variabel:</span>
                {['{SourceName}', '{YYYY-MM-DD}', '{YYYY}'].map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => insertToken(token)}
                    className="px-2 py-0.5 font-mono text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                  >
                    {token}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeRootFolder}
                  onChange={(e) => onIncludeRootFolderChange(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>Sertakan folder induk</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Live Resolved Path Preview */}
      <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200">
        <div className="text-xs text-slate-500 mb-1">Hasil jalur akhir di Google Drive Anda:</div>
        <div className="text-xs font-mono text-slate-900 break-all leading-relaxed">
          {fullResolvedDisplay}
        </div>
      </div>

      {/* Duplicate Handling & Concurrency */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
        <div>
          <span className="block text-xs font-semibold text-slate-700 mb-2">
            Jika file dengan nama sama sudah ada
          </span>
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg w-full">
            {(
              [
                { id: 'skip', label: 'Lewati' },
                { id: 'rename', label: 'Salin Baru' },
                { id: 'overwrite', label: 'Timpa' },
              ] as { id: DuplicatePolicy; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onDuplicatePolicyChange(opt.id)}
                className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  duplicatePolicy === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700 mb-2">
            Kecepatan salin paralel
          </span>
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg w-full">
            {[1, 3, 5].map((workers) => (
              <button
                key={workers}
                type="button"
                onClick={() => onConcurrencyChange(workers)}
                className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap font-mono tabular-nums ${
                  concurrency === workers
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {workers}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
