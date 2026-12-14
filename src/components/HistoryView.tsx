import React, { useState } from 'react';
import { ExternalLink, RotateCw, Trash2, CheckCircle2, AlertCircle, XCircle } from 'lucide-react';
import type { TransferHistoryEntry } from '../types/drive';
import { formatBytes } from '../services/driveApi';

interface HistoryViewProps {
  entries: TransferHistoryEntry[];
  onRerun: (sourceFolderId: string, destinationPath: string) => void;
  onClearAll: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({ entries, onRerun, onClearAll }) => {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Riwayat Penyalinan</h2>
          <p className="text-sm text-slate-500">
            Catatan penyalinan folder Google Drive yang tersimpan di browser ini.
          </p>
        </div>

        {entries.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <span className="text-xs text-slate-600">Hapus semua riwayat?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors"
                >
                  Ya, Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Batal
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-red-700 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Bersihkan Riwayat
              </button>
            )}
          </div>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="border border-slate-200 rounded-xl bg-white px-6 py-14 text-center">
          <p className="text-sm font-semibold text-slate-900">Belum ada riwayat penyalinan</p>
          <p className="mt-1 text-xs text-slate-500">
            Setiap proses penyalinan folder yang selesai akan tercatat otomatis di sini beserta tautan
            langsung ke folder hasil di Google Drive Anda.
          </p>
        </div>
      ) : (
        <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-3 pl-5 pr-3">Sumber & Jalur Tujuan</th>
                  <th className="py-3 px-3 text-right">Hasil</th>
                  <th className="py-3 px-3 text-right hidden md:table-cell">Waktu</th>
                  <th className="py-3 pl-3 pr-5 text-right w-44">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {entries.map((entry) => {
                  const dateLabel = new Date(entry.timestamp).toLocaleString('id-ID', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 pl-5 pr-3 min-w-0">
                        <div className="flex items-center gap-2">
                          {entry.status === 'completed' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : entry.status === 'partial' ? (
                            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                          ) : (
                            <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                          )}
                          <span className="font-semibold text-slate-900 truncate max-w-xs sm:max-w-md">
                            {entry.sourceFolderName}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs font-mono text-slate-500 truncate max-w-xs sm:max-w-lg">
                          → {entry.destinationPath}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        <div>
                          {entry.copiedFiles} file · {entry.totalFolders} folder
                        </div>
                        <div className="text-slate-500">
                          {formatBytes(entry.totalBytes)}
                          {entry.skippedFiles > 0 ? ` · ${entry.skippedFiles} dilewati` : ''}
                          {entry.failedFiles > 0 ? ` · ${entry.failedFiles} gagal` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs text-slate-500 hidden md:table-cell whitespace-nowrap">
                        {dateLabel}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onRerun(entry.sourceFolderId, entry.destinationPath)}
                            title="Pindai ulang folder ini"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                            Ulangi
                          </button>
                          {entry.destinationWebViewLink && (
                            <a
                              href={entry.destinationWebViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
                            >
                              Buka
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
