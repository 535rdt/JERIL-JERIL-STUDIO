export const STORAGE_KEYS = {
  CATALOG: 'jeril_product_catalog_v1',
  DESIGN: 'jeril_card_design_v1',
  SAVED_DESIGNS: 'jeril_saved_designs_v1',
  SHEET_BATCHES: 'jeril_print_sheet_batches_v1',
  SHEET_SETTINGS: 'jeril_print_sheet_settings_v1',
  SAVED_PAPER_SIZES: 'jeril_saved_paper_sizes_v1',
  ACTIVE_PRODUCT: 'jeril_active_product_v1',
  ACTIVE_CATALOG_ID: 'jeril_active_catalog_id_v1',
  SAVED_BRANDS: 'jeril_saved_brands_v1',
  LS_TIMESTAMPS: 'jeril_ls_timestamps_v1',
};

const IDB_NAME = 'jeril_studio_db_v1';
const IDB_STORE = 'kv';

function readFileRawAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses large uploaded photos (keeps <= 1000px longest side) so high-res
 * camera/phone images remain crisp for 300 DPI labels without filling localStorage.
 */
export async function optimizeImageFileToDataUrl(file, maxSide = 1000, quality = 0.86) {
  const rawUrl = await readFileRawAsDataUrl(file);
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawUrl;
  }

  // Keep small files (< 180 KB) untouched to avoid unnecessary re-encoding
  if (file.size && file.size < 180 * 1024) {
    return rawUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(rawUrl);
          return;
        }
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const optimized =
          mime === 'image/png'
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', quality);
        resolve(optimized.length < rawUrl.length ? optimized : rawUrl);
      } catch {
        resolve(rawUrl);
      }
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function idbGet(key) {
  try {
    const db = await openIdb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(key);
      getReq.onsuccess = () => resolve(getReq.result ?? null);
      getReq.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function idbSet(key, value) {
  try {
    const db = await openIdb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export function getLsTimestamps() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LS_TIMESTAMPS);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function setLsTimestamp(key, ts) {
  try {
    const map = getLsTimestamps();
    map[key] = ts;
    localStorage.setItem(STORAGE_KEYS.LS_TIMESTAMPS, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export async function idbGetStamped(key) {
  const raw = await idbGet(key);
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw) && 'ts' in raw && 'value' in raw) {
    return raw;
  }
  return { value: raw, ts: 0 };
}

export async function idbSetStamped(key, value, ts = Date.now()) {
  return idbSet(key, { value, ts });
}

/**
 * Writes a JSON value to localStorage; if QuotaExceededError happens because
 * bulky keys (catalog / sheetBatches) already fill the 5MB cap, evicts those
 * heavy keys from localStorage (they live safely in IndexedDB) and retries.
 */
export function writeLocalStorageSafe(key, value, heavyKeysToEvict = []) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    if (heavyKeysToEvict.length > 0) {
      try {
        for (const hk of heavyKeysToEvict) {
          if (hk !== key) localStorage.removeItem(hk);
        }
        localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}
