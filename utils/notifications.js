export const NOTIFICATION_TYPE = {
  insight: 'insight',
  reminder: 'reminder',
  system: 'system',
};

export const NOTIFICATION_STORAGE_KEYS = {
  items: 'rt_notifications',
  settings: 'rt_notification_settings',
  runtime: 'rt_notification_runtime',
  requested: 'rt_notification_requested',
  firstSeenAt: 'rt_first_seen_at',
};

export const CLOUD_BACKUP_REMINDER_DELAY_MS = 14 * 24 * 60 * 60 * 1000;
export const CLOUD_BACKUP_REMINDER_ID = 'reminder-cloud-backup-14d';
const DAY_MS = 24 * 60 * 60 * 1000;
const ACTIVE_PUSH_WINDOW_DAYS = 5;
const INACTIVITY_CUTOFF_DAYS = 7;
const MONTHLY_WINBACK_INTERVAL_DAYS = 30;
const MONTHLY_WINBACK_MONTHS_AHEAD = 6;

function extractFirstName(profileName) {
  const cleaned = typeof profileName === 'string' ? profileName.trim() : '';
  return cleaned && cleaned.toLowerCase() !== 'driver'
    ? cleaned.split(/\s+/)[0]
    : '';
}

export function buildCloudBackupReminderCopy(profileName) {
  const firstName = extractFirstName(profileName);
  return {
    title: firstName
      ? `Hey ${firstName}, keep your rides safe! ☁️`
      : 'Keep your rides safe! ☁️',
    message: firstName
      ? `Assalamu Alaikum ${firstName}! Your ride records are currently saved on this phone only — if you switch or reset your phone, your data can be lost. Sign in anytime for free Cloud Backup.`
      : 'Assalamu Alaikum! Your ride records are currently saved on this phone only — if you switch or reset your phone, your data can be lost. Sign in anytime for free Cloud Backup.',
  };
}

export function buildMonthlyWinbackMessages(profileName, vehicle = 'car') {
  const firstName = extractFirstName(profileName);
  const driverWord = vehicle === 'bike' ? 'riders' : 'drivers';
  return [
    {
      title: `${firstName ? `${firstName}, how` : 'How'} much profit did fuel eat this month? ⛽`,
      body: "Busy shifts don't always mean high take-home pay. Log one shift in 10 seconds to see what you actually kept after fuel.",
    },
    {
      title: 'Are your rides actually profitable this week? 💸',
      body: 'Drivers often lose 35%+ of fares to hidden fuel & maintenance costs. Tap to check your real net earnings in RideXpense.',
    },
    {
      title: `New month, bigger savings target${firstName ? `, ${firstName}` : ''}! 🚀`,
      body: `Top ${driverWord} track every fuel refill to keep more cash per trip. Open RideXpense to see your real profit margin.`,
    },
    {
      title: '10 seconds today = zero guesswork at month-end 📊',
      body: "Know instantly which days and shifts pay you the most. Tap to log today's rides & fuel.",
    },
    {
      title: `${firstName ? `Hey ${firstName}, your` : 'Your'} profit dashboard is waiting 🚗`,
      body: 'Fuel prices move fast — check your exact net savings and export a clean monthly report in one tap.',
    },
    {
      title: "Quick check-in: What's your real take-home pay? ⚡",
      body: "Don't let small daily expenses quietly drain your ride earnings. Tap to track your next shift in RideXpense.",
    },
  ];
}

export function evaluateUserActivity(entries = [], firstSeenAt = null, now = new Date()) {
  const safeEntries = Array.isArray(entries) ? entries : [];
  const realEntries = safeEntries.filter(
    (e) => e && !String(e.id || '').startsWith('dev_seed_') && typeof e.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(e.date)
  );

  let latestEntryMs = null;
  for (const e of realEntries) {
    const ms = new Date(`${e.date.slice(0, 10)}T23:59:59`).getTime();
    if (Number.isFinite(ms) && (latestEntryMs === null || ms > latestEntryMs)) {
      latestEntryMs = ms;
    }
  }

  const nowMs = now.getTime();
  const firstSeenMs = firstSeenAt ? new Date(firstSeenAt).getTime() : nowMs;
  const daysSinceFirstSeen = Number.isFinite(firstSeenMs) ? Math.max(0, (nowMs - firstSeenMs) / DAY_MS) : 0;
  const daysSinceLastEntry = latestEntryMs !== null ? Math.max(0, (nowMs - latestEntryMs) / DAY_MS) : Infinity;

  // User is considered active if they logged an entry within the last 7 days, or are in their first 3 days post-install
  const isActivelyUsingApp =
    daysSinceLastEntry <= INACTIVITY_CUTOFF_DAYS ||
    (realEntries.length === 0 && daysSinceFirstSeen <= 3);

  // Cloud Sign-In reminders are strictly reserved for active users with real logged data
  const isActiveForCloudSignIn =
    realEntries.length >= 2 && daysSinceLastEntry <= INACTIVITY_CUTOFF_DAYS;

  return {
    realEntryCount: realEntries.length,
    daysSinceFirstSeen,
    daysSinceLastEntry,
    isActivelyUsingApp,
    isActiveForCloudSignIn,
  };
}

import * as Notifications from 'expo-notifications';

export const NOTIFICATION_TIMING = {
  insightDelayMs: 60 * 60 * 1000,
};

export const INCOME_MESSAGES = [
  { title: 'Log Income', message: 'Good days deserve good records. Add today\'s earnings before they slip away.' },
  { title: 'Log Income', message: 'Another trip completed? Log your income while it\'s still fresh.' },
  { title: 'Log Income', message: 'Your future reports depend on today\'s entries.' },
  { title: 'Log Income', message: 'A few seconds now saves guessing later. Record today\'s earnings.' },
  { title: 'Log Income', message: 'Keep your income streak alive for accurate insights.' },
  { title: 'Log Income', message: 'The day isn\'t fully closed until today\'s earnings are recorded.' },
  { title: 'Log Income', message: 'Successful drivers track successful days.' },
  { title: 'Log Income', message: 'Your dashboard works best with complete data.' },
  { title: 'Log Income', message: 'Did today beat yesterday? Log your earnings to find out.' },
  { title: 'Log Income', message: 'One quick entry now means better insights later.' },
];

