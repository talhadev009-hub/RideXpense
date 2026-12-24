// Safe GA4 (Firebase Analytics) wrapper.
// Never throws if native module is unavailable (e.g. Expo Go).
import Constants from 'expo-constants';

const IS_EXPO_GO = Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient';
let analyticsModule = null;

function getAnalyticsInstance() {
  if (IS_EXPO_GO) return null;
  try {
    if (!analyticsModule) {
      analyticsModule = require('@react-native-firebase/analytics');
    }
    if (analyticsModule?.getAnalytics) {
      return analyticsModule.getAnalytics();
    }
    if (typeof analyticsModule?.default === 'function') {
      return analyticsModule.default();
    }
    return null;
  } catch {
    return null;
  }
}

export async function trackScreen(screenName) {
  if (!screenName) return;
  try {
    const instance = getAnalyticsInstance();
    if (!instance) return;
    if (analyticsModule?.logScreenView) {
      await analyticsModule.logScreenView(instance, {
        screen_name: screenName,
        screen_class: screenName,
      });
    } else if (typeof instance.logScreenView === 'function') {
      await instance.logScreenView({
        screen_name: screenName,
        screen_class: screenName,
      });
    }
  } catch {
    // Non-fatal analytics error
  }
}

export async function trackEvent(name, params = {}) {
  if (!name) return;
  try {
    const instance = getAnalyticsInstance();
    if (!instance) return;
    if (analyticsModule?.logEvent) {
      await analyticsModule.logEvent(instance, name, params);
    } else if (typeof instance.logEvent === 'function') {
      await instance.logEvent(name, params);
    }
  } catch {
    // Non-fatal analytics error
  }
}

export async function setAnalyticsUser(uid, properties = {}) {
  try {
    const instance = getAnalyticsInstance();
    if (!instance) return;
    if (analyticsModule?.setUserId) {
      await analyticsModule.setUserId(instance, uid || null);
    } else if (typeof instance.setUserId === 'function') {
      await instance.setUserId(uid || null);
    }
    for (const [key, val] of Object.entries(properties)) {
      if (val === undefined) continue;
      const strVal = val === null ? null : String(val);
      if (analyticsModule?.setUserProperty) {
        await analyticsModule.setUserProperty(instance, key, strVal);
      } else if (typeof instance.setUserProperty === 'function') {
        await instance.setUserProperty(key, strVal);
      }
    }
  } catch {
    // Non-fatal analytics error
  }
}
