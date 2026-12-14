import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  FolderSync,
  FolderOpen,
  Puzzle,
  Clock,
  Search,
  LogOut,
  Menu,
  X,
  ArrowRight,
  Bookmark,
  Trash2,
  Loader2,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  copySingleFile,
  DriveApiError,
  ensureFolderPath,
  extractFolderId,
  findOrCreateFolder,
  formatBytes,
  getFolderBreadcrumbTrail,
  listExistingFilesMap,
  resolvePathSegments,
  scanFolderTree,
  type ScanProgressUpdate,
} from './services/driveApi';
import type {
  CopyJobState,
  CopyQueueItem,
  DefaultDestinationSettings,
  DestinationPreset,
  DuplicatePolicy,
  ScanSummary,
  TransferHistoryEntry,
  WorkspaceTab,
} from './types/drive';
import {
  addHistoryEntry,
  clearHistory,
  loadDefaultDestination,
  loadHistory,
  loadPresets,
  saveDefaultDestination,
  savePresets,
} from './utils/storage';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { FolderTreeView } from './components/FolderTreeView';
import { DirectorySummaryTable } from './components/DirectorySummaryTable';
import { DestinationPathPicker, type DestinationMode } from './components/DestinationPathPicker';
import {
  DestinationFolderModal,
  type PickedFolderSelection,
} from './components/DestinationFolderModal';
import { ConfirmCopyModal } from './components/ConfirmCopyModal';
import { CopyProgressPanel } from './components/CopyProgressPanel';
import { SharedBrowserView } from './components/SharedBrowserView';
import { ExtensionSetupView } from './components/ExtensionSetupView';
import { HistoryView } from './components/HistoryView';

const DEFAULT_PICKED_FOLDER: PickedFolderSelection = {
  id: 'root',
  name: 'My Drive',
  webViewLink: 'https://drive.google.com/drive/my-drive',
  trail: [{ id: 'root', name: 'My Drive', webViewLink: 'https://drive.google.com/drive/my-drive' }],
};

const INITIAL_JOB_STATE: CopyJobState = {
  status: 'idle',
  startedAt: null,
  finishedAt: null,
  destinationRootId: null,
  destinationRootLink: null,
  resolvedDestinationPath: '',
  foldersCreated: 0,
  foldersTotal: 0,
  items: [],
};

const NAV_ITEMS: { id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'cloner', label: 'Salin Folder', icon: FolderSync },
  { id: 'shared', label: 'Folder Bersama', icon: FolderOpen },
  { id: 'extension', label: 'Ekstensi Browser', icon: Puzzle },
  { id: 'history', label: 'Riwayat', icon: Clock },
];

