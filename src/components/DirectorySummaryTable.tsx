import React, { useMemo } from 'react';
import { Folder } from 'lucide-react';
import type { ScanSummary } from '../types/drive';
import { formatBytes } from '../services/driveApi';
import { buildDirectoryStats } from '../utils/folderStats';

interface DirectorySummaryTableProps {
  scanSummary: ScanSummary;
  compact?: boolean;
}

export const DirectorySummaryTable: React.FC<DirectorySummaryTableProps> = ({
  scanSummary,
  compact = false,
}) => {
  const rows = useMemo(
    () => buildDirectoryStats(scanSummary.rootFolder),
    [scanSummary.rootFolder]
  );

  return (
    <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
      <div className={compact ? 'max-h-48 overflow-y-auto' : 'max-h-[420px] overflow-y-auto'}>
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 z-10">
            <tr>
              <th className={compact ? 'py-2 pl-3.5 pr-2' : 'py-2.5 pl-4 pr-3'}>
                Direktori Asal
              </th>
              <th className={`${compact ? 'py-2 px-2' : 'py-2.5 px-3'} text-right whitespace-nowrap`}>
                Jumlah File
              </th>
              <th className={`${compact ? 'py-2 pl-2 pr-3.5' : 'py-2.5 pl-3 pr-4'} text-right whitespace-nowrap`}>
                Ukuran
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                <td
                  className={`${compact ? 'py-1.5 pl-3.5 pr-2' : 'py-2.5 pl-4 pr-3'} min-w-0`}
                >
                  <div
                    className="flex items-center gap-2 min-w-0"
                    style={{ paddingLeft: `${Math.min(row.depth, 4) * (compact ? 10 : 14)}px` }}
                  >
                    <Folder className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span
                      className={`truncate ${
                        row.depth === 0 ? 'font-semibold text-slate-900' : 'text-slate-800'
                      }`}
                      title={row.displayPath}
                    >
                      {row.depth === 0 ? `${row.name} (Induk)` : row.name}
                    </span>
                  </div>
                </td>
                <td
                  className={`${
                    compact ? 'py-1.5 px-2' : 'py-2.5 px-3'
                  } text-right font-mono tabular-nums text-slate-700 whitespace-nowrap`}
                >
                  {row.directFiles} file
                </td>
                <td
                  className={`${
                    compact ? 'py-1.5 pl-2 pr-3.5' : 'py-2.5 pl-3 pr-4'
                  } text-right font-mono tabular-nums text-slate-600 whitespace-nowrap`}
                >
                  {row.directBytes > 0 ? formatBytes(row.directBytes) : '0 B'}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 bg-slate-100/95 border-t border-slate-200 text-xs sm:text-sm font-semibold text-slate-900">
            <tr>
              <td className={compact ? 'py-2 pl-3.5 pr-2' : 'py-2.5 pl-4 pr-3'}>
                Total Keseluruhan ({scanSummary.totalFolders} direktori)
              </td>
              <td
                className={`${
                  compact ? 'py-2 px-2' : 'py-2.5 px-3'
                } text-right font-mono tabular-nums whitespace-nowrap`}
              >
                {scanSummary.totalFiles} file
              </td>
              <td
                className={`${
                  compact ? 'py-2 pl-2 pr-3.5' : 'py-2.5 pl-3 pr-4'
                } text-right font-mono tabular-nums whitespace-nowrap`}
              >
                {scanSummary.totalBytes > 0 ? formatBytes(scanSummary.totalBytes) : '0 B'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
