import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Pause,
  Play,
  Square,
  RotateCcw,
  ExternalLink,
  Loader2,
  SkipForward,
  Clock,
  AlertTriangle,
  Folder,
  ArrowRight,
} from 'lucide-react';
import type { CopyItemStatus, CopyJobState } from '../types/drive';
import { formatBytes } from '../services/driveApi';
import { buildSourceDestinationComparison } from '../utils/folderStats';

interface CopyProgressPanelProps {
  job: CopyJobState;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onRetryFailed: () => void;
  onReset: () => void;
}

type QueueFilter = 'all' | 'copied' | 'skipped' | 'failed';
type DetailTab = 'comparison' | 'files';

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function StatusLabel({ status }: { status: CopyItemStatus }) {
  switch (status) {
    case 'copied':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Tersalin
        </span>
      );
    case 'copying':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          Menyalin
        </span>
      );
    case 'skipped':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <SkipForward className="w-3.5 h-3.5 shrink-0" />
          Dilewati
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          Gagal
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Antrean
        </span>
      );
  }
}

export const CopyProgressPanel: React.FC<CopyProgressPanelProps> = ({
  job,
  onPause,
  onResume,
  onCancel,
  onRetryFailed,
  onReset,
}) => {
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [detailTab, setDetailTab] = useState<DetailTab>('files');
  const [nowTick, setNowTick] = useState(() => Date.now());

  const isActive =
    job.status === 'preparing' || job.status === 'running' || job.status === 'paused';
  const isFinished =
    job.status === 'completed' || job.status === 'cancelled' || job.status === 'error';

  // Switch automatically to SUMBER -- TUJUAN comparison view once the job finishes
  useEffect(() => {
    if (isFinished && job.sourceSummary) {
      setDetailTab('comparison');
    } else if (isActive) {
      setDetailTab('files');
    }
  }, [isFinished, isActive, job.sourceSummary]);

  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => setNowTick(Date.now()), 500);
    return () => clearInterval(timer);
  }, [isActive]);

  const counts = useMemo(() => {
    let copied = 0;
    let copiedBytes = 0;
    let skipped = 0;
    let skippedBytes = 0;
    let failed = 0;
    let copying = 0;
    for (const item of job.items) {
      const sz = item.file.size || 0;
      if (item.status === 'copied') {
        copied += 1;
        copiedBytes += sz;
      } else if (item.status === 'skipped') {
        skipped += 1;
        skippedBytes += sz;
      } else if (item.status === 'failed') {
        failed += 1;
      } else if (item.status === 'copying') {
        copying += 1;
      }
    }
    const done = copied + skipped + failed;
    const total = job.items.length;
    const percent =
      total === 0
        ? job.status === 'completed'
          ? 100
          : job.foldersTotal > 0
          ? Math.round((job.foldersCreated / job.foldersTotal) * 100)
          : 0
        : Math.round((done / total) * 100);
    return { copied, copiedBytes, skipped, skippedBytes, failed, copying, done, total, percent };
  }, [job.items, job.status, job.foldersCreated, job.foldersTotal]);

  const comparison = useMemo(() => {
    if (!job.sourceSummary) return null;
    return buildSourceDestinationComparison(
      job.sourceSummary,
      job.items,
      job.foldersCreated
    );
  }, [job.sourceSummary, job.items, job.foldersCreated]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return job.items;
    return job.items.filter((i) => i.status === filter);
  }, [job.items, filter]);

  const elapsedMs = job.startedAt ? (job.finishedAt ?? nowTick) - job.startedAt : 0;

  const statusHeadline =
    job.status === 'preparing'
      ? 'Menyiapkan struktur direktori di Google Drive Anda...'
      : job.status === 'running'
      ? 'Menyalin file dan subdirektori secara rekursif...'
      : job.status === 'paused'
      ? 'Penyalinan dijeda sementara'
      : job.status === 'completed'
      ? counts.failed > 0
        ? `Penyalinan selesai dengan ${counts.failed} file gagal`
        : 'Seluruh folder dan file berhasil disalin'
      : job.status === 'cancelled'
      ? 'Penyalinan dihentikan oleh pengguna'
      : 'Terjadi kesalahan saat menyalin';

  const isMatched = comparison?.totals.isFullyMatched ?? (job.status === 'completed' && counts.failed === 0);

  return (
    <div id="copy-result-section" className="space-y-6">
      {/* Completion Success / Summary Notification Banner */}
      {isFinished && (
        <div
          role="status"
          className={`rounded-xl border px-6 py-5 flex flex-wrap items-start justify-between gap-4 ${
            job.status === 'completed' && isMatched
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : job.status === 'completed'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-red-50 border-red-200 text-red-950'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {job.status === 'completed' && isMatched ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : job.status === 'completed' ? (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <h3 className="text-base font-bold">
                {job.status === 'completed' && isMatched
                  ? 'Notifikasi Sukses: Penyalinan Selesai & 100% Sesuai'
                  : job.status === 'completed'
                  ? 'Penyalinan Selesai — Periksa Selisih pada Tabel Pembanding'
                  : job.status === 'cancelled'
                  ? 'Penyalinan Dihentikan Sebelum Selesai'
                  : 'Penyalinan Berhenti Karena Kesalahan'}
              </h3>
              <p className="mt-1 text-sm opacity-90 leading-relaxed">
                Berhasil menyalin{' '}
                <strong className="font-mono tabular-nums">{counts.copied} file</strong> (
                <strong className="font-mono tabular-nums">
                  {counts.copiedBytes > 0 ? formatBytes(counts.copiedBytes) : '0 B'}
                </strong>
                ) pada{' '}
                <strong className="font-mono tabular-nums">
                  {job.foldersCreated}/{job.foldersTotal} direktori
                </strong>
                {counts.skipped > 0
                  ? ` · ${counts.skipped} file dilewati (${formatBytes(counts.skippedBytes)} sudah ada)`
                  : ''}
                {counts.failed > 0 ? ` · ${counts.failed} file gagal disalin` : ''} dalam{' '}
                <span className="font-mono tabular-nums">{formatElapsed(elapsedMs)}</span>.
              </p>
            </div>
          </div>

          {job.destinationRootLink && (
            <a
              href={job.destinationRootLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Buka Hasil di Google Drive
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {/* 2 Side-by-Side Comparison Cards: SUMBER vs TUJUAN */}
      {isFinished && comparison && job.sourceSummary && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
          {/* SUMBER Card */}
          <div className="border border-slate-200 rounded-xl bg-white p-6 flex flex-col justify-between space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold tracking-wide text-slate-500">SUMBER</div>
                <h4 className="mt-1 text-base font-bold text-slate-900 truncate">
                  {job.sourceSummary.rootFolder.name}
                </h4>
                <div className="mt-0.5 text-xs text-slate-500">
                  Pemilik: {job.sourceSummary.ownerName}
                </div>
              </div>
              {job.sourceSummary.rootFolder.webViewLink && (
                <a
                  href={job.sourceSummary.rootFolder.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline shrink-0 whitespace-nowrap"
                >
                  Buka Sumber
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-100">
              <div>
                <div className="text-xs text-slate-500">Direktori</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900">
                  {comparison.totals.sourceFolders}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Total File</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900">
                  {comparison.totals.sourceFiles}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Total Ukuran</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900">
                  {comparison.totals.sourceBytes > 0
                    ? formatBytes(comparison.totals.sourceBytes)
                    : '0 B'}
                </div>
              </div>
            </div>
          </div>

          {/* TUJUAN Card */}
          <div className="border border-slate-200 rounded-xl bg-white p-6 flex flex-col justify-between space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold tracking-wide text-blue-700">TUJUAN</span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      comparison.totals.isFullyMatched ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {comparison.totals.isFullyMatched
                      ? 'Sesuai 100%'
                      : `Selisih ${
                          comparison.totals.sourceFiles - comparison.totals.accountedFiles
                        } file`}
                  </span>
                </div>
                <h4
                  className="mt-1 text-sm font-mono font-semibold text-slate-900 break-all"
                  title={job.resolvedDestinationPath}
                >
                  {job.resolvedDestinationPath}
                </h4>
              </div>
              {job.destinationRootLink && (
                <a
                  href={job.destinationRootLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline shrink-0 whitespace-nowrap"
                >
                  Buka Tujuan
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-100">
              <div>
                <div className="text-xs text-slate-500">Direktori Siap</div>
                <div
                  className={`mt-0.5 text-lg font-bold font-mono tabular-nums ${
                    comparison.totals.destFolders === comparison.totals.sourceFolders
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {comparison.totals.destFolders}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">File Tersalin</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-emerald-700">
                  {comparison.totals.copiedFiles}
                </div>
                {(comparison.totals.skippedFiles > 0 || comparison.totals.failedFiles > 0) && (
                  <div className="text-[11px] font-mono tabular-nums text-slate-500">
                    {comparison.totals.skippedFiles > 0
                      ? `+${comparison.totals.skippedFiles} dilewati`
                      : ''}
                    {comparison.totals.failedFiles > 0
                      ? ` · ${comparison.totals.failedFiles} gagal`
                      : ''}
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs text-slate-500">Ukuran Tersalin</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-emerald-700">
                  {comparison.totals.copiedBytes > 0
                    ? formatBytes(comparison.totals.copiedBytes)
                    : '0 B'}
                </div>
                {comparison.totals.skippedBytes > 0 && (
                  <div className="text-[11px] font-mono tabular-nums text-slate-500">
                    +{formatBytes(comparison.totals.skippedBytes)} ada
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Progress & Detail Comparison / File Log Card */}
      <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
        {/* Header & Controls */}
        <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900">{statusHeadline}</h3>
            <p className="mt-1 text-xs font-mono text-slate-500 break-all">
              Tujuan: {job.resolvedDestinationPath}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {job.status === 'running' && (
              <button
                type="button"
                onClick={onPause}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Pause className="w-3.5 h-3.5" />
                Jeda
              </button>
            )}
            {job.status === 'paused' && (
              <button
                type="button"
                onClick={onResume}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Lanjutkan
              </button>
            )}
            {isActive && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5" />
                Hentikan
              </button>
            )}
            {!isActive && counts.failed > 0 && (
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Ulangi {counts.failed} Gagal
              </button>
            )}
            {!isActive && (
              <button
                type="button"
                onClick={onReset}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Salin Folder Lain
              </button>
            )}
          </div>
        </div>

        {/* Progress Bar & Live Metrics */}
        <div className="px-6 py-4 bg-slate-50/60 border-b border-slate-200 space-y-4">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-700">Progres Penyalinan</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {counts.percent}% · {counts.done}/{counts.total} file
              </span>
            </div>
            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  job.status === 'error' || (job.status === 'completed' && counts.failed > 0)
                    ? 'bg-amber-500'
                    : job.status === 'completed'
                    ? 'bg-emerald-600'
                    : 'bg-blue-600'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, counts.percent))}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-1">
            <div>
              <div className="text-xs text-slate-500">Folder Dibuat</div>
              <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-slate-900">
                {job.foldersCreated}/{job.foldersTotal}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Berhasil Disalin</div>
              <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-emerald-700">
                {counts.copied}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Ukuran Tersalin</div>
              <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-slate-900">
                {counts.copiedBytes > 0 ? formatBytes(counts.copiedBytes) : '0 B'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Dilewati / Gagal</div>
              <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-slate-900">
                <span className="text-amber-700">{counts.skipped}</span>
                <span className="text-slate-300 mx-1">/</span>
                <span className="text-red-700">{counts.failed}</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Durasi</div>
              <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-slate-900">
                {formatElapsed(elapsedMs)}
              </div>
            </div>
          </div>

          {job.fatalError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {job.fatalError}
            </div>
          )}
        </div>

        {/* View Switch: Tabel Pembanding SUMBER -- TUJUAN vs Log File */}
        <div className="px-6 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {comparison && (
              <button
                type="button"
                onClick={() => setDetailTab('comparison')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  detailTab === 'comparison'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Perbandingan SUMBER — TUJUAN
              </button>
            )}
            <button
              type="button"
              onClick={() => setDetailTab('files')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap font-mono tabular-nums ${
                detailTab === 'files'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rincian File ({counts.total})
            </button>
          </div>

          {detailTab === 'files' && (
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: `Semua (${counts.total})` },
                  { id: 'copied', label: `Tersalin (${counts.copied})` },
                  { id: 'skipped', label: `Dilewati (${counts.skipped})` },
                  { id: 'failed', label: `Gagal (${counts.failed})` },
                ] as { id: QueueFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap font-mono tabular-nums ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Tab 1: Per-Directory Comparison Table (SUMBER -- TUJUAN) */}
        {detailTab === 'comparison' && comparison ? (
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 z-10">
                <tr>
                  <th className="py-2.5 pl-6 pr-3">Direktori</th>
                  <th className="py-2.5 px-3 text-right">SUMBER (File · Ukuran)</th>
                  <th className="py-2.5 px-1 text-center w-8" aria-hidden="true">
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 mx-auto" />
                  </th>
                  <th className="py-2.5 px-3 text-right">TUJUAN (Tersalin · Ukuran)</th>
                  <th className="py-2.5 pl-3 pr-6 text-right w-36">Kesesuaian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {comparison.rows.map((row) => (
                  <tr key={row.relativeKey || '__root__'} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pl-6 pr-3 min-w-0">
                      <div
                        className="flex items-center gap-2 min-w-0"
                        style={{ paddingLeft: `${Math.min(row.depth, 4) * 14}px` }}
                      >
                        <Folder className="w-4 h-4 text-blue-600 shrink-0" />
                        <span
                          className={`truncate max-w-xs ${
                            row.depth === 0 ? 'font-semibold text-slate-900' : 'text-slate-800'
                          }`}
                          title={row.displayPath}
                        >
                          {row.displayPath}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      <span>{row.sourceFiles} file</span>
                      <span className="text-slate-300 mx-1.5">·</span>
                      <span className="text-slate-500">
                        {row.sourceBytes > 0 ? formatBytes(row.sourceBytes) : '0 B'}
                      </span>
                    </td>
                    <td className="py-2.5 px-1 text-center text-slate-300" aria-hidden="true">
                      —
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                      <div className="text-slate-900 font-medium">
                        <span>{row.copiedFiles} file</span>
                        <span className="text-slate-300 mx-1.5">·</span>
                        <span>{row.copiedBytes > 0 ? formatBytes(row.copiedBytes) : '0 B'}</span>
                      </div>
                      {(row.skippedFiles > 0 || row.failedFiles > 0) && (
                        <div className="text-[11px] text-slate-500">
                          {row.skippedFiles > 0 ? `${row.skippedFiles} dilewati` : ''}
                          {row.skippedFiles > 0 && row.failedFiles > 0 ? ' · ' : ''}
                          {row.failedFiles > 0 ? `${row.failedFiles} gagal` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 pr-6 text-right whitespace-nowrap">
                      {row.matchStatus === 'match' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Sesuai
                        </span>
                      ) : row.matchStatus === 'match_with_skip' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          <SkipForward className="w-3.5 h-3.5 shrink-0" />
                          Sesuai (Ada Duplikat)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          Selisih
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 bg-slate-100/95 border-t border-slate-200 text-xs font-bold text-slate-900">
                <tr>
                  <td className="py-3 pl-6 pr-3">
                    Total Keseluruhan ({comparison.totals.sourceFolders} direktori)
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {comparison.totals.sourceFiles} file ·{' '}
                    {comparison.totals.sourceBytes > 0
                      ? formatBytes(comparison.totals.sourceBytes)
                      : '0 B'}
                  </td>
                  <td className="py-3 px-1 text-center text-slate-400" aria-hidden="true">
                    —
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {comparison.totals.copiedFiles} file ·{' '}
                    {comparison.totals.copiedBytes > 0
                      ? formatBytes(comparison.totals.copiedBytes)
                      : '0 B'}
                    {comparison.totals.skippedFiles > 0
                      ? ` (+${comparison.totals.skippedFiles} dilewati)`
                      : ''}
                  </td>
                  <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                    {comparison.totals.isFullyMatched ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        Sesuai 100%
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        Perlu Periksa
                      </span>
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          /* Tab 2: Detailed File Queue Table */
          <div className="max-h-[380px] overflow-y-auto">
            {filteredItems.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                Tidak ada file pada kategori ini.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="py-2.5 pl-6 pr-3">File & Subdirektori</th>
                    <th className="py-2.5 px-3 text-right w-24">Ukuran</th>
                    <th className="py-2.5 pl-3 pr-6 text-right w-32">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredItems.map((item) => (
                    <tr
                      key={`${item.file.sourceFolderId}-${item.file.id}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="py-2.5 pl-6 pr-3 min-w-0">
                        <div className="font-medium text-slate-900 truncate max-w-md">
                          {item.file.name}
                        </div>
                        <div className="text-xs font-mono text-slate-500 truncate max-w-md">
                          {item.file.relativeFolderPath.length > 0
                            ? item.file.relativeFolderPath.join(' / ')
                            : '/ (Folder Induk)'}
                        </div>
                        {item.errorMessage && (
                          <div className="mt-1 text-xs text-red-700">{item.errorMessage}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {formatBytes(item.file.size)}
                      </td>
                      <td className="py-2.5 pl-3 pr-6 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <StatusLabel status={item.status} />
                          {item.copiedWebViewLink && (
                            <a
                              href={item.copiedWebViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Buka salinan di Google Drive"
                              className="text-slate-400 hover:text-blue-600 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