export const EXPENSE_MESSAGES = [
  { title: 'Log Expense', message: 'Fuel expense today? Keep your records accurate.' },
  { title: 'Log Expense', message: 'Small expenses become big surprises when forgotten.' },
  { title: 'Log Expense', message: 'Record today\'s costs while they\'re easy to remember.' },
  { title: 'Log Expense', message: 'Every rupee tracked improves your monthly insights.' },
  { title: 'Log Expense', message: 'Expenses logged today mean cleaner reports tomorrow.' },
  { title: 'Log Expense', message: 'Don\'t let today\'s costs disappear into memory.' },
  { title: 'Log Expense', message: 'A complete expense log creates smarter decisions.' },
  { title: 'Log Expense', message: 'Did fuel prices hit harder today? Record it.' },
  { title: 'Log Expense', message: 'Keep your profit calculations honest with accurate expenses.' },
  { title: 'Log Expense', message: 'Better tracking means better planning.' },
];

export const MONTHLY_INSIGHT_MESSAGES = [
  { title: 'Monthly Report', message: 'Only 3 days remain in this month. Complete your records for accurate insights.' },
  { title: 'Monthly Report', message: 'Your monthly performance report is almost ready.' },
  { title: 'Monthly Report', message: 'Complete your final entries before this month\'s report closes.' },
  { title: 'Monthly Report', message: 'This month\'s business story is almost complete.' },
  { title: 'Monthly Report', message: 'Review your earnings trends before the month ends.' },
  { title: 'Monthly Report', message: 'Your monthly insights become more powerful with complete data.' },
];

export function getRandomMessage(messagesArray, lastIndex) {
  if (!messagesArray || messagesArray.length === 0) return null;
  if (messagesArray.length === 1) return { index: 0, msg: messagesArray[0] };
  
  let nextIndex;
  do {
    nextIndex = Math.floor(Math.random() * messagesArray.length);
  } while (nextIndex === lastIndex);
  
  return { index: nextIndex, msg: messagesArray[nextIndex] };
}

const MAX_INSIGHTS_PER_MONTH = 3;
const MAX_INCOME_REMINDERS_PER_MONTH = 3;
const INSIGHT_CHANGE_THRESHOLD = 10;

function pad(value) {
  return String(value).padStart(2, '0');
}

function startOfDay(date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function shiftMonth(month, year, delta) {
  let nextMonth = month + delta;
  let nextYear = year;

  while (nextMonth < 0) {
    nextMonth += 12;
    nextYear -= 1;
  }

  while (nextMonth > 11) {
    nextMonth -= 12;
    nextYear += 1;
  }

  return { month: nextMonth, year: nextYear };
}

function getMonthKey(year, month) {
  return `${year}-${pad(month + 1)}`;
}

function getDayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function getMonthName(year, month) {
  return new Date(year, month, 1).toLocaleString('en', { month: 'long' });
}

function getMonthEntries(entries, month, year) {
  const key = getMonthKey(year, month);
  return entries.filter((entry) => typeof entry?.date === 'string' && entry.date.startsWith(key));
}

function calculateTotals(entries) {
  return entries.reduce((totals, entry) => {
    if (entry?.type === 'income') totals.income += Number(entry.amount) || 0;
    if (entry?.type === 'expense') totals.expense += Number(entry.amount) || 0;
    return totals;
  }, { income: 0, expense: 0 });
}

function normalizeCategory(category, type) {
  if (category === 'Other' || category === 'Misc' || category === 'Misc.') return 'Misc.';
  if (type === 'income' && (category === 'Ride Earnings' || category === 'Earnings')) return 'Earnings';
  return category;
}

function sumCategory(entries, type, categoryNames) {
  return entries.reduce((total, entry) => {
    if (entry?.type !== type) return total;
    const normalized = normalizeCategory(entry?.category, type);
    return categoryNames.includes(normalized) ? total + (Number(entry.amount) || 0) : total;
  }, 0);
}

function formatRs(value) {
  return Math.round(Math.abs(value)).toLocaleString('en');
}

function getPercentChange(current, previous) {
  if (!previous || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

function exceedsInsightThreshold(current, previous) {
  const percent = getPercentChange(current, previous);
  return percent !== null && Math.abs(percent) > INSIGHT_CHANGE_THRESHOLD;
}

import { Platform } from 'react-native';
import { perfLog, perfMark, perfMeasure } from './perfDiagnostics';

let activeScheduleSyncPromise = null;
let queuedScheduleSync = null;
let scheduleEpoch = 0;
let isResettingSchedule = false;

export async function cancelAllScheduledAndResetQueue() {
  isResettingSchedule = true;
  scheduleEpoch += 1;
  if (queuedScheduleSync) {
    const dropped = queuedScheduleSync;
    queuedScheduleSync = null;
    dropped.resolvers.forEach((resolve) => resolve(createDefaultNotificationRuntime()));
  }
  try {
    if (activeScheduleSyncPromise) {
      try {
        await activeScheduleSyncPromise;
      } catch {}
    }
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch {}
  } finally {
    isResettingSchedule = false;
  }
}

function getEffectiveCloudReminderState(runtime, now) {
  const scheduledFor = typeof runtime?.cloudBackupScheduledFor === 'string' ? runtime.cloudBackupScheduledFor : null;
  const scheduledMs = scheduledFor ? Date.parse(scheduledFor) : NaN;
  const alreadyDelivered = Boolean(runtime?.cloudBackupPushSent) || (Number.isFinite(scheduledMs) && now.getTime() >= scheduledMs);
  const pendingScheduledDate = !alreadyDelivered && Number.isFinite(scheduledMs) && scheduledMs > now.getTime()
    ? new Date(scheduledMs)
    : null;
  return { alreadyDelivered, pendingScheduledDate };
}

function buildDayEntryFlags(entries) {
  const map = new Map();
  if (!Array.isArray(entries)) return map;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const key = entry?.date;
    if (!key) continue;
    let flags = map.get(key);
    if (!flags) {
      flags = { hasIncome: false, hasExpense: false };
      map.set(key, flags);
    }
    if (entry.type === 'income') flags.hasIncome = true;
    else if (entry.type === 'expense') flags.hasExpense = true;
  }
  return map;
}

export function computePushScheduleSignature(entries, settings, now = new Date(), cloudOptions = {}, runtime = null) {
  if (!settings?.pushNotificationsEnabled) {
    return JSON.stringify({ enabled: false });
  }

  const { isSignedIn = false, profileName = '', vehicle = 'car', firstSeenAt = null } = cloudOptions || {};
  const activity = evaluateUserActivity(entries, firstSeenAt, now);
  const dayFlags = buildDayEntryFlags(entries);
  const days = [];

  if (activity.isActivelyUsingApp) {
    for (let i = 0; i < ACTIVE_PUSH_WINDOW_DAYS; i++) {
      const targetDate = new Date(now);
      targetDate.setDate(targetDate.getDate() + i);
      const dayKey = getDayKey(targetDate);
      const flags = dayFlags.get(dayKey);
      const incomeTime = new Date(targetDate);
      incomeTime.setHours(20, 0, 0, 0);
      const expenseTime = new Date(targetDate);
      expenseTime.setHours(20, 15, 0, 0);
      days.push({
        dayKey,
        hasIncome: Boolean(flags?.hasIncome),
        hasExpense: Boolean(flags?.hasExpense),
        incomeFuture: incomeTime > now,
        expenseFuture: expenseTime > now,
      });
    }
  }

  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const insightTime = new Date(endOfMonth);
  insightTime.setDate(insightTime.getDate() - 3);
  insightTime.setHours(10, 0, 0, 0);
  const insightDue = Boolean(
    activity.isActivelyUsingApp &&
    insightTime > now &&
    (insightTime.getTime() - now.getTime()) <= INACTIVITY_CUTOFF_DAYS * DAY_MS &&
    settings?.monthlyInsights !== false
  );

  const cloudState = getEffectiveCloudReminderState(runtime, now);
  let cloudDueDay = null;
  if (
    activity.isActivelyUsingApp &&
    !isSignedIn &&
    activity.isActiveForCloudSignIn &&
    firstSeenAt &&
    !cloudState.alreadyDelivered
  ) {
    if (cloudState.pendingScheduledDate) {
      const diffMs = cloudState.pendingScheduledDate.getTime() - now.getTime();
      if (diffMs > 0 && diffMs <= INACTIVITY_CUTOFF_DAYS * DAY_MS) {
        cloudDueDay = getDayKey(cloudState.pendingScheduledDate);
      }
    } else {
      const firstSeenMs = new Date(firstSeenAt).getTime();
      if (Number.isFinite(firstSeenMs)) {
        const dueMs = firstSeenMs + CLOUD_BACKUP_REMINDER_DELAY_MS;
        const reminderDate = new Date(Math.max(dueMs, now.getTime() + DAY_MS));
        reminderDate.setHours(19, 0, 0, 0);
        if (reminderDate > now && (reminderDate.getTime() - now.getTime()) <= INACTIVITY_CUTOFF_DAYS * DAY_MS) {
          cloudDueDay = getDayKey(reminderDate);
        }
      }
    }
  }

  return JSON.stringify({
    enabled: true,
    dayKey: getDayKey(now),
    incomeReminders: settings?.incomeReminders !== false,
    expenseReminders: settings?.expenseReminders !== false,
    monthlyInsights: settings?.monthlyInsights !== false,
    active: activity.isActivelyUsingApp,
    activeCloud: activity.isActiveForCloudSignIn,
    isSignedIn: Boolean(isSignedIn),
    profileName: String(profileName || '').trim(),
    vehicle: vehicle === 'bike' ? 'bike' : 'car',
    cloudBackupPushSent: cloudState.alreadyDelivered,
    days,
    insightDue,
    cloudDueDay,
  });
}

export async function triggerPushNotification(title, message, data = {}) {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body: message,
        data: {
          ridexpenseNotification: true,
          actionTarget: 'Notifications',
          ...(data && typeof data === 'object' ? data : {}),
        },
      },
      trigger: null,
    });
    return true;
  } catch (error) {
    console.error('Failed to trigger push notification:', error);
    return false;
  }
}

