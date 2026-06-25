import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Alert,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Sharing from 'expo-sharing';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import Svg, {
  Circle,
  Defs,
  G,
  Image as SvgImage,
  LinearGradient,
  Line,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import MonthYearPickerModal from '../components/MonthYearPickerModal';
import { MonthContext } from '../context/MonthContext';
import { useProfile } from '../context/ProfileContext';
import { calculateTotals, getMonthlyEntries } from '../utils/analytics';
import { getCategoryColor } from '../utils/colors';

const C = {
  bg: '#0f1117',
  surface: '#1e1f26',
  surfaceLow: '#191b22',
  surfaceHigh: '#282a30',
  border: '#2a2c33',
  primary: '#c0c1ff',
  primaryDeep: '#818cf8',
  income: '#4ade80',
  expense: '#f87171',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

const EXPORT_WIDTH = 1080;
const EXPORT_BASE_HEIGHT = 1380;
const REPORT_DIR_NAME = 'RideExpenseReports';
const REPORT_LAYOUT_VERSION = 'preview-aligned-bars-v8';

function formatMonth(month, year) {
  return new Date(year, month, 1).toLocaleString('en', { month: 'long', year: 'numeric' });
}

function formatMonthName(month, year) {
  return new Date(year, month, 1).toLocaleString('en', { month: 'long' });
}

function fmt(value) {
  return Math.round(value || 0).toLocaleString('en');
}

function normalizeCategory(category, type) {
  const raw = typeof category === 'string' && category.trim() ? category.trim() : 'Other';
  if (raw === 'Misc.' || raw === 'Misc') return 'Other';
  if (type === 'income' && raw === 'Ride Earnings') return 'Earnings';
  return raw;
}

function buildCategoryRows(breakdown) {
  const rows = Object.entries(breakdown)
    .map(([name, value]) => ({ name, value: Number(value) || 0 }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);
  const total = rows.reduce((sum, item) => sum + item.value, 0);
  return rows.map((item) => ({
    ...item,
    color: getCategoryColor(item.name),
    percent: total > 0 ? Math.round((item.value / total) * 100) : 0,
  }));
}

function getDriverType(profile) {
  return profile?.vehicle === 'bike' ? 'Bike Driver' : 'Car Driver';
}

function getPlatform(profile) {
  const value = profile?.rideApp || profile?.platform || profile?.app;
  return value || 'Other';
}

function getInitials(name) {
  return (name || 'Driver')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || 'D';
}

function clipText(value, maxLength = 24) {
  const text = String(value || '');
  return text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;
}

function hashString(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) - hash) + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36).slice(0, 7);
}

function getFileName(month, year, cacheKey = '') {
  const suffix = cacheKey ? `-${hashString(cacheKey)}` : '';
  return `RideExpense-${formatMonthName(month, year)}-${year}-Report${suffix}.jpg`;
}

function getReportMeta(profile, preferences) {
  const parts = [];
  if (preferences?.showDriverType !== false) parts.push(getDriverType(profile));
  if (preferences?.showPlatform !== false) parts.push(getPlatform(profile));
  return parts.join(' \u2022 ');
}

function formatEntryDay(dateString) {
  const parsed = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'None';
  return parsed.toLocaleString('en', { month: 'short', day: 'numeric' });
}

function getReportImageHeight(report) {
  const expenseRows = Math.max(1, report.expenseRows.length);
  const incomeRows = Math.max(1, report.incomeRows.length);
  return 1580 + (expenseRows + incomeRows) * 98;
}

function buildReport(entries, month, year) {
  const safeEntries = entries.filter((entry) => typeof entry?.date === 'string');
  const monthlyEntries = getMonthlyEntries(safeEntries, month, year);
  const totals = calculateTotals(monthlyEntries);
  const aggregates = monthlyEntries.reduce((acc, entry) => {
    const type = entry?.type;
    const amount = Number(entry?.amount) || 0;
    if (type !== 'income' && type !== 'expense') return acc;

    const category = normalizeCategory(entry?.category, type);
    acc.categories[type][category] = (acc.categories[type][category] || 0) + amount;
    acc.days[type][entry.date] = (acc.days[type][entry.date] || 0) + amount;
    return acc;
  }, {
    categories: { income: {}, expense: {} },
    days: { income: {}, expense: {} },
  });

  const topCategory = (type) => {
    const pairs = Object.entries(aggregates.categories[type]);
    if (!pairs.length) return 'None';
    return pairs.sort((a, b) => b[1] - a[1])[0][0];
  };
  const topDay = (type) => {
    const pairs = Object.entries(aggregates.days[type]);
    if (!pairs.length) return 'None';
    const [date, amount] = pairs.sort((a, b) => b[1] - a[1])[0];
    return `${formatEntryDay(date)} - Rs ${fmt(amount)}`;
  };

  const netSavings = totals.savings;
  const savingsRate = totals.income > 0 && netSavings > 0 ? Math.round((netSavings / totals.income) * 100) : 0;
  const lossAmount = netSavings < 0 ? Math.abs(netSavings) : 0;
  const savingsSummary = lossAmount > 0 ? `Loss: Rs ${fmt(lossAmount)}` : `${savingsRate}%`;
  const incomeRows = buildCategoryRows(aggregates.categories.income);
  const expenseRows = buildCategoryRows(aggregates.categories.expense);

  return {
    monthLabel: formatMonth(month, year),
    entries: monthlyEntries,
    totalIncome: totals.income,
    totalExpenses: totals.expense,
    netSavings,
    savingsRate,
    lossAmount,
    savingsSummary,
    entryCount: monthlyEntries.length,
    highestExpenseCategory: topCategory('expense'),
    highestIncomeCategory: topCategory('income'),
    bestEarningDay: topDay('income'),
    highestExpenseDay: topDay('expense'),
    incomeBreakdown: aggregates.categories.income,
    expenseBreakdown: aggregates.categories.expense,
    incomeRows,
    expenseRows,
  };
}

