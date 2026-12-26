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

export function getAmountBucket(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 'unknown';
  if (n < 500) return 'under_500';
  if (n < 1000) return '500_1k';
  if (n < 3000) return '1k_3k';
  if (n < 5000) return '3k_5k';
  if (n < 10000) return '5k_10k';
  return '10k_plus';
}

export async function syncAnalyticsProfileProperties(profile) {
  if (!profile) return;
  try {
    const instance = getAnalyticsInstance();
    if (!instance) return;

    const gender = ['male', 'female', 'prefer_not_to_say'].includes(profile.gender)
      ? profile.gender
      : 'unset';
    const vehicle = profile.vehicle === 'bike' ? 'bike' : 'car';
    const rawPlatforms = Array.isArray(profile.platforms)
      ? profile.platforms.map((p) => String(p || '').trim()).filter(Boolean)
      : [];
    const sortedPlatforms = [...new Set(rawPlatforms)].sort();
    // GA4 user property values have a 36-character maximum
    const platformsStr = sortedPlatforms.length > 0
      ? sortedPlatforms.join(',').slice(0, 36)
      : 'none';
    const platformCount = sortedPlatforms.length >= 3 ? '3+' : String(sortedPlatforms.length);

    const props = {
      driver_gender: gender,
      driver_vehicle: vehicle,
      driver_platforms: platformsStr,
      platform_count: platformCount,
    };

    for (const [key, val] of Object.entries(props)) {
      if (analyticsModule?.setUserProperty) {
        await analyticsModule.setUserProperty(instance, key, val);
      } else if (typeof instance.setUserProperty === 'function') {
        await instance.setUserProperty(key, val);
      }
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