async function executePushScheduleSync(entries, settings, runtime, cloudOptions = {}, options = {}) {
  const safeRuntime = {
    ...createDefaultNotificationRuntime(),
    ...(runtime || {}),
  };
  const now = options.now instanceof Date ? options.now : new Date();
  const nextSignature = computePushScheduleSignature(entries, settings, now, cloudOptions, safeRuntime);

  if (
    !options.force &&
    !safeRuntime.pendingScheduleSync &&
    safeRuntime.lastScheduleSignature === nextSignature
  ) {
    perfLog('notifications.schedule.skipped', { reason: options.reason || 'unchanged' });
    return {
      ...safeRuntime,
      pendingScheduleSync: false,
    };
  }

  const startMs = perfMark();
  try {
    if (typeof options.onStart === 'function') {
      options.onStart({ ...safeRuntime, pendingScheduleSync: true });
    }

    await Notifications.cancelAllScheduledNotificationsAsync();

    if (!settings?.pushNotificationsEnabled) {
      perfMeasure('notifications.schedule.cancelled', startMs, { reason: options.reason || 'disabled' });
      return {
        ...safeRuntime,
        cloudBackupScheduledFor: null,
        pendingScheduleSync: false,
        lastScheduleSignature: nextSignature,
      };
    }

    const nextRuntime = {
      ...safeRuntime,
    };
    const { isSignedIn = false, profileName = '', vehicle = 'car', firstSeenAt = null } = cloudOptions || {};
    const activity = evaluateUserActivity(entries, firstSeenAt, now);
    const dayFlags = buildDayEntryFlags(entries);
    let scheduledCount = 0;

    // 1. Regular push notifications ONLY run while the user actively uses the app.
    //    Scheduled for at most ACTIVE_PUSH_WINDOW_DAYS (5 days) ahead so if the user stops
    //    using the app, all daily & regular notifications stop automatically.
    if (activity.isActivelyUsingApp) {
      for (let i = 0; i < ACTIVE_PUSH_WINDOW_DAYS; i++) {
        const targetDate = new Date(now);
        targetDate.setDate(targetDate.getDate() + i);
        const dayKey = getDayKey(targetDate);
        const flags = dayFlags.get(dayKey);
        const hasIncome = Boolean(flags?.hasIncome);
        const hasExpense = Boolean(flags?.hasExpense);

        if (!hasIncome && settings?.incomeReminders !== false) {
          const incomeTime = new Date(targetDate);
          incomeTime.setHours(20, 0, 0, 0);
          if (incomeTime > now) {
            const { msg, index } = getRandomMessage(INCOME_MESSAGES, nextRuntime.lastIncomeMsgIdx);
            nextRuntime.lastIncomeMsgIdx = index;

            await Notifications.scheduleNotificationAsync({
              content: {
                title: msg.title,
                body: msg.message,
                data: { actionTarget: 'Add', actionParams: { presetType: 'income', source: 'push-reminder' } },
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: incomeTime,
                ...(Platform.OS === 'android' ? { channelId: 'default' } : {}),
              },
            });
            scheduledCount += 1;
          }
        }

        if (!hasExpense && settings?.expenseReminders !== false) {
          const expenseTime = new Date(targetDate);
          expenseTime.setHours(20, 15, 0, 0);
          if (expenseTime > now) {
            const { msg, index } = getRandomMessage(EXPENSE_MESSAGES, nextRuntime.lastExpenseMsgIdx);
            nextRuntime.lastExpenseMsgIdx = index;

            await Notifications.scheduleNotificationAsync({
              content: {
                title: msg.title,
                body: msg.message,
                data: { actionTarget: 'Add', actionParams: { presetType: 'expense', source: 'push-reminder' } },
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: expenseTime,
                ...(Platform.OS === 'android' ? { channelId: 'default' } : {}),
              },
            });
            scheduledCount += 1;
          }
        }
      }

      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      const insightTime = new Date(endOfMonth);
      insightTime.setDate(insightTime.getDate() - 3);
      insightTime.setHours(10, 0, 0, 0);
      if (
        insightTime > now &&
        (insightTime.getTime() - now.getTime()) <= INACTIVITY_CUTOFF_DAYS * DAY_MS &&
        settings?.monthlyInsights !== false
      ) {
        const { msg, index } = getRandomMessage(MONTHLY_INSIGHT_MESSAGES, nextRuntime.lastInsightMsgIdx);
        nextRuntime.lastInsightMsgIdx = index;

        await Notifications.scheduleNotificationAsync({
          content: {
            title: msg.title,
            body: msg.message,
            data: { actionTarget: 'Reports', actionParams: { source: 'monthly-reminder' } },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: insightTime,
            ...(Platform.OS === 'android' ? { channelId: 'default' } : {}),
          },
        });
        scheduledCount += 1;
      }

      // 2. 14-day personalized Cloud Backup reminder — ONLY for active users who haven't signed in.
      //    Track scheduled timestamp (`cloudBackupScheduledFor`) separately so edits before delivery
      //    preserve & reschedule it, and mark `cloudBackupPushSent = true` only once its time has passed.
      const cloudState = getEffectiveCloudReminderState(nextRuntime, now);
      if (isSignedIn) {
        // Signed-in users don't get the guest reminder — clear any stale scheduled timestamp (#14)
        nextRuntime.cloudBackupScheduledFor = null;
      } else if (cloudState.alreadyDelivered) {
        nextRuntime.cloudBackupPushSent = true;
        nextRuntime.cloudBackupScheduledFor = null;
      } else if (activity.isActiveForCloudSignIn && firstSeenAt) {
        let reminderDate = cloudState.pendingScheduledDate;
        if (!reminderDate) {
          const firstSeenMs = new Date(firstSeenAt).getTime();
          if (Number.isFinite(firstSeenMs)) {
            const dueMs = firstSeenMs + CLOUD_BACKUP_REMINDER_DELAY_MS;
            const candidate = new Date(Math.max(dueMs, now.getTime() + DAY_MS));
            candidate.setHours(19, 0, 0, 0);
            reminderDate = candidate;
          }
        }

        if (
          reminderDate &&
          reminderDate > now &&
          (reminderDate.getTime() - now.getTime()) <= INACTIVITY_CUTOFF_DAYS * DAY_MS
        ) {
          const copy = buildCloudBackupReminderCopy(profileName);
          await Notifications.scheduleNotificationAsync({
            content: {
              title: copy.title,
              body: copy.message,
              data: { actionTarget: 'Profile', actionParams: { openCloudAuth: true, source: 'cloud-backup-14d' } },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: reminderDate,
              ...(Platform.OS === 'android' ? { channelId: 'default' } : {}),
            },
          });
          scheduledCount += 1;
          nextRuntime.cloudBackupScheduledFor = reminderDate.toISOString();
        } else {
          nextRuntime.cloudBackupScheduledFor = null;
        }
      } else {
        nextRuntime.cloudBackupScheduledFor = null;
      }
    } else {
      nextRuntime.cloudBackupScheduledFor = null;
    }

    // 3. Monthly High-CTR Win-Back Notification (fires ONCE per month ONLY if user becomes inactive).
    //    Whenever the user opens/uses the app, this schedule is cancelled and pushed 30 days forward,
    //    so active users never see it and inactive users get exactly 1 high-CTR nudge per month.
    const winbackPool = buildMonthlyWinbackMessages(profileName, vehicle);
    const startIdx = typeof nextRuntime.winbackMsgOffset === 'number' ? nextRuntime.winbackMsgOffset : 0;
    for (let m = 1; m <= MONTHLY_WINBACK_MONTHS_AHEAD; m++) {
      const winbackDate = new Date(now.getTime() + m * MONTHLY_WINBACK_INTERVAL_DAYS * DAY_MS);
      winbackDate.setHours(19, 30, 0, 0);
      if (winbackDate > now) {
        const msg = winbackPool[(startIdx + m - 1) % winbackPool.length];
        await Notifications.scheduleNotificationAsync({
          content: {
            title: msg.title,
            body: msg.body,
            data: { actionTarget: 'Dashboard', actionParams: { source: 'monthly-winback' } },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: winbackDate,
            ...(Platform.OS === 'android' ? { channelId: 'default' } : {}),
          },
        });
        scheduledCount += 1;
      }
    }

    nextRuntime.pendingScheduleSync = false;
    nextRuntime.lastScheduleSignature = nextSignature;
    perfMeasure('notifications.schedule.synced', startMs, {
      reason: options.reason || 'sync',
      scheduledCount,
    });
    return nextRuntime;
  } catch (error) {
    console.error('Failed to sync push schedules:', error);
    return {
      ...safeRuntime,
      pendingScheduleSync: true,
    };
  }
}