function SkeletonBlock({ height, width = '100%', style }) {
  return <View style={[s.skeletonBlock, { height, width }, style]} />;
}

function LoadingState() {
  return (
    <>
      <View style={s.selectorCard}>
        <SkeletonBlock height={14} width={120} />
        <SkeletonBlock height={28} width={170} style={{ marginTop: 12 }} />
      </View>
      <View style={s.previewCard}>
        <SkeletonBlock height={18} width={180} />
        <View style={s.metricGrid}>
          {[0, 1, 2, 3].map((item) => (
            <SkeletonBlock key={item} height={76} style={{ flex: 1, minWidth: '46%', borderRadius: 18 }} />
          ))}
        </View>
      </View>
      <View style={s.previewCard}>
        <SkeletonBlock height={18} width={150} />
        <SkeletonBlock height={112} style={{ marginTop: 18, borderRadius: 20 }} />
      </View>
    </>
  );
}

function EmptyIllustration() {
  return (
    <View style={s.emptyIllustration}>
      <View style={s.emptyGlow} />
      <View style={s.documentShape}>
        <View style={s.docLineWide} />
        <View style={s.docLine} />
        <View style={s.docChartRow}>
          <View style={[s.docBar, { height: 30, backgroundColor: '#4ade8050' }]} />
          <View style={[s.docBar, { height: 48, backgroundColor: '#c0c1ff60' }]} />
          <View style={[s.docBar, { height: 24, backgroundColor: '#f8717150' }]} />
        </View>
      </View>
      <View style={s.emptyIconBadge}>
        <Feather name="file-text" size={24} color={C.primary} />
      </View>
    </View>
  );
}

function MetricCard({ label, value, color, icon }) {
  return (
    <View style={s.metricCard}>
      <View style={[s.metricIcon, { backgroundColor: `${color}18` }]}>
        <Feather name={icon} size={15} color={color} />
      </View>
      <Text style={s.metricLabel}>{label}</Text>
      <Text style={[s.metricValue, { color }]}>{value}</Text>
    </View>
  );
}

