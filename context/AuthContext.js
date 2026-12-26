import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import {
  getBackupMode,
  getLastSyncTime,
  inspectCloudBackup,
  refuseAndScheduleBackupDeletion,
  setBackupMode as persistBackupMode,
  syncAllWithCloud,
} from '../services/cloudSync';
import { initExportQuotaOnSignUp } from '../services/exportQuota';
import { setAnalyticsUser, trackEvent } from '../services/analytics';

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
  backupMode: 'auto',
  pendingBackupOffer: null,
  backupActionLoading: false,
  cloudDialog: null,
  showCloudDialog: () => {},
  dismissCloudDialog: () => {},
  updateBackupMode: async () => {},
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
  const [backupMode, setBackupModeState] = useState('auto'); // 'auto' | 'manual'
  const [pendingBackupOffer, setPendingBackupOffer] = useState(null);
  const [backupActionLoading, setBackupActionLoading] = useState(false);
  const [cloudDialog, setCloudDialog] = useState(null);

  const syncingRef = useRef(false);
  const interactiveSignInRef = useRef(false);
  const isNewSignUpRef = useRef(false);
  const backupModeRef = useRef('auto');

  const dismissCloudDialog = useCallback(() => {
    setCloudDialog(null);
  }, []);

  const showCloudDialog = useCallback((config) => {
    setCloudDialog({
      visible: true,
      ...config,
    });
  }, []);

  const updateBackupMode = useCallback(async (nextMode) => {
    const clean = await persistBackupMode(nextMode);
    backupModeRef.current = clean;
    setBackupModeState(clean);
    return clean;
  }, []);

  const runSync = useCallback(async (targetUid, options = {}) => {
    if (!targetUid || syncingRef.current) return null;
    syncingRef.current = true;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const result = await syncAllWithCloud(targetUid, options);
      setLastSyncedAt(result.syncedAt || new Date().toISOString());
      setSyncStatus('synced');
      trackEvent('cloud_sync_completed', {
        uploaded_count: result.uploadedCount || 0,
        downloaded_count: result.downloadedCount || 0,
      });
      return result;
    } catch (e) {
      setSyncStatus('error');
      setSyncError(e?.message || 'Could not sync with cloud.');
      return null;
    } finally {
      syncingRef.current = false;
    }
  }, []);

  const performSignOut = useCallback(async () => {
    const authInstance = getAuthInstance();
    try {
      const GoogleSignin = getGoogleSignin();
      if (GoogleSignin) {
        await GoogleSignin.signOut().catch(() => {});
      }
      if (authInstance) {
        if (authModule?.signOut) {
          await authModule.signOut(authInstance);
        } else {
          await authInstance.signOut();
        }
      }
      await AsyncStorage.removeItem('rt_cloud_last_sync').catch(() => {});
      setLastSyncedAt(null);
    } catch {
      // Non-fatal
    }
  }, []);

  const handleSignedInUser = useCallback(async (firebaseUser, isInteractive, isNewSignUp = false) => {
    if (!firebaseUser?.uid) return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      // Brand-new sign-up: NEVER show the Restore Backup modal — immediately back up local data
      if (isNewSignUp) {
        setPendingBackupOffer(null);
        // Anchor the 30-day first-month 10-export bonus to Google's server clock at sign-up
        initExportQuotaOnSignUp(firebaseUser.uid).catch(() => {});
        const res = await runSync(firebaseUser.uid, { email: firebaseUser.email || null });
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
        return;
      }

      const inspection = await inspectCloudBackup(firebaseUser.uid);

      if (inspection.hasBackup && (isInteractive || inspection.deleteAfter)) {
        // Ask user whether to restore the found backup or refuse (delete after 7 days)
        setSyncStatus('idle');
        setPendingBackupOffer({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          entryCount: inspection.entryCount,
          profileName: inspection.profileName,
          vehicle: inspection.vehicle,
          deleteAfter: inspection.deleteAfter,
        });
        return;
      }

      // On passive app startup in Manual backup mode, do not auto-sync until user presses Back Up Now
      if (!isInteractive && backupModeRef.current === 'manual') {
        setSyncStatus('idle');
        return;
      }

      // No existing cloud backup (or active Automatic session): merge local data -> cloud safely
      if (isInteractive) {
        // First-time Google sign-up (no prior backup) also initializes the server-anchored export quota
        initExportQuotaOnSignUp(firebaseUser.uid).catch(() => {});
      }
      const localProfileRaw = await AsyncStorage.getItem('rt_profile').catch(() => null);
      const isStillOnboarding = !localProfileRaw;
      const res = await runSync(firebaseUser.uid, { email: firebaseUser.email || null });
      if (isInteractive && res?.synced) {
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
    } catch (e) {
      setSyncStatus('error');
      setSyncError(e?.message || 'Could not check cloud backup.');
    }
  }, [runSync, showCloudDialog]);

  useEffect(() => {
    let mounted = true;
    Promise.all([getLastSyncTime(), getBackupMode()]).then(([ts, mode]) => {
      if (!mounted) return;
      if (ts) setLastSyncedAt(ts);
      backupModeRef.current = mode;
      setBackupModeState(mode);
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
      setUser(firebaseUser || null);
      setAuthReady(true);

      if (firebaseUser?.uid) {
        AsyncStorage.setItem('rt_tutorial_completed', 'true').catch(() => {});
        setAnalyticsUser(firebaseUser.uid, { cloud_backup: 'enabled' });
        const wasInteractive = interactiveSignInRef.current;
        const wasNewSignUp = isNewSignUpRef.current;
        interactiveSignInRef.current = false;
        isNewSignUpRef.current = false;
        handleSignedInUser(firebaseUser, wasInteractive, wasNewSignUp);
      } else {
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
      const idToken = response?.data?.idToken || response?.idToken;
      if (!idToken) {
        throw new Error('Could not retrieve Google ID token.');
      }
      interactiveSignInRef.current = true;
      const credential = authModule.GoogleAuthProvider.credential(idToken);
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
      // Save extra sign-up profile details locally first so handleSignedInUser syncs them directly to Firestore
      const cleanName = String(extraDetails?.name || '').replace(/\s{2,}/g, ' ').trim().slice(0, 25);
      const cleanPhone = String(extraDetails?.phone || '').trim().slice(0, 20);
      const cleanCity = String(extraDetails?.city || '').trim().slice(0, 40);
      try {
        const rawProf = await AsyncStorage.getItem('rt_profile');
        const parsedProf = rawProf ? JSON.parse(rawProf) : {};
        const nextProf = {
          ...(parsedProf && typeof parsedProf === 'object' ? parsedProf : {}),
          ...(cleanName ? { name: cleanName } : {}),
          ...(cleanPhone ? { phone: cleanPhone } : {}),
          ...(cleanCity ? { city: cleanCity } : {}),
          vehicle: parsedProf?.vehicle === 'bike' ? 'bike' : 'car',
          platforms: Array.isArray(parsedProf?.platforms) ? parsedProf.platforms : [],
          updatedAt: new Date().toISOString(),
        };
        await AsyncStorage.setItem('rt_profile', JSON.stringify(nextProf));
      } catch {
        // Non-fatal
      }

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

      // Immediately refresh ProfileContext in memory with the newly saved sign-up details
      try {
        const latestProfRaw = await AsyncStorage.getItem('rt_profile');
        if (latestProfRaw) {
          DeviceEventEmitter.emit('CLOUD_DATA_SYNCED', { profile: JSON.parse(latestProfRaw) });
        }
      } catch {}

      trackEvent('sign_up', { method: 'email' });
      return userCred?.user || null;
    } catch (err) {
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
      const res = await runSync(targetUid, {
        isRestore: true,
        email: pendingBackupOffer?.email || user?.email || null,
      });
      setPendingBackupOffer(null);
      trackEvent('cloud_backup_restored', {
        restored_count: res?.downloadedCount || 0,
      });
      const details = [];
      if (res?.downloadedCount > 0) {
        details.push({ label: 'Restored from Cloud', value: `${res.downloadedCount} rides`, valueColor: '#4de082' });
      }
      if (res?.uploadedCount > 0) {
        details.push({ label: 'Local Rides Kept & Synced', value: `${res.uploadedCount} rides`, valueColor: '#a4c9ff' });
      }
      if (res?.totalEntriesCount !== undefined) {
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
      trackEvent('cloud_backup_refused');
      // Sign out locally so fresh/local data doesn't overwrite or mix with the refused backup
      await performSignOut();

      const deleteDateStr = result?.deleteAfter
        ? new Date(result.deleteAfter).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })
        : '7 days';

      showCloudDialog({
        tone: 'info',
        icon: 'clock',
        title: 'Backup Not Restored',
        message: 'You chose to continue without this backup. Your old cloud backup will be permanently deleted in 7 days — sign in again before then if you change your mind.',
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
    return runSync(user.uid, { email: user.email || null });
  }, [runSync, user?.email, user?.uid]);

  const value = useMemo(() => ({
    user,
    uid: user?.uid || null,
    authReady,
    isFirebaseAvailable,
    syncStatus,
    lastSyncedAt,
    syncError,
    backupMode,
    pendingBackupOffer,
    backupActionLoading,
    cloudDialog,
    showCloudDialog,
    dismissCloudDialog,
    updateBackupMode,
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
    backupMode,
    pendingBackupOffer,
    backupActionLoading,
    cloudDialog,
    showCloudDialog,
    dismissCloudDialog,
    updateBackupMode,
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