export function syncPushNotificationSchedules(entries, settings, runtime, cloudOptions = {}, options = {}) {
  if (isResettingSchedule) {
    return Promise.resolve(runtime || createDefaultNotificationRuntime());
  }
  const myEpoch = scheduleEpoch;
  if (activeScheduleSyncPromise) {
    return new Promise((resolve) => {
      if (queuedScheduleSync) {
        queuedScheduleSync.entries = entries;
        queuedScheduleSync.settings = settings;
        queuedScheduleSync.runtime = runtime;
        queuedScheduleSync.cloudOptions = cloudOptions;
        queuedScheduleSync.options = {
          ...options,
          force: Boolean(queuedScheduleSync.options?.force || options?.force),
        };
        queuedScheduleSync.resolvers.push(resolve);
      } else {
        queuedScheduleSync = {
          entries,
          settings,
          runtime,
          cloudOptions,
          options,
          resolvers: [resolve],
        };
      }
    });
  }

  let latestRuntime = runtime;
  const run = async () => {
    latestRuntime = await executePushScheduleSync(entries, settings, runtime, cloudOptions, options);

    while (queuedScheduleSync && myEpoch === scheduleEpoch) {
      const nextJob = queuedScheduleSync;
      queuedScheduleSync = null;
      const mergedRuntime = {
        ...(nextJob.runtime || {}),
        lastIncomeMsgIdx: latestRuntime?.lastIncomeMsgIdx ?? nextJob.runtime?.lastIncomeMsgIdx ?? -1,
        lastExpenseMsgIdx: latestRuntime?.lastExpenseMsgIdx ?? nextJob.runtime?.lastExpenseMsgIdx ?? -1,
        lastInsightMsgIdx: latestRuntime?.lastInsightMsgIdx ?? nextJob.runtime?.lastInsightMsgIdx ?? -1,
        cloudBackupPushSent: Boolean(latestRuntime?.cloudBackupPushSent || nextJob.runtime?.cloudBackupPushSent),
        cloudBackupScheduledFor:
          latestRuntime && 'cloudBackupScheduledFor' in latestRuntime
            ? latestRuntime.cloudBackupScheduledFor
            : (nextJob.runtime?.cloudBackupScheduledFor ?? null),
        lastScheduleSignature: latestRuntime?.lastScheduleSignature ?? nextJob.runtime?.lastScheduleSignature ?? null,
        pendingScheduleSync: Boolean(latestRuntime?.pendingScheduleSync || nextJob.runtime?.pendingScheduleSync),
      };
      latestRuntime = await executePushScheduleSync(
        nextJob.entries,
        nextJob.settings,
        mergedRuntime,
        nextJob.cloudOptions,
        nextJob.options,
      );
      nextJob.resolvers.forEach((resolve) => resolve(latestRuntime));
    }

    return latestRuntime;
  };

  activeScheduleSyncPromise = run().finally(() => {
    activeScheduleSyncPromise = null;
  });

  return activeScheduleSyncPromise;
}