function ProfileSummary({ profile, profileImage, reportPreferences }) {
  const name = profile?.name || 'Driver';
  const meta = getReportMeta(profile, reportPreferences);
  const showPhoto = reportPreferences?.showProfilePhoto !== false;

  return (
    <View style={s.profileStrip}>
      {showPhoto && profileImage ? (
        <Image source={{ uri: profileImage }} style={s.profilePhoto} />
      ) : (
        <View style={s.profileInitials}>
          <Text style={s.profileInitialsText}>{getInitials(name)}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={s.profileName}>{name}</Text>
        {meta ? <Text style={s.profileMeta}>{meta}</Text> : null}
      </View>
    </View>
  );
}

function ComparisonVisual({ income, expense }) {
  const max = Math.max(1, income, expense);
  const incomePct = Math.max(4, (income / max) * 100);
  const expensePct = Math.max(4, (expense / max) * 100);

  return (
    <View style={s.visualCard}>
      <View style={s.visualHeader}>
        <Text style={s.visualTitle}>Income vs Expense</Text>
        <Text style={s.visualSub}>Actual month data</Text>
      </View>

      <View style={s.barGroup}>
        <View style={s.barTopRow}>
          <Text style={s.barLabel}>Income</Text>
          <Text style={[s.barAmount, { color: C.income }]}>Rs {fmt(income)}</Text>
        </View>
        <View style={s.barTrack}>
          <View style={[s.barFill, { width: `${incomePct}%`, backgroundColor: C.income }]} />
        </View>
      </View>

      <View style={s.barGroup}>
        <View style={s.barTopRow}>
          <Text style={s.barLabel}>Expenses</Text>
          <Text style={[s.barAmount, { color: C.expense }]}>Rs {fmt(expense)}</Text>
        </View>
        <View style={s.barTrack}>
          <View style={[s.barFill, { width: `${expensePct}%`, backgroundColor: C.expense }]} />
        </View>
      </View>
    </View>
  );
}

function ReportImageSvg({ svgRef, report, profile, profileImage, reportPreferences }) {
  const name = profile?.name || 'Driver';
  const meta = getReportMeta(profile, reportPreferences);
  const showPhoto = reportPreferences?.showProfilePhoto !== false;
  const initials = getInitials(name);
  const reportHeight = getReportImageHeight(report);
  const expenseSectionY = 730;
  const rowH = 98;
  const sectionHeaderH = 112;
  const expenseSectionH = sectionHeaderH + Math.max(1, report.expenseRows.length) * rowH;
  const incomeSectionY = expenseSectionY + expenseSectionH + 30;
  const incomeSectionH = sectionHeaderH + Math.max(1, report.incomeRows.length) * rowH;
  const statsY = incomeSectionY + incomeSectionH + 30;
  const footerY = reportHeight - 132;

  const renderBreakdownSection = (title, rows, total, y, color) => {
    const totalLabel = `Total Rs ${fmt(total)}`;
    return (
      <G key={title}>
        <Rect x={88} y={y} width={904} height={sectionHeaderH + Math.max(1, rows.length) * rowH} rx={34} fill="#172235" stroke="#1e293b" strokeWidth={2} />
        <Rect x={128} y={y + 40} width={8} height={30} rx={4} fill={color} />
        <SvgText x={152} y={y + 67} fill="#cbd5e1" fontSize={24} fontWeight="900" letterSpacing={0.8}>
          {title}
        </SvgText>
        <SvgText x={912} y={y + 67} fill={color} fontSize={18} fontWeight="900" textAnchor="end">
          {totalLabel}
        </SvgText>
        {rows.length ? rows.map((item, index) => {
        const rowY = y + 136 + index * rowH;
        const trackW = 720;
        const barW = Math.max(10, Math.round((item.percent / 100) * trackW));
        return (
          <G key={`${title}-${item.name}`}>
            <Rect x={118} y={rowY - 54} width={844} height={84} rx={18} fill="#0f172a" opacity={0.62} />
            <Circle cx={148} cy={rowY - 24} r={10} fill={item.color || color} />
            <SvgText x={172} y={rowY - 16} fill="#e2e8f0" fontSize={20} fontWeight="800">
              {clipText(item.name, 24)}
            </SvgText>
            <SvgText x={172} y={rowY + 14} fill="#f8fafc" fontSize={19} fontWeight="900">
              Rs {fmt(item.value)}
            </SvgText>
            <Rect x={786} y={rowY - 40} width={148} height={36} rx={18} fill="#ffffff10" />
            <SvgText x={860} y={rowY - 16} fill={item.color || color} fontSize={18} fontWeight="900" textAnchor="middle">
              {item.percent}%
            </SvgText>
            <Rect x={172} y={rowY + 28} width={trackW} height={12} rx={6} fill="#ffffff12" />
            <Rect x={172} y={rowY + 28} width={barW} height={12} rx={6} fill={item.color || color} />
          </G>
        );
        }) : (
          <SvgText x={540} y={y + 148} fill="#64748b" fontSize={22} fontWeight="800" textAnchor="middle">
            No records in this section
          </SvgText>
        )}
      </G>
    );
  };

  return (
    <Svg
      ref={svgRef}
      width={EXPORT_WIDTH}
      height={reportHeight}
      viewBox={`0 0 ${EXPORT_WIDTH} ${reportHeight}`}
      style={[s.hiddenReport, { height: reportHeight }]}
    >
      <Defs>
        <LinearGradient id="reportBg" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#07111f" />
          <Stop offset="1" stopColor="#0f1117" />
        </LinearGradient>
        <LinearGradient id="reportAccent" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#c0c1ff" stopOpacity="0.24" />
          <Stop offset="1" stopColor="#818cf8" stopOpacity="0.08" />
        </LinearGradient>
      </Defs>

      <Rect width={EXPORT_WIDTH} height={reportHeight} fill="url(#reportBg)" />
      <Circle cx={930} cy={120} r={220} fill="#818cf8" opacity={0.08} />
      <Circle cx={110} cy={reportHeight - 110} r={260} fill="#10b981" opacity={0.07} />

      <Rect x={44} y={44} width={992} height={reportHeight - 88} rx={58} fill="#111827" stroke="#334155" strokeWidth={2} />
      <Rect x={88} y={88} width={904} height={176} rx={38} fill="#172235" stroke="#334155" strokeWidth={2} />
      <Rect x={88} y={88} width={904} height={176} rx={38} fill="url(#reportAccent)" />

      {showPhoto && profileImage ? (
        <SvgImage href={{ uri: profileImage }} x={124} y={124} width={88} height={88} preserveAspectRatio="xMidYMid slice" />
      ) : (
        <>
          <Circle cx={168} cy={168} r={44} fill="#7c3aed" stroke="#c0c1ff" strokeOpacity={0.28} strokeWidth={2} />
          <SvgText x={168} y={179} fill="#ffffff" fontSize={34} fontWeight="800" textAnchor="middle">
            {initials}
          </SvgText>
        </>
      )}

      <SvgText x={244} y={154} fill="#e2e2eb" fontSize={36} fontWeight="800">
        {clipText(name, 28)}
      </SvgText>
      {meta ? (
        <SvgText x={244} y={196} fill="#c7c4d7" fontSize={22} fontWeight="700">
          {clipText(meta, 40)}
        </SvgText>
      ) : null}
      <SvgText x={920} y={144} fill="#908fa0" fontSize={19} fontWeight="800" textAnchor="end">
        STATEMENT PERIOD
      </SvgText>
      <SvgText x={920} y={188} fill="#a5b4fc" fontSize={30} fontWeight="900" textAnchor="end">
        {report.monthLabel}
      </SvgText>

      <Line x1={88} x2={992} y1={304} y2={304} stroke="#334155" strokeWidth={2} />

      <SvgText x={104} y={364} fill="#f8fafc" fontSize={42} fontWeight="900">
        RideExpense Monthly Ledger
      </SvgText>
      <SvgText x={104} y={406} fill="#64748b" fontSize={22} fontWeight="700">
        Export Center Financial Statement
      </SvgText>

      {[
        ['Income', `Rs ${fmt(report.totalIncome)}`, C.income, 88],
        ['Expenses', `Rs ${fmt(report.totalExpenses)}`, C.expense, 390],
        ['Net Savings', `Rs ${fmt(report.netSavings)}`, C.primary, 692],
      ].map(([label, value, color, x]) => (
        <G key={label}>
          <Rect x={x} y={462} width={260} height={154} rx={28} fill="#172235" stroke="#334155" strokeWidth={2} />
          <SvgText x={x + 28} y={514} fill="#94a3b8" fontSize={18} fontWeight="900">
            {label}
          </SvgText>
          <SvgText x={x + 28} y={570} fill={color} fontSize={label === 'Net Savings' ? 28 : 32} fontWeight="900">
            {clipText(value, 17)}
          </SvgText>
        </G>
      ))}

      {renderBreakdownSection('EXPENSE BREAKDOWN', report.expenseRows, report.totalExpenses, expenseSectionY, C.expense)}
      {renderBreakdownSection('INCOME BREAKDOWN', report.incomeRows, report.totalIncome, incomeSectionY, C.income)}

      <Rect x={88} y={statsY} width={904} height={326} rx={28} fill="#172235" stroke="#334155" strokeWidth={2} />
      <SvgText x={128} y={statsY + 58} fill="#cbd5e1" fontSize={25} fontWeight="900" letterSpacing={1.4}>
        QUICK STATISTICS
      </SvgText>
      {[
        ['TOTAL ENTRIES', String(report.entryCount), 128, statsY + 128],
        ['SAVINGS', report.savingsSummary, 496, statsY + 128],
        ['TOP EXPENSE', report.highestExpenseCategory, 128, statsY + 216],
        ['TOP INCOME', report.highestIncomeCategory, 496, statsY + 216],
        ['BEST EARNING DAY', report.bestEarningDay, 128, statsY + 294],
        ['HIGHEST EXPENSE DAY', report.highestExpenseDay, 496, statsY + 294],
      ].map(([label, value, x, y]) => (
        <G key={label}>
          <SvgText x={x} y={y - 32} fill="#64748b" fontSize={16} fontWeight="900">
            {label}
          </SvgText>
          <SvgText x={x} y={y} fill="#e2e2eb" fontSize={22} fontWeight="900">
            {clipText(value, 26)}
          </SvgText>
        </G>
      ))}

      <Line x1={88} x2={992} y1={footerY} y2={footerY} stroke="#334155" strokeWidth={2} />
      <SvgText x={EXPORT_WIDTH / 2} y={footerY + 58} fill="#94a3b8" fontSize={22} fontWeight="900" textAnchor="middle" letterSpacing={0}>
        RideXpense
      </SvgText>
    </Svg>
  );
}

function BreakdownBarCard({ title, rows, emptyTitle, emptyDescription, accent }) {
  const total = rows.reduce((sum, item) => sum + item.value, 0);
  const isIncome = title.toLowerCase().includes('income');

  return (
    <View style={s.breakdownCard}>
      <View style={s.visualHeader}>
        <View style={s.breakdownTitleRow}>
          <View style={[s.breakdownTitleIcon, { backgroundColor: `${accent}18` }]}>
            <Feather name={isIncome ? 'trending-up' : 'trending-down'} size={16} color={accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.visualTitle}>{title}</Text>
            <Text style={s.visualSub}>All categories by amount</Text>
          </View>
          <Text style={[s.breakdownTotal, { color: accent }]}>Rs {fmt(total)}</Text>
        </View>
      </View>

      {total > 0 ? (
        <View style={s.breakdownList}>
          {rows.map((item) => (
            <View key={item.name} style={s.breakdownRow}>
              <View style={[s.categoryIcon, { backgroundColor: `${item.color || accent}20` }]}>
                <Feather name={isIncome ? 'plus' : 'minus'} size={15} color={item.color || accent} />
              </View>
              <View style={s.breakdownInfo}>
                <View style={s.breakdownTopRow}>
                  <Text style={s.legendName}>{item.name}</Text>
                  <View style={s.breakdownNumbers}>
                    <Text style={s.legendAmount}>Rs {fmt(item.value)}</Text>
                    <Text style={[s.legendValue, { color: item.color || accent }]}>{item.percent}%</Text>
                  </View>
                </View>
                <View style={s.progressTrack}>
                  <View style={[s.progressFill, { width: `${Math.max(3, item.percent)}%`, backgroundColor: item.color || accent }]} />
                </View>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View style={s.breakdownEmpty}>
          <View style={[s.breakdownEmptyIcon, { backgroundColor: `${accent}18` }]}>
            <Feather name="pie-chart" size={24} color={accent} />
          </View>
          <Text style={s.breakdownEmptyTitle}>{emptyTitle}</Text>
          <Text style={s.breakdownEmptyText}>{emptyDescription}</Text>
        </View>
      )}
    </View>
  );
}

function BreakdownCharts({ incomeRows, expenseRows }) {
  return (
    <View style={s.breakdownGrid}>
      <BreakdownBarCard
        title="Expense Breakdown"
        rows={expenseRows}
        accent={C.expense}
        emptyTitle="No expenses this month"
        emptyDescription="Expense categories will appear here once you log spending."
      />
      <BreakdownBarCard
        title="Income Breakdown"
        rows={incomeRows}
        accent={C.income}
        emptyTitle="No income this month"
        emptyDescription="Income categories will appear here once you log earnings."
      />
    </View>
  );
}

export default function ExportScreen({ navigation, route }) {
  const { selectedMonth, selectedYear } = useContext(MonthContext);
  const { profile, profileImage, reportPreferences } = useProfile();
  const [entries, setEntries] = useState([]);
  const [month, setMonth] = useState(
    Number.isInteger(route?.params?.month) ? route.params.month : selectedMonth,
  );
  const [year, setYear] = useState(
    Number.isInteger(route?.params?.year) ? route.params.year : selectedYear,
  );
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSharing, setIsSharing] = useState(false);
  const [renderReportImage, setRenderReportImage] = useState(false);
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const loadingTimer = useRef(null);
  const exportSvgRef = useRef(null);
  const exportCacheRef = useRef(null);
  const hasLoadedEntries = useRef(false);

  useEffect(() => {
    if (Number.isInteger(route?.params?.month) && Number.isInteger(route?.params?.year)) {
      setMonth(route.params.month);
      setYear(route.params.year);
    }
  }, [route?.params?.month, route?.params?.year]);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!hasLoadedEntries.current) {
      setIsLoading(true);
    }
    if (loadingTimer.current) clearTimeout(loadingTimer.current);

    AsyncStorage.getItem('rt_entries')
      .then((stored) => {
        if (!active) return;
        setEntries(stored ? JSON.parse(stored) : []);
      })
      .catch(() => {
        if (!active) return;
        setEntries([]);
      })
      .finally(() => {
        if (!active) return;
        hasLoadedEntries.current = true;
        setIsLoading(false);
      });

    return () => {
      active = false;
      if (loadingTimer.current) clearTimeout(loadingTimer.current);
    };
  }, []));

  const report = useMemo(() => buildReport(entries, month, year), [entries, month, year]);
  const hasEntries = report.entryCount > 0;
  const exportCacheKey = useMemo(() => JSON.stringify({
    layoutVersion: REPORT_LAYOUT_VERSION,
    month,
    year,
    entryCount: report.entryCount,
    totalIncome: report.totalIncome,
    totalExpenses: report.totalExpenses,
    netSavings: report.netSavings,
    savingsSummary: report.savingsSummary,
    highestExpenseCategory: report.highestExpenseCategory,
    highestIncomeCategory: report.highestIncomeCategory,
    bestEarningDay: report.bestEarningDay,
    highestExpenseDay: report.highestExpenseDay,
    incomeRows: report.incomeRows.map(({ name, value, percent }) => ({ name, value, percent })),
    expenseRows: report.expenseRows.map(({ name, value, percent }) => ({ name, value, percent })),
    name: profile?.name || 'Driver',
    vehicle: profile?.vehicle || 'car',
    platform: getPlatform(profile),
    profileImage: profileImage || '',
    reportPreferences,
  }), [
    month,
    profile,
    profileImage,
    report.bestEarningDay,
    report.entryCount,
    report.expenseRows,
    report.highestExpenseCategory,
    report.highestExpenseDay,
    report.highestIncomeCategory,
    report.incomeRows,
    report.netSavings,
    report.savingsSummary,
    report.totalExpenses,
    report.totalIncome,
    reportPreferences,
    year,
  ]);

  useEffect(() => {
    if (isLoading) {
      contentOpacity.setValue(0);
      return undefined;
    }

    contentOpacity.setValue(0);
    Animated.timing(contentOpacity, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();

    return undefined;
  }, [contentOpacity, isLoading, report.monthLabel]);

  const handleSelectMonth = useCallback((nextMonth, nextYear) => {
    setShowMonthPicker(false);
    setIsLoading(true);
    setMonth(nextMonth);
    setYear(nextYear);
    if (loadingTimer.current) clearTimeout(loadingTimer.current);
    loadingTimer.current = setTimeout(() => setIsLoading(false), 180);
  }, []);

  const handleAddEntry = useCallback(() => {
    const addDate = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    navigation.navigate('Main', {
      screen: 'Add',
      params: {
        exportMonthDate: addDate,
        exportMonthToken: `${year}-${month}-${Date.now()}`,
        source: 'export-empty-state',
      },
    });
  }, [month, navigation, year]);

  const ensureReportImage = useCallback(async () => {
    if (!hasEntries) {
      throw new Error('No records available for this month');
    }

    const cached = exportCacheRef.current;
    if (cached?.key === exportCacheKey && cached?.uri) {
      const cachedFile = new FileSystem.File(cached.uri);
      if (cachedFile.exists) return cached;
    }

    if (!FileSystem.Paths?.document) {
      throw new Error('Device storage is not available');
    }

    const reportDir = new FileSystem.Directory(FileSystem.Paths.document, REPORT_DIR_NAME);
    if (!reportDir.exists) {
      reportDir.create({ intermediates: true, idempotent: true });
    }

    const fileName = getFileName(month, year, exportCacheKey);
    const file = new FileSystem.File(reportDir, fileName);
    setRenderReportImage(true);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const base64 = await new Promise((resolve, reject) => {
      if (!exportSvgRef.current?.toDataURL) {
        reject(new Error('Report renderer is not ready yet'));
        return;
      }

      exportSvgRef.current.toDataURL((data) => {
        if (data) resolve(data);
        else reject(new Error('Unable to generate report image'));
      }, { width: EXPORT_WIDTH, height: getReportImageHeight(report) });
    });

    const jpg = await ImageManipulator.manipulateAsync(
      `data:image/png;base64,${base64}`,
      [],
      {
        compress: 0.94,
        format: ImageManipulator.SaveFormat.JPEG,
      }
    );

    if (file.exists) {
      file.delete();
    }
    new FileSystem.File(jpg.uri).copy(file);
    setRenderReportImage(false);

    if (!file.exists) {
      throw new Error('Unable to save the generated report image');
    }

    const nextCache = {
      key: exportCacheKey,
      uri: file.uri,
      fileName,
    };
    exportCacheRef.current = nextCache;
    return nextCache;
  }, [exportCacheKey, hasEntries, month, report, year]);

  const handleShareReport = useCallback(async () => {
    try {
      setIsSharing(true);
      const result = await ensureReportImage();
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        throw new Error('Native sharing is not available on this device');
      }
      await Sharing.shareAsync(result.uri, {
        dialogTitle: `Share ${result.fileName}`,
        mimeType: 'image/jpeg',
        UTI: 'public.jpeg',
      });
    } catch (error) {
      Alert.alert('Share failed', error?.message || 'Unable to share this report right now.');
    } finally {
      setRenderReportImage(false);
      setIsSharing(false);
    }
  }, [ensureReportImage]);

  return (
    <SafeAreaView style={s.safeArea}>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.hero}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={s.backButton} hitSlop={10}>
            <Feather name="arrow-left" size={22} color={C.textPrimary} />
          </TouchableOpacity>
          <View style={s.heroText}>
            <Text style={s.title}>Export Center</Text>
            <Text style={s.subtitle}>Create and share beautiful monthly reports</Text>
          </View>
        </View>

        {isLoading ? (
          <LoadingState />
        ) : (
          <Animated.View style={{ opacity: contentOpacity }}>
            <TouchableOpacity activeOpacity={0.88} style={s.selectorCard} onPress={() => setShowMonthPicker(true)}>
              <View>
                <Text style={s.selectorLabel}>Reporting Month</Text>
                <Text style={s.selectorValue}>{formatMonth(month, year)}</Text>
              </View>
              <View style={s.selectorIcon}>
                <Feather name="chevron-down" size={20} color={C.primary} />
              </View>
            </TouchableOpacity>

            {!hasEntries ? (
              <View style={s.emptyState}>
                <EmptyIllustration />
                <Text style={s.emptyTitle}>No records available for this month</Text>
                <Text style={s.emptyDescription}>
                  It looks like you haven't logged any income or expenses for this month yet.
                </Text>
                <TouchableOpacity activeOpacity={0.88} style={[s.primaryButton, s.emptyCtaButton]} onPress={handleAddEntry}>
                  <Feather name="plus" size={18} color="#0d0096" />
                  <Text style={s.primaryButtonText}>Add Entry</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={s.previewCard}>
                  <View style={s.previewTop}>
                    <View>
                      <Text style={s.previewEyebrow}>Monthly Statement</Text>
                      <Text style={s.previewTitle}>{report.monthLabel}</Text>
                    </View>
                    <View style={s.statusPill}>
                      <Feather name="check-circle" size={14} color={C.income} />
                      <Text style={s.statusText}>Ready</Text>
                    </View>
                  </View>

                  <ProfileSummary
                    profile={profile}
                    profileImage={profileImage}
                    reportPreferences={reportPreferences}
                  />

                  <View style={s.metricGrid}>
                    <MetricCard label="Total Income" value={`Rs ${fmt(report.totalIncome)}`} color={C.income} icon="trending-up" />
                    <MetricCard label="Total Expenses" value={`Rs ${fmt(report.totalExpenses)}`} color={C.expense} icon="trending-down" />
                    <MetricCard label="Net Savings" value={`Rs ${fmt(report.netSavings)}`} color={C.primary} icon="pie-chart" />
                    <MetricCard
                      label={report.lossAmount > 0 ? 'Loss' : 'Savings Rate'}
                      value={report.lossAmount > 0 ? `Rs ${fmt(report.lossAmount)}` : `${report.savingsRate}%`}
                      color={report.lossAmount > 0 ? C.expense : C.primaryDeep}
                      icon={report.lossAmount > 0 ? 'alert-triangle' : 'percent'}
                    />
                  </View>

                  <View style={s.detailList}>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Total Entries</Text>
                      <Text style={s.detailValue}>{report.entryCount}</Text>
                    </View>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Highest Expense Category</Text>
                      <Text style={s.detailValue}>{report.highestExpenseCategory}</Text>
                    </View>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Highest Income Category</Text>
                      <Text style={s.detailValue}>{report.highestIncomeCategory}</Text>
                    </View>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Best Earning Day</Text>
                      <Text style={s.detailValue}>{report.bestEarningDay}</Text>
                    </View>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Highest Expense Day</Text>
                      <Text style={s.detailValue}>{report.highestExpenseDay}</Text>
                    </View>
                  </View>
                </View>

                <BreakdownCharts incomeRows={report.incomeRows} expenseRows={report.expenseRows} />

                <View style={s.footerCard}>
                  <Text style={s.footerMonth}>Generated: {report.monthLabel}</Text>
                  <Text style={s.footerTitle}>RideExpense Monthly Ledger</Text>
                </View>

                <View style={s.actions}>
                  <TouchableOpacity activeOpacity={0.88} style={s.primaryButton} onPress={handleShareReport} disabled={isSharing}>
                    <Feather name="share-2" size={18} color="#0d0096" />
                    <Text style={s.primaryButtonText}>{isSharing ? 'Preparing...' : 'Share Report'}</Text>
                  </TouchableOpacity>
                </View>

                {renderReportImage ? (
                  <ReportImageSvg
                    svgRef={exportSvgRef}
                    report={report}
                    profile={profile}
                    profileImage={profileImage}
                    reportPreferences={reportPreferences}
                  />
                ) : null}
              </>
            )}
          </Animated.View>
        )}
      </ScrollView>

      <MonthYearPickerModal
        visible={showMonthPicker}
        selectedMonth={month}
        selectedYear={year}
        onClose={() => setShowMonthPicker(false)}
        onSelect={handleSelectMonth}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 110 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.border,
  },
  heroText: { flex: 1 },
  title: { color: C.textPrimary, fontSize: 20, fontWeight: '800' },
  subtitle: { marginTop: 4, color: C.textMuted, fontSize: 12, lineHeight: 18 },
  selectorCard: {
    minHeight: 92,
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
    backgroundColor: 'rgba(30,31,38,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(192,193,255,0.16)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectorLabel: { color: C.textDim, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  selectorValue: { marginTop: 8, color: C.textPrimary, fontSize: 20, fontWeight: '800' },
  selectorIcon: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(192,193,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(192,193,255,0.2)',
  },
  previewCard: {
    minHeight: 330,
    borderRadius: 28,
    padding: 18,
    marginBottom: 14,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  previewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  previewEyebrow: { color: C.primary, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  previewTitle: { marginTop: 5, color: C.textPrimary, fontSize: 20, fontWeight: '800' },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(74,222,128,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(74,222,128,0.2)',
  },
  statusText: { color: C.income, fontSize: 12, fontWeight: '800' },
  profileStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 16,
    padding: 12,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  profilePhoto: { width: 48, height: 48, borderRadius: 24 },
  profileInitials: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surfaceHigh,
    borderWidth: 1,
    borderColor: 'rgba(192,193,255,0.22)',
  },
  profileInitialsText: { color: C.primary, fontSize: 16, fontWeight: '800' },
  profileName: { color: C.textPrimary, fontSize: 15, fontWeight: '800' },
  profileMeta: { marginTop: 3, color: C.textMuted, fontSize: 12, fontWeight: '600' },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 18 },
  metricCard: {
    flex: 1,
    minWidth: '46%',
    minHeight: 96,
    borderRadius: 20,
    padding: 14,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.border,
  },
  metricIcon: { width: 30, height: 30, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  metricLabel: { marginTop: 10, color: C.textDim, fontSize: 11, fontWeight: '700' },
  metricValue: { marginTop: 5, fontSize: 17, fontWeight: '800' },
  detailList: { marginTop: 16, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.03)', overflow: 'hidden' },
  detailRow: {
    minHeight: 46,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
    gap: 12,
  },
  detailLabel: { flex: 1, color: C.textDim, fontSize: 12, fontWeight: '600' },
  detailValue: { color: C.textPrimary, fontSize: 13, fontWeight: '800', textAlign: 'right' },
  visualCard: {
    minHeight: 184,
    borderRadius: 26,
    padding: 18,
    marginBottom: 14,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.border,
  },
  visualHeader: { marginBottom: 18 },
  visualTitle: { color: C.textPrimary, fontSize: 16, fontWeight: '800' },
  visualSub: { marginTop: 4, color: C.textDim, fontSize: 12 },
  barGroup: { marginBottom: 16 },
  barTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  barLabel: { color: C.textMuted, fontSize: 13, fontWeight: '700' },
  barAmount: { fontSize: 13, fontWeight: '800' },
  barTrack: { height: 14, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.06)', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 999 },
  breakdownGrid: { gap: 14, marginBottom: 14 },
  breakdownCard: {
    minHeight: 220,
    borderRadius: 26,
    padding: 18,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.border,
  },
  breakdownTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  breakdownTitleIcon: {
    width: 36,
    height: 36,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownTotal: { maxWidth: 116, fontSize: 13, fontWeight: '900', textAlign: 'right' },
  breakdownList: { gap: 10 },
  breakdownRow: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.035)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.055)',
  },
  categoryIcon: {
    width: 34,
    height: 34,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownInfo: { flex: 1, minWidth: 0 },
  breakdownTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  breakdownNumbers: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  legendName: { flex: 1, minWidth: 0, color: C.textMuted, fontSize: 13, fontWeight: '700' },
  legendAmount: { color: C.textPrimary, fontSize: 12, fontWeight: '900' },
  legendValue: {
    minWidth: 42,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    fontSize: 11,
    fontWeight: '900',
    textAlign: 'center',
  },
  progressTrack: { height: 9, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.06)', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  breakdownEmpty: {
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  breakdownEmptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownEmptyTitle: { marginTop: 12, color: C.textPrimary, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  breakdownEmptyText: { marginTop: 6, color: C.textDim, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  footerCard: {
    borderRadius: 22,
    padding: 16,
    marginBottom: 14,
    backgroundColor: 'rgba(192,193,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(192,193,255,0.16)',
  },
  footerMonth: { color: C.textDim, fontSize: 12, fontWeight: '700' },
  footerTitle: { marginTop: 6, color: C.textPrimary, fontSize: 16, fontWeight: '800' },
  actions: { gap: 10, marginBottom: 4 },
  primaryButton: {
    height: 54,
    borderRadius: 18,
    backgroundColor: C.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
  },
  emptyCtaButton: { alignSelf: 'center', minWidth: 150 },
  primaryButtonText: { color: '#0d0096', fontSize: 15, fontWeight: '800' },
  emptyState: {
    minHeight: 520,
    borderRadius: 28,
    padding: 20,
    alignItems: 'center',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  emptyIllustration: { width: '100%', height: 230, alignItems: 'center', justifyContent: 'center' },
  emptyGlow: {
    position: 'absolute',
    width: 176,
    height: 176,
    borderRadius: 88,
    backgroundColor: 'rgba(192,193,255,0.12)',
  },
  documentShape: {
    width: 142,
    height: 172,
    borderRadius: 26,
    padding: 18,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: 'rgba(192,193,255,0.2)',
  },
  docLineWide: { width: '76%', height: 10, borderRadius: 999, backgroundColor: 'rgba(226,226,235,0.16)' },
  docLine: { width: '52%', height: 8, borderRadius: 999, marginTop: 10, backgroundColor: 'rgba(226,226,235,0.1)' },
  docChartRow: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 20 },
  docBar: { flex: 1, borderRadius: 999 },
  emptyIconBadge: {
    position: 'absolute',
    bottom: 26,
    right: '25%',
    width: 58,
    height: 58,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surfaceHigh,
    borderWidth: 1,
    borderColor: 'rgba(192,193,255,0.18)',
  },
  emptyTitle: { marginTop: 8, color: C.textPrimary, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  emptyDescription: { marginTop: 10, marginBottom: 22, color: C.textMuted, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  hiddenReport: {
    position: 'absolute',
    left: -12000,
    top: 0,
    width: EXPORT_WIDTH,
    height: EXPORT_BASE_HEIGHT,
  },
  skeletonBlock: { backgroundColor: '#262830', borderRadius: 12 },
});