export default function App() {
  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Navigation & layout state
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('cloner');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Source folder scan state
  const [sourceInput, setSourceInput] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgressUpdate | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanSummary, setScanSummary] = useState<ScanSummary | null>(null);
  const [sourcePreviewTab, setSourcePreviewTab] = useState<'summary' | 'tree'>('summary');
  const scanAbortRef = useRef<AbortController | null>(null);

  // Persistent Default Destination Folder Settings
  const [defaultDestination, setDefaultDestination] = useState<DefaultDestinationSettings>(() =>
    loadDefaultDestination()
  );

  // Active Destination configuration state (initialized from user's saved default, customizable per copy)
  const [destinationMode, setDestinationMode] = useState<DestinationMode>(
    () => loadDefaultDestination().mode
  );
  const [pickedFolder, setPickedFolder] = useState<PickedFolderSelection>(() => {
    const def = loadDefaultDestination();
    return {
      id: def.folderId,
      name: def.folderName,
      webViewLink: def.folderWebViewLink,
      trail: def.folderTrail,
    };
  });
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [folderPickerTarget, setFolderPickerTarget] = useState<'session' | 'default'>('session');
  const [pathTemplate, setPathTemplate] = useState(() => loadDefaultDestination().pathTemplate);
  const [includeRootFolder, setIncludeRootFolder] = useState(
    () => loadDefaultDestination().includeRootFolder
  );
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>(
    () => loadDefaultDestination().duplicatePolicy
  );
  const [concurrency, setConcurrency] = useState(3);

  // Confirmation & Copy Job state
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [copyJob, setCopyJob] = useState<CopyJobState>(INITIAL_JOB_STATE);
  const copyAbortRef = useRef<AbortController | null>(null);
  const isPausedRef = useRef(false);
  const pauseResolversRef = useRef<(() => void)[]>([]);
  const destFolderMapRef = useRef<Map<string, string>>(new Map());
  const existingFilesCacheRef = useRef<Map<string, Map<string, string>>>(new Map());

  // Presets & History persisted in localStorage
  const [presets, setPresets] = useState<DestinationPreset[]>(() => loadPresets());
  const [history, setHistory] = useState<TransferHistoryEntry[]>(() => loadHistory());

  // Pending auto-scan & destination target from Chrome/Brave Extension or Bookmarklet query params
  const pendingExtensionScanRef = useRef<{
    sourceId: string;
    autoScan: boolean;
    destFolderId?: string;
    pickDest?: boolean;
  } | null>(null);

  // Parse query params from Chrome/Brave extension or Bookmarklet on initial load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sourceIdParam = params.get('sourceId');
    const destPathParam = params.get('destPath');
    const destFolderIdParam = params.get('destFolderId');
    const destFolderNameParam = params.get('destFolderName');
    const pickDestParam = params.get('pickDest');
    const autoScanParam = params.get('autoScan');

    if (destFolderIdParam) {
      const link =
        destFolderIdParam === 'root'
          ? 'https://drive.google.com/drive/my-drive'
          : `https://drive.google.com/drive/folders/${destFolderIdParam}`;
      const label = destFolderNameParam || (destFolderIdParam === 'root' ? 'My Drive' : 'Folder Tujuan');
      setDestinationMode('picked');
      setPickedFolder({
        id: destFolderIdParam,
        name: label,
        webViewLink: link,
        trail:
          destFolderIdParam === 'root'
            ? [{ id: 'root', name: 'My Drive', webViewLink: link }]
            : [
                { id: 'root', name: 'My Drive', webViewLink: 'https://drive.google.com/drive/my-drive' },
                { id: destFolderIdParam, name: label, webViewLink: link },
              ],
      });
    } else if (destPathParam) {
      setPathTemplate(destPathParam);
      setDestinationMode('custom');
    }

    if (sourceIdParam) {
      setSourceInput(sourceIdParam);
      setActiveTab('cloner');
      pendingExtensionScanRef.current = {
        sourceId: sourceIdParam,
        autoScan: autoScanParam === '1',
        destFolderId: destFolderIdParam || undefined,
        pickDest: pickDestParam === '1',
      };
    }
  }, []);

  // Initialize Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
        setNeedsAuth(false);
        setAuthReady(true);
      },
      () => {
        setAccessToken(null);
        setNeedsAuth(true);
        setAuthReady(true);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleScanFolder = useCallback(
    async (explicitInput?: string, explicitToken?: string) => {
      const rawInput = explicitInput ?? sourceInput;
      const folderId = extractFolderId(rawInput);

      if (!folderId) {
        setScanError(
          'Tautan atau ID folder Google Drive tidak valid. Tempelkan URL seperti https://drive.google.com/drive/folders/...'
        );
        return;
      }

      const token = explicitToken ?? accessToken ?? (await getAccessToken());
      if (!token) {
        setNeedsAuth(true);
        return;
      }

      scanAbortRef.current?.abort();
      const controller = new AbortController();
      scanAbortRef.current = controller;

      setScanError(null);
      setScanSummary(null);
      setCopyJob(INITIAL_JOB_STATE);
      setIsScanning(true);
      setScanProgress({ foldersScanned: 0, filesFound: 0, currentFolderName: 'Memuat metadata...' });

      try {
        const summary = await scanFolderTree(
          token,
          folderId,
          (progress) => setScanProgress(progress),
          controller.signal
        );
        setScanSummary(summary);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setScanError('Pemindaian folder dibatalkan.');
        } else if (err instanceof DriveApiError && err.status === 401) {
          clearAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
          setScanError('Sesi Google Drive berakhir. Silakan masuk kembali dengan Google.');
        } else if (err instanceof DriveApiError && err.status === 404) {
          setScanError(
            'Folder tidak ditemukan atau akun Google Anda belum memiliki izin akses ke folder tersebut.'
          );
        } else {
          setScanError(
            err instanceof Error ? err.message : 'Gagal memindai folder Google Drive.'
          );
        }
      } finally {
        setIsScanning(false);
      }
    },
    [accessToken, sourceInput]
  );

  // Trigger auto-scan & resolve destination folder once authenticated if user arrived from Extension
  useEffect(() => {
    if (accessToken && pendingExtensionScanRef.current) {
      const { sourceId, autoScan, destFolderId, pickDest } = pendingExtensionScanRef.current;
      pendingExtensionScanRef.current = null;

      if (destFolderId && destFolderId !== 'root') {
        getFolderBreadcrumbTrail(accessToken, destFolderId)
          .then((trail) => {
            const last = trail[trail.length - 1];
            if (last) {
              setPickedFolder({
                id: last.id,
                name: last.name,
                webViewLink: last.webViewLink,
                trail,
              });
              setDestinationMode('picked');
            }
          })
          .catch(() => {
            // keep initial fallback label if breadcrumb lookup fails
          });
      }

      if (pickDest) {
        setDestinationMode('picked');
        setFolderPickerTarget('session');
        setFolderPickerOpen(true);
      }

      if (autoScan) {
        handleScanFolder(sourceId, accessToken);
      }
    }
  }, [accessToken, handleScanFolder]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setAccessToken(result.accessToken);
        setNeedsAuth(false);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan Google. Pastikan pop-up browser tidak diblokir.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    scanAbortRef.current?.abort();
    copyAbortRef.current?.abort();
    await logout();
    setUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setScanSummary(null);
    setCopyJob(INITIAL_JOB_STATE);
  };

  const resolvedDestinationDisplay = useMemo(() => {
    const sourceName = scanSummary?.rootFolder.name || 'Day-1 Foto';
    const effectiveTemplate = destinationMode === 'picked' ? '' : pathTemplate;
    const segments = resolvePathSegments(effectiveTemplate, sourceName, includeRootFolder);
    return [...pickedFolder.trail.map((t) => t.name), ...segments].join(' / ');
  }, [destinationMode, pickedFolder, pathTemplate, includeRootFolder, scanSummary?.rootFolder.name]);

  const waitIfPaused = async (signal: AbortSignal) => {
    while (isPausedRef.current) {
      if (signal.aborted) {
        throw new DOMException('Proses dihentikan', 'AbortError');
      }
      await new Promise<void>((resolve) => {
        pauseResolversRef.current.push(resolve);
      });
    }
  };

  const handlePauseCopy = () => {
    isPausedRef.current = true;
    setCopyJob((prev) => (prev.status === 'running' ? { ...prev, status: 'paused' } : prev));
  };

  const handleResumeCopy = () => {
    isPausedRef.current = false;
    const resolvers = pauseResolversRef.current.splice(0);
    resolvers.forEach((r) => r());
    setCopyJob((prev) => (prev.status === 'paused' ? { ...prev, status: 'running' } : prev));
  };

  const handleCancelCopy = () => {
    isPausedRef.current = false;
    const resolvers = pauseResolversRef.current.splice(0);
    resolvers.forEach((r) => r());
    copyAbortRef.current?.abort();
  };

  const runCopyWorkerPool = useCallback(
    async (
      token: string,
      targetIndices: number[],
      initialItems: CopyQueueItem[],
      controller: AbortController,
      summary: ScanSummary,
      destRootId: string,
      destRootLink: string,
      resolvedPath: string
    ) => {
      const itemsState = [...initialItems];
      let cursor = 0;

      const updateItem = (idx: number, patch: Partial<CopyQueueItem>) => {
        itemsState[idx] = { ...itemsState[idx], ...patch };
        setCopyJob((prev) => {
          const nextItems = [...prev.items];
          nextItems[idx] = itemsState[idx];
          return { ...prev, items: nextItems };
        });
      };

      const workerCount = Math.min(concurrency, Math.max(1, targetIndices.length));

      const worker = async () => {
        while (true) {
          if (controller.signal.aborted) return;
          await waitIfPaused(controller.signal);

          const localIdx = cursor;
          cursor += 1;
          if (localIdx >= targetIndices.length) return;

          const itemIdx = targetIndices[localIdx];
          const item = itemsState[itemIdx];
          const relKey = item.file.relativeFolderPath.join('/');
          const targetParentId = destFolderMapRef.current.get(relKey) ?? destRootId;

          updateItem(itemIdx, { status: 'copying', errorMessage: undefined });

          try {
            let existingMap = existingFilesCacheRef.current.get(targetParentId);
            if (!existingMap) {
              existingMap = await listExistingFilesMap(token, targetParentId, controller.signal);
              existingFilesCacheRef.current.set(targetParentId, existingMap);
            }

            const result = await copySingleFile(
              token,
              item.file,
              targetParentId,
              duplicatePolicy,
              existingMap,
              controller.signal
            );

            updateItem(itemIdx, {
              status: result.status,
              copiedFileId: result.copiedFileId,
              copiedWebViewLink: result.copiedWebViewLink,
              attempts: item.attempts + result.attempts,
              completedAt: Date.now(),
            });
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') {
              updateItem(itemIdx, { status: 'queued' });
              return;
            }
            if (err instanceof DriveApiError && err.status === 401) {
              controller.abort();
              clearAccessToken();
              setAccessToken(null);
              setNeedsAuth(true);
              updateItem(itemIdx, {
                status: 'failed',
                errorMessage: 'Sesi Google Drive kedaluwarsa. Silakan masuk kembali.',
              });
              return;
            }
            updateItem(itemIdx, {
              status: 'failed',
              attempts: item.attempts + 1,
              errorMessage:
                err instanceof Error ? err.message : 'Gagal menyalin file ke Google Drive.',
            });
          }
        }
      };

      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      const wasAborted = controller.signal.aborted;
      const copiedFiles = itemsState.filter((i) => i.status === 'copied').length;
      const skippedFiles = itemsState.filter((i) => i.status === 'skipped').length;
      const failedFiles = itemsState.filter((i) => i.status === 'failed').length;
      const finalStatus = wasAborted ? 'cancelled' : 'completed';

      setCopyJob((prev) => ({
        ...prev,
        status: finalStatus,
        finishedAt: Date.now(),
        items: itemsState,
      }));

      const updatedHistory = addHistoryEntry({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sourceFolderId: summary.rootFolder.id,
        sourceFolderName: summary.rootFolder.name,
        destinationPath: resolvedPath,
        destinationFolderId: destRootId,
        destinationWebViewLink: destRootLink,
        totalFolders: summary.totalFolders,
        copiedFiles,
        skippedFiles,
        failedFiles,
        totalBytes: summary.totalBytes,
        status: wasAborted ? 'cancelled' : failedFiles > 0 ? 'partial' : 'completed',
        timestamp: new Date().toISOString(),
      });
      setHistory(updatedHistory);
    },
    [concurrency, duplicatePolicy]
  );

  const executeCopyJob = async () => {
    setConfirmOpen(false);
    if (!scanSummary) return;

    const token = accessToken ?? (await getAccessToken());
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    copyAbortRef.current?.abort();
    const controller = new AbortController();
    copyAbortRef.current = controller;
    isPausedRef.current = false;
    destFolderMapRef.current = new Map();
    existingFilesCacheRef.current = new Map();

    const effectiveTemplate = destinationMode === 'picked' ? '' : pathTemplate;
    const segments = resolvePathSegments(
      effectiveTemplate,
      scanSummary.rootFolder.name,
      includeRootFolder
    );
    const resolvedPath = [...pickedFolder.trail.map((t) => t.name), ...segments].join(' / ');

    const initialItems: CopyQueueItem[] = scanSummary.allFiles.map((file) => ({
      file,
      status: 'queued',
      attempts: 0,
    }));

    setCopyJob({
      status: 'preparing',
      startedAt: Date.now(),
      finishedAt: null,
      destinationRootId: null,
      destinationRootLink: null,
      resolvedDestinationPath: resolvedPath,
      foldersCreated: 0,
      foldersTotal: scanSummary.totalFolders,
      items: initialItems,
      sourceSummary: scanSummary,
    });

    try {
      // 1. Ensure destination root path exists in My Drive
      const destRoot = await ensureFolderPath(
        token,
        pickedFolder.id,
        segments,
        controller.signal
      );
      destFolderMapRef.current.set('', destRoot.id);

      let foldersPrepared = 1;
      setCopyJob((prev) => ({
        ...prev,
        destinationRootId: destRoot.id,
        destinationRootLink: destRoot.webViewLink,
        foldersCreated: foldersPrepared,
      }));

      // 2. Mirror every nested subfolder in exact depth order (including empty folders)
      const sortedSubfolders = [...scanSummary.allFolders].sort(
        (a, b) => a.relativePath.length - b.relativePath.length
      );

      for (const folder of sortedSubfolders) {
        if (controller.signal.aborted) {
          throw new DOMException('Proses dihentikan', 'AbortError');
        }
        await waitIfPaused(controller.signal);

        const parentKey = folder.relativePath.slice(0, -1).join('/');
        const parentDestId = destFolderMapRef.current.get(parentKey) ?? destRoot.id;
        const created = await findOrCreateFolder(
          token,
          parentDestId,
          folder.name,
          controller.signal
        );
        destFolderMapRef.current.set(folder.relativePath.join('/'), created.id);

        foldersPrepared += 1;
        setCopyJob((prev) => ({
          ...prev,
          foldersCreated: foldersPrepared,
        }));
      }

      // 3. Copy all files across all subdirectories
      setCopyJob((prev) => ({ ...prev, status: 'running' }));
      const allIndices = initialItems.map((_, idx) => idx);
      await runCopyWorkerPool(
        token,
        allIndices,
        initialItems,
        controller,
        scanSummary,
        destRoot.id,
        destRoot.webViewLink,
        resolvedPath
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setCopyJob((prev) => ({
          ...prev,
          status: 'cancelled',
          finishedAt: Date.now(),
        }));
        return;
      }
      if (err instanceof DriveApiError && err.status === 401) {
        clearAccessToken();
        setAccessToken(null);
        setNeedsAuth(true);
      }
      setCopyJob((prev) => ({
        ...prev,
        status: 'error',
        finishedAt: Date.now(),
        fatalError:
          err instanceof Error ? err.message : 'Gagal membuat direktori tujuan di Google Drive.',
      }));
    }
  };

  const handleRetryFailed = async () => {
    if (!scanSummary || !copyJob.destinationRootId || !copyJob.destinationRootLink) return;
    const token = accessToken ?? (await getAccessToken());
    if (!token) {
      setNeedsAuth(true);
      return;
    }

    const failedIndices = copyJob.items
      .map((item, idx) => (item.status === 'failed' ? idx : -1))
      .filter((idx) => idx !== -1);

    if (failedIndices.length === 0) return;

    const controller = new AbortController();
    copyAbortRef.current = controller;
    isPausedRef.current = false;

    setCopyJob((prev) => ({
      ...prev,
      status: 'running',
      finishedAt: null,
      fatalError: undefined,
    }));

    await runCopyWorkerPool(
      token,
      failedIndices,
      copyJob.items,
      controller,
      scanSummary,
      copyJob.destinationRootId,
      copyJob.destinationRootLink,
      copyJob.resolvedDestinationPath
    );
  };

  const handleSelectSharedFolder = (folderId: string) => {
    setSourceInput(folderId);
    setActiveTab('cloner');
    handleScanFolder(folderId);
  };

  const handleRerunFromHistory = (sourceFolderId: string, destinationPath: string) => {
    setSourceInput(sourceFolderId);
    const stripped = destinationPath.replace(/^My Drive\s*\/\s*/i, '');
    setPickedFolder(DEFAULT_PICKED_FOLDER);
    setDestinationMode('custom');
    setPathTemplate(stripped);
    setIncludeRootFolder(false);
    setActiveTab('cloner');
    handleScanFolder(sourceFolderId);
  };

  const handleApplyPreset = (preset: DestinationPreset) => {
    const baseLink =
      preset.baseFolderId === 'root'
        ? 'https://drive.google.com/drive/my-drive'
        : `https://drive.google.com/drive/folders/${preset.baseFolderId}`;
    setPickedFolder(
      preset.baseFolderId === 'root'
        ? DEFAULT_PICKED_FOLDER
        : {
            id: preset.baseFolderId,
            name: preset.baseFolderName,
            webViewLink: baseLink,
            trail: [
              { id: 'root', name: 'My Drive', webViewLink: 'https://drive.google.com/drive/my-drive' },
              { id: preset.baseFolderId, name: preset.baseFolderName, webViewLink: baseLink },
            ],
          }
    );
    if (preset.pathTemplate.trim()) {
      setDestinationMode('custom');
      setPathTemplate(preset.pathTemplate);
    } else {
      setDestinationMode('picked');
      setPathTemplate('');
    }
    setIncludeRootFolder(preset.includeRootFolder);
    setDuplicatePolicy(preset.duplicatePolicy);
    setActiveTab('cloner');
    setMobileMenuOpen(false);
  };

  const handleSavePreset = (label: string) => {
    const newPreset: DestinationPreset = {
      id: `preset-${Date.now()}`,
      label,
      baseFolderId: pickedFolder.id,
      baseFolderName: pickedFolder.name,
      pathTemplate: destinationMode === 'picked' ? '' : pathTemplate,
      includeRootFolder,
      duplicatePolicy,
    };
    const next = [newPreset, ...presets];
    setPresets(next);
    savePresets(next);
  };

  const handleDeletePreset = (id: string) => {
    const next = presets.filter((p) => p.id !== id);
    setPresets(next);
    savePresets(next);
  };

  const currentTabTitle =
    NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Salin Folder';

  const isJobRunning =
    copyJob.status === 'preparing' || copyJob.status === 'running' || copyJob.status === 'paused';

  return (
    <div className="min-h-screen flex bg-slate-50/50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-200 bg-white">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('cloner')}
            className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap"
          >
            DriveClone
          </button>
        </div>

        <nav className="p-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Saved Destination Presets */}
        <div className="px-4 py-4 border-t border-slate-200 flex-1 overflow-y-auto">
          <div className="flex items-center justify-between px-2 mb-2.5">
            <span className="text-xs font-semibold text-slate-500">Preset Jalur Tujuan</span>
          </div>
          <div className="space-y-1">
            {presets.map((preset) => (
              <div
                key={preset.id}
                className="group flex items-center justify-between gap-1 rounded-md hover:bg-slate-100 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className="flex-1 flex items-center gap-2 px-2 py-2 text-left text-xs text-slate-700 hover:text-slate-900 min-w-0"
                >
                  <Bookmark className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{preset.label}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePreset(preset.id)}
                  title="Hapus preset"
                  className="p-1.5 text-slate-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Account Footer */}
        <div className="p-4 border-t border-slate-200">
          {user && !needsAuth ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {user.displayName || 'Akun Google'}
                </div>
                <div className="text-xs text-slate-500 truncate">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleLogin}
              disabled={isLoggingIn}
              className="w-full py-2 px-3 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              {isLoggingIn ? 'Menghubungkan...' : 'Hubungkan Google Drive'}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-lg font-extrabold tracking-tight text-slate-900">
                DriveClone
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
                aria-label="Tutup menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="p-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="px-4 py-3 border-t border-slate-200 flex-1 overflow-y-auto">
              <div className="text-xs font-semibold text-slate-500 px-2 mb-2">
                Preset Jalur Tujuan
              </div>
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className="w-full flex items-center gap-2 px-2 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 rounded-md"
                >
                  <Bookmark className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{preset.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on Left, Single Primary Action on Right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-6 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Buka navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold text-slate-500 whitespace-nowrap hidden sm:inline">
                DriveClone
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{currentTabTitle}</span>
              {activeTab === 'cloner' && scanSummary && (
                <>
                  <span className="text-slate-300 hidden md:inline" aria-hidden="true">
                    /
                  </span>
                  <span className="text-slate-500 truncate hidden md:inline max-w-[260px]">
                    {scanSummary.rootFolder.name}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="shrink-0">
            {needsAuth ? (
              <GoogleSignInButton onClick={handleLogin} loading={isLoggingIn} />
            ) : activeTab === 'cloner' && scanSummary && copyJob.status === 'idle' ? (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
              >
                Salin Semua ({scanSummary.totalFiles} File)
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab(activeTab === 'extension' ? 'cloner' : 'extension')}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                {activeTab === 'extension' ? 'Ke Penyalin Folder' : 'Pasang Ekstensi Chrome/Brave'}
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-8">
          {/* Sign-In Gate for Drive-Dependent Tabs */}
          {authReady && needsAuth && (activeTab === 'cloner' || activeTab === 'shared') ? (
            <div className="border border-slate-200 rounded-xl bg-white p-8 sm:p-12">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                <div className="lg:col-span-7 space-y-5">
                  <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-tight text-balance">
                    Salin seluruh folder bersama Google Drive beserta semua subdirektorinya dalam satu perintah
                  </h1>
                  <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
                    Tidak perlu lagi menyalin file satu per satu dari setiap subfolder. Pilih folder
                    induk yang dibagikan klien atau tim, tentukan jalur direktori tujuan kustom di
                    Google Drive Anda, dan biarkan DriveClone menyalin 100% struktur serta file di
                    dalamnya secara otomatis.
                  </p>

                  {authError && (
                    <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{authError}</span>
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap items-center gap-4">
                    <GoogleSignInButton
                      onClick={handleLogin}
                      loading={isLoggingIn}
                      label="Masuk dengan Google Drive"
                    />
                    <button
                      type="button"
                      onClick={() => setActiveTab('extension')}
                      className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
                    >
                      Lihat Ekstensi Chrome & Brave →
                    </button>
                  </div>
                </div>

                {/* Structural Example Preview */}
                <div className="lg:col-span-5 border border-slate-200 rounded-xl bg-slate-50/70 p-6 space-y-4">
                  <div className="text-xs font-semibold text-slate-500">
                    Contoh Struktur Rekursif yang Disalin Utuh
                  </div>
                  <div className="font-mono text-xs text-slate-800 space-y-1.5 leading-relaxed">
                    <div className="font-semibold text-blue-700">Day-1 Foto/</div>
                    <div className="pl-4 text-slate-700">├── Hotel/ (seluruh foto & video)</div>
                    <div className="pl-4 text-slate-700">├── Gili Trawangan/</div>
                    <div className="pl-4 text-slate-700">├── Lunch/</div>
                    <div className="pl-4 text-slate-700">├── Oleh-Oleh/</div>
                    <div className="pl-4 text-slate-700">├── Dinner/</div>
                    <div className="pl-4 text-slate-700">└── Sunset point/</div>
                  </div>
                  <div className="pt-3 border-t border-slate-200 text-xs text-slate-600">
                    <span className="font-medium text-slate-900">Jalur tujuan kustom:</span>
                    <div className="mt-1 font-mono text-slate-800">
                      My Drive / Proyek Client / 2026 / Day-1 Foto
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : activeTab === 'cloner' ? (
            <div className="space-y-8">
              {/* Step 1: Source Folder URL / ID Command Bar */}
              <section className="border border-slate-200 rounded-xl bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h1 className="text-lg font-bold text-slate-900">
                      1. Pilih Folder Sumber Google Drive
                    </h1>
                    <p className="text-sm text-slate-500">
                      Tempel tautan folder Google Drive yang sedang aktif atau pilih dari tab{' '}
                      <button
                        type="button"
                        onClick={() => setActiveTab('shared')}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        Folder Bersama
                      </button>
                      .
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleScanFolder();
                  }}
                  className="flex flex-col sm:flex-row gap-3"
                >
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={sourceInput}
                      onChange={(e) => setSourceInput(e.target.value)}
                      disabled={isScanning || isJobRunning}
                      placeholder="https://drive.google.com/drive/folders/1AbCdEf... atau Folder ID"
                      className="w-full pl-10 pr-4 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-50"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isScanning ? (
                      <button
                        type="button"
                        onClick={() => scanAbortRef.current?.abort()}
                        className="px-4 py-2.5 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap"
                      >
                        Batalkan Pindai
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={!sourceInput.trim() || isJobRunning}
                        className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-45"
                      >
                        Pindai Folder & Subdirektori
                      </button>
                    )}
                  </div>
                </form>

                {/* Live Scanning Progress Indicator */}
                {isScanning && scanProgress && (
                  <div className="mt-4 flex items-center gap-3 px-4 py-3 rounded-lg bg-slate-50 border border-slate-200 text-sm">
                    <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span className="font-medium text-slate-900">
                        Memindai direktori:{' '}
                      </span>
                      <span className="font-mono text-xs text-slate-700">
                        {scanProgress.currentFolderName}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums text-xs text-slate-600 shrink-0">
                      {scanProgress.foldersScanned} folder · {scanProgress.filesFound} file
                    </div>
                  </div>
                )}

                {scanError && (
                  <div className="mt-4 flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{scanError}</span>
                  </div>
                )}

                {/* Always-visible Default Destination Folder Bar */}
                <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-slate-600 whitespace-nowrap">
                      Folder Tujuan Default:
                    </span>
                    <span className="font-mono text-slate-900 truncate max-w-md">
                      {defaultDestination.mode === 'custom' && defaultDestination.pathTemplate.trim()
                        ? `${defaultDestination.folderTrail.map((t) => t.name).join(' / ')} / ${defaultDestination.pathTemplate}`
                        : defaultDestination.folderTrail.map((t) => t.name).join(' / ')}
                    </span>
                    <a
                      href={defaultDestination.folderWebViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Buka folder tujuan default di Google Drive"
                      className="text-slate-400 hover:text-blue-600 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFolderPickerTarget('default');
                      setFolderPickerOpen(true);
                    }}
                    disabled={isJobRunning}
                    className="font-semibold text-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45"
                  >
                    Ubah Folder Default (Popup)
                  </button>
                </div>
              </section>

              {/* Active Copy Progress Panel */}
              {copyJob.status !== 'idle' && (
                <CopyProgressPanel
                  job={copyJob}
                  onPause={handlePauseCopy}
                  onResume={handleResumeCopy}
                  onCancel={handleCancelCopy}
                  onRetryFailed={handleRetryFailed}
                  onReset={() => setCopyJob(INITIAL_JOB_STATE)}
                />
              )}

              {/* Step 2 & 3: Scanned Tree Summary + Custom Destination Path */}
              {scanSummary && copyJob.status === 'idle' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left: Scanned Directory Summary & Tree Preview */}
                  <section className="lg:col-span-7 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          2. Rincian Direktori Asal ({scanSummary.rootFolder.name})
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                          <span>{scanSummary.totalFolders} direktori</span>
                          <span aria-hidden="true">·</span>
                          <span>{scanSummary.totalFiles} file</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-700">
                            {scanSummary.totalBytes > 0 ? formatBytes(scanSummary.totalBytes) : '0 B'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">Pemilik: {scanSummary.ownerName}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                          <button
                            type="button"
                            onClick={() => setSourcePreviewTab('summary')}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                              sourcePreviewTab === 'summary'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Ringkasan Direktori
                          </button>
                          <button
                            type="button"
                            onClick={() => setSourcePreviewTab('tree')}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                              sourcePreviewTab === 'tree'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Pohon File
                          </button>
                        </div>

                        {scanSummary.rootFolder.webViewLink && (
                          <a
                            href={scanSummary.rootFolder.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
                          >
                            Buka
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>

                    {sourcePreviewTab === 'summary' ? (
                      <DirectorySummaryTable scanSummary={scanSummary} />
                    ) : (
                      <FolderTreeView rootFolder={scanSummary.rootFolder} />
                    )}
                  </section>

                  {/* Right: Custom Destination Path & Launch CTA */}
                  <section className="lg:col-span-5 border border-slate-200 rounded-xl bg-white p-6 space-y-6">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        3. Atur Jalur Tujuan di Drive Anda
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Folder yang belum ada pada jalur tujuan akan dibuat otomatis tanpa
                        menduplikasi folder yang sudah tersedia.
                      </p>
                    </div>

                    <DestinationPathPicker
                      sourceFolderName={scanSummary.rootFolder.name}
                      destinationMode={destinationMode}
                      pickedFolder={pickedFolder}
                      pathTemplate={pathTemplate}
                      includeRootFolder={includeRootFolder}
                      duplicatePolicy={duplicatePolicy}
                      concurrency={concurrency}
                      onDestinationModeChange={setDestinationMode}
                      onOpenFolderPopup={() => {
                        setFolderPickerTarget('session');
                        setFolderPickerOpen(true);
                      }}
                      onPathTemplateChange={setPathTemplate}
                      onIncludeRootFolderChange={setIncludeRootFolder}
                      onDuplicatePolicyChange={setDuplicatePolicy}
                      onConcurrencyChange={setConcurrency}
                      onSavePreset={handleSavePreset}
                      onSaveAsDefault={() => {
                        const updated: DefaultDestinationSettings = {
                          mode: destinationMode,
                          folderId: pickedFolder.id,
                          folderName: pickedFolder.name,
                          folderWebViewLink: pickedFolder.webViewLink,
                          folderTrail: pickedFolder.trail,
                          pathTemplate,
                          includeRootFolder,
                          duplicatePolicy,
                        };
                        setDefaultDestination(updated);
                        saveDefaultDestination(updated);
                      }}
                    />

                    <div className="pt-4 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() => setConfirmOpen(true)}
                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
                      >
                        Salin Seluruh Folder & {scanSummary.totalFiles} File
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {/* Empty Guidance when Authenticated but No Folder Scanned Yet */}
              {!scanSummary && !isScanning && copyJob.status === 'idle' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
                  <div className="border border-slate-200 rounded-xl bg-white p-5">
                    <div className="text-xs font-mono font-semibold text-blue-600 mb-2">01.</div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Tempel Tautan atau Jelajahi Folder Bersama
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                      Salin URL folder Google Drive yang sedang Anda buka (misal <em>Day-1 Foto</em>)
                      atau pilih langsung dari daftar Folder Bersama.
                    </p>
                  </div>
                  <div className="border border-slate-200 rounded-xl bg-white p-5">
                    <div className="text-xs font-mono font-semibold text-blue-600 mb-2">02.</div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Kustomisasi Path Tujuan di My Drive
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                      Pilih folder tujuan atau ketik jalur bertingkat seperti{' '}
                      <span className="font-mono">Proyek / Lombok / {'{SourceName}'}</span> dan
                      simpan sebagai preset cepat.
                    </p>
                  </div>
                  <div className="border border-slate-200 rounded-xl bg-white p-5">
                    <div className="text-xs font-mono font-semibold text-blue-600 mb-2">03.</div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Salin 100% File & Subfolder Otomatis
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                      Semua file di dalam subfolder hingga folder induk disalin paralel dengan
                      penanganan rate-limit otomatis dan fitur ulangi jika ada yang gagal.
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'shared' ? (
            <SharedBrowserView
              accessToken={accessToken}
              onSelectFolder={handleSelectSharedFolder}
              onRequireAuth={handleLogin}
            />
          ) : activeTab === 'extension' ? (
            <ExtensionSetupView
              defaultDestination={defaultDestination}
              presets={presets}
              isAuthenticated={!needsAuth}
              onOpenDefaultFolderPicker={() => {
                setFolderPickerTarget('default');
                setFolderPickerOpen(true);
              }}
              onRequireAuth={handleLogin}
            />
          ) : (
            <HistoryView
              entries={history}
              onRerun={handleRerunFromHistory}
              onClearAll={() => {
                clearHistory();
                setHistory([]);
              }}
            />
          )}
        </main>
      </div>

      {/* Destination Folder Picker Popup Modal */}
      <DestinationFolderModal
        isOpen={folderPickerOpen}
        accessToken={accessToken}
        initialSelection={
          folderPickerTarget === 'default'
            ? {
                id: defaultDestination.folderId,
                name: defaultDestination.folderName,
                webViewLink: defaultDestination.folderWebViewLink,
                trail: defaultDestination.folderTrail,
              }
            : pickedFolder
        }
        onSelect={(selection) => {
          setPickedFolder(selection);
          if (folderPickerTarget === 'default') {
            const updated: DefaultDestinationSettings = {
              ...defaultDestination,
              mode: 'picked',
              folderId: selection.id,
              folderName: selection.name,
              folderWebViewLink: selection.webViewLink,
              folderTrail: selection.trail,
            };
            setDefaultDestination(updated);
            saveDefaultDestination(updated);
            setDestinationMode('picked');
          }
          setFolderPickerOpen(false);
        }}
        onClose={() => setFolderPickerOpen(false)}
      />

      {/* Mandatory Explicit Confirmation Modal before Writing to Google Drive */}
      {scanSummary && (
        <ConfirmCopyModal
          isOpen={confirmOpen}
          scanSummary={scanSummary}
          resolvedPath={resolvedDestinationDisplay}
          destinationUrl={pickedFolder.webViewLink}
          duplicatePolicy={duplicatePolicy}
          onConfirm={executeCopyJob}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </div>
  );
}
