import JSZip from 'jszip';

export interface ExtensionTargetFolder {
  id: string;
  name: string;
  webViewLink: string;
}

export interface ExtensionConfig {
  appUrl: string;
  defaultMode: 'picked' | 'custom';
  defaultDestPath: string;
  defaultTargetFolder: ExtensionTargetFolder;
  savedTargetFolders: ExtensionTargetFolder[];
  autoScan: boolean;
}

function generateIconPngBlob(size: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas context unavailable'));
      return;
    }

    const r = Math.round(size * 0.22);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(size - r, 0);
    ctx.quadraticCurveTo(size, 0, size, r);
    ctx.lineTo(size, size - r);
    ctx.quadraticCurveTo(size, size, size - r, size);
    ctx.lineTo(r, size);
    ctx.quadraticCurveTo(0, size, 0, size - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();

    const pad = size * 0.22;
    const w = size - pad * 2;
    const h = size * 0.48;
    const topY = size * 0.3;

    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(pad + size * 0.08, topY - size * 0.08, w * 0.84, h * 0.88);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(pad, topY + size * 0.04, w * 0.84, h * 0.88);
    ctx.fillRect(pad, topY - size * 0.02, w * 0.36, size * 0.09);

    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to render extension icon'));
    }, 'image/png');
  });
}

export function buildBookmarkletCode(
  appUrl: string,
  defaultMode: 'picked' | 'custom',
  defaultDestPath: string,
  defaultTargetFolder: ExtensionTargetFolder
): string {
  const cleanUrl = appUrl.replace(/\/+$/, '');
  const destQuery =
    defaultMode === 'picked'
      ? `&destFolderId=${encodeURIComponent(defaultTargetFolder.id)}&destFolderName=${encodeURIComponent(
          defaultTargetFolder.name
        )}`
      : `&destPath=${encodeURIComponent(defaultDestPath.trim())}`;

  const fnBody = `(()=>{const u=location.href;const m=u.match(/\\/folders\\/([a-zA-Z0-9_-]{10,})/)||u.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);if(!m){alert('Buka folder Google Drive terlebih dahulu sebelum menjalankan DriveClone.');return;}const target='${cleanUrl}/?sourceId='+encodeURIComponent(m[1])+'${destQuery}&autoScan=1';window.open(target,'_blank','noopener');})();`;
  return `javascript:${fnBody}`;
}

