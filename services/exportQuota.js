import Constants from 'expo-constants';

const IS_EXPO_GO = Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient';

export const FIRST_MONTH_EXPORT_LIMIT = 10;
export const MONTHLY_EXPORT_LIMIT = 3;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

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

function getServerTimestampValue() {
  if (firestoreModule?.serverTimestamp) {
    return firestoreModule.serverTimestamp();
  }
  if (firestoreModule?.FieldValue?.serverTimestamp) {
    return firestoreModule.FieldValue.serverTimestamp();
  }
  return null;
}

function toMs(ts) {
  if (!ts) return null;
  if (typeof ts.toDate === 'function') return ts.toDate().getTime();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Fetches authoritative UTC time from Google's HTTP Date header so changing the
 * phone's system date/time cannot spoof quota display or rollover calculations.
 */
async function fetchAuthoritativeServerNowMs() {
  const endpoints = [
    'https://www.google.com/generate_204',
    'https://firestore.googleapis.com/',
  ];
  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
      clearTimeout(timer);
      const dateHeader = res.headers?.get?.('date');
      if (dateHeader) {
        const ms = Date.parse(dateHeader);
        if (Number.isFinite(ms) && ms > 1700000000000) {
          return ms;
        }
      }
    } catch {
      // Try next endpoint
    }
  }
  return null;
}

function computeQuotaState(docData, serverNowMs) {
  const nowMs = serverNowMs || Date.now();

  if (!docData) {
    // Brand-new account whose quota doc hasn't been created yet -> first month (10 free exports)
    return {
      isFirstMonth: true,
      limit: FIRST_MONTH_EXPORT_LIMIT,
      used: 0,
      remaining: FIRST_MONTH_EXPORT_LIMIT,
      resetsAtMs: nowMs + THIRTY_DAYS_MS,
      firstMonthEndsAtMs: nowMs + THIRTY_DAYS_MS,
      needsNewPeriod: false,
      exists: false,
      serverVerified: Boolean(serverNowMs),
    };
  }

  const signupMs = toMs(docData.signupAt) || nowMs;
  const periodStartMs = toMs(docData.periodStart) || signupMs;
  const rawUsed = Number.isInteger(docData.usedCount) ? docData.usedCount : Number(docData.usedCount || 0);
  const firstMonthEndsAtMs = signupMs + THIRTY_DAYS_MS;
  const isFirstMonth = nowMs < firstMonthEndsAtMs;
  const periodEndsAtMs = periodStartMs + THIRTY_DAYS_MS;
  const needsNewPeriod = nowMs >= periodEndsAtMs;

  const limit = isFirstMonth ? FIRST_MONTH_EXPORT_LIMIT : MONTHLY_EXPORT_LIMIT;
  // No rollover: once a 30-day period elapses, used resets to 0 for the new period (capped at `limit`)
  const used = needsNewPeriod ? 0 : Math.max(0, rawUsed);
  const remaining = Math.max(0, limit - used);
  const resetsAtMs = needsNewPeriod ? nowMs + THIRTY_DAYS_MS : periodEndsAtMs;

  return {
    isFirstMonth,
    limit,
    used,
    remaining,
    resetsAtMs,
    firstMonthEndsAtMs,
    needsNewPeriod,
    exists: true,
    serverVerified: Boolean(serverNowMs),
  };
}

/**
 * Initializes `users/{uid}/meta/exportQuota` right after Sign-Up (if it does not already exist).
 * Uses Firestore serverTimestamp() so the 30-day first-month window is permanently anchored
 * to Google's server clock.
 */
export async function initExportQuotaOnSignUp(uid) {
  if (!uid) return null;
  const db = getDb();
  if (!db) return null;

  try {
    const ref = firestoreModule.doc(db, 'users', uid, 'meta', 'exportQuota');
    const getDocFn = firestoreModule.getDocFromServer || firestoreModule.getDoc;
    const snap = await getDocFn(ref);
    if (snap.exists()) {
      return snap.data();
    }

    const serverTs = getServerTimestampValue();
    if (!serverTs) return null;

    await firestoreModule.setDoc(ref, {
      signupAt: serverTs,
      periodStart: serverTs,
      usedCount: 0,
      lastExportAt: null,
      updatedAt: serverTs,
    });
    return { usedCount: 0 };
  } catch {
    // Non-fatal: will be initialized on first Export Center visit or first export
    return null;
  }
}

/**
 * Reads the user's export quota directly from the Firestore server (never offline cache)
 * and computes remaining exports using Google's authoritative server clock.
 */
