/**
 * Local Storage & Download History Manager (`storage-history.js`)
 * Persists:
 *  1. Current Video List state (items, custom filenames, selection, status) in localStorage
 *  2. Long-term Completed Download History (by video ID) in localStorage & chrome.storage.local
 *     so previously downloaded Meta.ai videos are recognized across sessions.
 */

const LS_VIDEO_LIST_KEY = 'meta_ai_dl_video_list_v1';
const LS_HISTORY_MAP_KEY = 'meta_ai_dl_history_map_v1';
const LS_USER_SETTINGS_KEY = 'meta_ai_dl_user_settings_v1';
const MAX_HISTORY_ENTRIES = 2000;

export const DEFAULT_USER_SETTINGS = {
  autoScan: true,
  pasteDrawerOpen: false,
  rawHtmlText: '',
  saveMode: 'folder_picker',
  subfolderName: 'Meta_AI_Videos',
  savedFolderName: '',
  advancedSettingsOpen: false,
  conflictAction: 'uniquify',
  delayMs: 500,
  autoNamePrefix: 'clip',
  autoNameFormat: 'prefix_num',
  autoNameStart: 1,
  autoNamePad: 2,
  autoSyncOrder: false,
  activeFilter: 'all',
  searchQuery: '',
  listScrollTop: 0
};

/**
 * Normalizes a partial settings object against DEFAULT_USER_SETTINGS
 * @param {Record<string, any>} raw
 * @returns {typeof DEFAULT_USER_SETTINGS}
 */
export function normalizeUserSettings(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    autoScan: typeof src.autoScan === 'boolean' ? src.autoScan : DEFAULT_USER_SETTINGS.autoScan,
    pasteDrawerOpen:
      typeof src.pasteDrawerOpen === 'boolean'
        ? src.pasteDrawerOpen
        : DEFAULT_USER_SETTINGS.pasteDrawerOpen,
    rawHtmlText:
      typeof src.rawHtmlText === 'string' ? src.rawHtmlText : DEFAULT_USER_SETTINGS.rawHtmlText,
    saveMode:
      src.saveMode === 'subfolder' || src.saveMode === 'folder_picker'
        ? src.saveMode
        : DEFAULT_USER_SETTINGS.saveMode,
    subfolderName:
      typeof src.subfolderName === 'string' && src.subfolderName.trim()
        ? src.subfolderName.trim()
        : DEFAULT_USER_SETTINGS.subfolderName,
    savedFolderName:
      typeof src.savedFolderName === 'string'
        ? src.savedFolderName
        : DEFAULT_USER_SETTINGS.savedFolderName,
    advancedSettingsOpen:
      typeof src.advancedSettingsOpen === 'boolean'
        ? src.advancedSettingsOpen
        : DEFAULT_USER_SETTINGS.advancedSettingsOpen,
    conflictAction: ['uniquify', 'skip', 'overwrite'].includes(src.conflictAction)
      ? src.conflictAction
      : DEFAULT_USER_SETTINGS.conflictAction,
    delayMs:
      typeof src.delayMs === 'number' && Number.isFinite(src.delayMs) && src.delayMs >= 0
        ? Math.round(src.delayMs)
        : DEFAULT_USER_SETTINGS.delayMs,
    autoNamePrefix:
      typeof src.autoNamePrefix === 'string'
        ? src.autoNamePrefix
        : DEFAULT_USER_SETTINGS.autoNamePrefix,
    autoNameFormat: ['prefix_num', 'num_prefix', 'num_only', 'num_original'].includes(
      src.autoNameFormat
    )
      ? src.autoNameFormat
      : DEFAULT_USER_SETTINGS.autoNameFormat,
    autoNameStart:
      typeof src.autoNameStart === 'number' &&
      Number.isFinite(src.autoNameStart) &&
      src.autoNameStart >= 0
        ? Math.round(src.autoNameStart)
        : DEFAULT_USER_SETTINGS.autoNameStart,
    autoNamePad:
      typeof src.autoNamePad === 'number' && [1, 2, 3].includes(Math.round(src.autoNamePad))
        ? Math.round(src.autoNamePad)
        : DEFAULT_USER_SETTINGS.autoNamePad,
    autoSyncOrder:
      typeof src.autoSyncOrder === 'boolean'
        ? src.autoSyncOrder
        : DEFAULT_USER_SETTINGS.autoSyncOrder,
    activeFilter: [
      'all',
      'selected',
      'unselected',
      'pending',
      'downloaded',
      'renamed',
      'failed'
    ].includes(src.activeFilter)
      ? src.activeFilter
      : DEFAULT_USER_SETTINGS.activeFilter,
    searchQuery:
      typeof src.searchQuery === 'string' ? src.searchQuery : DEFAULT_USER_SETTINGS.searchQuery,
    listScrollTop:
      typeof src.listScrollTop === 'number' &&
      Number.isFinite(src.listScrollTop) &&
      src.listScrollTop >= 0
        ? Math.round(src.listScrollTop)
        : DEFAULT_USER_SETTINGS.listScrollTop
  };
}

/**
 * Loads persisted tool settings from both localStorage and chrome.storage.local
 * @returns {Promise<typeof DEFAULT_USER_SETTINGS>}
 */
