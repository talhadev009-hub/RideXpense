import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useAuth } from './AuthContext';
import { useProfile } from './ProfileContext';
import { syncSettingsUpsert } from '../services/cloudSync';
import { getEntriesCached } from '../services/entriesStore';
import {
  buildSystemNotification,
  cancelAllScheduledAndResetQueue,
  createDefaultNotificationRuntime,
  finalizeNotificationRuntime,
  generateNotifications,
  isNotificationActive,
  markRuntimeForDataChange,
  NOTIFICATION_STORAGE_KEYS,
  NOTIFICATION_TIMING,
  parseNotificationRuntime,
  shouldEvaluateInsights,
  syncPushNotificationSchedules,
} from '../utils/notifications';

const DEFAULT_SETTINGS = {
  pushNotificationsEnabled: true,
  inAppNotificationsEnabled: true,
  incomeReminders: true,
  expenseReminders: true,
  monthlyInsights: true,
  exportConfirmations: true,
};

export const NotificationContext = createContext({
  settings: DEFAULT_SETTINGS,
  osPermission: 'unknown',
  notifications: [],
  unreadCount: 0,
  hydrated: false,
  updateSettings: async () => {},
  markAsRead: () => {},
  markAllAsRead: () => {},
  completeNotification: () => {},
  markNotificationViewed: () => {},
  refreshNotifications: async () => {},
  addSystemNotification: async () => {},
  clearAllNotifications: async () => {},
  resetNotificationState: async () => {},
  checkOSPermission: async () => {},
  requestOSPermission: async () => {},
  lastReceivedAt: null,
});

