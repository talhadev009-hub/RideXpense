export const NOTIFICATION_TYPE = {
  insight: 'insight',
  reminder: 'reminder',
  system: 'system',
};

export const NOTIFICATION_STORAGE_KEYS = {
  items: 'rt_notifications',
  settings: 'rt_notification_settings',
  runtime: 'rt_notification_runtime',
};

export const NOTIFICATION_TIMING = {
  insightDelayMs: 35 * 1000,
};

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
  const candidates = [];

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

function buildReminderNotifications(entries, now, existingNotifications = []) {
  const dayKey = getDayKey(now);
  const monthKey = getMonthKey(now.getFullYear(), now.getMonth());
  const todayEntries = entries.filter((entry) => entry?.date === dayKey);
  const currentMonthEntries = getMonthEntries(entries, now.getMonth(), now.getFullYear());
  const hasExpenseToday = todayEntries.some((entry) => entry?.type === 'expense');
  const hasIncomeToday = todayEntries.some((entry) => entry?.type === 'income');
  const incomeReminderCount = existingNotifications.filter((item) => (
    item?.type === NOTIFICATION_TYPE.reminder
    && (item?.subtype === 'income-reminder' || item?.actionParams?.presetType === 'income')
    && (item?.metadata?.monthKey === monthKey || item?.createdAt?.startsWith(monthKey))
  )).length;
  const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysRemainingInMonth = lastDayOfMonth - now.getDate();
  const candidates = [];

  if (!hasExpenseToday && now.getHours() >= 12) {
    candidates.push({
      id: `reminder-expense-today-${dayKey}`,
      type: NOTIFICATION_TYPE.reminder,
      subtype: 'expense-reminder',
      title: 'Fuel expense today?',
      message: 'Keep your records updated before the day gets busy.',
      createdAt: now.toISOString(),
      actionTarget: 'Add',
      actionParams: { presetType: 'expense', source: 'notification-reminder' },
      ctaLabel: 'Add Expense',
      metadata: { dayKey },
    });
  }

  if (!hasIncomeToday && now.getHours() >= 17 && incomeReminderCount < MAX_INCOME_REMINDERS_PER_MONTH) {
    candidates.push({
      id: `reminder-income-${dayKey}`,
      type: NOTIFICATION_TYPE.reminder,
      subtype: 'income-reminder',
      title: 'You earned today?',
      message: 'Log it before you forget so your monthly report stays accurate.',
      createdAt: now.toISOString(),
      actionTarget: 'Add',
      actionParams: { presetType: 'income', source: 'notification-reminder' },
      ctaLabel: 'Add Income',
      metadata: { dayKey, monthKey },
    });
  }

  if (currentMonthEntries.length > 0 && daysRemainingInMonth >= 0 && daysRemainingInMonth <= 3) {
    const monthName = getMonthName(now.getFullYear(), now.getMonth());
    candidates.push({
      id: `reminder-export-report-${monthKey}`,
      type: NOTIFICATION_TYPE.reminder,
      subtype: 'monthly-report-ready',
      title: 'Your monthly report is almost ready',
      message: `${monthName} ends in ${daysRemainingInMonth === 0 ? 'less than a day' : `${daysRemainingInMonth} day${daysRemainingInMonth === 1 ? '' : 's'}`}. Generate and share your RideExpense report now.`,
      createdAt: now.toISOString(),
      actionTarget: 'ExportCenter',
      actionParams: {
        month: now.getMonth(),
        year: now.getFullYear(),
        source: 'monthly-report-reminder',
      },
      ctaLabel: 'Generate Report',
      metadata: { monthKey, daysRemainingInMonth },
    });
  }

  return candidates;
}

export function createDefaultNotificationRuntime() {
  return {
    pendingInsightEvaluation: false,
    lastDataChangeAt: null,
    lastEvaluatedAt: null,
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
  now = new Date(),
  notificationsEnabled = true,
  includeInsights = true,
  includeReminders = true,
}) {
  const safeEntries = Array.isArray(entries) ? entries : [];
  const existing = Array.isArray(existingNotifications) ? existingNotifications : [];
  const nextNotifications = [...existing];
  const notificationsById = new Map(existing.map((item) => [item.id, item]));
  const currentMonthKey = getMonthKey(now.getFullYear(), now.getMonth());
  let insightsThisMonth = existing.filter(
    (item) => item?.type === NOTIFICATION_TYPE.insight && typeof item.createdAt === 'string' && item.createdAt.startsWith(currentMonthKey),
  ).length;

  const pushIfNew = (notification, { limitInsights = false } = {}) => {
    if (!notification?.id || notificationsById.has(notification.id)) return;
    if (limitInsights && insightsThisMonth >= MAX_INSIGHTS_PER_MONTH) return;

    const record = createNotificationRecord(notification, notificationsEnabled);
    notificationsById.set(record.id, record);
    nextNotifications.push(record);
    if (record.type === NOTIFICATION_TYPE.insight) insightsThisMonth += 1;
  };

  if (includeInsights) {
    buildInsightNotifications(safeEntries, now).forEach((notification) => {
      pushIfNew(notification, { limitInsights: true });
    });
  }

  if (includeReminders) {
    buildReminderNotifications(safeEntries, now, existing).forEach((notification) => {
      pushIfNew(notification);
    });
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