function createNotificationRecord(notification, notificationsEnabled) {
  return {
    read: false,
    status: 'active',
    completedAt: null,
    viewedAt: null,
    actionParams: {},
    metadata: {},
    ...notification,
    metadata: {
      deliveryEligible: notificationsEnabled,
      ...notification.metadata,
    },
  };
}

export function isNotificationActive(notification) {
  if (!notification) return false;
  if (notification.type === NOTIFICATION_TYPE.system) return false;
  if (notification.type === NOTIFICATION_TYPE.reminder) return notification.status !== 'completed';
  if (notification.type === NOTIFICATION_TYPE.insight) return !notification.read && notification.status !== 'viewed';
  return !notification.read;
}

function buildAnalyticsContext({
  filter = '3M',
  targetMonthKey,
  comparisonMonthKey,
  targetInsight,
  targetChart,
  scrollTo,
  catType,
  category,
  tooltip,
}) {
  return {
    filter,
    targetMonthKey,
    comparisonMonthKey,
    targetInsight,
    targetChart,
    scrollTo,
    catType,
    category,
    tooltip,
  };
}

function buildInsightNotifications(entries, now) {
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const previous = shiftMonth(currentMonth, currentYear, -1);
  const recentMonths = [1, 2, 3].map((delta) => shiftMonth(currentMonth, currentYear, -delta));
  const currentEntries = getMonthEntries(entries, currentMonth, currentYear);
  const previousEntries = getMonthEntries(entries, previous.month, previous.year);
  const currentTotals = calculateTotals(currentEntries);
  const previousTotals = calculateTotals(previousEntries);
  const currentSavings = currentTotals.income - currentTotals.expense;
  const previousSavings = previousTotals.income - previousTotals.expense;
  const currentFuel = sumCategory(currentEntries, 'expense', ['Fuel', 'Petrol']);
  const previousFuel = sumCategory(previousEntries, 'expense', ['Fuel', 'Petrol']);

  const candidates = [];

  const uniqueDays = new Set(entries.filter(e => typeof e?.date === 'string').map(e => e.date.substring(0, 10)));
  if (uniqueDays.size >= 7) {
    candidates.push({
      priority: 200,
      id: `milestone-7-days`,
      type: NOTIFICATION_TYPE.insight,
      subtype: 'milestone-7-days',
      title: '7 Days Tracked!',
      message: 'You have tracked records for 7 days. Consistency is key!',
      createdAt: now.toISOString(),
      actionTarget: 'History',
      actionParams: {},
      ctaLabel: 'View History',
      metadata: { milestone: '7-days' },
    });
  }

  const hasMeaningfulData = (monthEntries) => {
    const uniqueMonthDays = new Set(monthEntries.map(e => e.date.substring(0, 10)));
    return monthEntries.length >= 5 && uniqueMonthDays.size >= 5;
  };

  const meets15DayRule = () => {
    const currentUniqueDays = new Set(currentEntries.map(e => e.date.substring(0, 10)));
    return currentUniqueDays.size >= 15 && hasMeaningfulData(previousEntries) && hasMeaningfulData(currentEntries);
  };

  // Skip generating analytics comparisons if validation fails
  if (!meets15DayRule()) {
    return candidates;
  }
  const previousExpenseWindow = recentMonths
    .map(({ month, year }) => calculateTotals(getMonthEntries(entries, month, year)).expense)
    .filter((value) => value > 0);
  const previousIncomeWindow = recentMonths
    .map(({ month, year }) => calculateTotals(getMonthEntries(entries, month, year)).income)
    .filter((value) => value > 0);
  const averageRecentExpense = previousExpenseWindow.length
    ? previousExpenseWindow.reduce((sum, value) => sum + value, 0) / previousExpenseWindow.length
    : 0;
  const currentMonthKey = getMonthKey(currentYear, currentMonth);
  const previousMonthKey = getMonthKey(previous.year, previous.month);
  const previousMonthName = getMonthName(previous.year, previous.month);


  const hasPreviousData = previousEntries.length > 0;
  if (hasPreviousData && currentEntries.length > 0) {
    candidates.push({
      priority: 190,
      id: `milestone-first-month-${previousMonthKey}`,
      type: NOTIFICATION_TYPE.insight,
      subtype: 'milestone-first-month',
      title: 'First Month Completed!',
      message: `You successfully tracked records in ${previousMonthName}. Check out your reports!`,
      createdAt: now.toISOString(),
      actionTarget: 'Reports',
      actionParams: {},
      ctaLabel: 'View Reports',
      metadata: { milestone: 'first-month' },
    });
  }

  if (previousFuel >= 200 && currentFuel > previousFuel && exceedsInsightThreshold(currentFuel, previousFuel)) {
    const percent = getPercentChange(currentFuel, previousFuel);
    candidates.push({
      priority: 100,
      id: `insight-fuel-increase-${currentMonthKey}`,
      type: NOTIFICATION_TYPE.insight,
      subtype: 'fuel-increase',
      title: 'Fuel expenses increased',
      message: `Compared to ${previousMonthName}, fuel spending rose ${percent}%.`,
      createdAt: now.toISOString(),
      actionTarget: 'InsightDetail',
      actionParams: {
        analyticsContext: buildAnalyticsContext({
          filter: '3M',
          targetMonthKey: currentMonthKey,
          comparisonMonthKey: previousMonthKey,
          targetInsight: 'fuel-increase',
          targetChart: 'category-trends',
          scrollTo: 'category-trends',
          catType: 'expense',
          category: 'Fuel',
          tooltip: `+${percent}% vs ${previousMonthName}`,
        }),
      },
      ctaLabel: 'View Breakdown',
      metadata: { monthKey: currentMonthKey, comparisonMonthKey: previousMonthKey, percent },
    });
  }

  if (currentSavings > 0 && previousSavings > 0 && currentSavings > previousSavings && exceedsInsightThreshold(currentSavings, previousSavings)) {
    const improvement = Math.round(currentSavings - previousSavings);
    const percent = getPercentChange(currentSavings, previousSavings);
    candidates.push({
      priority: 90,
      id: `insight-savings-improved-${currentMonthKey}`,
      type: NOTIFICATION_TYPE.insight,
      subtype: 'savings-improved',
      title: 'Savings improved this month',
      message: `You saved Rs ${improvement.toLocaleString('en')} more than ${previousMonthName}.`,
      createdAt: now.toISOString(),
      actionTarget: 'InsightDetail',
      actionParams: {
        analyticsContext: buildAnalyticsContext({
          filter: '3M',
          targetMonthKey: currentMonthKey,
          comparisonMonthKey: previousMonthKey,
          targetInsight: 'savings-improved',
          targetChart: 'cash-flow',
          scrollTo: 'cash-flow',
          tooltip: `+ Rs ${improvement.toLocaleString('en')} saved`,
        }),
      },
      ctaLabel: 'View Breakdown',
      metadata: { monthKey: currentMonthKey, comparisonMonthKey: previousMonthKey, improvement, percent },
    });
  }

  if (previousSavings > 0 && currentSavings < previousSavings && exceedsInsightThreshold(currentSavings, previousSavings)) {
    const decline = Math.round(previousSavings - currentSavings);
    const percent = Math.abs(getPercentChange(currentSavings, previousSavings));
    candidates.push({
      priority: 86,
      id: `insight-savings-decreased-${currentMonthKey}`,
      type: NOTIFICATION_TYPE.insight,
      subtype: 'savings-decreased',
      title: 'Savings decreased this month',
      message: `Savings are down ${percent}% compared to ${previousMonthName}.`,
      createdAt: now.toISOString(),
      actionTarget: 'InsightDetail',
      actionParams: {
        analyticsContext: buildAnalyticsContext({
          filter: '3M',
          targetMonthKey: currentMonthKey,
          comparisonMonthKey: previousMonthKey,
          targetInsight: 'savings-decreased',
          targetChart: 'cash-flow',
          scrollTo: 'cash-flow',
          tooltip: `- Rs ${decline.toLocaleString('en')} saved`,
        }),
      },
      ctaLabel: 'View Breakdown',
      metadata: { monthKey: currentMonthKey, comparisonMonthKey: previousMonthKey, decline, percent },
    });
  }

  if (averageRecentExpense >= 500 && currentTotals.expense > averageRecentExpense && exceedsInsightThreshold(currentTotals.expense, averageRecentExpense)) {
    const percent = getPercentChange(currentTotals.expense, averageRecentExpense);
    candidates.push({
      priority: 80,
      id: `insight-expense-spike-${currentMonthKey}`,
      type: NOTIFICATION_TYPE.insight,
      subtype: 'expense-spike',
      title: 'Expenses are unusually high',
      message: `This month is running about ${percent}% above your recent expense average.`,
      createdAt: now.toISOString(),
      actionTarget: 'InsightDetail',
      actionParams: {
        analyticsContext: buildAnalyticsContext({
          filter: '6M',
          targetMonthKey: currentMonthKey,
          targetInsight: 'expense-spike',
          targetChart: 'cash-flow',
          scrollTo: 'cash-flow',
          tooltip: `+${percent}% over average`,
        }),
      },
      ctaLabel: 'View Breakdown',
      metadata: { monthKey: currentMonthKey, percent },
    });
  }

  if (previousTotals.income >= 500 && currentTotals.income > previousTotals.income && exceedsInsightThreshold(currentTotals.income, previousTotals.income)) {
    const percent = getPercentChange(currentTotals.income, previousTotals.income);
    candidates.push({
      priority: 76,
      id: `insight-income-increase-${currentMonthKey}`,
      type: NOTIFICATION_TYPE.insight,
      subtype: 'income-increase',
      title: 'Earnings are trending upward',
      message: `Income increased by ${percent}% compared to ${previousMonthName}.`,
      createdAt: now.toISOString(),
      actionTarget: 'InsightDetail',
      actionParams: {
        analyticsContext: buildAnalyticsContext({
          filter: '3M',
          targetMonthKey: currentMonthKey,
          comparisonMonthKey: previousMonthKey,
          targetInsight: 'income-increase',
          targetChart: 'cash-flow',
          scrollTo: 'cash-flow',
          catType: 'income',
          category: 'Earnings',
          tooltip: `+${percent}% vs ${previousMonthName}`,
        }),
      },
      ctaLabel: 'View Breakdown',
      metadata: { monthKey: currentMonthKey, comparisonMonthKey: previousMonthKey, percent },
    });
  }

  if (previousTotals.income >= 500 && currentTotals.income < previousTotals.income && exceedsInsightThreshold(currentTotals.income, previousTotals.income)) {
    const percent = Math.abs(getPercentChange(currentTotals.income, previousTotals.income));
    candidates.push({
      priority: 70,
      id: `insight-income-drop-${currentMonthKey}`,
      type: NOTIFICATION_TYPE.insight,
      subtype: 'income-drop',
      title: 'Income dipped this month',
      message: `Income is down ${percent}% compared to ${previousMonthName}.`,
      createdAt: now.toISOString(),
      actionTarget: 'InsightDetail',
      actionParams: {
        analyticsContext: buildAnalyticsContext({
          filter: '3M',
          targetMonthKey: currentMonthKey,
          comparisonMonthKey: previousMonthKey,
          targetInsight: 'income-drop',
          targetChart: 'cash-flow',
          scrollTo: 'cash-flow',
          catType: 'income',
          category: 'Earnings',
          tooltip: `-${percent}% vs ${previousMonthName}`,
        }),
      },
      ctaLabel: 'View Breakdown',
      metadata: { monthKey: currentMonthKey, comparisonMonthKey: previousMonthKey, percent },
    });
  }

  const previousBestIncome = previousIncomeWindow.length ? Math.max(...previousIncomeWindow) : 0;
  if (previousBestIncome >= 500 && currentTotals.income > previousBestIncome && exceedsInsightThreshold(currentTotals.income, previousBestIncome)) {
    const percent = getPercentChange(currentTotals.income, previousBestIncome);
    candidates.push({
      priority: 68,
      id: `insight-new-monthly-record-${currentMonthKey}`,
      type: NOTIFICATION_TYPE.insight,
      subtype: 'new-monthly-record',
      title: 'New monthly earning record',
      message: `This is your strongest income month recently at Rs ${formatRs(currentTotals.income)}.`,
      createdAt: now.toISOString(),
      actionTarget: 'InsightDetail',
      actionParams: {
        analyticsContext: buildAnalyticsContext({
          filter: '6M',
          targetMonthKey: currentMonthKey,
          targetInsight: 'new-monthly-record',
          targetChart: 'cash-flow',
          scrollTo: 'cash-flow',
          catType: 'income',
          category: 'Earnings',
          tooltip: `+${percent}% over recent best`,
        }),
      },
      ctaLabel: 'View Breakdown',
      metadata: { monthKey: currentMonthKey, percent },
    });
  }

  return candidates.sort((a, b) => b.priority - a.priority);
}

