import Constants from 'expo-constants';
import { Platform } from 'react-native';

const IS_EXPO_GO = Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient';
let firestoreModule = null;
let authModule = null;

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

function getCurrentAuthUid() {
  if (IS_EXPO_GO) return null;
  try {
    if (!authModule) {
      authModule = require('@react-native-firebase/auth');
    }
    const authInstance = authModule?.getAuth
      ? authModule.getAuth()
      : typeof authModule?.default === 'function'
        ? authModule.default()
        : null;
    return authInstance?.currentUser?.uid ? String(authInstance.currentUser.uid) : null;
  } catch {
    return null;
  }
}

export const FEEDBACK_CATEGORIES = [
  { key: 'feature', label: 'Feature Idea', icon: 'zap' },
  { key: 'bug',     label: 'Bug Report',   icon: 'alert-circle' },
  { key: 'ui',      label: 'UI / Design',  icon: 'layout' },
  { key: 'cloud',   label: 'Cloud & Sync', icon: 'cloud' },
  { key: 'general', label: 'General',      icon: 'message-circle' },
];

export async function submitFeedback({
  category = 'general',
  message = '',
  contactEmail = '',
  vehicle = null,
}) {
  const cleanMessage = String(message || '').trim().slice(0, 1000);
  if (cleanMessage.length < 5) {
    throw new Error('Please write at least 5 characters of feedback.');
  }

  const validCategory = FEEDBACK_CATEGORIES.some((c) => c.key === category) ? category : 'general';
  const db = getDb();
  if (!db) {
    throw new Error('Direct feedback requires a Development or Play Store build (not Expo Go). You can still use Email below.');
  }

  const appVersion = String(Constants.expoConfig?.version || 'Unknown').slice(0, 32);
  const appBuild = String(
    Constants.expoConfig?.android?.versionCode || Constants.expoConfig?.ios?.buildNumber || 'Unknown'
  ).slice(0, 32);
  const cleanEmail = String(contactEmail || '').trim().slice(0, 120);
  const cleanPlatform = ['android', 'ios', 'web'].includes(Platform.OS) ? Platform.OS : 'android';
  // Read live Firebase Auth UID directly from native SDK so payload.uid always matches request.auth.uid
  const liveUid = getCurrentAuthUid();

  const payload = {
    category: validCategory,
    message: cleanMessage,
    contactEmail: cleanEmail || null,
    appVersion,
    appBuild,
    vehicle: vehicle === 'car' || vehicle === 'bike' ? vehicle : null,
    platform: cleanPlatform,
    uid: liveUid,
    createdAt: new Date().toISOString(),
  };

  const colRef = firestoreModule.collection(db, 'feedback');
  await firestoreModule.addDoc(colRef, payload);
  return { submitted: true };
}
