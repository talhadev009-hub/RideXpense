import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  buildSystemNotification,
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

export const NotificationContext = createContext({
  notificationsEnabled: true,
  notifications: [],
  unreadCount: 0,
  hydrated: false,
  toggleNotifications: () => {},
  markAsRead: () => {},
  markAllAsRead: () => {},
  completeNotification: () => {},
  markNotificationViewed: () => {},
  dismissNotification: () => {},
  refreshNotifications: async () => {},
  addSystemNotification: async () => {},
  resetNotificationState: async () => {},
  clearAllNotifications: async () => {},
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
  if (!value) return { notificationsEnabled: true };
  try {
    const parsed = JSON.parse(value);
    return {
      notificationsEnabled: typeof parsed?.notificationsEnabled === 'boolean' ? parsed.notificationsEnabled : true,
    };
  } catch {
    return { notificationsEnabled: true };
  }
}

export function NotificationProvider({ children }) {
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [runtime, setRuntime] = useState(createDefaultNotificationRuntime());
  const [hydrated, setHydrated] = useState(false);
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === 'active');
  const [lastReceivedAt, setLastReceivedAt] = useState(null);
  const appState = useRef(AppState.currentState);
  const notificationsRef = useRef([]);
  const runtimeRef = useRef(createDefaultNotificationRuntime());
  const enabledRef = useRef(true);
  const idleTimerRef = useRef(null);

  const persistSettings = useCallback(async (enabled) => {
    await AsyncStorage.setItem(
      NOTIFICATION_STORAGE_KEYS.settings,
      JSON.stringify({ notificationsEnabled: enabled }),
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

  const commitNotifications = useCallback((nextNotifications) => {
    notificationsRef.current = nextNotifications;
    setNotifications(nextNotifications);
    persistNotifications(nextNotifications).catch(() => {});
  }, [persistNotifications]);

  const commitRuntime = useCallback((nextRuntime) => {
    runtimeRef.current = nextRuntime;
    setRuntime(nextRuntime);
    persistRuntime(nextRuntime).catch(() => {});
  }, [persistRuntime]);

  const refreshNotifications = useCallback(async (entriesOverride, options = {}) => {
    const reason = options.reason || 'manual';
    const now = options.now || new Date();

    if (reason === 'data-change') {
      const nextRuntime = markRuntimeForDataChange(runtimeRef.current, now);
      commitRuntime(nextRuntime);
      return;
    }

    const entries = Array.isArray(entriesOverride)
      ? entriesOverride
      : parseStoredArray(await AsyncStorage.getItem('rt_entries'));
    const includeInsights = shouldEvaluateInsights({
      runtime: runtimeRef.current,
      now,
      reason,
    });
    const nextNotifications = generateNotifications({
      entries,
      existingNotifications: notificationsRef.current,
      runtime: runtimeRef.current,
      now,
      notificationsEnabled: enabledRef.current,
      includeInsights,
      includeReminders: true,
    });

    let nextRuntime = includeInsights ? finalizeNotificationRuntime(runtimeRef.current, now, true) : { ...runtimeRef.current };
    
    // Sync external push schedules for upcoming days
    nextRuntime = await syncPushNotificationSchedules(entries, { notificationsEnabled: enabledRef.current }, nextRuntime);

    commitNotifications(nextNotifications);
    commitRuntime(nextRuntime);
  }, [commitNotifications, commitRuntime]);

  const toggleNotifications = useCallback((nextValue) => {
    setNotificationsEnabled((current) => {
      const resolved = typeof nextValue === 'boolean' ? nextValue : !current;
      enabledRef.current = resolved;
      persistSettings(resolved).catch(() => {});
      return resolved;
    });
  }, [persistSettings]);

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

  const dismissNotification = useCallback((id) => {
    if (!id) return;
    setNotifications((current) => {
      const next = current.filter((n) => n.id !== id);
      if (next.length === current.length) return current;
      notificationsRef.current = next;
      persistNotifications(next).catch(() => {});
      return next;
    });
  }, [persistNotifications]);

  const clearAllNotifications = useCallback(async () => {
    setNotifications([]);
    notificationsRef.current = [];
    await persistNotifications([]);
  }, [persistNotifications]);

  const resetNotificationState = useCallback(async () => {
    const nextRuntime = createDefaultNotificationRuntime();
    setNotificationsEnabled(true);
    enabledRef.current = true;
    setNotifications([]);
    notificationsRef.current = [];
    setRuntime(nextRuntime);
    runtimeRef.current = nextRuntime;
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    await AsyncStorage.multiRemove([
      NOTIFICATION_STORAGE_KEYS.items,
      NOTIFICATION_STORAGE_KEYS.settings,
      NOTIFICATION_STORAGE_KEYS.runtime,
    ]);
  }, []);

  useEffect(() => {
    let mounted = true;

    const hydrate = async () => {
      try {
        const [storedSettings, storedNotifications, storedRuntime, storedEntries] = await Promise.all([
          AsyncStorage.getItem(NOTIFICATION_STORAGE_KEYS.settings),
          AsyncStorage.getItem(NOTIFICATION_STORAGE_KEYS.items),
          AsyncStorage.getItem(NOTIFICATION_STORAGE_KEYS.runtime),
          AsyncStorage.getItem('rt_entries'),
        ]);
        if (!mounted) return;

        const nextSettings = parseStoredSettings(storedSettings);
        const nextNotifications = parseStoredArray(storedNotifications);
        const nextRuntime = parseNotificationRuntime(storedRuntime);
        const nextEntries = parseStoredArray(storedEntries);
        const includeInsights = shouldEvaluateInsights({
          runtime: nextRuntime,
          now: new Date(),
          reason: 'hydrate',
        });
        const generated = generateNotifications({
          entries: nextEntries,
          existingNotifications: nextNotifications,
          runtime: nextRuntime,
          notificationsEnabled: nextSettings.notificationsEnabled,
          includeInsights,
          includeReminders: true,
        });
        let finalizedRuntime = includeInsights
          ? finalizeNotificationRuntime(nextRuntime, new Date(), true)
          : { ...nextRuntime };
          
        finalizedRuntime = await syncPushNotificationSchedules(nextEntries, nextSettings, finalizedRuntime);

        enabledRef.current = nextSettings.notificationsEnabled;
        notificationsRef.current = generated;
        runtimeRef.current = finalizedRuntime;
        setNotificationsEnabled(nextSettings.notificationsEnabled);
        setNotifications(generated);
        setRuntime(finalizedRuntime);
        setHydrated(true);
        if (generated.length > 0) {
          setLastReceivedAt(generated[0].createdAt);
        }
        persistNotifications(generated).catch(() => {});
        persistRuntime(finalizedRuntime).catch(() => {});
      } catch {
        if (!mounted) return;
        const fallbackRuntime = createDefaultNotificationRuntime();
        enabledRef.current = true;
        notificationsRef.current = [];
        runtimeRef.current = fallbackRuntime;
        setNotificationsEnabled(true);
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

    const subscription = AppState.addEventListener('change', (nextState) => {
      const wasBackground = appState.current === 'background' || appState.current === 'inactive';
      appState.current = nextState;
      setAppIsActive(nextState === 'active');
      if (wasBackground && nextState === 'active') {
        refreshNotifications(undefined, { reason: 'app-foreground' }).catch(() => {});
      }
    });

    return () => subscription.remove();
  }, [hydrated, refreshNotifications]);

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
    notificationsEnabled,
    notifications,
    unreadCount,
    hydrated,
    toggleNotifications,
    markAsRead,
    markAllAsRead,
    completeNotification,
    markNotificationViewed,
    dismissNotification,
    refreshNotifications,
    addSystemNotification,
    resetNotificationState,
    clearAllNotifications,
    lastReceivedAt,
  }), [
    notificationsEnabled,
    notifications,
    unreadCount,
    hydrated,
    toggleNotifications,
    markAsRead,
    markAllAsRead,
    completeNotification,
    markNotificationViewed,
    dismissNotification,
    refreshNotifications,
    addSystemNotification,
    resetNotificationState,
    clearAllNotifications,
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