function buildReminderNotifications(entries, now, existingNotifications = [], runtime = null) {
  // We completely rely on syncPushNotificationSchedules for Reminders now.
  // Internal center will no longer generate synthetic active reminder rows.
  return [];
}

export function createDefaultNotificationRuntime() {
  return {
    pendingInsightEvaluation: false,
    lastDataChangeAt: null,
    lastEvaluatedAt: null,
    lastIncomeMsgIdx: -1,
    lastExpenseMsgIdx: -1,
    lastInsightMsgIdx: -1,
    lastReminderTimestamp: null,
    cloudBackupPushSent: false,
    cloudBackupScheduledFor: null,
    winbackMsgOffset: 0,
    pendingScheduleSync: false,
    lastScheduleSignature: null,
  };
}

export function parseNotificationRuntime(value) {
  if (!value) return createDefaultNotificationRuntime();
  try {
    const parsed = JSON.parse(value);
    return {
      pendingInsightEvaluation: Boolean(parsed?.pendingInsightEvaluation),
      lastDataChangeAt: typeof parsed?.lastDataChangeAt === 'string' ? parsed.lastDataChangeAt : null,
      lastEvaluatedAt: typeof parsed?.lastEvaluatedAt === 'string' ? parsed.lastEvaluatedAt : null,
      lastIncomeMsgIdx: typeof parsed?.lastIncomeMsgIdx === 'number' ? parsed.lastIncomeMsgIdx : -1,
      lastExpenseMsgIdx: typeof parsed?.lastExpenseMsgIdx === 'number' ? parsed.lastExpenseMsgIdx : -1,
      lastInsightMsgIdx: typeof parsed?.lastInsightMsgIdx === 'number' ? parsed.lastInsightMsgIdx : -1,
      lastReminderTimestamp: typeof parsed?.lastReminderTimestamp === 'string' ? parsed.lastReminderTimestamp : null,
      cloudBackupPushSent: Boolean(parsed?.cloudBackupPushSent),
      cloudBackupScheduledFor: typeof parsed?.cloudBackupScheduledFor === 'string' ? parsed.cloudBackupScheduledFor : null,
      winbackMsgOffset: typeof parsed?.winbackMsgOffset === 'number' ? parsed.winbackMsgOffset : 0,
      pendingScheduleSync: Boolean(parsed?.pendingScheduleSync),
      lastScheduleSignature: typeof parsed?.lastScheduleSignature === 'string' ? parsed.lastScheduleSignature : null,
    };
  } catch {
    return createDefaultNotificationRuntime();
  }
}

