import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter } from 'react-native';

const ENTRIES_KEY = 'rt_entries';

let cachedEntries = null;
let inflightLoad = null;
let storeGeneration = 0;
let resetEpoch = 0;
let writeQueue = Promise.resolve();

function parseDateMsFast(val) {
  if (!val) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

export function parseEntriesSafe(raw, { strict = false } = {}) {
  if (raw === null || raw === undefined || raw === '') return [];
  if (typeof raw !== 'string') {
    if (strict) {
      const err = new Error('Stored entries data has an invalid format.');
      err.code = 'CORRUPT_ENTRIES_STORAGE';
      throw err;
    }
    return [];
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    if (strict) {
      const err = new Error('Stored entries JSON is corrupted.');
      err.code = 'CORRUPT_ENTRIES_STORAGE';
      throw err;
    }
    return [];
  }
  if (!Array.isArray(parsed)) {
    if (strict) {
      const err = new Error('Stored entries root value is not an array.');
      err.code = 'CORRUPT_ENTRIES_STORAGE';
      throw err;
    }
    return [];
  }
  const map = new Map();
  for (let i = 0; i < parsed.length; i += 1) {
    const item = parsed[i];
    if (!item || typeof item !== 'object' || item.id === undefined || item.id === null) continue;
    const id = String(item.id).trim();
    if (!id) continue;
    // Normalize valid numeric string amounts at the read boundary (N11)
    let normalizedItem = item;
    if (typeof item.amount === 'string') {
      const coerced = Number(item.amount);
      if (Number.isFinite(coerced)) {
        normalizedItem = { ...item, amount: coerced };
      }
    }
    const existing = map.get(id);
    if (!existing) {
      map.set(id, { ...normalizedItem, id });
    } else if (parseDateMsFast(normalizedItem.updatedAt) >= parseDateMsFast(existing.updatedAt)) {
      map.set(id, { ...normalizedItem, id });
    }
  }
  return Array.from(map.values());
}

/**
 * Returns the cached `rt_entries` array reference in O(1) memory time when warm.
 *
 * - Never caches `[]` on transient read failures or corrupt JSON (A4).
 * - Uses `storeGeneration` + `resetEpoch` so delayed loads cannot overwrite newer saves or resets (A5).
 */
export async function getEntriesCached({ forceReload = false } = {}) {
  if (!forceReload && Array.isArray(cachedEntries)) {
    return cachedEntries;
  }
  if (inflightLoad && !forceReload) {
    return inflightLoad;
  }
  const loadGen = storeGeneration;
  const loadResetEpoch = resetEpoch;
  const loadPromise = AsyncStorage.getItem(ENTRIES_KEY)
    .then((raw) => {
      const parsed = parseEntriesSafe(raw, { strict: true });
      if (loadResetEpoch !== resetEpoch) {
        // Reset happened while reading — never return or cache pre-reset disk data (A5)
        return Array.isArray(cachedEntries) ? cachedEntries : [];
      }
      if (loadGen === storeGeneration) {
        cachedEntries = parsed;
        return parsed;
      }
      return Array.isArray(cachedEntries) ? cachedEntries : parsed;
    })
    .finally(() => {
      if (inflightLoad === loadPromise) {
        inflightLoad = null;
      }
    });
  inflightLoad = loadPromise;
  return loadPromise;
}

/**
 * Serializes writes, fences against reset, and commits durable storage BEFORE updating cache or emitting events.
 */
export function saveEntriesCached(nextEntries) {
  const safeList = Array.isArray(nextEntries) ? [...nextEntries] : [];
  const callResetEpoch = resetEpoch;
  const task = writeQueue.then(async () => {
    if (callResetEpoch !== resetEpoch) {
      return Array.isArray(cachedEntries) ? cachedEntries : [];
    }
    await AsyncStorage.setItem(ENTRIES_KEY, JSON.stringify(safeList));
    if (callResetEpoch !== resetEpoch) {
      return Array.isArray(cachedEntries) ? cachedEntries : [];
    }
    storeGeneration += 1;
    cachedEntries = safeList;
    DeviceEventEmitter.emit('ENTRIES_UPDATED', safeList);
    return safeList;
  });
  writeQueue = task.catch(() => {});
  return task;
}

/**
 * Runs a serialized read-modify-write transaction against the latest durable entries list,
 * fenced against Reset All Data (A5) and corrupt storage (A4).
 */
export function mutateEntriesCached(mutator) {
  const callResetEpoch = resetEpoch;
  const task = writeQueue.then(async () => {
    if (callResetEpoch !== resetEpoch) {
      return Array.isArray(cachedEntries) ? cachedEntries : [];
    }
    const current = await getEntriesCached();
    if (callResetEpoch !== resetEpoch) {
      return Array.isArray(cachedEntries) ? cachedEntries : [];
    }
    const next = await mutator(current);
    if (callResetEpoch !== resetEpoch) {
      return Array.isArray(cachedEntries) ? cachedEntries : [];
    }
    if (!Array.isArray(next)) {
      return current;
    }
    const safeList = [...next];
    await AsyncStorage.setItem(ENTRIES_KEY, JSON.stringify(safeList));
    if (callResetEpoch !== resetEpoch) {
      return Array.isArray(cachedEntries) ? cachedEntries : [];
    }
    storeGeneration += 1;
    cachedEntries = safeList;
    DeviceEventEmitter.emit('ENTRIES_UPDATED', safeList);
    return safeList;
  });
  writeQueue = task.catch(() => {});
  return task;
}

/**
 * Clears the in-memory cache, bumps resetEpoch to fence any queued pre-reset writes,
 * and returns a promise that drains in-flight writes (used during Reset All Data - A5).
 */
export function invalidateEntriesCache() {
  resetEpoch += 1;
  storeGeneration += 1;
  cachedEntries = null;
  inflightLoad = null;
  return writeQueue.catch(() => {});
}
