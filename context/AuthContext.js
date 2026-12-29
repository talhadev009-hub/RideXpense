import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import {
  getBackupFrequency,
  getBackupMode,
  getLastSyncTime,
  inspectCloudBackup,
  invalidateCloudSession,
  isCloudWriteApproved,
  isScheduledBackupDue,
  refuseAndScheduleBackupDeletion,
  setBackupFrequency as persistBackupFrequency,
  setBackupMode as persistBackupMode,
  setCloudSessionApproved,
  syncAllWithCloud,
} from '../services/cloudSync';
import { initExportQuotaOnSignUp } from '../services/exportQuota';
import { setAnalyticsUser, trackEvent } from '../services/analytics';
import { checkInternetConnection, getLastKnownOnline, subscribeNetworkStatus } from '../utils/network';

const IS_EXPO_GO = Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient';

const GOOGLE_WEB_CLIENT_ID = '717755980782-pu7s978n2lbdsjol429h1nqtlntvom52.apps.googleusercontent.com';

let authModule = null;
let googleSigninModule = null;
let googleConfigured = false;

function getAuthInstance() {
  if (IS_EXPO_GO) return null;
  try {
    if (!authModule) {
      authModule = require('@react-native-firebase/auth');
    }
    if (authModule?.getAuth) {
      return authModule.getAuth();
    }
    if (typeof authModule?.default === 'function') {
      return authModule.default();
    }
    return null;
  } catch {
    return null;
  }
}

function getGoogleSignin() {
  if (IS_EXPO_GO) return null;
  try {
    if (!googleSigninModule) {
      googleSigninModule = require('@react-native-google-signin/google-signin');
    }
    const gs = googleSigninModule?.GoogleSignin;
    if (gs && !googleConfigured) {
      gs.configure({
        webClientId: GOOGLE_WEB_CLIENT_ID,
      });
      googleConfigured = true;
    }
    return gs || null;
  } catch {
    return null;
  }
}

function friendlyAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
  if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/email-already-in-use') return 'An account with this email already exists. Try signing in.';
  if (code === 'auth/weak-password') return 'Password should be at least 6 characters.';
  if (code === 'auth/network-request-failed') return 'No internet connection. Please try again when online.';
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a moment and try again.';
  if (code === 'SIGN_IN_CANCELLED' || code === '12501') return 'Sign-in cancelled.';
  if (code === 'DEVELOPER_ERROR' || code === '10') {
    return 'Google Sign-In requires SHA-1 fingerprint registered in Firebase Console.';
  }
  return err?.message || 'Authentication failed. Please try again.';
}