export function markRuntimeForDataChange(runtime, now = new Date()) {
  return {
    ...createDefaultNotificationRuntime(),
    ...runtime,
    pendingInsightEvaluation: true,
    lastDataChangeAt: now.toISOString(),
  };
}

export function shouldEvaluateInsights({ runtime, now = new Date(), reason = 'manual' }) {
  if (reason === 'data-change') return false;

  const safeRuntime = runtime || createDefaultNotificationRuntime();
  if (!safeRuntime.lastEvaluatedAt) return true;
  if (!safeRuntime.pendingInsightEvaluation) return reason === 'manual';
  if (!safeRuntime.lastDataChangeAt) return true;

  const lastChange = new Date(safeRuntime.lastDataChangeAt);
  const elapsed = now.getTime() - lastChange.getTime();
  const crossedDayBoundary = startOfDay(now).getTime() > startOfDay(lastChange).getTime();

  if (reason === 'idle-threshold') return elapsed >= NOTIFICATION_TIMING.insightDelayMs;
  if (reason === 'notification-center' || reason === 'app-foreground') {
    return crossedDayBoundary || elapsed >= NOTIFICATION_TIMING.insightDelayMs;
  }

  return true;
}

export function finalizeNotificationRuntime(runtime, now = new Date(), includeInsights = false) {
  if (!includeInsights) return runtime;
  return {
    ...createDefaultNotificationRuntime(),
    ...runtime,
    pendingInsightEvaluation: false,
    lastEvaluatedAt: now.toISOString(),
  };
}

