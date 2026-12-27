import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter } from 'react-native';
import Constants from 'expo-constants';
import * as ImageManipulator from 'expo-image-manipulator';
import { normalizeAvatarUri } from '../components/Avatar';
import { getEntriesCached, mutateEntriesCached, saveEntriesCached } from './entriesStore';

const IS_EXPO_GO = Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient';
const LAST_SYNC_KEY = 'rt_cloud_last_sync';
const BACKUP_MODE_KEY = 'rt_cloud_backup_mode'; // 'auto' | 'manual'
const BACKUP_FREQUENCY_KEY = 'rt_cloud_backup_frequency'; // 'daily' | 'weekly' | 'monthly'
const SETTINGS_UPDATED_AT_KEY = 'rt_settings_updated_at';
const DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * DAY_MS;
const BACKUP_FREQUENCY_MS = {
  daily: DAY_MS,
  weekly: 7 * DAY_MS,
  monthly: 30 * DAY_MS,
};
const DEV_ENTRY_PREFIX = 'dev_seed_';
const MAX_PHOTO_DATA_LEN = 200000;

let cloudSessionGeneration = 0;
let approvedCloudUid = null;
let pendingDeletesQueue = Promise.resolve();

export function setCloudSessionApproved(uid, allowed) {
  if (allowed && uid) {
    approvedCloudUid = String(uid);
  } else {
    approvedCloudUid = null;
    cloudSessionGeneration += 1;
  }
}

export function invalidateCloudSession() {
  approvedCloudUid = null;
  cloudSessionGeneration += 1;
}

export function isCloudWriteApproved(uid) {
  return Boolean(uid && approvedCloudUid && String(uid) === approvedCloudUid);
}

const REPORT_PREF_KEYS = ['showProfilePhoto', 'showDriverType', 'showPlatform'];
const NOTIFICATION_SETTING_KEYS = [
  'pushNotificationsEnabled',
  'inAppNotificationsEnabled',
  'incomeReminders',
  'expenseReminders',
  'monthlyInsights',
  'exportConfirmations',
];

let firestoreModule = null;

function getDb() {
  if (IS_EXPO_GO) return null;
  try {
    if (!firestoreModule) {
      firestoreModule = require('@react-native-firebase/firestore');
    }
    if (firestoreModule?.getFirestore) {
      return firestoreModule.getFirestore();
    }
    if (typeof firestoreModule?.default === 'function') {
      return firestoreModule.default();
    }
    return null;
  } catch {
    return null;
  }
}

function makeTimestamp(date) {
  try {
    if (firestoreModule?.Timestamp?.fromDate) {
      return firestoreModule.Timestamp.fromDate(date);
    }
    if (firestoreModule?.default?.Timestamp?.fromDate) {
      return firestoreModule.default.Timestamp.fromDate(date);
    }
  } catch {
    // Fallback below
  }
  return null;
}

