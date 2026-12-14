import type {
  DefaultDestinationSettings,
  DestinationPreset,
  TransferHistoryEntry,
} from '../types/drive';

const PRESETS_KEY = 'driveclone_presets_v1';
const HISTORY_KEY = 'driveclone_history_v1';
const DEFAULT_DEST_KEY = 'driveclone_default_dest_v1';

export const DEFAULT_DESTINATION_SETTINGS: DefaultDestinationSettings = {
  mode: 'picked',
  folderId: 'root',
  folderName: 'My Drive',
  folderWebViewLink: 'https://drive.google.com/drive/my-drive',
  folderTrail: [
    { id: 'root', name: 'My Drive', webViewLink: 'https://drive.google.com/drive/my-drive' },
  ],
  pathTemplate: 'Arsip Proyek / {SourceName}',
  includeRootFolder: true,
  duplicatePolicy: 'skip',
};

export function loadDefaultDestination(): DefaultDestinationSettings {
  try {
    const raw = localStorage.getItem(DEFAULT_DEST_KEY);
    if (!raw) return DEFAULT_DESTINATION_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<DefaultDestinationSettings>;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_DESTINATION_SETTINGS;
    return {
      mode: parsed.mode === 'custom' ? 'custom' : 'picked',
      folderId: parsed.folderId || 'root',
      folderName: parsed.folderName || 'My Drive',
      folderWebViewLink:
        parsed.folderWebViewLink ||
        (parsed.folderId && parsed.folderId !== 'root'
          ? `https://drive.google.com/drive/folders/${parsed.folderId}`
          : 'https://drive.google.com/drive/my-drive'),
      folderTrail:
        Array.isArray(parsed.folderTrail) && parsed.folderTrail.length > 0
          ? parsed.folderTrail
          : DEFAULT_DESTINATION_SETTINGS.folderTrail,
      pathTemplate:
        typeof parsed.pathTemplate === 'string'
          ? parsed.pathTemplate
          : DEFAULT_DESTINATION_SETTINGS.pathTemplate,
      includeRootFolder:
        typeof parsed.includeRootFolder === 'boolean' ? parsed.includeRootFolder : true,
      duplicatePolicy:
        parsed.duplicatePolicy === 'rename' || parsed.duplicatePolicy === 'overwrite'
          ? parsed.duplicatePolicy
          : 'skip',
    };
  } catch {
    return DEFAULT_DESTINATION_SETTINGS;
  }
}

export function saveDefaultDestination(settings: DefaultDestinationSettings): void {
  try {
    localStorage.setItem(DEFAULT_DEST_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export const DEFAULT_PRESETS: DestinationPreset[] = [
  {
    id: 'preset-arsip-proyek',
    label: 'Arsip Proyek / {SourceName}',
    baseFolderId: 'root',
    baseFolderName: 'My Drive',
    pathTemplate: 'Arsip Proyek / {SourceName}',
    includeRootFolder: true,
    duplicatePolicy: 'skip',
  },
  {
    id: 'preset-client-backup',
    label: 'Backup Client / Tanggal / Folder',
    baseFolderId: 'root',
    baseFolderName: 'My Drive',
    pathTemplate: 'Backup Client / {YYYY-MM-DD} / {SourceName}',
    includeRootFolder: true,
    duplicatePolicy: 'skip',
  },
  {
    id: 'preset-foto-dokumentasi',
    label: 'Dokumentasi Foto / {SourceName}',
    baseFolderId: 'root',
    baseFolderName: 'My Drive',
    pathTemplate: 'Dokumentasi Foto / {SourceName}',
    includeRootFolder: true,
    duplicatePolicy: 'rename',
  },
];

export function loadPresets(): DestinationPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) return DEFAULT_PRESETS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_PRESETS;
    return parsed;
  } catch {
    return DEFAULT_PRESETS;
  }
}

export function savePresets(presets: DestinationPreset[]): void {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage quota errors
  }
}

export function loadHistory(): TransferHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(entries: TransferHistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 50)));
  } catch {
    // ignore storage quota errors
  }
}

export function addHistoryEntry(entry: TransferHistoryEntry): TransferHistoryEntry[] {
  const existing = loadHistory();
  const updated = [entry, ...existing].slice(0, 50);
  saveHistory(updated);
  return updated;
}

export function clearHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
}