export async function generateChromeBraveExtensionZip(config: ExtensionConfig): Promise<Blob> {
  const cleanAppUrl = config.appUrl.replace(/\/+$/, '');
  const defaultDest = config.defaultDestPath.trim() || 'Arsip Proyek / {SourceName}';

  // Ensure defaultTargetFolder and My Drive root are cleanly deduplicated in savedTargetFolders
  const folderMap = new Map<string, ExtensionTargetFolder>();
  folderMap.set(config.defaultTargetFolder.id, config.defaultTargetFolder);
  for (const f of config.savedTargetFolders) {
    if (!folderMap.has(f.id)) {
      folderMap.set(f.id, f);
    }
  }
  if (!folderMap.has('root')) {
    folderMap.set('root', {
      id: 'root',
      name: 'My Drive (Root)',
      webViewLink: 'https://drive.google.com/drive/my-drive',
    });
  }
  const initialTargetFolders = Array.from(folderMap.values());

  const zip = new JSZip();

  const manifest = {
    manifest_version: 3,
    name: 'DriveClone — Salin Folder Google Drive Otomatis',
    version: '1.1.0',
    description:
      'Salin otomatis seluruh file dan subdirektori dari folder Google Drive yang sedang aktif ke folder tujuan pilihan Anda.',
    permissions: ['activeTab', 'storage'],
    host_permissions: ['https://drive.google.com/*'],
    icons: {
      '16': 'icons/icon16.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
    action: {
      default_popup: 'popup.html',
      default_title: 'DriveClone — Salin Folder Aktif',
      default_icon: {
        '16': 'icons/icon16.png',
        '48': 'icons/icon48.png',
      },
    },
    background: {
      service_worker: 'background.js',
    },
    content_scripts: [
      {
        matches: ['https://drive.google.com/*'],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
    commands: {
      'clone-active-folder': {
        suggested_key: {
          default: 'Alt+Shift+C',
          mac: 'Alt+Shift+C',
        },
        description: 'Salin folder Google Drive yang sedang dibuka ke DriveClone',
      },
    },
  };

  const backgroundJs = `const DEFAULT_APP_URL = ${JSON.stringify(cleanAppUrl)};
const DEFAULT_MODE = ${JSON.stringify(config.defaultMode)};
const DEFAULT_DEST_PATH = ${JSON.stringify(defaultDest)};
const DEFAULT_TARGET_FOLDER_ID = ${JSON.stringify(config.defaultTargetFolder.id)};
const DEFAULT_TARGET_FOLDERS = ${JSON.stringify(initialTargetFolders)};
const AUTO_SCAN = ${config.autoScan ? 'true' : 'false'};

function extractFolderId(url) {
  if (!url) return null;
  const m = url.match(/\\/folders\\/([a-zA-Z0-9_-]{10,})/) || url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  return m ? m[1] : null;
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'clone-active-folder') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const folderId = extractFolderId(tab?.url || '');
  if (!folderId) return;

  const stored = await chrome.storage.sync.get({
    appUrl: DEFAULT_APP_URL,
    destMode: DEFAULT_MODE,
    destPath: DEFAULT_DEST_PATH,
    selectedTargetId: DEFAULT_TARGET_FOLDER_ID,
    targetFolders: DEFAULT_TARGET_FOLDERS,
  });

  const base = stored.appUrl.replace(/\\/+$/, '');
  let target = base + '/?sourceId=' + encodeURIComponent(folderId);

  if (stored.destMode === 'picked') {
    const picked = (stored.targetFolders || DEFAULT_TARGET_FOLDERS).find(
      (f) => f.id === stored.selectedTargetId
    ) || { id: 'root', name: 'My Drive' };
    target +=
      '&destFolderId=' +
      encodeURIComponent(picked.id) +
      '&destFolderName=' +
      encodeURIComponent(picked.name);
  } else {
    target += '&destPath=' + encodeURIComponent(stored.destPath || DEFAULT_DEST_PATH);
  }

  if (AUTO_SCAN) target += '&autoScan=1';
  chrome.tabs.create({ url: target });
});
`;

  const contentJs = `(function () {
  const DEFAULT_APP_URL = ${JSON.stringify(cleanAppUrl)};
  const DEFAULT_MODE = ${JSON.stringify(config.defaultMode)};
  const DEFAULT_DEST_PATH = ${JSON.stringify(defaultDest)};
  const DEFAULT_TARGET_FOLDER_ID = ${JSON.stringify(config.defaultTargetFolder.id)};
  const DEFAULT_TARGET_FOLDERS = ${JSON.stringify(initialTargetFolders)};
  const BUTTON_ID = 'driveclone-floating-trigger';

  function getActiveFolderId() {
    const m = location.href.match(/\\/folders\\/([a-zA-Z0-9_-]{10,})/);
    return m ? m[1] : null;
  }

  function removeButton() {
    const el = document.getElementById(BUTTON_ID);
    if (el) el.remove();
  }

  function ensureButton() {
    const folderId = getActiveFolderId();
    if (!folderId) {
      removeButton();
      return;
    }

    if (document.getElementById(BUTTON_ID)) return;

    const btn = document.createElement('button');
    btn.id = BUTTON_ID;
    btn.type = 'button';
    btn.textContent = 'Salin Folder ke Drive Saya';
    Object.assign(btn.style, {
      position: 'fixed',
      right: '24px',
      bottom: '24px',
      zIndex: '2147483647',
      backgroundColor: '#0f172a',
      color: '#ffffff',
      border: '1px solid rgba(255,255,255,0.14)',
      borderRadius: '10px',
      padding: '10px 16px',
      fontSize: '13px',
      fontWeight: '600',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      boxShadow: '0 8px 24px rgba(15,23,42,0.22)',
      cursor: 'pointer',
      transition: 'transform 140ms ease, background-color 140ms ease',
    });

    btn.addEventListener('mouseenter', () => {
      btn.style.backgroundColor = '#1d4ed8';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.backgroundColor = '#0f172a';
    });

    btn.addEventListener('click', () => {
      const currentId = getActiveFolderId();
      if (!currentId) return;
      chrome.storage.sync.get(
        {
          appUrl: DEFAULT_APP_URL,
          destMode: DEFAULT_MODE,
          destPath: DEFAULT_DEST_PATH,
          selectedTargetId: DEFAULT_TARGET_FOLDER_ID,
          targetFolders: DEFAULT_TARGET_FOLDERS,
        },
        (cfg) => {
          const base = cfg.appUrl.replace(/\\/+$/, '');
          let url = base + '/?sourceId=' + encodeURIComponent(currentId);
          if (cfg.destMode === 'picked') {
            const picked = (cfg.targetFolders || DEFAULT_TARGET_FOLDERS).find(
              (f) => f.id === cfg.selectedTargetId
            ) || { id: 'root', name: 'My Drive' };
            url +=
              '&destFolderId=' +
              encodeURIComponent(picked.id) +
              '&destFolderName=' +
              encodeURIComponent(picked.name);
          } else {
            url += '&destPath=' + encodeURIComponent(cfg.destPath || DEFAULT_DEST_PATH);
          }
          url += '&autoScan=1';
          window.open(url, '_blank', 'noopener');
        }
      );
    });

    document.body.appendChild(btn);
  }

  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
    }
    ensureButton();
  }, 900);

  ensureButton();
})();
`;

  const popupHtml = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>DriveClone</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 370px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: #0f172a;
      background: #ffffff;
      padding: 16px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 12px;
      border-bottom: 1px solid #e2e8f0;
      margin-bottom: 12px;
    }
    .brand { font-size: 15px; font-weight: 700; letter-spacing: -0.01em; }
    .shortcut { font-size: 11px; color: #64748b; font-family: monospace; }
    .status {
      font-size: 12px;
      line-height: 1.45;
      padding: 9px 11px;
      border-radius: 8px;
      margin-bottom: 12px;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      color: #334155;
    }
    .status.detected {
      border-color: #bfdbfe;
      background: #eff6ff;
      color: #1e3a8a;
    }
    .folder-id {
      display: block;
      font-family: monospace;
      font-size: 11px;
      margin-top: 3px;
      word-break: break-all;
      color: #2563eb;
    }
    .tabs {
      display: flex;
      gap: 4px;
      padding: 3px;
      background: #f1f5f9;
      border-radius: 8px;
      margin-bottom: 12px;
    }
    .tab-btn {
      flex: 1;
      border: none;
      background: transparent;
      padding: 7px 8px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      color: #475569;
      cursor: pointer;
    }
    .tab-btn.active {
      background: #ffffff;
      color: #0f172a;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    }
    .panel { display: none; margin-bottom: 12px; }
    .panel.active { display: block; }
    label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: #334155;
      margin-bottom: 6px;
    }
    select, input {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      font-size: 12.5px;
      color: #0f172a;
      background: #ffffff;
    }
    select:focus, input:focus {
      outline: 2px solid #2563eb;
      outline-offset: 1px;
      border-color: #2563eb;
    }
    .target-url {
      margin-top: 6px;
      font-family: monospace;
      font-size: 10.5px;
      color: #64748b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mini-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 9px;
    }
    .mini-btn {
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      font-size: 11px;
      font-weight: 600;
      padding: 5px 8px;
      border-radius: 6px;
      cursor: pointer;
    }
    .mini-btn:hover:not(:disabled) {
      background: #f8fafc;
      color: #0f172a;
    }
    .mini-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .mini-btn.danger { color: #b91c1c; border-color: #fecaca; }
    .mini-btn.danger:hover { background: #fef2f2; }
    .add-box {
      margin-top: 10px;
      padding: 10px;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      background: #f8fafc;
      display: none;
    }
    .add-box.open { display: block; }
    .add-box input { margin-bottom: 7px; font-size: 12px; }
    .add-box-row { display: flex; gap: 6px; justify-content: flex-end; }
    .tokens {
      display: flex;
      gap: 5px;
      margin-top: 6px;
      flex-wrap: wrap;
    }
    .token-chip {
      border: none;
      background: #f1f5f9;
      color: #334155;
      font-family: monospace;
      font-size: 11px;
      padding: 3px 7px;
      border-radius: 5px;
      cursor: pointer;
    }
    .token-chip:hover { background: #e2e8f0; }
    .notice {
      font-size: 11px;
      color: #15803d;
      margin-top: 6px;
      min-height: 15px;
    }
    .btn-primary {
      width: 100%;
      padding: 10px 14px;
      background: #2563eb;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-primary:hover:not(:disabled) { background: #1d4ed8; }
    .btn-primary:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-secondary {
      width: 100%;
      margin-top: 7px;
      padding: 8px 12px;
      background: #ffffff;
      color: #0f172a;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-secondary:hover:not(:disabled) { background: #f8fafc; }
    .btn-secondary:disabled { opacity: 0.45; cursor: not-allowed; }
    .footer-link {
      margin-top: 10px;
      text-align: center;
      font-size: 11px;
      color: #64748b;
    }
    .footer-link a { color: #2563eb; text-decoration: none; font-weight: 500; }
  </style>
</head>
<body>
  <div class="header">
    <span class="brand">DriveClone</span>
    <span class="shortcut">Alt+Shift+C</span>
  </div>

  <div id="statusBox" class="status">Memeriksa tab Google Drive aktif...</div>

  <div class="tabs">
    <button id="tabPicked" type="button" class="tab-btn active">Jalur Tujuan dipilih</button>
    <button id="tabCustom" type="button" class="tab-btn">Ketik Jalur Kustom</button>
  </div>

  <!-- Tab 1: Select Saved Target Folder -->
  <div id="panelPicked" class="panel active">
    <label for="targetSelect">Folder Tujuan di Google Drive Anda</label>
    <select id="targetSelect"></select>
    <div id="targetUrlPreview" class="target-url"></div>

    <div class="mini-actions">
      <button id="captureTabBtn" type="button" class="mini-btn">+ Simpan Tab Ini sbg Target</button>
      <button id="toggleAddUrlBtn" type="button" class="mini-btn">+ Tambah URL Folder</button>
      <button id="deleteTargetBtn" type="button" class="mini-btn danger" style="display:none;">Hapus</button>
    </div>

    <div id="addUrlBox" class="add-box">
      <input id="newTargetName" type="text" placeholder="Nama Folder (misal: Proyek Lombok 2026)" />
      <input id="newTargetUrl" type="text" placeholder="URL Folder Google Drive tujuan..." />
      <div class="add-box-row">
        <button id="cancelAddUrlBtn" type="button" class="mini-btn">Batal</button>
        <button id="saveNewTargetBtn" type="button" class="mini-btn" style="background:#0f172a;color:#fff;border-color:#0f172a;">Simpan Target</button>
      </div>
    </div>

    <div id="targetNotice" class="notice"></div>
  </div>

  <!-- Tab 2: Custom Path Template -->
  <div id="panelCustom" class="panel">
    <label for="destInput">Jalur Subdirektori Kustom di My Drive</label>
    <input id="destInput" type="text" placeholder="Arsip Proyek / {SourceName}" />
    <div class="tokens">
      <button type="button" class="token-chip" data-token="{SourceName}">{SourceName}</button>
      <button type="button" class="token-chip" data-token="{YYYY-MM-DD}">{YYYY-MM-DD}</button>
      <button type="button" class="token-chip" data-token="{YYYY}">{YYYY}</button>
    </div>
  </div>

  <button id="cloneBtn" class="btn-primary" disabled>Salin Folder & Subdirektori</button>
  <button id="pickInWebBtn" class="btn-secondary" disabled>Pilih Folder Tujuan via Popup Web App</button>

  <div class="footer-link">
    <a id="openAppLink" href="#" target="_blank" rel="noopener">Buka DriveClone Web App</a>
  </div>

  <script src="popup.js"></script>
</body>
</html>
`;

  const popupJs = `const DEFAULT_APP_URL = ${JSON.stringify(cleanAppUrl)};
const DEFAULT_MODE = ${JSON.stringify(config.defaultMode)};
const DEFAULT_DEST_PATH = ${JSON.stringify(defaultDest)};
const DEFAULT_TARGET_FOLDER_ID = ${JSON.stringify(config.defaultTargetFolder.id)};
const DEFAULT_TARGET_FOLDERS = ${JSON.stringify(initialTargetFolders)};
const AUTO_SCAN = ${config.autoScan ? 'true' : 'false'};

function extractFolderId(url) {
  if (!url) return null;
  const trimmed = url.trim();
  const m =
    trimmed.match(/\\/folders\\/([a-zA-Z0-9_-]{10,})/) ||
    trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (m) return m[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  return null;
}

function cleanDriveTitle(title) {
  if (!title) return 'Folder Google Drive';
  return title.replace(/\\s*-\\s*Google Drive$/i, '').trim() || 'Folder Google Drive';
}

document.addEventListener('DOMContentLoaded', async () => {
  const statusBox = document.getElementById('statusBox');
  const tabPicked = document.getElementById('tabPicked');
  const tabCustom = document.getElementById('tabCustom');
  const panelPicked = document.getElementById('panelPicked');
  const panelCustom = document.getElementById('panelCustom');
  const targetSelect = document.getElementById('targetSelect');
  const targetUrlPreview = document.getElementById('targetUrlPreview');
  const captureTabBtn = document.getElementById('captureTabBtn');
  const toggleAddUrlBtn = document.getElementById('toggleAddUrlBtn');
  const deleteTargetBtn = document.getElementById('deleteTargetBtn');
  const addUrlBox = document.getElementById('addUrlBox');
  const newTargetName = document.getElementById('newTargetName');
  const newTargetUrl = document.getElementById('newTargetUrl');
  const cancelAddUrlBtn = document.getElementById('cancelAddUrlBtn');
  const saveNewTargetBtn = document.getElementById('saveNewTargetBtn');
  const targetNotice = document.getElementById('targetNotice');
  const destInput = document.getElementById('destInput');
  const cloneBtn = document.getElementById('cloneBtn');
  const pickInWebBtn = document.getElementById('pickInWebBtn');
  const openAppLink = document.getElementById('openAppLink');

  const stored = await chrome.storage.sync.get({
    appUrl: DEFAULT_APP_URL,
    destMode: DEFAULT_MODE,
    destPath: DEFAULT_DEST_PATH,
    selectedTargetId: DEFAULT_TARGET_FOLDER_ID,
    targetFolders: DEFAULT_TARGET_FOLDERS,
  });

  const appUrl = stored.appUrl.replace(/\\/+$/, '');
  let destMode = stored.destMode === 'custom' ? 'custom' : 'picked';
  let targetFolders =
    Array.isArray(stored.targetFolders) && stored.targetFolders.length > 0
      ? stored.targetFolders
      : DEFAULT_TARGET_FOLDERS;
  let selectedTargetId = stored.selectedTargetId || targetFolders[0].id;

  destInput.value = stored.destPath || DEFAULT_DEST_PATH;
  openAppLink.href = appUrl;

  function showNotice(msg, isError = false) {
    targetNotice.style.color = isError ? '#b91c1c' : '#15803d';
    targetNotice.textContent = msg;
    if (msg) {
      setTimeout(() => {
        if (targetNotice.textContent === msg) targetNotice.textContent = '';
      }, 2800);
    }
  }

  function applyModeUI() {
    const isPicked = destMode === 'picked';
    tabPicked.classList.toggle('active', isPicked);
    tabCustom.classList.toggle('active', !isPicked);
    panelPicked.classList.toggle('active', isPicked);
    panelCustom.classList.toggle('active', !isPicked);
    chrome.storage.sync.set({ destMode });
  }

  function renderTargetSelect() {
    targetSelect.innerHTML = '';
    for (const folder of targetFolders) {
      const opt = document.createElement('option');
      opt.value = folder.id;
      opt.textContent = folder.name;
      targetSelect.appendChild(opt);
    }
    if (!targetFolders.some((f) => f.id === selectedTargetId)) {
      selectedTargetId = targetFolders[0]?.id || 'root';
    }
    targetSelect.value = selectedTargetId;
    const active = targetFolders.find((f) => f.id === selectedTargetId);
    targetUrlPreview.textContent = active ? active.webViewLink : '';
    deleteTargetBtn.style.display = active && active.id !== 'root' ? 'inline-block' : 'none';
  }

  tabPicked.addEventListener('click', () => {
    destMode = 'picked';
    applyModeUI();
  });

  tabCustom.addEventListener('click', () => {
    destMode = 'custom';
    applyModeUI();
  });

  targetSelect.addEventListener('change', () => {
    selectedTargetId = targetSelect.value;
    chrome.storage.sync.set({ selectedTargetId });
    renderTargetSelect();
  });

  destInput.addEventListener('input', () => {
    chrome.storage.sync.set({ destPath: destInput.value });
  });

  document.querySelectorAll('.token-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const token = chip.getAttribute('data-token');
      const cur = destInput.value.trim();
      destInput.value = cur ? (cur.endsWith('/') ? cur + ' ' + token : cur + ' / ' + token) : token;
      chrome.storage.sync.set({ destPath: destInput.value });
      destInput.focus();
    });
  });

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const activeFolderId = extractFolderId(tab?.url || '');
  const activeTabTitle = cleanDriveTitle(tab?.title || '');

  captureTabBtn.disabled = !activeFolderId;
  captureTabBtn.addEventListener('click', () => {
    if (!activeFolderId) return;
    const link = 'https://drive.google.com/drive/folders/' + activeFolderId;
    const existingIdx = targetFolders.findIndex((f) => f.id === activeFolderId);
    if (existingIdx >= 0) {
      targetFolders[existingIdx].name = activeTabTitle;
    } else {
      targetFolders.unshift({ id: activeFolderId, name: activeTabTitle, webViewLink: link });
    }
    selectedTargetId = activeFolderId;
    chrome.storage.sync.set({ targetFolders, selectedTargetId });
    renderTargetSelect();
    showNotice('Folder "' + activeTabTitle + '" disimpan sebagai target.');
  });

  toggleAddUrlBtn.addEventListener('click', () => {
    addUrlBox.classList.toggle('open');
    if (addUrlBox.classList.contains('open')) newTargetName.focus();
  });

  cancelAddUrlBtn.addEventListener('click', () => {
    addUrlBox.classList.remove('open');
    newTargetName.value = '';
    newTargetUrl.value = '';
  });

  saveNewTargetBtn.addEventListener('click', () => {
    const id = extractFolderId(newTargetUrl.value);
    if (!id) {
      showNotice('Masukkan URL folder Google Drive yang valid.', true);
      return;
    }
    const name = newTargetName.value.trim() || 'Folder Tujuan (' + id.slice(0, 6) + ')';
    const link = 'https://drive.google.com/drive/folders/' + id;
    const existingIdx = targetFolders.findIndex((f) => f.id === id);
    if (existingIdx >= 0) {
      targetFolders[existingIdx] = { id, name, webViewLink: link };
    } else {
      targetFolders.unshift({ id, name, webViewLink: link });
    }
    selectedTargetId = id;
    chrome.storage.sync.set({ targetFolders, selectedTargetId });
    renderTargetSelect();
    addUrlBox.classList.remove('open');
    newTargetName.value = '';
    newTargetUrl.value = '';
    showNotice('Target "' + name + '" ditambahkan.');
  });

  deleteTargetBtn.addEventListener('click', () => {
    if (selectedTargetId === 'root') return;
    targetFolders = targetFolders.filter((f) => f.id !== selectedTargetId);
    selectedTargetId = targetFolders[0]?.id || 'root';
    chrome.storage.sync.set({ targetFolders, selectedTargetId });
    renderTargetSelect();
    showNotice('Target folder dihapus dari daftar.');
  });

  applyModeUI();
  renderTargetSelect();

  if (activeFolderId) {
    statusBox.className = 'status detected';
    statusBox.innerHTML =
      'Folder Google Drive aktif terdeteksi: <strong>' +
      activeTabTitle.replace(/</g, '&lt;') +
      '</strong><span class="folder-id">' +
      activeFolderId +
      '</span>';
    cloneBtn.disabled = false;
    pickInWebBtn.disabled = false;

    cloneBtn.addEventListener('click', () => {
      let targetUrl = appUrl + '/?sourceId=' + encodeURIComponent(activeFolderId);
      if (destMode === 'picked') {
        const picked = targetFolders.find((f) => f.id === selectedTargetId) || {
          id: 'root',
          name: 'My Drive',
        };
        targetUrl +=
          '&destFolderId=' +
          encodeURIComponent(picked.id) +
          '&destFolderName=' +
          encodeURIComponent(picked.name);
      } else {
        const destPath = destInput.value.trim();
        chrome.storage.sync.set({ destPath });
        targetUrl += '&destPath=' + encodeURIComponent(destPath);
      }
      if (AUTO_SCAN) targetUrl += '&autoScan=1';
      chrome.tabs.create({ url: targetUrl });
    });

    pickInWebBtn.addEventListener('click', () => {
      const targetUrl =
        appUrl +
        '/?sourceId=' +
        encodeURIComponent(activeFolderId) +
        '&pickDest=1' +
        (AUTO_SCAN ? '&autoScan=1' : '');
      chrome.tabs.create({ url: targetUrl });
    });
  } else {
    statusBox.textContent =
      'Tab saat ini bukan halaman folder Google Drive. Buka folder bersama (misal "Day-1 Foto") di drive.google.com terlebih dahulu.';
  }
});
`;

  const readmeTxt = `DriveClone Companion Extension v1.1.0 (Chrome & Brave)
======================================================

Cara Memasang / Memperbarui di Google Chrome / Brave Browser:
1. Ekstrak file ZIP ini ke folder ekstensi Anda (timpa folder lama jika memperbarui).
2. Buka chrome://extensions (Chrome) atau brave://extensions (Brave).
3. Aktifkan "Developer mode" di pojok kanan atas.
4. Klik "Load unpacked" (atau klik tombol Reload pada ekstensi DriveClone jika sudah terpasang).
5. Fitur baru di v1.1.0:
   - Tab "Jalur Tujuan dipilih" dengan dropdown daftar target folder tersimpan.
   - Tombol "+ Simpan Tab Ini sbg Target" untuk langsung menyimpan folder My Drive yang sedang dibuka ke daftar tujuan.
   - Tombol "+ Tambah URL Folder" untuk menambahkan URL folder tujuan secara manual.
   - Tombol "Pilih Folder Tujuan via Popup Web App" untuk langsung membuka penjelajah struktur Google Drive di DriveClone.

Web App URL Terhubung: ${cleanAppUrl}
Mode Default: ${config.defaultMode}
Folder Tujuan Default: ${config.defaultTargetFolder.name} (${config.defaultTargetFolder.webViewLink})
`;

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('background.js', backgroundJs);
  zip.file('content.js', contentJs);
  zip.file('popup.html', popupHtml);
  zip.file('popup.js', popupJs);
  zip.file('README.txt', readmeTxt);

  const [icon16, icon48, icon128] = await Promise.all([
    generateIconPngBlob(16),
    generateIconPngBlob(48),
    generateIconPngBlob(128),
  ]);
  zip.file('icons/icon16.png', icon16);
  zip.file('icons/icon48.png', icon48);
  zip.file('icons/icon128.png', icon128);

  return zip.generateAsync({ type: 'blob' });
}