export async function fetchExportQuota(uid) {
  if (!uid) {
    return { requiresSignIn: true, serverVerified: false };
  }

  const db = getDb();
  if (!db) {
    return {
      requiresNativeBuild: true,
      isFirstMonth: true,
      limit: FIRST_MONTH_EXPORT_LIMIT,
      used: 0,
      remaining: FIRST_MONTH_EXPORT_LIMIT,
      resetsAtMs: null,
      serverVerified: false,
    };
  }

  const ref = firestoreModule.doc(db, 'users', uid, 'meta', 'exportQuota');
  const getDocFn = firestoreModule.getDocFromServer || firestoreModule.getDoc;

  const [snap, serverNowMs] = await Promise.all([
    getDocFn(ref),
    fetchAuthoritativeServerNowMs(),
  ]);

  const data = snap.exists() ? snap.data() : null;
  return computeQuotaState(data, serverNowMs);
}

/**
 * Authoritatively consumes 1 export credit (PDF or JPG) on the Firestore server.
 * Security Rules verify `request.time` directly on Google's servers, making it
 * impossible to bypass via changing the phone's system date or going offline.
 */
export async function consumeExportQuota(uid) {
  if (!uid) {
    const err = new Error('Please sign in to export reports.');
    err.code = 'EXPORT_SIGN_IN_REQUIRED';
    throw err;
  }

  const db = getDb();
  if (!db) {
    const err = new Error('Report export quota verification requires a Development or Play Store build (not Expo Go).');
    err.code = 'EXPORT_NATIVE_REQUIRED';
    throw err;
  }

  const ref = firestoreModule.doc(db, 'users', uid, 'meta', 'exportQuota');
  const getDocFn = firestoreModule.getDocFromServer || firestoreModule.getDoc;
  const serverTs = getServerTimestampValue();

  let snap;
  let serverNowMs;
  try {
    [snap, serverNowMs] = await Promise.all([
      getDocFn(ref),
      fetchAuthoritativeServerNowMs(),
    ]);
  } catch {
    const err = new Error('Internet connection is required to verify your monthly export quota.');
    err.code = 'EXPORT_OFFLINE';
    throw err;
  }

  if (!serverNowMs) {
    const err = new Error('Could not verify server date & time. Please check your internet connection and try again.');
    err.code = 'EXPORT_OFFLINE';
    throw err;
  }

  const existing = snap.exists() ? snap.data() : null;
  const current = computeQuotaState(existing, serverNowMs);

  if (current.remaining <= 0) {
    const err = new Error(
      current.isFirstMonth
        ? `You have used all ${FIRST_MONTH_EXPORT_LIMIT} free exports for your first month.`
        : `You have used all ${MONTHLY_EXPORT_LIMIT} free exports for this month.`
    );
    err.code = 'EXPORT_QUOTA_EXCEEDED';
    err.quota = current;
    throw err;
  }

  try {
    if (!existing) {
      await firestoreModule.setDoc(ref, {
        signupAt: serverTs,
        periodStart: serverTs,
        usedCount: 1,
        lastExportAt: serverTs,
        updatedAt: serverTs,
      });
    } else if (current.needsNewPeriod) {
      await firestoreModule.setDoc(ref, {
        signupAt: existing.signupAt,
        periodStart: serverTs,
        usedCount: 1,
        lastExportAt: serverTs,
        updatedAt: serverTs,
      });
    } else {
      await firestoreModule.setDoc(ref, {
        signupAt: existing.signupAt,
        periodStart: existing.periodStart,
        usedCount: current.used + 1,
        lastExportAt: serverTs,
        updatedAt: serverTs,
      });
    }
  } catch (writeErr) {
    // Firestore Security Rules rejected (e.g., server clock shows limit already reached or concurrent write)
    if (writeErr?.code === 'firestore/permission-denied' || /permission-denied/i.test(String(writeErr?.message || ''))) {
      const refreshed = await fetchExportQuota(uid).catch(() => null);
      if (!refreshed) {
        // Could not authoritatively confirm remaining quota — never falsely claim exhaustion (A12)
        const verifyErr = new Error('Could not verify your export quota right now. Please check your connection and try again.');
        verifyErr.code = 'EXPORT_OFFLINE';
        throw verifyErr;
      }
      if (refreshed.remaining > 0) {
        const conflictErr = new Error('Could not confirm your export right now. Please try again in a moment.');
        conflictErr.code = 'EXPORT_CONFLICT';
        conflictErr.quota = refreshed;
        throw conflictErr;
      }
      const err = new Error(
        refreshed.isFirstMonth
          ? `You have used all ${FIRST_MONTH_EXPORT_LIMIT} free exports for your first month.`
          : `You have used all ${MONTHLY_EXPORT_LIMIT} free exports for this month.`
      );
      err.code = 'EXPORT_QUOTA_EXCEEDED';
      err.quota = refreshed;
      throw err;
    }
    const err = new Error('Internet connection is required to verify and record your export.');
    err.code = 'EXPORT_OFFLINE';
    throw err;
  }

  return {
    ...current,
    used: current.needsNewPeriod ? 1 : current.used + 1,
    remaining: Math.max(0, current.limit - (current.needsNewPeriod ? 1 : current.used + 1)),
    needsNewPeriod: false,
    exists: true,
    serverVerified: true,
  };
}
