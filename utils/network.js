import { AppState } from 'react-native';

let currentOnline = true;
let initialized = false;
let pollTimer = null;
let inflightProbe = null;
const listeners = new Set();

function notifyListeners(nextState) {
  if (nextState === currentOnline) return;
  currentOnline = nextState;
  listeners.forEach((cb) => {
    try {
      cb(currentOnline);
    } catch {}
  });
}

/**
 * Performs an immediate lightweight HTTP HEAD reachability check (204 No Content).
 * Updates shared online state and notifies all listeners on transitions.
 */
export async function checkInternetConnection(timeoutMs = 3000) {
  if (inflightProbe) return inflightProbe;

  inflightProbe = (async () => {
    let timer = null;
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      if (controller) {
        timer = setTimeout(() => controller.abort(), timeoutMs);
      }
      const resp = await fetch('https://www.google.com/generate_204', {
        method: 'HEAD',
        cache: 'no-store',
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (timer) clearTimeout(timer);
      // Require exact HTTP 204 so WiFi captive portals returning 200 HTML are not mistaken for internet (#13)
      const reachable = Boolean(resp && resp.status === 204);
      notifyListeners(reachable);
      return reachable;
    } catch {
      if (timer) clearTimeout(timer);
      notifyListeners(false);
      return false;
    } finally {
      inflightProbe = null;
    }
  })();

  return inflightProbe;
}

export function getLastKnownOnline() {
  return currentOnline;
}

function scheduleNextPoll() {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (listeners.size === 0 || AppState.currentState !== 'active') return;
  // Poll faster when offline (5s) so auto-backup triggers promptly when internet returns;
  // poll lightly (10s) when online to detect WiFi turning off without draining battery.
  const delayMs = currentOnline ? 10000 : 5000;
  pollTimer = setTimeout(async () => {
    pollTimer = null;
    if (listeners.size === 0 || AppState.currentState !== 'active') return;
    await checkInternetConnection();
    scheduleNextPoll();
  }, delayMs);
}

function ensureInitialized() {
  if (initialized) return;
  initialized = true;
  AppState.addEventListener('change', (nextState) => {
    if (nextState === 'active') {
      checkInternetConnection().finally(scheduleNextPoll);
    } else if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  });
}

export function subscribeNetworkStatus(listener) {
  if (typeof listener !== 'function') return () => {};
  ensureInitialized();
  listeners.add(listener);
  checkInternetConnection().finally(scheduleNextPoll);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  };
}
