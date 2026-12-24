import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter } from 'react-native';
import Constants from 'expo-constants';

const IS_EXPO_GO = Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient';
const LAST_SYNC_KEY = 'rt_cloud_last_sync';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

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

function parseDateMs(val) {
  if (!val) return null;
  if (typeof val?.toDate === 'function') return val.toDate().getTime();
  if (typeof val === 'string' || typeof val === 'number') {
    const ms = new Date(val).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function sanitizeEntryForCloud(entry) {
  if (!entry || !entry.id) return null;
  const id = String(entry.id).slice(0, 64);
  const type = entry.type === 'income' ? 'income' : 'expense';
  const amount = Number(entry.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) return null;
  const category = String(entry.category || 'Other').trim().slice(0, 40) || 'Other';
  const date = typeof entry.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(entry.date)
    ? entry.date
    : null;
  if (!date) return null;
  const note = typeof entry.note === 'string' ? entry.note.slice(0, 200) : '';
  return {
    id,
    type,
    amount,
    category,
    date,
    note,
    updatedAt: entry.updatedAt || new Date().toISOString(),
    expireAt: null,
  };
}

function sanitizeProfileForCloud(profile) {
  if (!profile) return null;
  const name = String(profile.name || 'Driver').trim().slice(0, 25) || 'Driver';
  const vehicle = profile.vehicle === 'bike' ? 'bike' : 'car';
  const platforms = Array.isArray(profile.platforms)
    ? profile.platforms.filter(p => typeof p === 'string').slice(0, 10)
    : [];
  const payload = {
    name,
    vehicle,
    platforms,
    updatedAt: new Date().toISOString(),
    expireAt: null,
  };
  if (['male', 'female', 'prefer_not_to_say'].includes(profile.gender)) {
    payload.gender = profile.gender;
  }
  return payload;
}

export async function syncEntryUpsert(uid, entry) {
  if (!uid) return;
  const clean = sanitizeEntryForCloud(entry);
  if (!clean) return;
  try {
    const db = getDb();
    if (!db) return;
    const ref = firestoreModule.doc(db, 'users', uid, 'entries', clean.id);
    await firestoreModule.setDoc(ref, clean, { merge: true });
    await AsyncStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
  } catch {
    // Offline or unavailable: local AsyncStorage remains source of truth
  }
}

export async function syncEntryDelete(uid, entryId) {
  if (!uid || !entryId) return;
  try {
    const db = getDb();
    if (!db) return;
    const ref = firestoreModule.doc(db, 'users', uid, 'entries', String(entryId));
    await firestoreModule.deleteDoc(ref);
    await AsyncStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
  } catch {
    // Offline or unavailable
  }
}

export async function syncProfileUpsert(uid, profile) {
  if (!uid) return;
  const clean = sanitizeProfileForCloud(profile);
  if (!clean) return;
  try {
    const db = getDb();
    if (!db) return;
    const ref = firestoreModule.doc(db, 'users', uid, 'meta', 'profile');
    await firestoreModule.setDoc(ref, clean, { merge: true });
    await AsyncStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
  } catch {
    // Non-fatal
  }
}

export async function syncSettingsUpsert(uid, { reportPreferences, notificationSettings } = {}) {
  if (!uid) return;
  try {
    const db = getDb();
    if (!db) return;
    const payload = { updatedAt: new Date().toISOString(), expireAt: null };
    if (reportPreferences && typeof reportPreferences === 'object') {
      payload.reportPreferences = reportPreferences;
    }
    if (notificationSettings && typeof notificationSettings === 'object') {
      payload.notificationSettings = notificationSettings;
    }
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
  await metaBatch.commit();
}

/**
 * Inspects whether a cloud backup exists for `uid`.
 * If a previous refusal passed its 7-day window, immediately purges the backup.
 */
export async function inspectCloudBackup(uid) {
  if (!uid) return { hasBackup: false, entryCount: 0, profileName: null, deleteAfter: null, purgedExpired: false };

  const db = getDb();
  if (!db) {
    throw new Error('Firebase Firestore native module is not available in this build.');
  }

  const backupStateRef = firestoreModule.doc(db, 'users', uid, 'meta', 'backupState');
  const backupStateSnap = await firestoreModule.getDoc(backupStateRef);
  const backupState = backupStateSnap.exists() ? backupStateSnap.data() : null;

  // Enforce 7-day expiration if previously refused
  if (backupState?.status === 'pending_deletion') {
    const deleteAfterMs = parseDateMs(backupState.deleteAfter);
    if (deleteAfterMs && Date.now() >= deleteAfterMs) {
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
 * and records `meta/backupState` so client-side enforcement also purges it after 7 days.
 */
export async function refuseAndScheduleBackupDeletion(uid) {
  if (!uid) return null;
  const db = getDb();
  if (!db) {
    throw new Error('Firebase Firestore native module is not available in this build.');
  }

  const now = new Date();
  const deleteAfterDate = new Date(now.getTime() + SEVEN_DAYS_MS);
  const nowISO = now.toISOString();
  const deleteAfterISO = deleteAfterDate.toISOString();
  const expireAtTs = makeTimestamp(deleteAfterDate);

  // Stamp expireAt on all existing entries (for Firestore TTL)
  const entriesSnap = await firestoreModule.getDocs(
    firestoreModule.collection(db, 'users', uid, 'entries')
  );
  const docs = entriesSnap.docs || [];
  for (let i = 0; i < docs.length; i += 400) {
    const chunk = docs.slice(i, i + 400);
    const batch = firestoreModule.writeBatch(db);
    for (const d of chunk) {
      batch.set(d.ref, { expireAt: expireAtTs, updatedAt: nowISO }, { merge: true });
    }
    await batch.commit();
  }

  // Stamp expireAt on profile/settings if they exist, and write backupState
  const profileRef = firestoreModule.doc(db, 'users', uid, 'meta', 'profile');
  const settingsRef = firestoreModule.doc(db, 'users', uid, 'meta', 'settings');
  const backupStateRef = firestoreModule.doc(db, 'users', uid, 'meta', 'backupState');

  const [profileSnap, settingsSnap] = await Promise.all([
    firestoreModule.getDoc(profileRef),
    firestoreModule.getDoc(settingsRef),
  ]);

  const metaBatch = firestoreModule.writeBatch(db);
  if (profileSnap.exists()) {
    metaBatch.set(profileRef, { expireAt: expireAtTs, updatedAt: nowISO }, { merge: true });
  }
  if (settingsSnap.exists()) {
    metaBatch.set(settingsRef, { expireAt: expireAtTs, updatedAt: nowISO }, { merge: true });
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
 * Clears any pending 7-day deletion schedule and preserves both local and cloud entries.
 */
export async function syncAllWithCloud(uid, { isRestore = false } = {}) {
  if (!uid) return { synced: false, uploadedCount: 0, downloadedCount: 0 };

  const db = getDb();
  if (!db) {
    throw new Error('Firebase Firestore native module is not available in this build.');
  }

  // 0. Clear any pending deletion schedule on backupState
  const backupStateRef = firestoreModule.doc(db, 'users', uid, 'meta', 'backupState');
  await firestoreModule.deleteDoc(backupStateRef).catch(() => {});

  // 1. Sync Entries (union merge by entry.id)
  const localRaw = await AsyncStorage.getItem('rt_entries');
  const localEntries = localRaw ? JSON.parse(localRaw) : [];
  const localMap = new Map();
  for (const item of Array.isArray(localEntries) ? localEntries : []) {
    if (item && item.id) {
      localMap.set(String(item.id), item);
    }
  }

  const entriesCol = firestoreModule.collection(db, 'users', uid, 'entries');
  const snapshot = await firestoreModule.getDocs(entriesCol);
  const remoteMap = new Map();
  const clearExpireDocs = [];
  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    if (data && (data.id || docSnap.id)) {
      const id = String(data.id || docSnap.id);
      remoteMap.set(id, { ...data, id });
      if (data.expireAt) {
        clearExpireDocs.push(docSnap.ref);
      }
    }
  });

  // Clear expireAt on any previously-scheduled-for-deletion remote entries
  for (let i = 0; i < clearExpireDocs.length; i += 400) {
    const chunk = clearExpireDocs.slice(i, i + 400);
    const batch = firestoreModule.writeBatch(db);
    for (const ref of chunk) {
      batch.set(ref, { expireAt: null, updatedAt: new Date().toISOString() }, { merge: true });
    }
    await batch.commit();
  }

  // Upload any local-only entries in chunks of 400 (Firestore batch limit is 500)
  const toUpload = [];
  for (const [id, entry] of localMap.entries()) {
    if (!remoteMap.has(id)) {
      const clean = sanitizeEntryForCloud(entry);
      if (clean) toUpload.push(clean);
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

  // Download any remote-only entries into local AsyncStorage
  let downloadedCount = 0;
  for (const [id, remoteEntry] of remoteMap.entries()) {
    if (!localMap.has(id)) {
      localMap.set(id, {
        id: remoteEntry.id,
        type: remoteEntry.type,
        amount: Number(remoteEntry.amount),
        category: remoteEntry.category,
        date: remoteEntry.date,
        note: remoteEntry.note || '',
      });
      downloadedCount += 1;
    }
  }

  const mergedEntries = Array.from(localMap.values());
  if (downloadedCount > 0 || isRestore) {
    await AsyncStorage.setItem('rt_entries', JSON.stringify(mergedEntries));
  }

  // 2. Sync Profile
  const profileRef = firestoreModule.doc(db, 'users', uid, 'meta', 'profile');
  const [localProfileRaw, remoteProfileSnap] = await Promise.all([
    AsyncStorage.getItem('rt_profile'),
    firestoreModule.getDoc(profileRef),
  ]);
  const localProfile = localProfileRaw ? JSON.parse(localProfileRaw) : null;
  const remoteProfile = remoteProfileSnap.exists() ? remoteProfileSnap.data() : null;

  let mergedProfile = localProfile;
  if (remoteProfile && (isRestore || !localProfile || localProfile.name === 'Driver')) {
    mergedProfile = {
      name: remoteProfile.name || 'Driver',
      vehicle: remoteProfile.vehicle || 'car',
      platforms: Array.isArray(remoteProfile.platforms) ? remoteProfile.platforms : [],
      ...(remoteProfile.gender ? { gender: remoteProfile.gender } : {}),
    };
    await AsyncStorage.setItem('rt_profile', JSON.stringify(mergedProfile));
    if (remoteProfile.expireAt) {
      await firestoreModule.setDoc(profileRef, { expireAt: null, updatedAt: new Date().toISOString() }, { merge: true });
    }
  } else if (localProfile) {
    const cleanProfile = sanitizeProfileForCloud(localProfile);
    if (cleanProfile) {
      await firestoreModule.setDoc(profileRef, cleanProfile, { merge: true });
    }
  }

  // 3. Sync Report Preferences
  const settingsRef = firestoreModule.doc(db, 'users', uid, 'meta', 'settings');
  const [localPrefsRaw, remoteSettingsSnap] = await Promise.all([
    AsyncStorage.getItem('rt_report_preferences'),
    firestoreModule.getDoc(settingsRef),
  ]);
  const localPrefs = localPrefsRaw ? JSON.parse(localPrefsRaw) : null;
  const remoteSettings = remoteSettingsSnap.exists() ? remoteSettingsSnap.data() : null;

  if (remoteSettings?.reportPreferences && (isRestore || !localPrefs)) {
    await AsyncStorage.setItem(
      'rt_report_preferences',
      JSON.stringify(remoteSettings.reportPreferences)
    );
    if (remoteSettings.expireAt) {
      await firestoreModule.setDoc(settingsRef, { expireAt: null, updatedAt: new Date().toISOString() }, { merge: true });
    }
  } else if (localPrefs) {
    await firestoreModule.setDoc(
      settingsRef,
      { reportPreferences: localPrefs, expireAt: null, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  }

  const syncedAt = new Date().toISOString();
  await AsyncStorage.setItem(LAST_SYNC_KEY, syncedAt);

  // Notify active screens/contexts to refresh
  DeviceEventEmitter.emit('CLOUD_DATA_SYNCED', {
    entries: mergedEntries,
    profile: mergedProfile,
    downloadedCount,
    uploadedCount: toUpload.length,
    syncedAt,
  });

  if (isRestore && mergedProfile) {
    DeviceEventEmitter.emit('CLOUD_BACKUP_RESTORED', {
      profile: mergedProfile,
      entryCount: mergedEntries.length,
    });
  }

  return {
    synced: true,
    uploadedCount: toUpload.length,
    downloadedCount,
    syncedAt,
  };
}
