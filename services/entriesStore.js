import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter } from 'react-native';

const ENTRIES_KEY = 'rt_entries';

let cachedEntries = null;
let inflightLoad = null;

function parseDateMsFast(val) {
  if (!val) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

export function parseEntriesSafe(raw) {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const map = new Map();
    for (let i = 0; i < parsed.length; i += 1) {
      const item = parsed[i];
      if (!item || typeof item !== 'object' || item.id === undefined || item.id === null) continue;
      const id = String(item.id).trim();
      if (!id) continue;
      const existing = map.get(id);
      if (!existing) {
        map.set(id, { ...item, id });
      } else if (parseDateMsFast(item.updatedAt) >= parseDateMsFast(existing.updatedAt)) {
        map.set(id, { ...item, id });
      }
    }
    return Array.from(map.values());
  } catch {
    return [];
  }
}

/**
 * Returns the cached `rt_entries` array reference in O(1) memory time when warm,
 * preventing redundant AsyncStorage disk reads, JSON.parse calls, and useMemo invalidations
 * on every tab switch.
 */
export async function getEntriesCached({ forceReload = false } = {}) {
  if (!forceReload && Array.isArray(cachedEntries)) {
    return cachedEntries;
  }
  if (inflightLoad && !forceReload) {
    return inflightLoad;
  }
  inflightLoad = AsyncStorage.getItem(ENTRIES_KEY)
    .then((raw) => {
      const parsed = parseEntriesSafe(raw);
      cachedEntries = parsed;
      return parsed;
    })
    .catch(() => {
      cachedEntries = [];
      return cachedEntries;
    })
    .finally(() => {
      inflightLoad = null;
    });
  return inflightLoad;
}

/**
 * Updates both the in-memory cache and AsyncStorage atomically, then notifies listeners.
 */
export async function saveEntriesCached(nextEntries) {
  const safeList = Array.isArray(nextEntries) ? [...nextEntries] : [];
  cachedEntries = safeList;
  await AsyncStorage.setItem(ENTRIES_KEY, JSON.stringify(safeList));
  DeviceEventEmitter.emit('ENTRIES_UPDATED', safeList);
  return safeList;
}

/**
 * Clears the in-memory cache (used during Reset All Data).
 */
export function invalidateEntriesCache() {
  cachedEntries = null;
  inflightLoad = null;
}
