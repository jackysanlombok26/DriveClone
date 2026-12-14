import React from 'react';
import { AlertTriangle, X, FolderSync } from 'lucide-react';
import type { DuplicatePolicy, ScanSummary } from '../types/drive';
import { formatBytes } from '../services/driveApi';
import { DirectorySummaryTable } from './DirectorySummaryTable';

interface ConfirmCopyModalProps {
  isOpen: boolean;
  scanSummary: ScanSummary;
  resolvedPath: string;
  destinationUrl?: string;
  duplicatePolicy: DuplicatePolicy;
  onConfirm: () => void;
  onCancel: () => void;
}

const POLICY_LABELS: Record<DuplicatePolicy, string> = {
  skip: 'Lewati file jika sudah ada di folder tujuan',
  rename: 'Simpan sebagai salinan baru (copy) jika nama bentrok',
  overwrite: 'Pindahkan file lama ke Sampah lalu timpa dengan file baru',
};

export const ConfirmCopyModal: React.FC<ConfirmCopyModalProps> = ({
  isOpen,
  scanSummary,
  resolvedPath,
  destinationUrl,
  duplicatePolicy,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-copy-title"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5">
            <FolderSync className="w-5 h-5 text-blue-600 shrink-0" />
            <h2 id="confirm-copy-title" className="text-base font-bold text-slate-900">
              Konfirmasi Penyalinan ke Google Drive Anda
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md transition-colors"
            aria-label="Tutup dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 overflow-y-auto">
          <p className="text-sm text-slate-600 leading-relaxed">
            Periksa rincian jumlah file dan ukuran tiap direktori asal di bawah ini sebelum
            menyalin seluruh struktur ke akun Google Drive Anda.
          </p>

          <dl className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-sm">
            <div className="flex items-start justify-between gap-4 px-4 py-2.5">
              <dt className="text-slate-500 shrink-0">Folder Sumber</dt>
              <dd className="font-medium text-slate-900 text-right break-words">
                {scanSummary.rootFolder.name}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 px-4 py-2.5">
              <dt className="text-slate-500 shrink-0">Total Keseluruhan</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900 text-right">
                {scanSummary.totalFolders} direktori · {scanSummary.totalFiles} file ·{' '}
                {scanSummary.totalBytes > 0 ? formatBytes(scanSummary.totalBytes) : '0 B'}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 px-4 py-2.5">
              <dt className="text-slate-500 shrink-0">Jalur Tujuan</dt>
              <dd className="text-right min-w-0">
                <div className="font-mono text-xs text-slate-900 break-all">{resolvedPath}</div>
                {destinationUrl && (
                  <a
                    href={destinationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-0.5 inline-block font-mono text-[11px] text-blue-600 hover:underline break-all"
                  >
                    {destinationUrl}
                  </a>
                )}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 px-4 py-2.5">
              <dt className="text-slate-500 shrink-0">Aturan Duplikat</dt>
              <dd className="text-slate-800 text-right text-xs leading-relaxed">
                {POLICY_LABELS[duplicatePolicy]}
              </dd>
            </div>
          </dl>

          {/* Per-directory Breakdown before starting */}
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2">
              Rincian Jumlah File & Ukuran per Direktori Asal
            </div>
            <DirectorySummaryTable scanSummary={scanSummary} compact />
          </div>

          {duplicatePolicy === 'overwrite' && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Mode <strong>Timpa</strong> akan memindahkan file lama dengan nama sama di folder
                tujuan ke Sampah Google Drive sebelum menyalin versi baru.
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            Mulai Salin ({scanSummary.totalFiles} File)
          </button>
        </div>
      </div>
    </div>
  );
};