const AuthContext = createContext({
  user: null,
  uid: null,
  authReady: false,
  isFirebaseAvailable: false,
  syncStatus: 'idle',
  lastSyncedAt: null,
  syncError: null,
  isOnline: true,
  backupMode: 'auto',
  backupFrequency: 'daily',
  pendingBackupOffer: null,
  backupActionLoading: false,
  cloudDialog: null,
  showCloudDialog: () => {},
  dismissCloudDialog: () => {},
  updateBackupMode: async () => {},
  updateBackupFrequency: async () => {},
  checkOnlineNow: async () => true,
  signInWithGoogle: async () => {},
  signInWithEmail: async () => {},
  signUpWithEmail: async () => {},
  sendPasswordReset: async () => {},
  signOut: async () => {},
  syncNow: async () => {},
  acceptBackupRestore: async () => {},
  refuseBackupRestore: async () => {},
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [isFirebaseAvailable, setIsFirebaseAvailable] = useState(false);
  const [syncStatus, setSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'synced' | 'error'
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [syncError, setSyncError] = useState(null);
  const [isOnline, setIsOnline] = useState(getLastKnownOnline);
  const [backupMode, setBackupModeState] = useState('auto'); // 'auto' | 'manual'
  const [backupFrequency, setBackupFrequencyState] = useState('daily'); // 'daily' | 'weekly' | 'monthly'
  const [pendingBackupOffer, setPendingBackupOffer] = useState(null);
  const [backupActionLoading, setBackupActionLoading] = useState(false);
  const [cloudDialog, setCloudDialog] = useState(null);

  const syncingRef = useRef(false);
  const interactiveSignInRef = useRef(false);
  const isNewSignUpRef = useRef(false);
  const isOnlineRef = useRef(isOnline);
  const backupModeRef = useRef('auto');
  const backupFrequencyRef = useRef('daily');
  const lastSyncedAtRef = useRef(null);
  const userRef = useRef(null);
  userRef.current = user;
  const backupModeReadyRef = useRef(null);
  if (!backupModeReadyRef.current) {
    let resolveFn;
    const promise = new Promise((resolve) => {
      resolveFn = resolve;
    });
    backupModeReadyRef.current = { promise, resolve: resolveFn };
  }
  const authGenerationRef = useRef(0);
  const pendingSignUpProfileRef = useRef(null);

  const dismissCloudDialog = useCallback(() => {
    setCloudDialog(null);
  }, []);

  const showCloudDialog = useCallback((config) => {
    setCloudDialog({
      visible: true,
      ...config,
    });
  }, []);

  const runSync = useCallback(async (targetUid, options = {}) => {
    if (!targetUid || syncingRef.current) return null;
    // Acquire lock synchronously BEFORE the first await so concurrent callers cannot both start full sync (#07)
    syncingRef.current = true;
    try {
      const online = await checkInternetConnection();
      isOnlineRef.current = online;
      setIsOnline(online);
      if (!online) {
        setSyncStatus('idle');
        return {
          synced: false,
          offline: true,
          error: 'No internet connection. Your data will be synced once internet comes back.',
        };
      }

      setSyncStatus('syncing');
      setSyncError(null);
      const result = await syncAllWithCloud(targetUid, options);
      if (!result?.synced) {
        setSyncStatus('idle');
        return result;
      }
      const nextTs = result.syncedAt || new Date().toISOString();
      lastSyncedAtRef.current = nextTs;
      setLastSyncedAt(nextTs);
      setSyncStatus('synced');
      trackEvent('cloud_sync_completed', {
        uploaded_count: result.uploadedCount || 0,
        downloaded_count: result.downloadedCount || 0,
      });
      return result;
    } catch (e) {
      const errMsg = e?.message || 'Could not sync with cloud.';
      setSyncStatus('error');
      setSyncError(errMsg);
      return { synced: false, error: errMsg };
    } finally {
      syncingRef.current = false;
    }
  }, []);

  const maybeRunScheduledSync = useCallback(() => {
    const activeUser = userRef.current;
    if (!activeUser?.uid || !isCloudWriteApproved(activeUser.uid)) return;
    if (!isOnlineRef.current) return;
    if (backupModeRef.current !== 'auto') return;
    if (isScheduledBackupDue(lastSyncedAtRef.current, backupFrequencyRef.current)) {
      runSync(activeUser.uid, { email: activeUser.email || null }).catch(() => {});
    }
  }, [runSync]);

  const updateBackupMode = useCallback(async (nextMode) => {
    const online = await checkInternetConnection();
    isOnlineRef.current = online;
    setIsOnline(online);
    if (!online) {
      return backupModeRef.current;
    }
    const clean = await persistBackupMode(nextMode);
    backupModeRef.current = clean;
    setBackupModeState(clean);
    if (clean === 'auto') {
      maybeRunScheduledSync();
    }
    return clean;
  }, [maybeRunScheduledSync]);

  const updateBackupFrequency = useCallback(async (nextFreq) => {
    // Users can still change backup frequency even while offline
    const clean = await persistBackupFrequency(nextFreq);
    backupFrequencyRef.current = clean;
    setBackupFrequencyState(clean);
    if (backupModeRef.current === 'auto' && isOnlineRef.current) {
      maybeRunScheduledSync();
    }
    return clean;
  }, [maybeRunScheduledSync]);

  const performSignOut = useCallback(async () => {
    authGenerationRef.current += 1;
    invalidateCloudSession();
    const authInstance = getAuthInstance();
    const GoogleSignin = getGoogleSignin();
    if (GoogleSignin) {
      await GoogleSignin.signOut().catch(() => {});
    }
    if (authInstance) {
      // Let Firebase sign-out errors propagate so callers (like Reset All Data) never wipe local data while still signed in (N05)
      if (authModule?.signOut) {
        await authModule.signOut(authInstance);
      } else {
        await authInstance.signOut();
      }
    }
    await AsyncStorage.removeItem('rt_cloud_last_sync').catch(() => {});
    lastSyncedAtRef.current = null;
    setLastSyncedAt(null);
  }, []);

  const handleSignedInUser = useCallback(async (firebaseUser, isInteractive, isNewSignUp = false, authGen = authGenerationRef.current) => {
    if (!firebaseUser?.uid) return;
    invalidateCloudSession();
    setSyncError(null);
    try {
      // Ensure backup mode hydration finishes before deciding passive manual vs auto sync (#03)
      await backupModeReadyRef.current.promise;
      if (authGen !== authGenerationRef.current) return;

      const pendingChoiceKey = `rt_pending_restore_choice_${firebaseUser.uid}`;
      const hadUnansweredOffer = !isInteractive && !isNewSignUp
        ? (await AsyncStorage.getItem(pendingChoiceKey).catch(() => null)) === 'true'
        : false;
      const effectiveInteractive = isInteractive || hadUnansweredOffer;
      if (authGen !== authGenerationRef.current) return;

      // On passive startup while offline (with no unanswered offer), do NOT show "Backing up rides..." or hit Firestore
      if (!effectiveInteractive && !isNewSignUp) {
        const online = await checkInternetConnection();
        isOnlineRef.current = online;
        setIsOnline(online);
        if (authGen !== authGenerationRef.current) return;
        if (!online) {
          setSyncStatus('idle');
          return;
        }
      }

      if (effectiveInteractive && !isNewSignUp) {
        // Persist pending choice so closing the app mid-offer cannot bypass Restore/Refuse on restart (#05)
        await AsyncStorage.setItem(pendingChoiceKey, 'true').catch(() => {});
      }

      setSyncStatus('syncing');

      // Brand-new sign-up: NEVER show the Restore Backup modal — commit staged sign-up profile & back up local data (N03)
      if (isNewSignUp) {
        setPendingBackupOffer(null);
        await AsyncStorage.removeItem(pendingChoiceKey).catch(() => {});
        const staged = pendingSignUpProfileRef.current;
        pendingSignUpProfileRef.current = null;
        if (staged) {
          try {
            const rawProf = await AsyncStorage.getItem('rt_profile');
            const parsedProf = rawProf ? JSON.parse(rawProf) : {};
            const nextProf = {
              ...(parsedProf && typeof parsedProf === 'object' ? parsedProf : {}),
              ...(staged.cleanName ? { name: staged.cleanName } : {}),
              ...(staged.cleanPhone ? { phone: staged.cleanPhone } : {}),
              ...(staged.cleanCity ? { city: staged.cleanCity } : {}),
              vehicle: parsedProf?.vehicle === 'bike' ? 'bike' : 'car',
              platforms: Array.isArray(parsedProf?.platforms) ? parsedProf.platforms : [],
              updatedAt: new Date().toISOString(),
            };
            await AsyncStorage.setItem('rt_profile', JSON.stringify(nextProf));
            DeviceEventEmitter.emit('CLOUD_DATA_SYNCED', { profile: nextProf });
          } catch {}
        }
        if (authGen !== authGenerationRef.current) return;
        setCloudSessionApproved(firebaseUser.uid, true);
        // Anchor the 30-day first-month 10-export bonus to Google's server clock at sign-up
        initExportQuotaOnSignUp(firebaseUser.uid).catch(() => {});
        const res = await runSync(firebaseUser.uid, { email: firebaseUser.email || null });
        if (authGen !== authGenerationRef.current) return;
        if (res?.synced) {
          showCloudDialog({
            tone: 'success',
            icon: 'check-circle',
            title: 'Account Created',
            message: res.uploadedCount > 0
              ? `Your account is ready and ${res.uploadedCount} existing local ${res.uploadedCount === 1 ? 'entry has' : 'entries have'} been safely backed up without overwriting anything.`
              : 'Your account is ready and cloud backup is now enabled.',
            details: [
              { label: 'Account', value: firebaseUser.email || 'Signed In' },
              { label: 'Backed Up', value: `${res.totalEntriesCount ?? res.uploadedCount ?? 0} rides`, valueColor: '#4de082' },
            ],
            confirmLabel: 'Done',
          });
        }
        return res;
      }

      const inspection = await inspectCloudBackup(firebaseUser.uid, { passiveOnly: !effectiveInteractive });
      if (authGen !== authGenerationRef.current) return;

      if (inspection.hasBackup && (effectiveInteractive || inspection.deleteAfter)) {
        // Ask user whether to restore the found backup or refuse (delete after 7 days)
        // Keep cloud writes blocked until the user explicitly chooses Restore
        setSyncStatus('idle');
        setPendingBackupOffer({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          entryCount: inspection.entryCount,
          profileName: inspection.profileName,
          vehicle: inspection.vehicle,
          deleteAfter: inspection.deleteAfter,
        });
        return { synced: false, handled: true };
      }

      // No pending restore offer — clear any persisted choice marker and approve session
      await AsyncStorage.removeItem(pendingChoiceKey).catch(() => {});
      setCloudSessionApproved(firebaseUser.uid, true);

      // On passive app startup, honor Manual mode and Automatic frequency (daily / weekly / monthly)
      if (!effectiveInteractive) {
        if (backupModeRef.current === 'manual') {
          setSyncStatus('idle');
          return { synced: false, handled: true };
        }
        if (!isScheduledBackupDue(lastSyncedAtRef.current, backupFrequencyRef.current)) {
          setSyncStatus('idle');
          return { synced: false, handled: true };
        }
      }

      // No existing cloud backup (or due Automatic session / interactive sign-in): merge local data -> cloud safely
      if (effectiveInteractive) {
        // First-time Google sign-up (no prior backup) also initializes the server-anchored export quota
        initExportQuotaOnSignUp(firebaseUser.uid).catch(() => {});
      }
      const localProfileRaw = await AsyncStorage.getItem('rt_profile').catch(() => null);
      const isStillOnboarding = !localProfileRaw;
      const res = await runSync(firebaseUser.uid, { email: firebaseUser.email || null });
      if (authGen !== authGenerationRef.current) return;
      if (effectiveInteractive && res?.synced) {
        const msg = inspection.purgedExpired
          ? 'Your previous refused backup had expired and was deleted. Your current local rides are now backed up.'
          : isStillOnboarding
            ? 'No previous cloud backup was found for this account. Complete setup and your rides will automatically back up to this account.'
            : res.uploadedCount > 0
              ? `${res.uploadedCount} existing local ${res.uploadedCount === 1 ? 'entry' : 'entries'} safely backed up to your cloud account.`
              : 'Cloud backup is now enabled for your account.';
        showCloudDialog({
          tone: 'success',
          icon: 'cloud',
          title: 'Cloud Backup Enabled',
          message: msg,
          details: [
            { label: 'Account', value: firebaseUser.email || 'Signed In' },
            ...(res.totalEntriesCount !== undefined
              ? [{ label: 'Total in Cloud', value: `${res.totalEntriesCount} rides`, valueColor: '#4de082' }]
              : []),
          ],
          confirmLabel: 'Got It',
        });
      }
      return res;
    } catch (e) {
      if (authGen !== authGenerationRef.current) return;
      setSyncStatus('error');
      setSyncError(e?.message || 'Could not check cloud backup.');
      return { synced: false, error: e?.message || 'Could not check cloud backup.' };
    }
  }, [runSync, showCloudDialog]);

  useEffect(() => {
    const dueSub = DeviceEventEmitter.addListener('AUTO_BACKUP_DUE', () => {
      maybeRunScheduledSync();
    });
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && userRef.current?.uid) {
        checkInternetConnection().then((online) => {
          isOnlineRef.current = online;
          setIsOnline(online);
          if (online) {
            const activeUser = userRef.current;
            if (activeUser?.uid && !isCloudWriteApproved(activeUser.uid)) {
              handleSignedInUser(activeUser, false, false, authGenerationRef.current);
            } else {
              maybeRunScheduledSync();
            }
          }
        });
      }
    });
    // Only poll network reachability when a user is signed in (zero background polling for guests - #13)
    const unsubNet = user?.uid
      ? subscribeNetworkStatus((online) => {
          const wasOffline = !isOnlineRef.current;
          isOnlineRef.current = online;
          setIsOnline(online);
          if (online && wasOffline) {
            const activeUser = userRef.current;
            if (activeUser?.uid && !isCloudWriteApproved(activeUser.uid)) {
              handleSignedInUser(activeUser, false, false, authGenerationRef.current);
            } else {
              maybeRunScheduledSync();
            }
          }
        })
      : () => {};
    return () => {
      dueSub.remove();
      appStateSub.remove();
      unsubNet();
    };
  }, [user?.uid, handleSignedInUser, maybeRunScheduledSync]);

  // Prioritize daily automatic backups in the night before midnight (9:00 PM local time, self-rearming - #10)
  useEffect(() => {
    if (!user?.uid || backupMode !== 'auto' || backupFrequency !== 'daily') return undefined;
    let timer = null;
    const armNextNightWindow = () => {
      const now = new Date();
      const target9Pm = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21, 0, 0, 0);
      if (now.getTime() >= target9Pm.getTime()) {
        target9Pm.setDate(target9Pm.getDate() + 1);
      }
      const waitMs = Math.max(1000, target9Pm.getTime() - now.getTime());
      timer = setTimeout(() => {
        maybeRunScheduledSync();
        armNextNightWindow();
      }, waitMs);
    };
    armNextNightWindow();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [user?.uid, backupMode, backupFrequency, maybeRunScheduledSync]);

  useEffect(() => {
    let mounted = true;
    Promise.all([getLastSyncTime(), getBackupMode(), getBackupFrequency()])
      .then(([ts, mode, freq]) => {
        if (!mounted) return;
        if (ts) {
          lastSyncedAtRef.current = ts;
          setLastSyncedAt(ts);
        }
        backupModeRef.current = mode;
        setBackupModeState(mode);
        backupFrequencyRef.current = freq;
        setBackupFrequencyState(freq);
      })
      .finally(() => {
        backupModeReadyRef.current?.resolve?.();
      });

    const authInstance = getAuthInstance();
    if (!authInstance) {
      setIsFirebaseAvailable(false);
      setAuthReady(true);
      return undefined;
    }

    setIsFirebaseAvailable(true);
    getGoogleSignin();

    const subscribe = authModule?.onAuthStateChanged
      ? (cb) => authModule.onAuthStateChanged(authInstance, cb)
      : (cb) => authInstance.onAuthStateChanged(cb);

    const unsubscribe = subscribe((firebaseUser) => {
      if (!mounted) return;
      const nextAuthGen = ++authGenerationRef.current;
      setUser(firebaseUser || null);
      setAuthReady(true);

      if (firebaseUser?.uid) {
        invalidateCloudSession();
        AsyncStorage.setItem('rt_tutorial_completed', 'true').catch(() => {});
        setAnalyticsUser(firebaseUser.uid, { cloud_backup: 'enabled' });
        const wasInteractive = interactiveSignInRef.current;
        const wasNewSignUp = isNewSignUpRef.current;
        interactiveSignInRef.current = false;
        isNewSignUpRef.current = false;
        handleSignedInUser(firebaseUser, wasInteractive, wasNewSignUp, nextAuthGen);
      } else {
        invalidateCloudSession();
        setAnalyticsUser(null, { cloud_backup: 'disabled' });
        setSyncStatus('idle');
        setPendingBackupOffer(null);
      }
    });

    return () => {
      mounted = false;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [handleSignedInUser]);

  const signInWithGoogle = useCallback(async () => {
    const authInstance = getAuthInstance();
    const GoogleSignin = getGoogleSignin();
    if (!authInstance || !GoogleSignin) {
      throw new Error('Cloud Sync requires a Development or Play Store build (not Expo Go).');
    }
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();
      if (response?.type === 'cancelled') {
        throw { code: 'SIGN_IN_CANCELLED' };
      }
      const tokens = await GoogleSignin.getTokens().catch(() => null);
      const idToken = response?.data?.idToken || response?.idToken || tokens?.idToken;
      const accessToken = tokens?.accessToken || response?.data?.accessToken || null;
      if (!idToken) {
        throw new Error('Could not retrieve Google ID token.');
      }
      interactiveSignInRef.current = true;
      const credential = authModule.GoogleAuthProvider.credential(idToken, accessToken);
      const userCred = authModule?.signInWithCredential
        ? await authModule.signInWithCredential(authInstance, credential)
        : await authInstance.signInWithCredential(credential);

      trackEvent('login', { method: 'google' });
      return userCred?.user || null;
    } catch (err) {
      interactiveSignInRef.current = false;
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const signInWithEmail = useCallback(async (email, password) => {
    const authInstance = getAuthInstance();
    if (!authInstance) {
      throw new Error('Cloud Sync requires a Development or Play Store build (not Expo Go).');
    }
    try {
      interactiveSignInRef.current = true;
      const cleanEmail = String(email || '').trim();
      const userCred = authModule?.signInWithEmailAndPassword
        ? await authModule.signInWithEmailAndPassword(authInstance, cleanEmail, password)
        : await authInstance.signInWithEmailAndPassword(cleanEmail, password);

      trackEvent('login', { method: 'email' });
      return userCred?.user || null;
    } catch (err) {
      interactiveSignInRef.current = false;
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const signUpWithEmail = useCallback(async (email, password, extraDetails = {}) => {
    const authInstance = getAuthInstance();
    if (!authInstance) {
      throw new Error('Cloud Sync requires a Development or Play Store build (not Expo Go).');
    }
    try {
      // Stage sign-up profile details in memory ONLY — never overwrite rt_profile before Firebase account creation succeeds (N03)
      const cleanName = String(extraDetails?.name || '').replace(/\s{2,}/g, ' ').trim().slice(0, 25);
      const cleanPhone = String(extraDetails?.phone || '').trim().slice(0, 20);
      const cleanCity = String(extraDetails?.city || '').trim().slice(0, 40);
      pendingSignUpProfileRef.current = { cleanName, cleanPhone, cleanCity };

      interactiveSignInRef.current = true;
      isNewSignUpRef.current = true;
      const cleanEmail = String(email || '').trim();
      const userCred = authModule?.createUserWithEmailAndPassword
        ? await authModule.createUserWithEmailAndPassword(authInstance, cleanEmail, password)
        : await authInstance.createUserWithEmailAndPassword(cleanEmail, password);

      if (cleanName && userCred?.user) {
        try {
          if (authModule?.updateProfile) {
            await authModule.updateProfile(userCred.user, { displayName: cleanName });
          } else if (typeof userCred.user.updateProfile === 'function') {
            await userCred.user.updateProfile({ displayName: cleanName });
          }
        } catch {
          // Non-fatal
        }
      }

      trackEvent('sign_up', { method: 'email' });
      return userCred?.user || null;
    } catch (err) {
      pendingSignUpProfileRef.current = null;
      interactiveSignInRef.current = false;
      isNewSignUpRef.current = false;
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const sendPasswordReset = useCallback(async (email) => {
    const authInstance = getAuthInstance();
    if (!authInstance) {
      throw new Error('Cloud Sync requires a Development or Play Store build.');
    }
    const cleanEmail = String(email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    try {
      if (authModule?.sendPasswordResetEmail) {
        await authModule.sendPasswordResetEmail(authInstance, cleanEmail);
      } else {
        await authInstance.sendPasswordResetEmail(cleanEmail);
      }
    } catch (err) {
      if (err?.code === 'auth/user-not-found') {
        throw new Error('No account is registered with this email address.');
      }
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const signOut = useCallback(async () => {
    await performSignOut();
    trackEvent('logout');
  }, [performSignOut]);

  const acceptBackupRestore = useCallback(async () => {
    const targetUid = pendingBackupOffer?.uid || user?.uid;
    if (!targetUid) return;
    setBackupActionLoading(true);
    try {
      setCloudSessionApproved(targetUid, true);
      const res = await runSync(targetUid, {
        isRestore: true,
        email: pendingBackupOffer?.email || user?.email || null,
      });
      if (!res?.synced) {
        invalidateCloudSession();
        showCloudDialog({
          tone: 'error',
          icon: 'alert-circle',
          title: 'Restore Failed',
          message: res?.error || 'Could not restore backup right now. Please check your connection and try again.',
          confirmLabel: 'OK',
        });
        return;
      }
      setPendingBackupOffer(null);
      await AsyncStorage.removeItem(`rt_pending_restore_choice_${targetUid}`).catch(() => {});
      trackEvent('cloud_backup_restored', {
        restored_count: res.downloadedCount || 0,
      });
      const details = [];
      if (res.downloadedCount > 0) {
        details.push({ label: 'Restored from Cloud', value: `${res.downloadedCount} rides`, valueColor: '#4de082' });
      }
      if (res.uploadedCount > 0) {
        details.push({ label: 'Local Rides Kept & Synced', value: `${res.uploadedCount} rides`, valueColor: '#a4c9ff' });
      }
      if (res.totalEntriesCount !== undefined) {
        details.push({ label: 'Total Saved Rides', value: `${res.totalEntriesCount} rides` });
      }
      showCloudDialog({
        tone: 'success',
        icon: 'download-cloud',
        title: 'Backup Restored',
        message: 'Your cloud backup has been safely restored and merged with any existing rides on this phone.',
        details,
        confirmLabel: 'Great',
      });
    } catch (e) {
      invalidateCloudSession();
      showCloudDialog({
        tone: 'error',
        icon: 'alert-circle',
        title: 'Restore Failed',
        message: e?.message || 'Could not restore backup right now. Please check your connection and try again.',
        confirmLabel: 'OK',
      });
    } finally {
      setBackupActionLoading(false);
    }
  }, [pendingBackupOffer?.email, pendingBackupOffer?.uid, runSync, showCloudDialog, user?.email, user?.uid]);

  const refuseBackupRestore = useCallback(async () => {
    const targetUid = pendingBackupOffer?.uid || user?.uid;
    if (!targetUid) return;
    setBackupActionLoading(true);
    try {
      const result = await refuseAndScheduleBackupDeletion(targetUid);
      setPendingBackupOffer(null);
      await AsyncStorage.removeItem(`rt_pending_restore_choice_${targetUid}`).catch(() => {});
      trackEvent('cloud_backup_refused');

      const deleteDateStr = result?.deleteAfter
        ? new Date(result.deleteAfter).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })
        : '7 days';

      // Separate sign-out error from scheduling error so we never mislead the user if deletion already succeeded (#12)
      let signOutFailed = false;
      try {
        await performSignOut();
      } catch {
        signOutFailed = true;
      }

      showCloudDialog({
        tone: 'info',
        icon: 'clock',
        title: 'Backup Not Restored',
        message: signOutFailed
          ? 'Your old cloud backup is scheduled for deletion in 7 days, but automatic sign-out failed. Please tap Sign Out in Settings to finish.'
          : 'You chose to continue without this backup. Your old cloud backup will be permanently deleted in 7 days — sign in again before then if you change your mind.',
        details: [
          { label: 'Scheduled Deletion', value: deleteDateStr, valueColor: '#ffb4ab' },
        ],
        confirmLabel: 'Understood',
      });
    } catch (e) {
      showCloudDialog({
        tone: 'error',
        icon: 'alert-circle',
        title: 'Could Not Schedule Deletion',
        message: e?.message || 'Could not schedule backup deletion right now.',
        confirmLabel: 'OK',
      });
    } finally {
      setBackupActionLoading(false);
    }
  }, [pendingBackupOffer?.uid, performSignOut, showCloudDialog, user?.uid]);

  const syncNow = useCallback(async () => {
    if (!user?.uid) return null;
    if (!isCloudWriteApproved(user.uid)) {
      return handleSignedInUser(user, true, false, authGenerationRef.current);
    }
    return runSync(user.uid, { email: user.email || null });
  }, [handleSignedInUser, runSync, user]);

  const value = useMemo(() => ({
    user,
    uid: user?.uid || null,
    authReady,
    isFirebaseAvailable,
    syncStatus,
    lastSyncedAt,
    syncError,
    isOnline,
    backupMode,
    backupFrequency,
    pendingBackupOffer,
    backupActionLoading,
    cloudDialog,
    showCloudDialog,
    dismissCloudDialog,
    updateBackupMode,
    updateBackupFrequency,
    checkOnlineNow: checkInternetConnection,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signOut,
    syncNow,
    acceptBackupRestore,
    refuseBackupRestore,
  }), [
    user,
    authReady,
    isFirebaseAvailable,
    syncStatus,
    lastSyncedAt,
    syncError,
    isOnline,
    backupMode,
    backupFrequency,
    pendingBackupOffer,
    backupActionLoading,
    cloudDialog,
    showCloudDialog,
    dismissCloudDialog,
    updateBackupMode,
    updateBackupFrequency,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signOut,
    syncNow,
    acceptBackupRestore,
    refuseBackupRestore,
  ]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