export function buildSystemNotification({
  id,
  type = NOTIFICATION_TYPE.system,
  subtype = 'system-event',
  title,
  message,
  createdAt = new Date().toISOString(),
  actionTarget = null,
  actionParams = {},
  ctaLabel = 'Open',
  metadata = {},
  read = true,
  status = 'history',
}) {
  return {
    id,
    type,
    subtype,
    title,
    message,
    createdAt,
    read,
    status,
    actionTarget,
    actionParams,
    ctaLabel,
    metadata,
  };
}

export function generateNotifications({
  entries,
  existingNotifications,
  runtime,
  now = new Date(),
  settings = {},
  includeInsights = true,
  includeReminders = true,
  isSignedIn = false,
  profileName = '',
  firstSeenAt = null,
}) {
  if (settings.inAppNotificationsEnabled === false) return Array.isArray(existingNotifications) ? existingNotifications : [];

  const safeEntries = Array.isArray(entries) ? entries : [];
  const existing = Array.isArray(existingNotifications) ? existingNotifications : [];
  const nextNotifications = [...existing];
  const notificationsById = new Map(existing.map((item) => [item.id, item]));
  const currentMonthKey = getMonthKey(now.getFullYear(), now.getMonth());
  let insightsThisMonth = existing.filter(
    (item) => item?.type === NOTIFICATION_TYPE.insight && typeof item.createdAt === 'string' && item.createdAt.startsWith(currentMonthKey),
  ).length;

  const pushIfNew = (notification, { limitInsights = false } = {}) => {
    if (!notification?.id) return;
    
    if (notificationsById.has(notification.id)) {
      const existingRecord = notificationsById.get(notification.id);
      if (existingRecord.type === NOTIFICATION_TYPE.insight) {
        if (existingRecord.message !== notification.message || existingRecord.title !== notification.title) {
          const index = nextNotifications.findIndex(n => n.id === notification.id);
          if (index !== -1) {
            nextNotifications[index] = {
              ...existingRecord,
              title: notification.title,
              message: notification.message,
              actionParams: notification.actionParams,
              metadata: {
                ...existingRecord.metadata,
                ...notification.metadata
              },
              read: false,
              status: 'active'
            };
          }
        }
      }
      return;
    }

    if (limitInsights && insightsThisMonth >= MAX_INSIGHTS_PER_MONTH) return;

    const record = createNotificationRecord(notification, true);
    notificationsById.set(record.id, record);
    nextNotifications.push(record);
    if (record.type === NOTIFICATION_TYPE.insight) insightsThisMonth += 1;
  };

  if (includeInsights && settings.monthlyInsights !== false) {
    buildInsightNotifications(safeEntries, now).forEach((notification) => {
      pushIfNew(notification, { limitInsights: true });
    });
  }

  if (includeReminders) {
    buildReminderNotifications(safeEntries, now, existing, runtime).forEach((notification) => {
      pushIfNew(notification);
    });

    // 14-day personalized Cloud Backup reminder (in-app) — strictly for active users
    if (isSignedIn) {
      const idx = nextNotifications.findIndex((n) => n?.id === CLOUD_BACKUP_REMINDER_ID);
      if (idx !== -1 && nextNotifications[idx].status !== 'completed') {
        const ts = now.toISOString();
        nextNotifications[idx] = {
          ...nextNotifications[idx],
          read: true,
          readAt: nextNotifications[idx].readAt || ts,
          status: 'completed',
          completedAt: ts,
        };
      }
    } else if (firstSeenAt) {
      const firstSeenMs = new Date(firstSeenAt).getTime();
      const activity = evaluateUserActivity(safeEntries, firstSeenAt, now);
      if (
        activity.isActiveForCloudSignIn &&
        Number.isFinite(firstSeenMs) &&
        (now.getTime() - firstSeenMs) >= CLOUD_BACKUP_REMINDER_DELAY_MS
      ) {
        const copy = buildCloudBackupReminderCopy(profileName);
        pushIfNew({
          id: CLOUD_BACKUP_REMINDER_ID,
          type: NOTIFICATION_TYPE.reminder,
          subtype: 'cloud-backup-reminder',
          title: copy.title,
          message: copy.message,
          createdAt: now.toISOString(),
          actionTarget: 'Profile',
          actionParams: { openCloudAuth: true },
          ctaLabel: 'Back Up Now',
          metadata: { reminder: 'cloud-backup-14d' },
        });
      }
    }
  }

  return nextNotifications.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export function buildNotificationSections(notifications, now = new Date()) {
  const sections = [
    { title: 'Active', data: [] },
    { title: 'History', data: [] },
  ];

  notifications.forEach((notification) => {
    if (isNotificationActive(notification)) {
      sections[0].data.push(notification);
      return;
    }
    sections[1].data.push(notification);
  });

  sections.forEach((section) => {
    section.data.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  });

  return sections.filter((section) => section.data.length > 0);
}

export function formatNotificationTimestamp(createdAt, now = new Date()) {
  const created = new Date(createdAt);
  const diffMs = now.getTime() - created.getTime();
  const diffMinutes = Math.max(0, Math.floor(diffMs / 60000));

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const yesterday = startOfDay(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (created >= yesterday) return 'Yesterday';

  const sameYear = created.getFullYear() === now.getFullYear();
  return created.toLocaleString('en', sameYear
    ? { month: 'short', day: 'numeric' }
    : { year: 'numeric', month: 'short', day: 'numeric' });
}