export function safeParseJson(raw, fallback = null) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function parseDateMs(val) {
  if (!val) return null;
  if (typeof val?.toDate === 'function') return val.toDate().getTime();
  if (typeof val === 'string' || typeof val === 'number') {
    const ms = new Date(val).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/**
 * Safely parses `rt_entries` JSON, drops malformed records, and deduplicates by string ID
 * (keeping the entry with the newer `updatedAt` if duplicate IDs exist).
 */
export function safeParseEntries(raw) {
  const parsed = safeParseJson(raw, []);
  if (!Array.isArray(parsed)) return [];
  const map = new Map();
  for (const item of parsed) {
    if (!item || typeof item !== 'object' || item.id === undefined || item.id === null) continue;
    const id = String(item.id).trim();
    if (!id) continue;
    const existing = map.get(id);
    if (!existing) {
      map.set(id, { ...item, id });
    } else {
      const existingTs = parseDateMs(existing.updatedAt) || 0;
      const candidateTs = parseDateMs(item.updatedAt) || 0;
      if (candidateTs >= existingTs) {
        map.set(id, { ...item, id });
      }
    }
  }
  return Array.from(map.values());
}

function getPendingDeletesKey(uid) {
  return `rt_pending_deleted_ids_${uid}`;
}

async function readPendingDeletedIds(uid) {
  if (!uid) return new Set();
  try {
    const raw = await AsyncStorage.getItem(getPendingDeletesKey(uid));
    const list = safeParseJson(raw, []);
    if (!Array.isArray(list)) return new Set();
    const valid = list
      .map((id) => String(id || '').trim().slice(0, 64))
      .filter((id) => id.length > 0 && !id.startsWith(DEV_ENTRY_PREFIX));
    return new Set(valid);
  } catch {
    return new Set();
  }
}

async function writePendingDeletedIds(uid, idsSet) {
  if (!uid) return;
  const key = getPendingDeletesKey(uid);
  try {
    const arr = Array.from(idsSet || []);
    if (arr.length === 0) {
      await AsyncStorage.removeItem(key);
    } else {
      await AsyncStorage.setItem(key, JSON.stringify(arr));
    }
  } catch {
    // Non-fatal
  }
}

function modifyPendingDeletedIds(uid, mutator) {
  if (!uid) return Promise.resolve(new Set());
  const task = pendingDeletesQueue.then(async () => {
    const current = await readPendingDeletedIds(uid);
    mutator(current);
    await writePendingDeletedIds(uid, current);
    return current;
  });
  pendingDeletesQueue = task.catch(() => {});
  return task;
}

export function sanitizeReportPreferencesForCloud(prefs) {
  if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) return null;
  const clean = {};
  let count = 0;
  for (const key of REPORT_PREF_KEYS) {
    if (typeof prefs[key] === 'boolean') {
      clean[key] = prefs[key];
      count += 1;
    }
  }
  return count > 0 ? clean : null;
}

export function sanitizeNotificationSettingsForCloud(notif) {
  if (!notif || typeof notif !== 'object' || Array.isArray(notif)) return null;
  const clean = {};
  let count = 0;
  for (const key of NOTIFICATION_SETTING_KEYS) {
    if (typeof notif[key] === 'boolean') {
      clean[key] = notif[key];
      count += 1;
    }
  }
  return count > 0 ? clean : null;
}

function isPlainBoolMapEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function isProfileEqualToRemote(cleanProfile, remoteProfile) {
  if (!cleanProfile || !remoteProfile) return false;
  if (remoteProfile.expireAt) return false;
  if (cleanProfile.name !== remoteProfile.name) return false;
  if (cleanProfile.vehicle !== remoteProfile.vehicle) return false;
  if ((cleanProfile.gender || null) !== (remoteProfile.gender || null)) return false;
  if ((cleanProfile.phone || null) !== (remoteProfile.phone || null)) return false;
  if ((cleanProfile.city || null) !== (remoteProfile.city || null)) return false;

  const localPlats = Array.isArray(cleanProfile.platforms) ? cleanProfile.platforms : [];
  const remotePlats = Array.isArray(remoteProfile.platforms) ? remoteProfile.platforms : [];
  if (localPlats.length !== remotePlats.length) return false;
  for (let i = 0; i < localPlats.length; i += 1) {
    if (localPlats[i] !== remotePlats[i]) return false;
  }

  if ('avatarId' in cleanProfile && (cleanProfile.avatarId || null) !== (remoteProfile.avatarId || null)) {
    return false;
  }
  if ('photoData' in cleanProfile && (cleanProfile.photoData || null) !== (remoteProfile.photoData || null)) {
    return false;
  }
  return true;
}

function sanitizeEntryForCloud(entry) {
  if (!entry || !entry.id) return null;
  const id = String(entry.id).trim().slice(0, 64);
  if (!id || id.startsWith(DEV_ENTRY_PREFIX)) return null;
  const type = entry.type === 'income' ? 'income' : 'expense';
  const amount = Number(entry.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) return null;
  const category = String(entry.category || 'Other').trim().slice(0, 40) || 'Other';
  const date = typeof entry.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(entry.date)
    ? entry.date
    : null;
  if (!date) return null;
  const note = typeof entry.note === 'string' ? entry.note.slice(0, 200) : '';
  const payload = {
    id,
    type,
    amount,
    category,
    date,
    note,
    updatedAt: typeof entry.updatedAt === 'string' && entry.updatedAt.length <= 64
      ? entry.updatedAt
      : new Date().toISOString(),
    expireAt: null,
  };
  if (entry.vehicle === 'car' || entry.vehicle === 'bike') {
    payload.vehicle = entry.vehicle;
  }
  return payload;
}

async function prepareImageForCloud(profileImage) {
  if (profileImage === undefined) return undefined;
  if (profileImage === null || profileImage === '') return null;
  if (typeof profileImage !== 'string') return undefined;

  if (profileImage.startsWith('avatar:')) {
    return normalizeAvatarUri(profileImage).slice(0, 40);
  }
  if (profileImage.startsWith('data:image/')) {
    return profileImage.length <= MAX_PHOTO_DATA_LEN ? profileImage : undefined;
  }
  // Legacy local file:// URI — compress & resize to 200x200 JPEG for lightweight cloud backup
  if (profileImage.startsWith('file://') || profileImage.startsWith('content://')) {
    try {
      const manipulated = await ImageManipulator.manipulateAsync(
        profileImage,
        [{ resize: { width: 200, height: 200 } }],
        { compress: 0.65, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
      if (manipulated?.base64) {
        const dataUri = `data:image/jpeg;base64,${manipulated.base64}`;
        if (dataUri.length <= MAX_PHOTO_DATA_LEN) return dataUri;
      }
    } catch {
      // Non-fatal: skip unreadable local file
    }
  }
  return undefined;
}

function sanitizeProfileForCloud(profile, preparedImage) {
  if (!profile || typeof profile !== 'object') return null;
  const name = String(profile.name || 'Driver').trim().slice(0, 25) || 'Driver';
  const vehicle = profile.vehicle === 'bike' ? 'bike' : 'car';
  const rawPlatforms = Array.isArray(profile.platforms) ? profile.platforms : [];
  const seenPlatforms = new Set();
  const platforms = [];
  for (const p of rawPlatforms) {
    if (typeof p !== 'string') continue;
    const trimmed = p.trim().slice(0, 30);
    if (!trimmed || seenPlatforms.has(trimmed)) continue;
    seenPlatforms.add(trimmed);
    platforms.push(trimmed);
    if (platforms.length >= 10) break;
  }

  const payload = {
    name,
    vehicle,
    platforms,
    updatedAt: typeof profile.updatedAt === 'string' && profile.updatedAt.length <= 64
      ? profile.updatedAt
      : new Date().toISOString(),
    expireAt: null,
  };
  if (['male', 'female', 'prefer_not_to_say'].includes(profile.gender)) {
    payload.gender = profile.gender;
  }
  if (typeof profile.phone === 'string' && profile.phone.trim()) {
    payload.phone = profile.phone.trim().slice(0, 20);
  }
  if (typeof profile.city === 'string' && profile.city.trim()) {
    payload.city = profile.city.trim().slice(0, 40);
  }
  if (preparedImage !== undefined) {
    if (preparedImage === null) {
      payload.avatarId = null;
      payload.photoData = null;
    } else if (typeof preparedImage === 'string' && preparedImage.startsWith('avatar:')) {
      payload.avatarId = preparedImage.slice(0, 40);
      payload.photoData = null;
    } else if (
      typeof preparedImage === 'string' &&
      preparedImage.startsWith('data:image/') &&
      preparedImage.length <= MAX_PHOTO_DATA_LEN
    ) {
      payload.photoData = preparedImage;
      payload.avatarId = null;
    }
  }
  return payload;
}

export async function getBackupMode() {
  try {
    const mode = await AsyncStorage.getItem(BACKUP_MODE_KEY);
    return mode === 'manual' ? 'manual' : 'auto';
  } catch {
    return 'auto';
  }
}

export async function setBackupMode(mode) {
  const clean = mode === 'manual' ? 'manual' : 'auto';
  try {
    await AsyncStorage.setItem(BACKUP_MODE_KEY, clean);
  } catch {}
  return clean;
}

export function normalizeBackupFrequency(freq) {
  if (freq === 'weekly' || freq === 'monthly' || freq === 'daily') return freq;
  return 'daily';
}

export async function getBackupFrequency() {
  try {
    const freq = await AsyncStorage.getItem(BACKUP_FREQUENCY_KEY);
    return normalizeBackupFrequency(freq);
  } catch {
    return 'daily';
  }
}

export async function setBackupFrequency(freq) {
  const clean = normalizeBackupFrequency(freq);
  try {
    await AsyncStorage.setItem(BACKUP_FREQUENCY_KEY, clean);
  } catch {}
  return clean;
}

/**
 * Determines whether a scheduled automatic backup is due.
 * - 'daily': prioritized for night before midnight (21:00–23:59 local time) once per day,
 *   or immediately if a previous day's backup was missed (e.g., offline overnight) or >= 24h elapsed.
 * - 'weekly': due every 7 days.
 * - 'monthly': due every 30 days.
 */
export function isScheduledBackupDue(lastSyncedIso, frequency = 'daily', nowMs = Date.now()) {
  if (!lastSyncedIso) return true;
  const lastMs = parseDateMs(lastSyncedIso);
  if (!lastMs) return true;
  if (nowMs < lastMs) return false;

  const cleanFreq = normalizeBackupFrequency(frequency);
  if (cleanFreq === 'daily') {
    const lastDate = new Date(lastMs);
    const nowDate = new Date(nowMs);
    const startOfLastDay = new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate()).getTime();
    const startOfNowDay = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
    const dayDiff = Math.round((startOfNowDay - startOfLastDay) / DAY_MS);

    // Already backed up today
    if (dayDiff <= 0) return false;
    // Missed at least one full day (e.g. offline last night) -> sync immediately when internet returns
    if (dayDiff >= 2) return true;
    // Next calendar day: prioritize night before midnight (21:00–23:59) or >= 24h elapsed
    return nowDate.getHours() >= 21 || nowMs - lastMs >= DAY_MS;
  }

  const intervalMs = BACKUP_FREQUENCY_MS[cleanFreq] || DAY_MS;
  return nowMs - lastMs >= intervalMs;
}

async function checkAndNotifyAutoBackupDue() {
  const [mode, freq, lastSync] = await Promise.all([
    getBackupMode(),
    getBackupFrequency(),
    getLastSyncTime(),
  ]);
  if (mode !== 'auto') return false;
  if (isScheduledBackupDue(lastSync, freq)) {
    DeviceEventEmitter.emit('AUTO_BACKUP_DUE');
    return true;
  }
  return false;
}

export async function syncEntryUpsert(uid, entry) {
  if (!uid || !isCloudWriteApproved(uid)) return;
  const clean = sanitizeEntryForCloud(entry);
  if (!clean) return;
  try {
    // If this ID was previously queued for deletion while offline, unqueue it
    await modifyPendingDeletedIds(uid, (pendingDeletes) => {
      pendingDeletes.delete(clean.id);
    });

    // Respect Manual mode and Automatic schedule frequency (daily / weekly / monthly):
    // When due, trigger a full scheduled backup so all queued changes sync atomically.
    await checkAndNotifyAutoBackupDue();
  } catch {
    // Offline or unavailable: local AsyncStorage remains source of truth
  }
}

export async function syncEntriesBatchUpsert(uid, entriesList) {
  if (!uid || !isCloudWriteApproved(uid) || !Array.isArray(entriesList) || entriesList.length === 0) return;
  const cleaned = entriesList.map(sanitizeEntryForCloud).filter(Boolean);
  if (cleaned.length === 0) return;
  try {
    await checkAndNotifyAutoBackupDue();
  } catch {
    // Offline or unavailable: next syncAllWithCloud will upload via updatedAt comparison
  }
}

export async function syncEntryDelete(uid, entryId) {
  if (!uid || !entryId) return;
  const cleanId = String(entryId).trim().slice(0, 64);
  if (!cleanId || cleanId.startsWith(DEV_ENTRY_PREFIX)) return;

  // Always record local deletion tombstone for the signed-in UID (even while passive inspection is pending - #04)
  await modifyPendingDeletedIds(uid, (pendingDeletes) => {
    pendingDeletes.add(cleanId);
  });

  if (!isCloudWriteApproved(uid)) return;
  try {
    await checkAndNotifyAutoBackupDue();
  } catch {
    // Offline or failed: tombstone remains queued for next syncAllWithCloud
  }
}

export async function syncProfileUpsert(uid, profile, profileImage = undefined) {
  if (!uid || !isCloudWriteApproved(uid)) return;
  const preparedImage = await prepareImageForCloud(profileImage);
  const clean = sanitizeProfileForCloud(profile, preparedImage);
  if (!clean) return;
  try {
    const db = getDb();
    if (!db) return;
    const nowIso = new Date().toISOString();
    const userRootRef = firestoreModule.doc(db, 'users', uid);
    const ref = firestoreModule.doc(db, 'users', uid, 'meta', 'profile');
    const batch = firestoreModule.writeBatch(db);
    batch.set(ref, clean, { merge: true });
    batch.set(
      userRootRef,
      {
        uid,
        name: clean.name,
        vehicle: clean.vehicle,
        ...(clean.phone ? { phone: clean.phone } : {}),
        ...(clean.city ? { city: clean.city } : {}),
        updatedAt: nowIso,
        expireAt: null,
      },
      { merge: true }
    );
    await batch.commit();
    // Do NOT advance LAST_SYNC_KEY on profile-only writes so ride backup schedule is never postponed (#06)
  } catch {
    // Non-fatal
  }
}

export async function syncSettingsUpsert(uid, { reportPreferences, notificationSettings, hasRatedApp } = {}) {
  const nowIso = new Date().toISOString();
  try {
    await AsyncStorage.setItem(SETTINGS_UPDATED_AT_KEY, nowIso);
  } catch {}
  if (!uid || !isCloudWriteApproved(uid)) return;

  try {
    const db = getDb();
    if (!db) return;
    const payload = { updatedAt: nowIso, expireAt: null };
    let hasFields = false;

    const cleanReportPrefs = sanitizeReportPreferencesForCloud(reportPreferences);
    if (cleanReportPrefs) {
      payload.reportPreferences = cleanReportPrefs;
      hasFields = true;
    }

    const cleanNotifSettings = sanitizeNotificationSettingsForCloud(notificationSettings);
    if (cleanNotifSettings) {
      payload.notificationSettings = cleanNotifSettings;
      hasFields = true;
    }

    if (typeof hasRatedApp === 'boolean') {
      payload.hasRatedApp = hasRatedApp;
      hasFields = true;
    }

    if (!hasFields) return;
    const ref = firestoreModule.doc(db, 'users', uid, 'meta', 'settings');
    await firestoreModule.setDoc(ref, payload, { merge: true });
  } catch {
    // Non-fatal
  }
}

export async function getLastSyncTime() {
  try {
    return await AsyncStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
}

/**
 * Permanently deletes all cloud backup documents (entries + meta) for a user.
 */
export async function purgeCloudBackup(uid) {
  if (!uid) return;
  const db = getDb();
  if (!db) return;

  const entriesCol = firestoreModule.collection(db, 'users', uid, 'entries');
  const snapshot = await firestoreModule.getDocs(entriesCol);
  const docs = snapshot.docs || [];

  for (let i = 0; i < docs.length; i += 400) {
    const chunk = docs.slice(i, i + 400);
    const batch = firestoreModule.writeBatch(db);
    for (const d of chunk) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }

  const metaDocs = ['profile', 'settings', 'backupState'];
  const metaBatch = firestoreModule.writeBatch(db);
  for (const name of metaDocs) {
    metaBatch.delete(firestoreModule.doc(db, 'users', uid, 'meta', name));
  }
  metaBatch.delete(firestoreModule.doc(db, 'users', uid));
  await metaBatch.commit();
  await writePendingDeletedIds(uid, new Set());
}

/**
 * Fetches authoritative network time from Google's HTTP Date header so a wrong
 * phone clock can never prematurely purge a 7-day refused backup (N01).
 */
async function fetchServerNowMs() {
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
    const resp = await fetch('https://www.google.com/generate_204', {
      method: 'HEAD',
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (timer) clearTimeout(timer);
    const dateHeader = resp?.headers?.get?.('date');
    if (dateHeader) {
      const ms = Date.parse(dateHeader);
      if (Number.isFinite(ms) && ms > 1700000000000) return ms;
    }
  } catch {
    // Offline or timed out
  }
  return null;
}

/**
 * Inspects whether a cloud backup exists for `uid`.
 * Uses authoritative server time before purging an expired 7-day refusal (N01).
 * On passive startup (`passiveOnly: true`), skips the full entries scan when no refusal is pending.
 */
export async function inspectCloudBackup(uid, { passiveOnly = false } = {}) {
  if (!uid) return { hasBackup: false, entryCount: 0, profileName: null, deleteAfter: null, purgedExpired: false };

  const db = getDb();
  if (!db) {
    throw new Error('Firebase Firestore native module is not available in this build.');
  }

  const backupStateRef = firestoreModule.doc(db, 'users', uid, 'meta', 'backupState');
  const backupStateSnap = await firestoreModule.getDoc(backupStateRef);
  const backupState = backupStateSnap.exists() ? backupStateSnap.data() : null;

  // Enforce 7-day expiration if previously refused — ONLY with authoritative server time (N01)
  if (backupState?.status === 'pending_deletion') {
    const deleteAfterMs = parseDateMs(backupState.deleteAfter);
    const serverNowMs = await fetchServerNowMs();
    if (deleteAfterMs && serverNowMs && serverNowMs >= deleteAfterMs) {
      await purgeCloudBackup(uid);
      return {
        hasBackup: false,
        entryCount: 0,
        profileName: null,
        vehicle: null,
        deleteAfter: null,
        purgedExpired: true,
      };
    }
  } else if (passiveOnly) {
    // Passive startup with no pending deletion: skip redundant full entries scan (avoids double query)
    return {
      hasBackup: false,
      entryCount: 0,
      profileName: null,
      vehicle: null,
      deleteAfter: null,
      purgedExpired: false,
    };
  }

  const [entriesSnap, profileSnap] = await Promise.all([
    firestoreModule.getDocs(firestoreModule.collection(db, 'users', uid, 'entries')),
    firestoreModule.getDoc(firestoreModule.doc(db, 'users', uid, 'meta', 'profile')),
  ]);

  const entryCount = entriesSnap.size || (entriesSnap.docs ? entriesSnap.docs.length : 0);
  const remoteProfile = profileSnap.exists() ? profileSnap.data() : null;
  const hasBackup = entryCount > 0 || Boolean(remoteProfile?.name);

  return {
    hasBackup,
    entryCount,
    profileName: remoteProfile?.name || null,
    vehicle: remoteProfile?.vehicle || null,
    deleteAfter: backupState?.status === 'pending_deletion' ? (backupState.deleteAfter || null) : null,
    purgedExpired: false,
  };
}

/**
 * Marks the user's existing cloud backup for deletion after 7 days.
 * Stamps `expireAt` (compatible with Firestore TTL) on all backup documents
 * and records `meta/backupState` using authoritative server time when available (N01).
 */
export async function refuseAndScheduleBackupDeletion(uid) {
  if (!uid) return null;
  const db = getDb();
  if (!db) {
    throw new Error('Firebase Firestore native module is not available in this build.');
  }

  const serverNowMs = await fetchServerNowMs();
  if (!serverNowMs) {
    // Never stamp a 7-day deletion deadline from an unverified phone clock (#02)
    throw new Error('Internet connection is required to verify the 7-day backup grace period. Please try again.');
  }
  const now = new Date(serverNowMs);
  const deleteAfterDate = new Date(now.getTime() + SEVEN_DAYS_MS);
  const nowISO = now.toISOString();
  const deleteAfterISO = deleteAfterDate.toISOString();
  const expireAtTs = makeTimestamp(deleteAfterDate);

  // Stamp expireAt on all existing entries (for Firestore TTL) without overwriting content updatedAt (R06)
  const entriesSnap = await firestoreModule.getDocs(
    firestoreModule.collection(db, 'users', uid, 'entries')
  );
  const docs = entriesSnap.docs || [];
  for (let i = 0; i < docs.length; i += 400) {
    const chunk = docs.slice(i, i + 400);
    const batch = firestoreModule.writeBatch(db);
    for (const d of chunk) {
      batch.set(d.ref, { expireAt: expireAtTs }, { merge: true });
    }
    await batch.commit();
  }

  // Stamp expireAt on user root + profile/settings if they exist, and write backupState
  const userRootRef = firestoreModule.doc(db, 'users', uid);
  const profileRef = firestoreModule.doc(db, 'users', uid, 'meta', 'profile');
  const settingsRef = firestoreModule.doc(db, 'users', uid, 'meta', 'settings');
  const backupStateRef = firestoreModule.doc(db, 'users', uid, 'meta', 'backupState');

  const [userRootSnap, profileSnap, settingsSnap] = await Promise.all([
    firestoreModule.getDoc(userRootRef),
    firestoreModule.getDoc(profileRef),
    firestoreModule.getDoc(settingsRef),
  ]);

  const metaBatch = firestoreModule.writeBatch(db);
  if (userRootSnap.exists()) {
    metaBatch.set(userRootRef, { uid, expireAt: expireAtTs }, { merge: true });
  }
  if (profileSnap.exists()) {
    metaBatch.set(profileRef, { expireAt: expireAtTs }, { merge: true });
  }
  if (settingsSnap.exists()) {
    metaBatch.set(settingsRef, { expireAt: expireAtTs }, { merge: true });
  }
  metaBatch.set(backupStateRef, {
    status: 'pending_deletion',
    refusedAt: nowISO,
    deleteAfter: deleteAfterISO,
    expireAt: expireAtTs,
    updatedAt: nowISO,
  });
  await metaBatch.commit();

  return { deleteAfter: deleteAfterISO };
}

/**
 * Full two-way merge / restore between local AsyncStorage and Cloud Firestore.
 * Clears any pending 7-day deletion schedule on restore, flushes offline tombstones,
 * resolves timestamps across devices, and avoids overwriting concurrent local edits.
 */
export async function syncAllWithCloud(uid, { isRestore = false, email = null } = {}) {
  if (!uid) return { synced: false, uploadedCount: 0, downloadedCount: 0 };

  const db = getDb();
  if (!db) {
    throw new Error('Firebase Firestore native module is not available in this build.');
  }

  const sessionGen = cloudSessionGeneration;
  const isSessionStale = () =>
    sessionGen !== cloudSessionGeneration || approvedCloudUid !== String(uid);

  if (isSessionStale()) {
    return { synced: false, aborted: true, uploadedCount: 0, downloadedCount: 0 };
  }

  // 0. Flush any offline-deleted entry tombstones on ordinary sync (remove only flushed IDs - R02).
  //    On restore, preserve backupState & pendingDeletedIds until entries/profile/settings succeed (A7).
  const pendingDeletedIds = isRestore ? new Set() : await readPendingDeletedIds(uid);
  if (pendingDeletedIds.size > 0) {
    const idsToDelete = Array.from(pendingDeletedIds);
    for (let i = 0; i < idsToDelete.length; i += 400) {
      const chunk = idsToDelete.slice(i, i + 400);
      const batch = firestoreModule.writeBatch(db);
      for (const delId of chunk) {
        batch.delete(firestoreModule.doc(db, 'users', uid, 'entries', delId));
      }
      await batch.commit();
    }
    await modifyPendingDeletedIds(uid, (latest) => {
      for (const delId of idsToDelete) {
        latest.delete(delId);
      }
    });
  }

  if (isSessionStale()) {
    return { synced: false, aborted: true, uploadedCount: 0, downloadedCount: 0 };
  }

  // 1. Sync Entries (union merge by entry.id + updatedAt conflict resolution)
  const initialLocalEntries = await getEntriesCached();
  const initialLocalMap = new Map();
  const localMap = new Map();
  for (const item of initialLocalEntries) {
    if (!pendingDeletedIds.has(item.id)) {
      initialLocalMap.set(item.id, item);
      localMap.set(item.id, item);
    }
  }

  const entriesCol = firestoreModule.collection(db, 'users', uid, 'entries');
  const snapshot = await firestoreModule.getDocs(entriesCol);
  if (isSessionStale()) {
    return { synced: false, aborted: true, uploadedCount: 0, downloadedCount: 0 };
  }

  const remoteMap = new Map();
  const clearExpireDocs = [];
  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    if (data && (data.id || docSnap.id)) {
      const id = String(data.id || docSnap.id).trim();
      if (!id || pendingDeletedIds.has(id)) return;
      remoteMap.set(id, { ...data, id });
      if (data.expireAt) {
        clearExpireDocs.push(docSnap.ref);
      }
    }
  });

  // Clear expireAt on any previously-scheduled-for-deletion remote entries WITHOUT bumping content updatedAt (R06)
  for (let i = 0; i < clearExpireDocs.length; i += 400) {
    const chunk = clearExpireDocs.slice(i, i + 400);
    const batch = firestoreModule.writeBatch(db);
    for (const ref of chunk) {
      batch.set(ref, { expireAt: null }, { merge: true });
    }
    await batch.commit();
  }

  // Upload any local-only or newer-local entries in chunks of 400 (Firestore batch limit is 500)
  const toUpload = [];
  const remoteWinners = new Map();
  for (const [id, entry] of localMap.entries()) {
    const remoteEntry = remoteMap.get(id);
    if (!remoteEntry) {
      const clean = sanitizeEntryForCloud(entry);
      if (clean) toUpload.push(clean);
    } else {
      const localTs = parseDateMs(entry.updatedAt) || 0;
      const remoteTs = parseDateMs(remoteEntry.updatedAt) || 0;
      // Preserve a valid local vehicle tag even on restore when remote lacks one (A8)
      const localHasNewVehicle =
        (entry.vehicle === 'car' || entry.vehicle === 'bike') &&
        !remoteEntry.vehicle;

      // Preserve newer local edits even during restore so local changes are never overwritten
      if (localTs > remoteTs) {
        const clean = sanitizeEntryForCloud(entry);
        if (clean) toUpload.push(clean);
      } else if (remoteTs > localTs || (isRestore && localTs === 0)) {
        const remoteAmt = Number(remoteEntry.amount);
        if (Number.isFinite(remoteAmt) && remoteAmt > 0) {
          const adoptedVehicle =
            remoteEntry.vehicle === 'car' || remoteEntry.vehicle === 'bike'
              ? remoteEntry.vehicle
              : (localHasNewVehicle ? entry.vehicle : undefined);
          const mergedRemote = {
            id: remoteEntry.id,
            type: remoteEntry.type === 'income' ? 'income' : 'expense',
            amount: remoteAmt,
            category: String(remoteEntry.category || 'Other'),
            date: remoteEntry.date,
            note: remoteEntry.note || '',
            ...(typeof remoteEntry.updatedAt === 'string' ? { updatedAt: remoteEntry.updatedAt } : {}),
            ...(adoptedVehicle ? { vehicle: adoptedVehicle } : {}),
          };
          remoteWinners.set(id, mergedRemote);
          // If remote won content but lacked vehicle tag, upload merged result (preserving remote content - R06)
          if (localHasNewVehicle) {
            const clean = sanitizeEntryForCloud(mergedRemote);
            if (clean) toUpload.push(clean);
          }
        }
      } else if (localHasNewVehicle) {
        const clean = sanitizeEntryForCloud(entry);
        if (clean) toUpload.push(clean);
      }
    }
  }

  for (let i = 0; i < toUpload.length; i += 400) {
    const chunk = toUpload.slice(i, i + 400);
    const batch = firestoreModule.writeBatch(db);
    for (const item of chunk) {
      const ref = firestoreModule.doc(db, 'users', uid, 'entries', item.id);
      batch.set(ref, item, { merge: true });
    }
    await batch.commit();
  }

  if (isSessionStale()) {
    return { synced: false, aborted: true, uploadedCount: toUpload.length, downloadedCount: 0 };
  }

  // Merge remote entries onto the LATEST local entries inside a serialized transaction so
  // concurrent local adds, edits, and deletes made during network I/O are never lost (R01).
  let downloadedCount = 0;
  let updatedFromRemoteCount = 0;
  const latestPendingDeletes = isRestore ? new Set() : await readPendingDeletedIds(uid);
  const mergedEntries = await mutateEntriesCached((latestLocalEntries) => {
    if (isSessionStale()) return null;

    const latestMap = new Map();
    for (const item of latestLocalEntries) {
      if (!latestPendingDeletes.has(item.id)) {
        latestMap.set(item.id, item);
      }
    }

    // Apply remote winners only if local entry was not edited concurrently after sync started
    for (const [id, mergedRemote] of remoteWinners.entries()) {
      if (latestPendingDeletes.has(id)) continue;
      const currentLocal = latestMap.get(id);
      if (!currentLocal) {
        // Entry was deleted locally while sync was in flight — do not resurrect
        continue;
      }
      const initialLocal = initialLocalMap.get(id);
      const currentLocalTs = parseDateMs(currentLocal.updatedAt) || 0;
      const initialLocalTs = parseDateMs(initialLocal?.updatedAt) || 0;
      const remoteTs = parseDateMs(mergedRemote.updatedAt) || 0;
      if (currentLocalTs > initialLocalTs && currentLocalTs >= remoteTs) {
        // Local edit happened during sync and is newer — keep it
        continue;
      }
      latestMap.set(id, mergedRemote);
      updatedFromRemoteCount += 1;
    }

    // Download remote-only entries (skipping any deleted locally during sync)
    for (const [id, remoteEntry] of remoteMap.entries()) {
      if (latestPendingDeletes.has(id)) continue;
      if (!latestMap.has(id)) {
        // If it existed in initialLocalMap but is gone from latestMap, user deleted it mid-sync
        if (initialLocalMap.has(id)) continue;
        const remoteAmt = Number(remoteEntry.amount);
        if (
          Number.isFinite(remoteAmt) &&
          remoteAmt > 0 &&
          typeof remoteEntry.date === 'string' &&
          /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(remoteEntry.date)
        ) {
          latestMap.set(id, {
            id: remoteEntry.id,
            type: remoteEntry.type === 'income' ? 'income' : 'expense',
            amount: remoteAmt,
            category: String(remoteEntry.category || 'Other'),
            date: remoteEntry.date,
            note: remoteEntry.note || '',
            ...(typeof remoteEntry.updatedAt === 'string' ? { updatedAt: remoteEntry.updatedAt } : {}),
            ...(remoteEntry.vehicle === 'car' || remoteEntry.vehicle === 'bike' ? { vehicle: remoteEntry.vehicle } : {}),
          });
          downloadedCount += 1;
        }
      }
    }

    const resultList = Array.from(latestMap.values());
    const localCountChanged = resultList.length !== latestLocalEntries.length;
    if (downloadedCount > 0 || updatedFromRemoteCount > 0 || localCountChanged || isRestore) {
      return resultList;
    }
    return null;
  });

  if (isSessionStale()) {
    return { synced: false, aborted: true, uploadedCount: toUpload.length, downloadedCount };
  }

  // 2. Sync Profile (name, vehicle, gender, platforms, avatarId / photoData, updatedAt)
  const profileRef = firestoreModule.doc(db, 'users', uid, 'meta', 'profile');
  const [localProfileRaw, localImageRaw, remoteProfileSnap] = await Promise.all([
    AsyncStorage.getItem('rt_profile'),
    AsyncStorage.getItem('rt_profile_image'),
    firestoreModule.getDoc(profileRef),
  ]);
  if (isSessionStale()) {
    return { synced: false, aborted: true, uploadedCount: toUpload.length, downloadedCount };
  }
  const parsedLocalProfile = safeParseJson(localProfileRaw, null);
  const localProfile =
    parsedLocalProfile && typeof parsedLocalProfile === 'object' && !Array.isArray(parsedLocalProfile)
      ? parsedLocalProfile
      : null;
  const remoteProfile = remoteProfileSnap.exists() ? remoteProfileSnap.data() : null;
  // If an avatar ID is set, never keep or restore an uploaded photo image
  const remoteImage = remoteProfile?.avatarId
    ? normalizeAvatarUri(remoteProfile.avatarId)
    : (remoteProfile?.photoData || null);

  let mergedProfile = localProfile;
  let mergedProfileImage = localImageRaw || null;

  const localProfileTs = parseDateMs(localProfile?.updatedAt) || 0;
  const remoteProfileTs = parseDateMs(remoteProfile?.updatedAt) || 0;
  const isDefaultLocalProfile =
    !localProfile || (localProfile.name === 'Driver' && !localProfile.updatedAt);
  const remoteProfileIsNewer =
    Boolean(remoteProfile) && localProfileTs > 0 && remoteProfileTs > localProfileTs;

  if (remoteProfile && (isRestore || isDefaultLocalProfile || remoteProfileIsNewer)) {
    const restoredUpdatedAt =
      typeof remoteProfile.updatedAt === 'string'
        ? remoteProfile.updatedAt
        : new Date().toISOString();
    mergedProfile = {
      name: remoteProfile.name || 'Driver',
      vehicle: remoteProfile.vehicle === 'bike' ? 'bike' : 'car',
      platforms: Array.isArray(remoteProfile.platforms) ? remoteProfile.platforms : [],
      ...(remoteProfile.gender ? { gender: remoteProfile.gender } : {}),
      ...(remoteProfile.phone ? { phone: remoteProfile.phone } : {}),
      ...(remoteProfile.city ? { city: remoteProfile.city } : {}),
      updatedAt: restoredUpdatedAt,
    };
    await AsyncStorage.setItem('rt_profile', JSON.stringify(mergedProfile));

    if (remoteImage) {
      mergedProfileImage = remoteImage;
      await AsyncStorage.setItem('rt_profile_image', remoteImage);
    } else if (isRestore || remoteProfileIsNewer) {
      mergedProfileImage = null;
      await AsyncStorage.removeItem('rt_profile_image');
    }

    if (remoteProfile.expireAt) {
      await firestoreModule.setDoc(
        profileRef,
        { expireAt: null },
        { merge: true }
      );
    }
  } else if (localProfile) {
    // If local has no image yet but cloud has one, restore it locally
    if (!localImageRaw && remoteImage) {
      mergedProfileImage = remoteImage;
      await AsyncStorage.setItem('rt_profile_image', remoteImage);
    }
    const preparedImage = await prepareImageForCloud(mergedProfileImage);
    if (
      typeof preparedImage === 'string' &&
      preparedImage.startsWith('data:image/') &&
      preparedImage !== localImageRaw
    ) {
      mergedProfileImage = preparedImage;
      await AsyncStorage.setItem('rt_profile_image', preparedImage);
    }

    // Ensure local rt_profile carries an updatedAt timestamp for future multi-device comparisons
    if (!localProfile.updatedAt) {
      mergedProfile = { ...localProfile, updatedAt: new Date().toISOString() };
      await AsyncStorage.setItem('rt_profile', JSON.stringify(mergedProfile));
    }

    const cleanProfile = sanitizeProfileForCloud(mergedProfile, preparedImage);
    if (cleanProfile && !isProfileEqualToRemote(cleanProfile, remoteProfile)) {
      await firestoreModule.setDoc(profileRef, cleanProfile, { merge: true });
    }
  } else if (isRestore) {
    // Fallback if entries existed in cloud without a meta/profile doc during onboarding restore
    const inferredVehicle = mergedEntries.some((e) => e?.vehicle === 'bike') &&
      !mergedEntries.some((e) => e?.vehicle === 'car')
      ? 'bike'
      : 'car';
    mergedProfile = {
      name: 'Driver',
      vehicle: inferredVehicle,
      platforms: [],
      updatedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem('rt_profile', JSON.stringify(mergedProfile));
    const cleanProfile = sanitizeProfileForCloud(mergedProfile, undefined);
    if (cleanProfile) {
      await firestoreModule.setDoc(profileRef, cleanProfile, { merge: true });
    }
  }

  // 3. Sync Settings (Report Preferences, Notification Settings & App Rating Status)
  const settingsRef = firestoreModule.doc(db, 'users', uid, 'meta', 'settings');
  const ratedKey = `rt_has_rated_user_${uid}`;
  const [localPrefsRaw, localNotifRaw, localSettingsTsRaw, localRatedRaw, remoteSettingsSnap] =
    await Promise.all([
      AsyncStorage.getItem('rt_report_preferences'),
      AsyncStorage.getItem('rt_notification_settings'),
      AsyncStorage.getItem(SETTINGS_UPDATED_AT_KEY),
      AsyncStorage.getItem(ratedKey),
      firestoreModule.getDoc(settingsRef),
    ]);

  const localCleanPrefs = sanitizeReportPreferencesForCloud(safeParseJson(localPrefsRaw, null));
  const localCleanNotif = sanitizeNotificationSettingsForCloud(safeParseJson(localNotifRaw, null));
  const localSettingsTs = parseDateMs(localSettingsTsRaw) || 0;
  const localRated = localRatedRaw === 'true';

  const remoteSettings = remoteSettingsSnap.exists() ? remoteSettingsSnap.data() : null;
  const remoteCleanPrefs = sanitizeReportPreferencesForCloud(remoteSettings?.reportPreferences);
  const remoteCleanNotif = sanitizeNotificationSettingsForCloud(remoteSettings?.notificationSettings);
  const remoteSettingsTs = parseDateMs(remoteSettings?.updatedAt) || 0;
  const remoteRated = remoteSettings?.hasRatedApp === true;
  const remoteSettingsIsNewer = localSettingsTs > 0 && remoteSettingsTs > localSettingsTs;

  const mergedRated = localRated || remoteRated;
  if (remoteRated && !localRated) {
    await AsyncStorage.setItem(ratedKey, 'true');
  }

  const settingsPatch = {};
  let shouldWriteSettings = false;
  let settingsContentChanged = false;
  let adoptedRemoteSettings = false;
  let mergedReportPreferences = localCleanPrefs;
  let mergedNotificationSettings = localCleanNotif;

  if (isSessionStale()) {
    return { synced: false, aborted: true, uploadedCount: toUpload.length, downloadedCount };
  }

  // Report Preferences two-way resolution
  if (remoteCleanPrefs && (isRestore || !localCleanPrefs || remoteSettingsIsNewer)) {
    mergedReportPreferences = remoteCleanPrefs;
    adoptedRemoteSettings = true;
    if (!isPlainBoolMapEqual(remoteCleanPrefs, localCleanPrefs)) {
      await AsyncStorage.setItem('rt_report_preferences', JSON.stringify(remoteCleanPrefs));
    }
  } else if (localCleanPrefs && !isPlainBoolMapEqual(localCleanPrefs, remoteCleanPrefs)) {
    settingsPatch.reportPreferences = localCleanPrefs;
    shouldWriteSettings = true;
    settingsContentChanged = true;
  }

  // Notification Settings two-way resolution
  if (remoteCleanNotif && (isRestore || !localCleanNotif || remoteSettingsIsNewer)) {
    mergedNotificationSettings = remoteCleanNotif;
    adoptedRemoteSettings = true;
    if (!isPlainBoolMapEqual(remoteCleanNotif, localCleanNotif)) {
      await AsyncStorage.setItem('rt_notification_settings', JSON.stringify(remoteCleanNotif));
    }
  } else if (localCleanNotif && !isPlainBoolMapEqual(localCleanNotif, remoteCleanNotif)) {
    settingsPatch.notificationSettings = localCleanNotif;
    shouldWriteSettings = true;
    settingsContentChanged = true;
  }

  // App Rating status resolution (monotonic true)
  if (localRated && !remoteRated) {
    settingsPatch.hasRatedApp = true;
    shouldWriteSettings = true;
    settingsContentChanged = true;
  }

  if (remoteSettings?.expireAt) {
    settingsPatch.expireAt = null;
    shouldWriteSettings = true;
  }

  const syncedAt = new Date().toISOString();
  if (shouldWriteSettings) {
    settingsPatch.expireAt = null;
    // Only stamp updatedAt when settings content actually changed — expiry-only cleanup leaves updatedAt intact (A8)
    if (settingsContentChanged) {
      settingsPatch.updatedAt = syncedAt;
    }
    await firestoreModule.setDoc(settingsRef, settingsPatch, { merge: true });
    if (settingsContentChanged) {
      await AsyncStorage.setItem(SETTINGS_UPDATED_AT_KEY, syncedAt);
    }
  } else if (remoteSettingsTs > 0 && (adoptedRemoteSettings || !localSettingsTsRaw)) {
    const remoteIso =
      typeof remoteSettings?.updatedAt === 'string' ? remoteSettings.updatedAt : syncedAt;
    await AsyncStorage.setItem(SETTINGS_UPDATED_AT_KEY, remoteIso);
  }

  // Detect if merged entries span multiple vehicles (or differ from active profile vehicle)
  const vehiclesSeen = new Set();
  for (const item of mergedEntries) {
    if (item?.vehicle === 'car' || item?.vehicle === 'bike') {
      vehiclesSeen.add(item.vehicle);
    }
  }
  const activeVeh = mergedProfile?.vehicle === 'bike' ? 'bike' : 'car';
  const multiVehicleDetected =
    vehiclesSeen.size > 1 || (vehiclesSeen.size === 1 && !vehiclesSeen.has(activeVeh));
  if (multiVehicleDetected) {
    await AsyncStorage.setItem('rt_vehicle_changed', 'true');
  }

  // Ensure top-level users/{uid} document exists (so it is directly visible & queryable in Firebase Console)
  const userRootRef = firestoreModule.doc(db, 'users', uid);
  const userRootSnap = await firestoreModule.getDoc(userRootRef);
  const existingRoot = userRootSnap.exists() ? userRootSnap.data() : null;
  const cleanEmail = typeof email === 'string' && email.trim() ? email.trim().slice(0, 120) : (existingRoot?.email || null);
  const rootName = mergedProfile?.name ? String(mergedProfile.name).trim().slice(0, 25) : null;
  const rootPhone = typeof mergedProfile?.phone === 'string' && mergedProfile.phone.trim()
    ? mergedProfile.phone.trim().slice(0, 20)
    : (existingRoot?.phone || null);
  const rootCity = typeof mergedProfile?.city === 'string' && mergedProfile.city.trim()
    ? mergedProfile.city.trim().slice(0, 40)
    : (existingRoot?.city || null);
  const rootVehicle = mergedProfile?.vehicle === 'bike' ? 'bike' : (mergedProfile?.vehicle === 'car' ? 'car' : null);
  const realEntryCount = mergedEntries.filter((e) => !String(e?.id || '').startsWith(DEV_ENTRY_PREFIX)).length;
  const rootNeedsWrite =
    !existingRoot ||
    Boolean(existingRoot.expireAt) ||
    existingRoot.email !== cleanEmail ||
    existingRoot.name !== rootName ||
    (existingRoot.phone || null) !== rootPhone ||
    (existingRoot.city || null) !== rootCity ||
    existingRoot.vehicle !== rootVehicle ||
    existingRoot.entryCount !== realEntryCount;

  if (rootNeedsWrite) {
    await firestoreModule.setDoc(
      userRootRef,
      {
        uid,
        email: cleanEmail,
        name: rootName,
        phone: rootPhone,
        city: rootCity,
        vehicle: rootVehicle,
        entryCount: realEntryCount,
        ...(existingRoot?.createdAt ? {} : { createdAt: syncedAt }),
        updatedAt: syncedAt,
        expireAt: null,
      },
      { merge: true }
    );
  }

  if (isSessionStale()) {
    return { synced: false, aborted: true, uploadedCount: toUpload.length, downloadedCount };
  }

  // On restore, require acknowledged deletion of meta/backupState BEFORE reporting restore success (#01)
  if (isRestore) {
    const backupStateRef = firestoreModule.doc(db, 'users', uid, 'meta', 'backupState');
    await firestoreModule.deleteDoc(backupStateRef);
    await modifyPendingDeletedIds(uid, (set) => set.clear());
  }

  await AsyncStorage.setItem(LAST_SYNC_KEY, syncedAt);

  // Use the latest committed entries snapshot so saves made during profile/settings I/O are never clobbered on screen (A1)
  const latestCommittedEntries = await getEntriesCached().catch(() => mergedEntries);

  // Notify active screens/contexts to refresh
  DeviceEventEmitter.emit('CLOUD_DATA_SYNCED', {
    entries: latestCommittedEntries,
    profile: mergedProfile,
    profileImage: mergedProfileImage,
    reportPreferences: mergedReportPreferences || undefined,
    notificationSettings: mergedNotificationSettings || undefined,
    hasChangedVehicle: multiVehicleDetected || undefined,
    hasRatedApp: mergedRated,
    downloadedCount,
    uploadedCount: toUpload.length,
    syncedAt,
  });

  if (isRestore && mergedProfile) {
    DeviceEventEmitter.emit('CLOUD_BACKUP_RESTORED', {
      profile: mergedProfile,
      entryCount: latestCommittedEntries.length,
    });
  }

  return {
    synced: true,
    uploadedCount: toUpload.length,
    downloadedCount,
    deletedCount: pendingDeletedIds.size,
    totalEntriesCount: realEntryCount,
    syncedAt,
  };
}
