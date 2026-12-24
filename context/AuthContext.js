import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import Constants from 'expo-constants';
import {
  getLastSyncTime,
  inspectCloudBackup,
  refuseAndScheduleBackupDeletion,
  syncAllWithCloud,
} from '../services/cloudSync';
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
  pendingBackupOffer: null,
  backupActionLoading: false,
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
  const [pendingBackupOffer, setPendingBackupOffer] = useState(null);
  const [backupActionLoading, setBackupActionLoading] = useState(false);

  const syncingRef = useRef(false);
  const interactiveSignInRef = useRef(false);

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
    } catch {
      // Non-fatal
    }
  }, []);

  const handleSignedInUser = useCallback(async (firebaseUser, isInteractive) => {
    if (!firebaseUser?.uid) return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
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

      // No existing cloud backup (or already-active session): sync local data -> cloud
      const res = await runSync(firebaseUser.uid);
      if (isInteractive && res?.synced) {
        const msg = inspection.purgedExpired
          ? 'Your previous refused backup had expired and was deleted. Your current local data is now backed up.'
          : res.uploadedCount > 0
            ? `${res.uploadedCount} local ${res.uploadedCount === 1 ? 'entry' : 'entries'} safely backed up to your cloud account.`
            : 'Cloud backup is now enabled for your account.';
        Alert.alert('Cloud Backup Enabled', msg);
      }
    } catch (e) {
      setSyncStatus('error');
      setSyncError(e?.message || 'Could not check cloud backup.');
    }
  }, [runSync]);

  useEffect(() => {
    let mounted = true;
    getLastSyncTime().then((ts) => {
      if (mounted && ts) setLastSyncedAt(ts);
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
        setAnalyticsUser(firebaseUser.uid, { cloud_backup: 'enabled' });
        const wasInteractive = interactiveSignInRef.current;
        interactiveSignInRef.current = false;
        handleSignedInUser(firebaseUser, wasInteractive);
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

  const signUpWithEmail = useCallback(async (email, password) => {
    const authInstance = getAuthInstance();
    if (!authInstance) {
      throw new Error('Cloud Sync requires a Development or Play Store build (not Expo Go).');
    }
    try {
      interactiveSignInRef.current = true;
      const cleanEmail = String(email || '').trim();
      const userCred = authModule?.createUserWithEmailAndPassword
        ? await authModule.createUserWithEmailAndPassword(authInstance, cleanEmail, password)
        : await authInstance.createUserWithEmailAndPassword(cleanEmail, password);

      trackEvent('sign_up', { method: 'email' });
      return userCred?.user || null;
    } catch (err) {
      interactiveSignInRef.current = false;
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const sendPasswordReset = useCallback(async (email) => {
    const authInstance = getAuthInstance();
    if (!authInstance) {
      throw new Error('Cloud Sync requires a Development or Play Store build.');
    }
    try {
      const cleanEmail = String(email || '').trim();
      if (authModule?.sendPasswordResetEmail) {
        await authModule.sendPasswordResetEmail(authInstance, cleanEmail);
      } else {
        await authInstance.sendPasswordResetEmail(cleanEmail);
      }
    } catch (err) {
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
      const res = await runSync(targetUid, { isRestore: true });
      setPendingBackupOffer(null);
      trackEvent('cloud_backup_restored', {
        restored_count: res?.downloadedCount || 0,
      });
      Alert.alert(
        'Backup Restored',
        'Your cloud backup has been restored to RideXpense.'
      );
    } catch (e) {
      Alert.alert('Restore Failed', e?.message || 'Could not restore backup right now.');
    } finally {
      setBackupActionLoading(false);
    }
  }, [pendingBackupOffer?.uid, runSync, user?.uid]);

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

      Alert.alert(
        'Backup Not Restored',
        `You chose to start without this backup. Your old cloud backup is scheduled for permanent deletion on ${deleteDateStr} (after 7 days). If you change your mind before then, sign in again to restore it.`
      );
    } catch (e) {
      Alert.alert('Error', e?.message || 'Could not schedule backup deletion right now.');
    } finally {
      setBackupActionLoading(false);
    }
  }, [pendingBackupOffer?.uid, performSignOut, user?.uid]);

  const syncNow = useCallback(async () => {
    if (!user?.uid) return null;
    return runSync(user.uid);
  }, [runSync, user?.uid]);

  const value = useMemo(() => ({
    user,
    uid: user?.uid || null,
    authReady,
    isFirebaseAvailable,
    syncStatus,
    lastSyncedAt,
    syncError,
    pendingBackupOffer,
    backupActionLoading,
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
    pendingBackupOffer,
    backupActionLoading,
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
