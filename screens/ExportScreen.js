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
  Modal,
  Pressable,
  TouchableHighlight,
  PanResponder,
  InteractionManager,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import { captureRef } from 'react-native-view-shot';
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
  Path,
} from 'react-native-svg';
import MonthYearPickerModal from '../components/MonthYearPickerModal';
import { MonthContext } from '../context/MonthContext';
import { useProfile } from '../context/ProfileContext';
import { useNotifications } from '../context/NotificationContext';
import { calculateTotals, getMonthlyEntries } from '../utils/analytics';
import { getCategoryColor } from '../utils/colors';
import { triggerPushNotification } from '../utils/notifications';

const C = {
  bg: '#0f1117',
  surface: '#1e1f26',
  surfaceLow: '#191b22',
  surfaceHigh: '#282a30',
  border: '#2a2c33',
  primary: '#c0c1ff',
  primaryDeep: '#818cf8',
  income: '#4de082',
  expense: '#ffb4ab',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
  error: '#ffb4ab',
};

const EXPORT_WIDTH = 1080;
const EXPORT_BASE_HEIGHT = 1380;
const REPORT_DIR_NAME = 'RideXpenseReports';
const REPORT_LAYOUT_VERSION = 'preview-aligned-bars-v8';

function formatMonth(month, year) {
  return new Date(year, month, 1).toLocaleString('en', { month: 'long', year: 'numeric' });
}

function formatMonthName(month, year) {
  return new Date(year, month, 1).toLocaleString('en', { month: 'long' });
}

function getMonthName(year, month) {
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
  if (profile?.platforms && Array.isArray(profile.platforms)) {
    return profile.platforms.join(', ');
  }
  const value = profile?.rideApp || profile?.platform || profile?.app;
  return value || '';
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
  return `RideXpense-${formatMonthName(month, year)}-${year}-Report${suffix}.png`;
}

function getReportMeta(profile, preferences) {
  const parts = [];
  if (preferences?.showDriverType !== false) parts.push(getDriverType(profile));
  const platform = getPlatform(profile);
  if (preferences?.showPlatform !== false && platform) {
    parts.push(platform);
  }
  return parts.join(' \u2022 ');
}

function formatEntryDay(dateString) {
  const parsed = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'None';
  return parsed.toLocaleString('en', { month: 'short', day: 'numeric' });
}