export async function loadUserSettingsFromStorage() {
  let localParsed = {};
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LS_USER_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          localParsed = parsed;
        }
      }
    }
  } catch (err) {
    console.warn('[StorageHistory] Failed to read user settings from localStorage:', err);
  }

  let chromeParsed = {};
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const keysToGet = [LS_USER_SETTINGS_KEY, ...Object.keys(DEFAULT_USER_SETTINGS)];
      const stored = await chrome.storage.local.get(keysToGet);
      if (stored && typeof stored === 'object') {
        const nested =
          stored[LS_USER_SETTINGS_KEY] && typeof stored[LS_USER_SETTINGS_KEY] === 'object'
            ? stored[LS_USER_SETTINGS_KEY]
            : {};
        const flat = { ...stored };
        delete flat[LS_USER_SETTINGS_KEY];
        chromeParsed = { ...flat, ...nested };
      }
    }
  } catch (err) {
    console.warn('[StorageHistory] Failed to read user settings from chrome.storage.local:', err);
  }

  // Merge with localStorage taking priority for the most recent synchronous UI edits
  const merged = normalizeUserSettings({
    ...DEFAULT_USER_SETTINGS,
    ...chromeParsed,
    ...localParsed
  });

  return merged;
}

/**
 * Saves current tool settings synchronously to localStorage and asynchronously to chrome.storage.local
 * @param {Partial<typeof DEFAULT_USER_SETTINGS>} settings
 * @returns {typeof DEFAULT_USER_SETTINGS}
 */
export function saveUserSettingsToStorage(settings) {
  const normalized = normalizeUserSettings(settings);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LS_USER_SETTINGS_KEY, JSON.stringify(normalized));
    }
  } catch (err) {
    console.warn('[StorageHistory] Failed to save user settings to localStorage:', err);
  }

  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.set({
        [LS_USER_SETTINGS_KEY]: normalized,
        ...normalized
      });
    }
  } catch (err) {
    console.warn('[StorageHistory] Failed to save user settings to chrome.storage.local:', err);
  }

  return normalized;
}

/**
 * Loads the persisted video list from localStorage
 * @returns {Array<object>}
 */
export function loadVideoListFromLocalStorage() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LS_VIDEO_LIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    // Reset transient 'downloading' or 'queued' states from an interrupted session back to 'idle'
    return parsed.map((item) => ({
      ...item,
      status:
        item.status === 'downloading' || item.status === 'queued'
          ? 'idle'
          : item.status || 'idle',
      progress: item.status === 'completed' ? 100 : 0
    }));
  } catch (err) {
    console.warn('[StorageHistory] Failed to load video list from localStorage:', err);
    return [];
  }
}

/**
 * Saves the current video list to localStorage
 * @param {Array<object>} items
 */
export function saveVideoListToLocalStorage(items) {
  try {
    if (typeof localStorage === 'undefined') return;
    const serializable = (items || []).map((item) => ({
      id: item.id,
      url: item.url,
      filename: item.filename,
      customFilename: item.customFilename || item.filename,
      finalFilename: item.finalFilename || null,
      host: item.host || 'scontent.xx.fbcdn.net',
      isFbCdn: Boolean(item.isFbCdn),
      expiresAt: item.expiresAt || null,
      width: item.width || null,
      height: item.height || null,
      duration: item.duration || null,
      poster: item.poster || null,
      discoveredAt: item.discoveredAt || Date.now(),
      downloadedAt: item.downloadedAt || null,
      selected: Boolean(item.selected),
      status: item.status || 'idle',
      progress: item.status === 'completed' ? 100 : item.progress || 0,
      loadedBytes: item.loadedBytes || 0,
      totalBytes: item.totalBytes || 0,
      error: item.error || null
    }));

    localStorage.setItem(LS_VIDEO_LIST_KEY, JSON.stringify(serializable));
  } catch (err) {
    console.warn('[StorageHistory] Failed to save video list to localStorage:', err);
  }
}

/**
 * Loads the persistent Download History map ({ [videoId]: HistoryEntry }) from localStorage
 * @returns {Record<string, object>}
 */
export function loadDownloadHistoryMap() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LS_HISTORY_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (err) {
    console.warn('[StorageHistory] Failed to load download history map:', err);
    return {};
  }
}

/**
 * Records a completed video download into Local Storage history
 * @param {object} item - Completed video queue item
 * @param {string} [folderLabel] - Destination folder name
 * @returns {Record<string, object>} Updated history map
 */
export function recordCompletedDownloadInHistory(item, folderLabel = '') {
  if (!item || !item.id) return loadDownloadHistoryMap();

  try {
    const historyMap = loadDownloadHistoryMap();
    const now = Date.now();

    historyMap[item.id] = {
      id: item.id,
      originalFilename: item.filename,
      savedFilename: item.finalFilename || item.customFilename || item.filename,
      url: item.url,
      folderLabel: folderLabel || '',
      totalBytes: item.totalBytes || item.loadedBytes || 0,
      downloadedAt: now
    };

    // Trim oldest entries if exceeding MAX_HISTORY_ENTRIES
    const keys = Object.keys(historyMap);
    if (keys.length > MAX_HISTORY_ENTRIES) {
      const sorted = keys.sort(
        (a, b) => (historyMap[a]?.downloadedAt || 0) - (historyMap[b]?.downloadedAt || 0)
      );
      const toRemove = sorted.slice(0, keys.length - MAX_HISTORY_ENTRIES);
      toRemove.forEach((k) => delete historyMap[k]);
    }

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LS_HISTORY_MAP_KEY, JSON.stringify(historyMap));
    }
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.set({ [LS_HISTORY_MAP_KEY]: historyMap });
    }

    return historyMap;
  } catch (err) {
    console.warn('[StorageHistory] Failed to record download history:', err);
    return loadDownloadHistoryMap();
  }
}

/**
 * Clears all saved download history from Local Storage
 */
export function clearDownloadHistoryStorage() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LS_HISTORY_MAP_KEY);
    }
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.remove(LS_HISTORY_MAP_KEY);
    }
  } catch (err) {
    console.warn('[StorageHistory] Failed to clear history:', err);
  }
}