function parseStoredArray(value) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseStoredSettings(value) {
  if (!value) return DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(value);
    return {
      pushNotificationsEnabled: typeof parsed?.pushNotificationsEnabled === 'boolean' ? parsed.pushNotificationsEnabled : DEFAULT_SETTINGS.pushNotificationsEnabled,
      inAppNotificationsEnabled: typeof parsed?.inAppNotificationsEnabled === 'boolean' ? parsed.inAppNotificationsEnabled : DEFAULT_SETTINGS.inAppNotificationsEnabled,
      incomeReminders: typeof parsed?.incomeReminders === 'boolean' ? parsed.incomeReminders : DEFAULT_SETTINGS.incomeReminders,
      expenseReminders: typeof parsed?.expenseReminders === 'boolean' ? parsed.expenseReminders : DEFAULT_SETTINGS.expenseReminders,
      monthlyInsights: typeof parsed?.monthlyInsights === 'boolean' ? parsed.monthlyInsights : DEFAULT_SETTINGS.monthlyInsights,
      exportConfirmations: typeof parsed?.exportConfirmations === 'boolean' ? parsed.exportConfirmations : DEFAULT_SETTINGS.exportConfirmations,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const { profile } = useProfile();
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [osPermission, setOsPermission] = useState('unknown');
  const [notifications, setNotifications] = useState([]);
  const [runtime, setRuntime] = useState(createDefaultNotificationRuntime());
  const [hydrated, setHydrated] = useState(false);
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === 'active');
  const [lastReceivedAt, setLastReceivedAt] = useState(null);
  
  const appState = useRef(AppState.currentState);
  const notificationsRef = useRef([]);
  const runtimeRef = useRef(createDefaultNotificationRuntime());
  const settingsRef = useRef(DEFAULT_SETTINGS);
  const idleTimerRef = useRef(null);
  const scheduleDebounceRef = useRef(null);
  const pendingScheduleEntriesRef = useRef(null);
  const lastAuthProfileKeyRef = useRef(null);
  const resetEpochRef = useRef(0);
  const firstSeenAtRef = useRef(null);
  const uidRef = useRef(user?.uid || null);
  const osPermissionRef = useRef(osPermission);
  const isSignedInRef = useRef(Boolean(user));
  const profileNameRef = useRef(profile?.name || '');
  const vehicleRef = useRef(profile?.vehicle || 'car');

  uidRef.current = user?.uid || null;
  osPermissionRef.current = osPermission;
  isSignedInRef.current = Boolean(user);
  profileNameRef.current = profile?.name || '';
  vehicleRef.current = profile?.vehicle || 'car';

  useEffect(() => () => {
    if (scheduleDebounceRef.current) {
      clearTimeout(scheduleDebounceRef.current);
      scheduleDebounceRef.current = null;
    }
  }, []);

  const persistSettings = useCallback(async (newSettings) => {
    await AsyncStorage.setItem(
      NOTIFICATION_STORAGE_KEYS.settings,
      JSON.stringify(newSettings),
    );
  }, []);

  const persistNotifications = useCallback(async (items) => {
    await AsyncStorage.setItem(
      NOTIFICATION_STORAGE_KEYS.items,
      JSON.stringify(items),
    );
  }, []);

  const persistRuntime = useCallback(async (nextRuntime) => {
    await AsyncStorage.setItem(
      NOTIFICATION_STORAGE_KEYS.runtime,
      JSON.stringify(nextRuntime),
    );
  }, []);

  const commitRuntime = useCallback((nextRuntime) => {
    runtimeRef.current = nextRuntime;
    setRuntime(nextRuntime);
    persistRuntime(nextRuntime).catch(() => {});
  }, [persistRuntime]);

  const mergeScheduleRuntime = useCallback((syncedRuntime) => {
    if (!syncedRuntime) return runtimeRef.current;
    const merged = {
      ...runtimeRef.current,
      lastIncomeMsgIdx: syncedRuntime.lastIncomeMsgIdx,
      lastExpenseMsgIdx: syncedRuntime.lastExpenseMsgIdx,
      lastInsightMsgIdx: syncedRuntime.lastInsightMsgIdx,
      cloudBackupPushSent: Boolean(syncedRuntime.cloudBackupPushSent),
      cloudBackupScheduledFor: syncedRuntime.cloudBackupScheduledFor || null,
      winbackMsgOffset: syncedRuntime.winbackMsgOffset ?? runtimeRef.current?.winbackMsgOffset ?? 0,
      pendingScheduleSync: Boolean(syncedRuntime.pendingScheduleSync),
      lastScheduleSignature: syncedRuntime.lastScheduleSignature ?? null,
    };
    commitRuntime(merged);
    return merged;
  }, [commitRuntime]);

  const scheduleDebouncedPushSync = useCallback((entriesOverride, reason = 'data-change') => {
    pendingScheduleEntriesRef.current = Array.isArray(entriesOverride) ? entriesOverride : null;

    if (scheduleDebounceRef.current) {
      clearTimeout(scheduleDebounceRef.current);
    }

    const gen = resetEpochRef.current;
    scheduleDebounceRef.current = setTimeout(async () => {
      scheduleDebounceRef.current = null;
      if (gen !== resetEpochRef.current) return;
      try {
        const latestEntries = Array.isArray(pendingScheduleEntriesRef.current)
          ? pendingScheduleEntriesRef.current
          : await getEntriesCached();
        pendingScheduleEntriesRef.current = null;
        if (gen !== resetEpochRef.current) return;

        const latestCloudOptions = {
          isSignedIn: isSignedInRef.current,
          profileName: profileNameRef.current,
          vehicle: vehicleRef.current,
          firstSeenAt: firstSeenAtRef.current,
        };

        const syncedRuntime = await syncPushNotificationSchedules(
          latestEntries,
          settingsRef.current,
          runtimeRef.current,
          latestCloudOptions,
          {
            reason,
            onStart: () => {
              if (gen !== resetEpochRef.current) return;
              const marked = { ...runtimeRef.current, pendingScheduleSync: true };
              runtimeRef.current = marked;
              persistRuntime(marked).catch(() => {});
            },
          },
        );
        if (gen !== resetEpochRef.current) return;
        mergeScheduleRuntime(syncedRuntime);
      } catch {}
    }, 350);
  }, [mergeScheduleRuntime, persistRuntime]);

  const refreshNotifications = useCallback(async (entriesOverride, options = {}) => {
    const reason = options.reason || 'manual';
    const now = options.now || new Date();
    const gen = resetEpochRef.current;

    const entries = Array.isArray(entriesOverride)
      ? entriesOverride
      : await getEntriesCached();
    if (gen !== resetEpochRef.current) return;

    // Ensure firstSeenAt exists for the 14-day Cloud Backup reminder clock
    if (!firstSeenAtRef.current) {
      const storedFirstSeen = await AsyncStorage.getItem(NOTIFICATION_STORAGE_KEYS.firstSeenAt).catch(() => null);
      if (storedFirstSeen) {
        firstSeenAtRef.current = storedFirstSeen;
      } else {
        firstSeenAtRef.current = now.toISOString();
        AsyncStorage.setItem(NOTIFICATION_STORAGE_KEYS.firstSeenAt, firstSeenAtRef.current).catch(() => {});
      }
    }

    const cloudOptions = {
      isSignedIn: isSignedInRef.current,
      profileName: profileNameRef.current,
      vehicle: vehicleRef.current,
      firstSeenAt: firstSeenAtRef.current,
    };

    if (reason === 'data-change') {
      // Do NOT set pendingScheduleSync=true here so unchanged schedule signatures skip native churn (R14)
      const nextRuntime = markRuntimeForDataChange(runtimeRef.current, now);
      commitRuntime(nextRuntime);
      scheduleDebouncedPushSync(entries, reason);
      return;
    }

    const includeInsights = shouldEvaluateInsights({
      runtime: runtimeRef.current,
      now,
      reason,
    });
    
    const baseRuntime = includeInsights ? finalizeNotificationRuntime(runtimeRef.current, now, true) : { ...runtimeRef.current };
    if (includeInsights) {
      commitRuntime(baseRuntime);
    }

    // Sync external push schedules for upcoming days (signature-gated & serialized)
    const syncedRuntime = await syncPushNotificationSchedules(entries, settingsRef.current, baseRuntime, cloudOptions, {
      reason,
      onStart: () => {
        if (gen !== resetEpochRef.current) return;
        const marked = { ...runtimeRef.current, pendingScheduleSync: true };
        runtimeRef.current = marked;
        persistRuntime(marked).catch(() => {});
      },
    });
    if (gen !== resetEpochRef.current) return;

    const mergedRuntime = mergeScheduleRuntime(syncedRuntime);

    setNotifications((current) => {
      const nextNotifications = generateNotifications({
        entries,
        existingNotifications: current,
        runtime: mergedRuntime,
        now,
        settings: settingsRef.current,
        includeInsights,
        includeReminders: true,
        ...cloudOptions,
      });
      notificationsRef.current = nextNotifications;
      persistNotifications(nextNotifications).catch(() => {});
      return nextNotifications;
    });
  }, [commitRuntime, mergeScheduleRuntime, persistNotifications, persistRuntime, scheduleDebouncedPushSync]);

  const updateSettings = useCallback(async (updates) => {
    setSettings((current) => {
      const merged = { ...current, ...updates };
      const next = {
        pushNotificationsEnabled: Boolean(merged.pushNotificationsEnabled),
        inAppNotificationsEnabled: Boolean(merged.inAppNotificationsEnabled),
        incomeReminders: Boolean(merged.incomeReminders),
        expenseReminders: Boolean(merged.expenseReminders),
        monthlyInsights: Boolean(merged.monthlyInsights),
        exportConfirmations: Boolean(merged.exportConfirmations),
      };
      settingsRef.current = next;
      persistSettings(next).catch(() => {});
      if (uidRef.current) {
        syncSettingsUpsert(uidRef.current, { notificationSettings: next }).catch(() => {});
      }
      // Refresh to apply any new push schedule changes immediately
      refreshNotifications(undefined, { reason: 'settings-change' }).catch(() => {});
      return next;
    });
  }, [persistSettings, refreshNotifications]);

  const markAsRead = useCallback(async (id) => {
    if (!id) return;
    setNotifications((current) => {
      let changed = false;
      const next = current.map((notification) => {
        if (notification.id !== id || notification.read) return notification;
        changed = true;
        return {
          ...notification,
          read: true,
          readAt: new Date().toISOString(),
        };
      });
      if (changed) {
        notificationsRef.current = next;
        persistNotifications(next).catch(() => {});
      }
      return changed ? next : current;
    });
  }, [persistNotifications]);

  const completeNotification = useCallback(async (id) => {
    if (!id) return;
    const timestamp = new Date().toISOString();
    setNotifications((current) => {
      let changed = false;
      const next = current.map((notification) => {
        if (notification.id !== id || notification.status === 'completed') return notification;
        changed = true;
        return {
          ...notification,
          read: true,
          readAt: notification.readAt || timestamp,
          status: 'completed',
          completedAt: timestamp,
        };
      });
      if (changed) {
        notificationsRef.current = next;
        persistNotifications(next).catch(() => {});
      }
      return changed ? next : current;
    });
  }, [persistNotifications]);

  const markNotificationViewed = useCallback(async (id) => {
    if (!id) return;
    const timestamp = new Date().toISOString();
    setNotifications((current) => {
      let changed = false;
      const next = current.map((notification) => {
        if (notification.id !== id || notification.status === 'viewed') return notification;
        changed = true;
        return {
          ...notification,
          read: true,
          readAt: notification.readAt || timestamp,
          status: 'viewed',
          viewedAt: timestamp,
        };
      });
      if (changed) {
        notificationsRef.current = next;
        persistNotifications(next).catch(() => {});
      }
      return changed ? next : current;
    });
  }, [persistNotifications]);

  const markAllAsRead = useCallback(async () => {
    setNotifications((current) => {
      const hasUnread = current.some((notification) => (
        notification.type !== 'reminder' && !notification.read
      ));
      if (!hasUnread) return current;
      const timestamp = new Date().toISOString();
      const next = current.map((notification) => {
        if (notification.type === 'reminder' || notification.read) return notification;
        return {
          ...notification,
          read: true,
          readAt: timestamp,
          status: notification.type === 'insight' ? 'viewed' : notification.status,
          viewedAt: notification.type === 'insight' ? timestamp : notification.viewedAt,
        };
      });
      notificationsRef.current = next;
      persistNotifications(next).catch(() => {});
      return next;
    });
  }, [persistNotifications]);

  const clearAllNotifications = useCallback(async () => {
    setNotifications([]);
    notificationsRef.current = [];
    persistNotifications([]).catch(() => {});
    
    const now = new Date().toISOString();
    const nextRuntime = {
      ...runtimeRef.current,
      lastEvaluatedAt: now,
      lastDataChangeAt: now,
    };
    setRuntime(nextRuntime);
    runtimeRef.current = nextRuntime;
    persistRuntime(nextRuntime).catch(() => {});
  }, [persistNotifications, persistRuntime]);

  const addSystemNotification = useCallback(async (notificationInput) => {
    const systemNotification = buildSystemNotification(notificationInput);
    setNotifications((current) => {
      if (current.some((notification) => notification.id === systemNotification.id)) return current;
      const next = [systemNotification, ...current].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      notificationsRef.current = next;
      persistNotifications(next).catch(() => {});
      setLastReceivedAt(systemNotification.createdAt);
      return next;
    });
  }, [persistNotifications]);

  const resetNotificationState = useCallback(async () => {
    resetEpochRef.current += 1;
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (scheduleDebounceRef.current) {
      clearTimeout(scheduleDebounceRef.current);
      scheduleDebounceRef.current = null;
    }
    pendingScheduleEntriesRef.current = null;
    lastAuthProfileKeyRef.current = null;

    // Cancel any queued/in-flight schedule passes and clear all OS scheduled reminders (R08)
    await cancelAllScheduledAndResetQueue();

    const nextRuntime = createDefaultNotificationRuntime();
    setSettings(DEFAULT_SETTINGS);
    settingsRef.current = DEFAULT_SETTINGS;
    setNotifications([]);
    notificationsRef.current = [];
    setRuntime(nextRuntime);
    runtimeRef.current = nextRuntime;
    firstSeenAtRef.current = null;
    await AsyncStorage.multiRemove([
      NOTIFICATION_STORAGE_KEYS.items,
      NOTIFICATION_STORAGE_KEYS.settings,
      NOTIFICATION_STORAGE_KEYS.runtime,
      NOTIFICATION_STORAGE_KEYS.requested,
      NOTIFICATION_STORAGE_KEYS.firstSeenAt,
    ]);
  }, []);

  const checkOSPermission = useCallback(async (currentSettings) => {
    const isExternalCall = !currentSettings;
    const baseSettings = currentSettings || settingsRef.current;
    let finalSettings = { ...baseSettings };
    try {
      const [permissionResponse, hasRequestedStored] = await Promise.all([
        Notifications.getPermissionsAsync().catch(() => null),
        AsyncStorage.getItem(NOTIFICATION_STORAGE_KEYS.requested).catch(() => null),
      ]);

      const { status, canAskAgain } = permissionResponse || {};
      const hasRequested = hasRequestedStored === 'true';

      let permissionState = 'undetermined';
      if (status === 'granted') {
        permissionState = 'granted';
      } else if (!hasRequested) {
        // On Android 13+ (API 33+), shouldShowRequestPermissionRationale returns false
        // before the first prompt, causing expo-notifications to report canAskAgain=false
        // on fresh installs. If we have never prompted yet, keep it undetermined so the
        // first-run OS permission dialog can appear.
        permissionState = 'undetermined';
      } else {
        permissionState = 'denied';
      }

      setOsPermission(permissionState);

      // Only force pushNotificationsEnabled OFF when OS permission is denied.
      // When OS permission is granted, preserve the user's explicit in-app opt-out toggle (R11).
      if (permissionState === 'denied' && finalSettings.pushNotificationsEnabled) {
        finalSettings.pushNotificationsEnabled = false;
        persistSettings(finalSettings).catch(() => {});
        if (isExternalCall) {
          settingsRef.current = finalSettings;
          setSettings(finalSettings);
        }
      }
    } catch (error) {
      setOsPermission('unknown');
    }
    return finalSettings;
  }, [persistSettings]);

  const requestOSPermission = useCallback(async () => {
    try {
      await AsyncStorage.setItem(NOTIFICATION_STORAGE_KEYS.requested, 'true').catch(() => {});
      const { status } = await Notifications.requestPermissionsAsync();
      const permissionState = status === 'granted' ? 'granted' : 'denied';
      setOsPermission(permissionState);
      
      const shouldBeEnabled = permissionState === 'granted';
      const nextSettings = { ...settingsRef.current, pushNotificationsEnabled: shouldBeEnabled };
      settingsRef.current = nextSettings;
      setSettings(nextSettings);
      persistSettings(nextSettings).catch(() => {});
      return permissionState;
    } catch (error) {
      setOsPermission('denied');
      return 'denied';
    }
  }, [persistSettings]);

  useEffect(() => {
    let mounted = true;

    const hydrate = async () => {
      const hydrateGen = resetEpochRef.current;
      try {
        const [storedSettings, storedNotifications, storedRuntime, nextEntries, storedFirstSeen] = await Promise.all([
          AsyncStorage.getItem(NOTIFICATION_STORAGE_KEYS.settings),
          AsyncStorage.getItem(NOTIFICATION_STORAGE_KEYS.items),
          AsyncStorage.getItem(NOTIFICATION_STORAGE_KEYS.runtime),
          getEntriesCached(),
          AsyncStorage.getItem(NOTIFICATION_STORAGE_KEYS.firstSeenAt),
        ]);
        if (!mounted || hydrateGen !== resetEpochRef.current) return;

        let firstSeenAt = storedFirstSeen;
        if (!firstSeenAt) {
          firstSeenAt = new Date().toISOString();
          AsyncStorage.setItem(NOTIFICATION_STORAGE_KEYS.firstSeenAt, firstSeenAt).catch(() => {});
        }
        firstSeenAtRef.current = firstSeenAt;

        const cloudOptions = {
          isSignedIn: isSignedInRef.current,
          profileName: profileNameRef.current,
          vehicle: vehicleRef.current,
          firstSeenAt,
        };

        let nextSettings = parseStoredSettings(storedSettings);
        // Force sync with OS on boot
        nextSettings = await checkOSPermission(nextSettings);

        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('default', {
            name: 'RideXpense Notifications',
            description: 'Reminders and alerts',
            importance: Notifications.AndroidImportance.HIGH,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#c0c1ff',
          }).catch(() => {});
        }

        const nextNotifications = parseStoredArray(storedNotifications);
        const nextRuntime = parseNotificationRuntime(storedRuntime);
        const includeInsights = shouldEvaluateInsights({
          runtime: nextRuntime,
          now: new Date(),
          reason: 'hydrate',
        });
        const generated = generateNotifications({
          entries: nextEntries,
          existingNotifications: nextNotifications,
          runtime: nextRuntime,
          settings: nextSettings,
          includeInsights,
          includeReminders: true,
          ...cloudOptions,
        });
        let finalizedRuntime = includeInsights
          ? finalizeNotificationRuntime(nextRuntime, new Date(), true)
          : { ...nextRuntime };

        lastAuthProfileKeyRef.current = `${cloudOptions.isSignedIn ? '1' : '0'}|${cloudOptions.profileName || ''}|${cloudOptions.vehicle || 'car'}`;

        if (!mounted || hydrateGen !== resetEpochRef.current) return;

        settingsRef.current = nextSettings;
        notificationsRef.current = generated;
        runtimeRef.current = finalizedRuntime;
        
        setSettings(nextSettings);
        setNotifications(generated);
        setRuntime(finalizedRuntime);
        setHydrated(true);
        if (generated.length > 0) {
          setLastReceivedAt(generated[0].createdAt);
        }
        persistNotifications(generated).catch(() => {});
        persistRuntime(finalizedRuntime).catch(() => {});

        // Run push schedule reconciliation off the hydration critical path (signature-gated & serialized)
        syncPushNotificationSchedules(nextEntries, nextSettings, finalizedRuntime, cloudOptions, {
          reason: 'hydrate',
          onStart: () => {
            if (!mounted || hydrateGen !== resetEpochRef.current) return;
            const marked = { ...runtimeRef.current, pendingScheduleSync: true };
            runtimeRef.current = marked;
            persistRuntime(marked).catch(() => {});
          },
        })
          .then((syncedRuntime) => {
            if (!mounted || hydrateGen !== resetEpochRef.current) return;
            mergeScheduleRuntime(syncedRuntime);
          })
          .catch(() => {});
      } catch {
        if (!mounted) return;
        const fallbackRuntime = createDefaultNotificationRuntime();
        let fallbackSettings = DEFAULT_SETTINGS;
        fallbackSettings = await checkOSPermission(fallbackSettings);
        
        settingsRef.current = fallbackSettings;
        notificationsRef.current = [];
        runtimeRef.current = fallbackRuntime;
        
        setSettings(fallbackSettings);
        setNotifications([]);
        setRuntime(fallbackRuntime);
        setHydrated(true);
      }
    };

    hydrate();

    return () => {
      mounted = false;
    };
  }, [persistNotifications, persistRuntime]);

  useEffect(() => {
    if (!hydrated) return undefined;

    const subscription = AppState.addEventListener('change', async (nextState) => {
      const wasBackground = appState.current === 'background' || appState.current === 'inactive';
      appState.current = nextState;
      setAppIsActive(nextState === 'active');
      
      if (wasBackground && nextState === 'active') {
        // App resumed, re-verify OS permissions
        const syncedSettings = await checkOSPermission(settingsRef.current);
        if (syncedSettings.pushNotificationsEnabled !== settingsRef.current.pushNotificationsEnabled) {
          settingsRef.current = syncedSettings;
          setSettings(syncedSettings);
        }
        refreshNotifications(undefined, { reason: 'app-foreground' }).catch(() => {});
      }
    });

    return () => subscription.remove();
  }, [hydrated, refreshNotifications]);

  // Re-sync 14-day Cloud Backup reminder & monthly win-back copy whenever auth state, name, or vehicle changes
  useEffect(() => {
    if (!hydrated) return;
    const nextKey = `${Boolean(user) ? '1' : '0'}|${profile?.name || ''}|${profile?.vehicle || 'car'}`;
    if (lastAuthProfileKeyRef.current === nextKey) return;
    lastAuthProfileKeyRef.current = nextKey;
    refreshNotifications(undefined, { reason: 'auth-profile-change' }).catch(() => {});
  }, [hydrated, user?.uid, profile?.name, profile?.vehicle, refreshNotifications]);

  // Apply notification settings restored from Cloud Firestore
  useEffect(() => {
    const syncSub = DeviceEventEmitter.addListener('CLOUD_DATA_SYNCED', ({ notificationSettings }) => {
      if (!notificationSettings || typeof notificationSettings !== 'object') return;
      setSettings((current) => {
        const merged = { ...current, ...notificationSettings };
        const pushAllowed =
          osPermissionRef.current === 'denied' ? false : Boolean(merged.pushNotificationsEnabled);
        const next = {
          pushNotificationsEnabled: pushAllowed,
          inAppNotificationsEnabled: Boolean(merged.inAppNotificationsEnabled),
          incomeReminders: Boolean(merged.incomeReminders),
          expenseReminders: Boolean(merged.expenseReminders),
          monthlyInsights: Boolean(merged.monthlyInsights),
          exportConfirmations: Boolean(merged.exportConfirmations),
        };
        settingsRef.current = next;
        persistSettings(next).catch(() => {});
        refreshNotifications(undefined, { reason: 'cloud-settings-sync' }).catch(() => {});
        return next;
      });
    });
    return () => syncSub.remove();
  }, [persistSettings, refreshNotifications]);

  useEffect(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }

    if (!hydrated || !appIsActive || !runtime.pendingInsightEvaluation || !runtime.lastDataChangeAt) {
      return undefined;
    }

    const lastChange = new Date(runtime.lastDataChangeAt);
    const elapsed = Date.now() - lastChange.getTime();
    const waitMs = Math.max(0, NOTIFICATION_TIMING.insightDelayMs - elapsed);

    idleTimerRef.current = setTimeout(() => {
      refreshNotifications(undefined, { reason: 'idle-threshold' }).catch(() => {});
    }, waitMs);

    return () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [appIsActive, hydrated, refreshNotifications, runtime.lastDataChangeAt, runtime.pendingInsightEvaluation]);

  const unreadCount = useMemo(
    () => notifications.reduce((count, notification) => {
      if (!isNotificationActive(notification)) return count;
      if (notification.metadata?.deliveryEligible === false) return count;
      return count + 1;
    }, 0),
    [notifications],
  );

  const value = useMemo(() => ({
    settings,
    osPermission,
    notifications,
    unreadCount,
    hydrated,
    updateSettings,
    markAsRead,
    markAllAsRead,
    completeNotification,
    markNotificationViewed,
    refreshNotifications,
    addSystemNotification,
    resetNotificationState,
    clearAllNotifications,
    checkOSPermission,
    requestOSPermission,
    lastReceivedAt,
  }), [
    settings,
    osPermission,
    notifications,
    unreadCount,
    hydrated,
    updateSettings,
    markAsRead,
    markAllAsRead,
    completeNotification,
    markNotificationViewed,
    refreshNotifications,
    addSystemNotification,
    resetNotificationState,
    clearAllNotifications,
    checkOSPermission,
    requestOSPermission,
    lastReceivedAt,
  ]);

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}