function generatePdfHtml(report, profile) {
  const driverType = profile?.vehicle === 'bike' ? 'Bike Driver' : 'Car Driver';
  const platform = profile?.platforms && Array.isArray(profile.platforms) 
    ? profile.platforms.join(', ') 
    : (profile?.rideApp || profile?.platform || profile?.app || 'None');
  
  const generateTableRows = (entries, type) => {
    if (!entries || entries.length === 0) {
      return `<tr><td colspan="4" class="empty-state">No ${type} entries this month</td></tr>`;
    }
    return entries.map(e => `
      <tr>
        <td>${formatEntryDay(e.date)}</td>
        <td>${e.category || 'None'}</td>
        <td>${e.note || ''}</td>
        <td class="amount ${type === 'income' ? 'text-income' : 'text-expense'}">
          ${type === 'expense' ? '-' : ''}Rs ${fmt(e.amount)}
        </td>
      </tr>
    `).join('');
  };

  const incomeEntries = (report.entries || []).filter(e => e.type === 'income');
  const expenseEntries = (report.entries || []).filter(e => e.type === 'expense');

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>RideXpense Monthly Report</title>
      <style>
        :root {
          --bg: #111319; --surface: #1e1f26; --surface-high: #282a30;
          --primary: #c0c1ff; --income: #4de082; --expense: #ffb4ab;
          --text: #e2e2eb; --text-muted: #c7c4d7; --text-dim: #908fa0;
        }
        body { margin: 0; padding: 40px; background-color: var(--bg); color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
        .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid var(--surface-high); padding-bottom: 20px; margin-bottom: 30px; }
        .title { font-size: 32px; font-weight: 800; margin: 0; color: var(--primary); }
        .subtitle { font-size: 16px; color: var(--text-muted); margin-top: 4px; }
        .meta-info { text-align: right; font-size: 14px; color: var(--text-muted); }
        .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 32px; }
        .summary-card { background-color: var(--surface); border: 1px solid var(--surface-high); border-radius: 12px; padding: 16px; }
        .summary-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--text-dim); margin-bottom: 8px; }
        .summary-value { font-size: 24px; font-weight: 700; }
        .text-income { color: var(--income); } .text-expense { color: var(--expense); } .text-primary { color: var(--primary); }
        .section-title { font-size: 18px; font-weight: 600; margin-top: 32px; margin-bottom: 16px; color: var(--text); border-bottom: 1px solid var(--surface-high); padding-bottom: 8px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 32px; background-color: var(--surface); border-radius: 12px; overflow: hidden; }
        th, td { padding: 12px 16px; text-align: left; border-bottom: 1px solid var(--surface-high); }
        th { font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--text-dim); background-color: var(--surface-high); }
        td { font-size: 14px; }
        .amount { text-align: right; font-weight: 600; }
        .empty-state { text-align: center; color: var(--text-dim); padding: 24px; }
        .footer { margin-top: 48px; text-align: center; color: var(--text-dim); font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="header">
        <div><h1 class="title">RideXpense</h1><div class="subtitle">Because Every Drop of Fuel Counts.</div></div>
        <div class="meta-info">
          <div style="font-size: 18px; font-weight: 600; color: #fff; margin-bottom: 4px;">${report.monthLabel}</div>
          <div>${profile?.name || 'Driver'}</div>
          <div>${driverType} &bull; ${platform}</div>
        </div>
      </div>
      <div class="summary-grid">
        <div class="summary-card"><div class="summary-label">Revenue</div><div class="summary-value text-income">Rs ${fmt(report.totalIncome)}</div></div>
        <div class="summary-card"><div class="summary-label">Expenses</div><div class="summary-value text-expense">Rs ${fmt(report.totalExpenses)}</div></div>
        <div class="summary-card"><div class="summary-label">Net Profit</div><div class="summary-value ${report.netSavings >= 0 ? 'text-income' : 'text-expense'}">Rs ${fmt(report.netSavings)}</div></div>
        <div class="summary-card"><div class="summary-label">Entries</div><div class="summary-value text-primary">${report.entryCount || 0}</div></div>
      </div>
      <div class="section-title">Income Entries</div>
      <table>
        <thead><tr><th width="20%">Date</th><th width="30%">Category</th><th width="30%">Note</th><th width="20%" class="amount">Amount</th></tr></thead>
        <tbody>${generateTableRows(incomeEntries, 'income')}</tbody>
      </table>
      <div class="section-title">Expense Entries</div>
      <table>
        <thead><tr><th width="20%">Date</th><th width="30%">Category</th><th width="30%">Note</th><th width="20%" class="amount">Amount</th></tr></thead>
        <tbody>${generateTableRows(expenseEntries, 'expense')}</tbody>
      </table>
      <div class="footer">Generated securely by RideXpense &bull; ${new Date().toLocaleString()}</div>
    </body>
    </html>
  `;
}

function getReportImageHeight(report) {
  return 1420;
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
    <Pressable
      delayPressIn={100}
      style={({ pressed }) => [
        s.metricCard,
        pressed && { backgroundColor: `${color}25`, borderColor: `${color}50` }
      ]}
    >
      <View style={[s.metricIcon, { backgroundColor: `${color}18` }]}>
        <Feather name={icon} size={15} color={color} />
      </View>
      <Text style={s.metricLabel}>{label}</Text>
      <Text style={[s.metricValue, { color }]}>{value}</Text>
    </Pressable>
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
          {rows.map((item, index) => (
            <View key={`${item.name}-${index}`} style={s.breakdownRow}>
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

function ReportImageSvg({ svgRef, report }) {
  const reportHeight = 1420;
  
  // Tailwind/HTML Colors mapped
  const c = {
    bg: '#0f1117',
    primary: '#272854',
    secondary: '#60a5fa',
    tertiary: '#4ade80',
    error: '#f87171',
    surfaceHigh: '#1a1d27',
    surfaceLow: '#151821',
    textMain: '#ffffff',
    textMuted: '#94a3b8',
    outline: '#334155',
  };

  const pad = 40;
  const gap = 32;
  const x = 48;
  const cw = 984; // card width
  let currentY = 48; // starting Y

  return (
    <View ref={svgRef} style={[s.hiddenReport, { height: reportHeight }]} collapsable={false} pointerEvents="none">
      <Svg width={EXPORT_WIDTH} height={reportHeight} viewBox={`0 0 ${EXPORT_WIDTH} ${reportHeight}`}>
        
        {/* Base Background */}
        <Rect width={EXPORT_WIDTH} height={reportHeight} fill={c.bg} />
        
        {/* HEADER CARD */}
        {(() => {
          const y = currentY;
          const h = 180;
          currentY += h + gap;
          return (
            <G>
              <Rect x={x} y={y} width={cw} height={h} rx={24} fill={c.surfaceLow} />
              
              <SvgText x={x + pad} y={y + pad + 24} fill={c.textMain} fontSize={36} fontWeight="900" letterSpacing={1}>
                RideXpense Monthly Summary
              </SvgText>
              
              <SvgText x={x + pad} y={y + pad + 70} fill={c.textMuted} fontSize={22} fontWeight="800" textTransform="uppercase" letterSpacing={2}>
                {report.monthLabel} Summary
              </SvgText>
              
              <SvgText x={x + pad} y={y + pad + 110} fill={c.textMuted} fontSize={20} fontStyle="italic">
                Because Every Drop of Fuel Counts.
              </SvgText>
              
              <SvgText x={x + cw - pad - 60} y={y + pad + 12} fill={c.textMuted} fontSize={14} fontWeight="800" textAnchor="middle" letterSpacing={2} textTransform="uppercase">
                STATUS
              </SvgText>
              <Rect x={x + cw - pad - 120} y={y + pad + 24} width={120} height={36} rx={18} fill={c.tertiary} fillOpacity={0.1} stroke={c.tertiary} strokeWidth={1} strokeOpacity={0.2} />
              <SvgText x={x + cw - pad - 60} y={y + pad + 48} fill={c.tertiary} fontSize={14} fontWeight="800" textAnchor="middle" letterSpacing={1} textTransform="uppercase">
                GENERATED
              </SvgText>
            </G>
          );
        })()}

        {/* INCOME CARD */}
        {(() => {
          const y = currentY;
          const h = 180;
          currentY += h + gap;
          return (
            <G>
              <Rect x={x} y={y} width={cw} height={h} rx={24} fill={c.surfaceHigh} />
              <Rect x={x} y={y} width={8} height={h} rx={4} fill={c.tertiary} />
              
              <SvgText x={x + pad} y={y + pad + 16} fill={c.textMuted} fontSize={18} fontWeight="900" letterSpacing={2} textTransform="uppercase">
                TOTAL INCOME
              </SvgText>
              
              <SvgText x={x + pad} y={y + pad + 90} fill={c.textMuted} fontSize={32} fontWeight="900" opacity={0.6}>
                Rs
              </SvgText>
              <SvgText x={x + pad + 45} y={y + pad + 92} fill={c.tertiary} fontSize={72} fontWeight="900" letterSpacing={-2}>
                {fmt(report.totalIncome)}
              </SvgText>
            </G>
          );
        })()}

        {/* EXPENSE & NET PROFIT CARDS */}
        {(() => {
          const y = currentY;
          const h = 160;
          currentY += h + gap;
          const colW = (cw - gap) / 2;
          return (
            <G>
              <Rect x={x} y={y} width={colW} height={h} rx={24} fill={c.surfaceHigh} />
              <Rect x={x} y={y} width={8} height={h} rx={4} fill={c.error} />
              <SvgText x={x + pad} y={y + pad + 16} fill={c.textMuted} fontSize={16} fontWeight="900" letterSpacing={2} textTransform="uppercase">
                EXPENSES
              </SvgText>
              <SvgText x={x + pad} y={y + pad + 80} fill={c.textMuted} fontSize={24} fontWeight="900" opacity={0.6}>Rs</SvgText>
              <SvgText x={x + pad + 38} y={y + pad + 82} fill={c.error} fontSize={52} fontWeight="900" letterSpacing={-1}>
                {fmt(report.totalExpenses)}
              </SvgText>

              <Rect x={x + colW + gap} y={y} width={colW} height={h} rx={24} fill={c.surfaceHigh} />
              <Rect x={x + colW + gap} y={y} width={8} height={h} rx={4} fill={c.secondary} />
              <SvgText x={x + colW + gap + pad} y={y + pad + 16} fill={c.textMuted} fontSize={16} fontWeight="900" letterSpacing={2} textTransform="uppercase">
                NET PROFIT
              </SvgText>
              <SvgText x={x + colW + gap + pad} y={y + pad + 80} fill={c.textMuted} fontSize={24} fontWeight="900" opacity={0.6}>Rs</SvgText>
              <SvgText x={x + colW + gap + pad + 38} y={y + pad + 82} fill={c.secondary} fontSize={52} fontWeight="900" letterSpacing={-1}>
                {fmt(report.netSavings)}
              </SvgText>
            </G>
          );
        })()}

        {/* ENTRIES CARD */}
        {(() => {
          const y = currentY;
          const h = 140;
          currentY += h + gap;
          return (
            <G>
              <Rect x={x} y={y} width={cw} height={h} rx={24} fill={c.surfaceLow} />
              
              <Rect x={x + pad} y={y + pad} width={60} height={60} rx={16} fill={c.secondary} opacity={0.15} />
              <Rect x={x + pad + 15} y={y + pad + 15} width={30} height={30} rx={4} stroke={c.secondary} strokeWidth={2.5} fill="transparent" />
              <Rect x={x + pad + 20} y={y + pad + 27} width={4} height={10} fill={c.secondary} rx={2} />
              <Rect x={x + pad + 26} y={y + pad + 20} width={4} height={17} fill={c.secondary} rx={2} />
              <Rect x={x + pad + 32} y={y + pad + 24} width={4} height={13} fill={c.secondary} rx={2} />

              <SvgText x={x + pad + 80} y={y + pad + 28} fill={c.textMain} fontSize={26} fontWeight="800">
                {report.entryCount} Recorded Entries
              </SvgText>
              <SvgText x={x + pad + 80} y={y + pad + 54} fill={c.textMuted} fontSize={16} fontWeight="700" letterSpacing={1}>
                Income + Expense Transactions
              </SvgText>
              
              {/* Counters */}
              <Circle cx={x + cw - pad - 60} cy={y + h / 2} r={28} fill={c.bg} />
              <Circle cx={x + cw - pad - 60} cy={y + h / 2} r={24} fill={c.tertiary} fillOpacity={0.2} stroke={c.tertiary} strokeWidth={2} />
              <SvgText x={x + cw - pad - 60} y={y + h / 2 + 6} fill={c.tertiary} fontSize={18} fontWeight="900" textAnchor="middle">
                {report.incomeRows?.length || 0}
              </SvgText>

              <Circle cx={x + cw - pad - 20} cy={y + h / 2} r={28} fill={c.bg} />
              <Circle cx={x + cw - pad - 20} cy={y + h / 2} r={24} fill={c.error} fillOpacity={0.2} stroke={c.error} strokeWidth={2} />
              <SvgText x={x + cw - pad - 20} y={y + h / 2 + 6} fill={c.error} fontSize={18} fontWeight="900" textAnchor="middle">
                {report.expenseRows?.length || 0}
              </SvgText>
            </G>
          );
        })()}

        {/* SPENDING CATEGORIES */}
        {(() => {
          const y = currentY;
          const h = 380;
          currentY += h + gap;
          return (
            <G>
              <Rect x={x} y={y} width={cw} height={h} rx={24} fill={c.surfaceLow} />
              
              <Rect x={x + pad} y={y + pad} width={6} height={20} rx={3} fill={c.primary} />
              <SvgText x={x + pad + 20} y={y + pad + 16} fill={c.textMuted} fontSize={18} fontWeight="900" letterSpacing={2} textTransform="uppercase">
                SPENDING CATEGORIES
              </SvgText>
              
              {/* Simple SVG Donut Chart */}
              <G transform={`translate(${x + pad + 150}, ${y + pad + 180}) rotate(-90)`}>
                <Circle cx={0} cy={0} r={100} fill="transparent" stroke={c.surfaceHigh} strokeWidth={28} />
                {(() => {
                  const expenseRows = (report.expenseRows || []).filter(r => r.percent > 0).slice(0, 5);
                  if (expenseRows.length === 0) return null;
                  
                  const C_CIRC = 2 * Math.PI * 100;
                  let currentOffset = 0;
                  const chartColors = [c.primary, c.secondary, c.tertiary, c.error, '#fcd34d'];
                  
                  return expenseRows.map((item, i) => {
                    const dash = (item.percent / 100) * C_CIRC;
                    const strokeDasharray = `${dash} ${C_CIRC}`;
                    const strokeDashoffset = -currentOffset;
                    currentOffset += dash;
                    item.displayColor = chartColors[i % chartColors.length];
                    
                    return (
                      <Circle 
                        key={`${item.name}-${i}`}
                        cx={0} cy={0} r={100} 
                        fill="transparent" 
                        stroke={item.displayColor} 
                        strokeWidth={28}
                        strokeDasharray={strokeDasharray}
                        strokeDashoffset={strokeDashoffset}
                        strokeLinecap="round"
                      />
                    );
                  });
                })()}
              </G>

              {(() => {
                const expenseRows = (report.expenseRows || []).filter(r => r.percent > 0).slice(0, 5);
                if (expenseRows.length > 0) {
                  return (
                    <G>
                      <SvgText x={x + pad + 150} y={y + pad + 165} fill={c.textMuted} fontSize={14} fontWeight="800" textAnchor="middle" textTransform="uppercase" letterSpacing={1}>
                        Largest Category
                      </SvgText>
                      <SvgText x={x + pad + 150} y={y + pad + 195} fill={c.textMain} fontSize={24} fontWeight="900" textAnchor="middle">
                        {clipText(expenseRows[0].name, 12)}
                      </SvgText>
                      <SvgText x={x + pad + 150} y={y + pad + 220} fill={c.secondary} fontSize={18} fontWeight="900" textAnchor="middle">
                        {expenseRows[0].percent}%
                      </SvgText>
                    </G>
                  );
                }
              })()}
              
              {/* Legend */}
              {(() => {
                const expenseRows = (report.expenseRows || []).filter(r => r.percent > 0).slice(0, 5);
                if (expenseRows.length === 0) {
                  return (
                    <SvgText x={x + pad + 400} y={y + pad + 180} fill={c.textMuted} fontSize={18} fontWeight="700">
                      No spending data available.
                    </SvgText>
                  );
                }
                return expenseRows.map((item, index) => {
                  const legY = y + pad + 90 + index * 40;
                  return (
                    <G key={`${item.name}-${index}`}>
                      <Circle cx={x + pad + 400} cy={legY - 6} r={8} fill={item.displayColor || c.primary} />
                      <SvgText x={x + pad + 424} y={legY} fill={c.textMain} fontSize={20} fontWeight="700">
                        {clipText(item.name, 18)}
                      </SvgText>
                      <SvgText x={x + pad + 850} y={legY} fill={c.textMain} fontSize={20} fontWeight="900" textAnchor="end">
                        {item.percent}%
                      </SvgText>
                    </G>
                  );
                });
              })()}
            </G>
          );
        })()}

        {/* FOOTER */}
        <SvgText x={EXPORT_WIDTH / 2} y={reportHeight - 40} fill={c.textMuted} fontSize={16} fontWeight="800" textAnchor="middle" letterSpacing={2} textTransform="uppercase" opacity={0.6}>
          Generated on {new Date().toLocaleString('en', { month: 'long', day: 'numeric', year: 'numeric' })}
        </SvgText>
      </Svg>
    </View>
  );
}


export default function ExportScreen({ navigation, route }) {
  const { selectedMonth, selectedYear } = useContext(MonthContext);
  const { profile, profileImage, reportPreferences } = useProfile();
  const { addSystemNotification, notificationsEnabled } = useNotifications();
  const [entries, setEntries] = useState([]);
  const [month, setMonth] = useState(
    Number.isInteger(route?.params?.month) ? route.params.month : selectedMonth,
  );
  const [year, setYear] = useState(
    Number.isInteger(route?.params?.year) ? route.params.year : selectedYear,
  );
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);
  const [exportHistory, setExportHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSharing, setIsSharing] = useState(false);
  const [renderReportImage, setRenderReportImage] = useState(false);
  const [reportType, setReportType] = useState('pdf');
  const contentOpacity = useRef(new Animated.Value(0)).current;


  const loadingTimer = useRef(null);
  const exportSvgRef = useRef(null);
  const exportCacheRef = useRef(null);
  const hasLoadedEntries = useRef(false);

  const historyPanY = useRef(new Animated.Value(0)).current;
  const historyPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: (evt, gestureState) => {
        return gestureState.dy > 5 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx);
      },
      onMoveShouldSetPanResponder: (evt, gestureState) => {
        return gestureState.dy > 5 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx);
      },
      onPanResponderMove: (evt, gestureState) => {
        if (gestureState.dy > 0) {
          historyPanY.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (evt, gestureState) => {
        if (gestureState.dy > 120 || gestureState.vy > 1.2) {
          Animated.timing(historyPanY, {
            toValue: 800,
            duration: 250,
            useNativeDriver: true
          }).start(() => {
            setShowHistoryModal(false);
          });
        } else {
          Animated.spring(historyPanY, { 
            toValue: 0, 
            useNativeDriver: true,
            bounciness: 8
          }).start();
        }
      }
    })
  ).current;


  useEffect(() => {
    if (Number.isInteger(route?.params?.month) && Number.isInteger(route?.params?.year)) {
      setMonth(route.params.month);
      setYear(route.params.year);
    }
  }, [route?.params?.month, route?.params?.year]);

  useEffect(() => {
    AsyncStorage.getItem('@rt_export_history').then((data) => {
      if (data) {
        try {
          setExportHistory(JSON.parse(data));
        } catch(e) {}
      }
    });
  }, []);

  const addHistoryEntry = useCallback((monthLabel, actionType, status, uri = '') => {
    const uniqueId = `report_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newEntry = {
      id: uniqueId,
      date: new Date().toISOString(),
      monthLabel,
      actionType,
      status,
      uri
    };
    
    setExportHistory(prevHistory => {
      const nextHistory = [newEntry, ...prevHistory];
      AsyncStorage.setItem('@rt_export_history', JSON.stringify(nextHistory)).catch(() => {});
      return nextHistory;
    });
  }, []);

  const clearHistory = () => {
    setShowClearModal(true);
  };

  const handleClearConfirm = async () => {
    try {
      setExportHistory([]);
      await AsyncStorage.removeItem('@rt_export_history');
      setShowClearModal(false);
    } catch (e) {
      console.warn(e);
    }
  };

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!hasLoadedEntries.current) {
      setIsLoading(true);
    }
    if (loadingTimer.current) clearTimeout(loadingTimer.current);

    InteractionManager.runAfterInteractions(() => {
      if (!active) return;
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
    // Wait for the native view to mount and lay out properly
    await new Promise((resolve) => setTimeout(resolve, 800));

    const uri = await captureRef(exportSvgRef, {
      format: 'png',
      quality: 1,
      result: 'tmpfile'
    });

    if (file.exists) {
      file.delete();
    }
    new FileSystem.File(uri).copy(file);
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
      
      await addHistoryEntry(report.monthLabel, 'JPG', 'Success', result.uri);

      const now = new Date();

      addSystemNotification({
        id: `export-success-${now.getTime()}`,
        type: 'system',
        subtype: 'export-success',
        title: 'Report Generated Successfully',
        message: `Your report for ${report.monthLabel} was generated and shared.`,
        createdAt: now.toISOString(),
        read: true,
        status: 'history',
        ctaLabel: null,
        metadata: { type: 'export', timestamp: now.toISOString() },
      }).catch(() => {});
    } catch (error) {
      Alert.alert('Share failed', error?.message || 'Unable to share this report right now.');
    } finally {
      setRenderReportImage(false);
      setIsSharing(false);
    }
  }, [ensureReportImage]);

  const handleExportPdf = useCallback(async () => {
    try {
      setIsSharing(true);
      const html = generatePdfHtml(report, profile);
      const { uri } = await Print.printToFileAsync({
        html,
        base64: false
      });
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        throw new Error('Native sharing is not available on this device');
      }
      await Sharing.shareAsync(uri, {
        dialogTitle: `Share ${report.monthLabel} PDF Report`,
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
      });
      
      await addHistoryEntry(report.monthLabel, 'PDF', 'Success', uri);

      const now = new Date();
      addSystemNotification({
        id: `export-success-${now.getTime()}`,
        type: 'system',
        subtype: 'export-success',
        title: 'Report Generated Successfully',
        message: `Your PDF report for ${report.monthLabel} was generated and shared.`,
        createdAt: now.toISOString(),
        read: true,
        status: 'history',
        ctaLabel: null,
        metadata: { type: 'export', timestamp: now.toISOString() },
      }).catch(() => {});
    } catch (error) {
      Alert.alert('PDF Export failed', error?.message || 'Unable to generate PDF right now.');
    } finally {
      setIsSharing(false);
    }
  }, [profile, report, addSystemNotification, addHistoryEntry]);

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
            <TouchableOpacity activeOpacity={0.88} style={s.selectorCard} onPress={() => setShowMonthPicker(true)} disabled={isSharing}>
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
                <View style={s.reportTypeContainer}>
                  <Text style={s.sectionEyebrow}>Report Type</Text>
                  <View style={s.typeCards}>
                    <TouchableOpacity 
                      activeOpacity={0.88}
                      style={[s.typeCard, reportType === 'pdf' && s.typeCardSelected, isSharing && { opacity: 0.6 }]}
                      onPress={() => setReportType('pdf')}
                      disabled={isSharing}
                    >
                      <Feather name="file-text" size={24} color={reportType === 'pdf' ? C.primary : C.textDim} />
                      <Text style={[s.typeCardTitle, reportType === 'pdf' && { color: C.primary }]}>PDF</Text>
                      <Text style={s.typeCardSub}>Detailed Report</Text>
                    </TouchableOpacity>
                    
                    <TouchableOpacity 
                      activeOpacity={0.88}
                      style={[s.typeCard, reportType === 'jpg' && s.typeCardSelected, isSharing && { opacity: 0.6 }]}
                      onPress={() => setReportType('jpg')}
                      disabled={isSharing}
                    >
                      <Feather name="image" size={24} color={reportType === 'jpg' ? C.primary : C.textDim} />
                      <Text style={[s.typeCardTitle, reportType === 'jpg' && { color: C.primary }]}>JPG</Text>
                      <Text style={s.typeCardSub}>Summary Slide</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={s.previewCard}>
                  <View style={s.previewTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.previewEyebrow}>Monthly Snapshot</Text>
                      <Text style={s.previewTitle}>{report.monthLabel}</Text>
                      <Text style={{ marginTop: 4, color: C.textDim, fontSize: 13, lineHeight: 18 }}>Your monthly earnings and spending at a glance.</Text>
                    </View>
                  </View>

                  <View style={[s.detailList, { marginTop: 24 }]}>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Platforms</Text>
                      <Text style={s.detailValue}>{getPlatform(profile) || 'None'}</Text>
                    </View>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Income Entries</Text>
                      <Text style={s.detailValue}>{report.entries.filter(e => e.type === 'income').length}</Text>
                    </View>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Expense Entries</Text>
                      <Text style={s.detailValue}>{report.entries.filter(e => e.type === 'expense').length}</Text>
                    </View>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Total Income</Text>
                      <Text style={[s.detailValue, { color: C.income }]}>Rs {fmt(report.totalIncome)}</Text>
                    </View>
                    <View style={s.detailRow}>
                      <Text style={s.detailLabel}>Total Expenses</Text>
                      <Text style={[s.detailValue, { color: C.expense }]}>Rs {fmt(report.totalExpenses)}</Text>
                    </View>
                    <View style={[s.detailRow, { borderBottomWidth: 0 }]}>
                      <Text style={s.detailLabel}>Net Profit</Text>
                      <Text style={[s.detailValue, { color: report.netSavings >= 0 ? C.income : C.error }]}>Rs {fmt(report.netSavings)}</Text>
                    </View>
                  </View>
                </View>

                <View style={s.actions}>
                  <TouchableOpacity activeOpacity={0.88} style={s.primaryButton} onPress={() => {
                    if (reportType === 'pdf') handleExportPdf();
                    else handleShareReport();
                  }} disabled={isSharing}>
                    <Feather name={reportType === 'pdf' ? "file-text" : "image"} size={18} color="#0d0096" />
                    <Text style={s.primaryButtonText}>{isSharing ? 'Generating...' : 'Generate Report'}</Text>
                  </TouchableOpacity>

                  <TouchableHighlight
                    underlayColor="rgba(255,255,255,0.15)"
                    style={s.secondaryButton}
                    onPress={() => {
                      historyPanY.setValue(0);
                      setShowHistoryModal(true);
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <Feather name="clock" size={18} color={C.primary} />
                      <Text style={s.secondaryButtonText}>Report History</Text>
                    </View>
                  </TouchableHighlight>
                </View>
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

      <Modal visible={showHistoryModal} transparent animationType="slide" onRequestClose={() => setShowHistoryModal(false)}>
        <Animated.View style={[s.historyModalContainer, { transform: [{ translateY: historyPanY }] }]}>
          <SafeAreaView style={{ flex: 1 }}>
            <View style={s.historyModalHeader} {...historyPanResponder.panHandlers}>
              <View style={{ alignItems: 'center', marginBottom: 16 }}>
                <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.15)' }} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={s.historyModalTitle}>Report History</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                  {exportHistory.length > 0 && (
                    <TouchableOpacity onPress={clearHistory} hitSlop={10} style={{ padding: 4 }}>
                      <Text style={{ color: C.error, fontSize: 13, fontWeight: '700' }}>Clear</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={s.historyModalCloseBtn} onPress={() => setShowHistoryModal(false)}>
                    <Feather name="x" size={20} color={C.textPrimary} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <ScrollView style={s.historyModalScroll} contentContainerStyle={s.historyModalContent}>
              {exportHistory.length === 0 ? (
                <View style={s.historyEmptyState}>
                  <Feather name="clock" size={32} color={C.textDim} style={{ marginBottom: 16 }} />
                  <Text style={s.historyEmptyText}>No export history yet.</Text>
                </View>
              ) : (
                <View style={s.historyListWrap}>
                  {exportHistory.map((item) => {
                    const d = new Date(item.date);
                    const formattedDate = `${d.getDate()} ${getMonthName(d.getFullYear(), d.getMonth())} ${d.getFullYear()}`;
                    const isPdf = item.actionType === 'PDF';
                    return (
                      <View key={item.id} style={s.historyCard}>
                        <View style={s.historyCardLeft}>
                          <Text style={s.historyCardTitle}>{item.monthLabel} {isPdf ? 'Detailed Report' : 'Summary Report'}</Text>
                          <Text style={s.historyCardType}>{item.actionType}</Text>
                          <Text style={s.historyCardDate}>Generated {formattedDate}</Text>
                        </View>
                        <View style={s.historyCardRight}>
                           <View style={[s.historyStatusPill, { backgroundColor: item.status === 'Success' ? `${C.income}15` : `${C.error}15` }]}>
                             <Text style={[s.historyStatusText, { color: item.status === 'Success' ? C.income : C.error }]}>{item.status}</Text>
                           </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </Modal>

      {/* Clear All Confirmation Modal */}
      <Modal visible={showClearModal} transparent animationType="fade">
        <Pressable style={s.modalOverlay} onPress={() => setShowClearModal(false)}>
          <Pressable style={s.modalCard} onPress={e => e.stopPropagation()}>
            <Text style={[s.modalTitle, { color: C.error }]}>Clear History?</Text>
            <Text style={s.modalSub}>This will permanently delete all stored report generation history.</Text>
            
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                onPress={() => setShowClearModal(false)}
              >
                <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: C.error, flex: 1 }]}
                onPress={handleClearConfirm}
              >
                <Text style={{ color: '#5c0006', fontWeight: '700' }}>Clear All</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {renderReportImage ? (
        <ReportImageSvg
          svgRef={exportSvgRef}
          report={report}
          profile={profile}
          profileImage={profileImage}
          reportPreferences={reportPreferences}
        />
      ) : null}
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
  reportTypeContainer: {
    marginBottom: 16,
  },
  sectionEyebrow: {
    color: C.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 10,
    marginLeft: 4,
  },
  typeCards: {
    flexDirection: 'row',
    gap: 12,
  },
  typeCard: {
    flex: 1,
    borderRadius: 20,
    padding: 16,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.border,
  },
  typeCardSelected: {
    backgroundColor: 'rgba(129, 140, 248, 0.08)',
    borderColor: C.primary,
  },
  typeCardTitle: {
    color: C.textPrimary,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 12,
    marginBottom: 4,
  },
  typeCardSub: {
    color: C.textDim,
    fontSize: 12,
  },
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
  secondaryButton: {
    height: 54,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.border,
  },
  secondaryButtonText: { color: C.primary, fontSize: 15, fontWeight: '700' },
  historyModalContainer: {
    flex: 1,
    backgroundColor: C.bg,
  },
  historyModalHeader: {
    backgroundColor: C.bg,
    width: '100%',
    paddingHorizontal: 18,
    paddingTop: 24,
    paddingBottom: 24,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  historyModalTitle: {
    color: C.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  historyModalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyModalScroll: {
    flex: 1,
  },
  historyModalContent: {
    padding: 18,
    paddingBottom: 40,
  },
  historyEmptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  historyEmptyText: {
    color: C.textDim,
    fontSize: 14,
    fontWeight: '600',
  },
  historyListWrap: {
    gap: 16,
  },
  historyCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 20,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  historyCardLeft: {
    flex: 1,
    paddingRight: 16,
  },
  historyCardTitle: {
    color: C.textPrimary,
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  historyCardType: {
    color: C.primary,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 6,
  },
  historyCardDate: {
    color: C.textDim,
    fontSize: 12,
    fontWeight: '500',
  },
  historyCardRight: {
    alignItems: 'flex-end',
  },
  historyStatusPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  historyStatusText: {
    fontSize: 12,
    fontWeight: '800',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCard: {
    backgroundColor: C.surface,
    borderRadius: 20,
    padding: 24,
    width: '85%',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: C.primary,
    marginBottom: 8,
  },
  modalSub: {
    fontSize: 14,
    color: C.textMuted,
    marginBottom: 16,
    lineHeight: 20,
  },
  modalBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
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
    left: 0,
    top: 0,
    width: EXPORT_WIDTH,
    height: EXPORT_BASE_HEIGHT,
    opacity: 0.01,
    zIndex: -100,
  },
  skeletonBlock: { backgroundColor: '#262830', borderRadius: 12 },
  sectionEyebrow: { color: C.textDim, fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 12, marginTop: 16 },
  typeCards: { flexDirection: 'row', gap: 12 },
  typeCard: { flex: 1, padding: 16, borderRadius: 20, backgroundColor: C.surfaceLow, borderWidth: 2, borderColor: C.border, alignItems: 'flex-start' },
  typeCardSelected: { borderColor: C.primary, backgroundColor: 'rgba(192,193,255,0.08)' },
  typeCardTitle: { marginTop: 12, fontSize: 16, fontWeight: '800', color: C.textPrimary },
  typeCardSub: { marginTop: 4, fontSize: 12, color: C.textMuted },
});
