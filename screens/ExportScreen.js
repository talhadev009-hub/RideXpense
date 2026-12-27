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
  DeviceEventEmitter,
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
import { trackEvent } from '../services/analytics';
import { getEntriesCached } from '../services/entriesStore';
import { useAuth } from '../context/AuthContext';
import {
  consumeExportQuota,
  fetchExportQuota,
  FIRST_MONTH_EXPORT_LIMIT,
  MONTHLY_EXPORT_LIMIT,
} from '../services/exportQuota';
import ProfileAvatar, { isPresetAvatar } from '../components/Avatar';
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

function getFileName(month, year, ext = 'jpg') {
  return `RideXpense-${formatMonthName(month, year)}-${year}-Report.${ext}`;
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

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function generatePdfHtml(report, profile, reportPreferences = {}, profileImage = null) {
  const showDriverType = reportPreferences?.showDriverType !== false;
  const showPlatform = reportPreferences?.showPlatform !== false;
  const showProfilePhoto = reportPreferences?.showProfilePhoto !== false;
  const driverType = profile?.vehicle === 'bike' ? 'Bike Driver' : 'Car Driver';
  const allPlatforms = profile?.platforms && Array.isArray(profile.platforms) ? profile.platforms : [];
  const singlePlatformFallback = profile?.rideApp || profile?.platform || profile?.app || 'None';
  const platformHeader = allPlatforms.length > 0 ? allPlatforms.join(', ') : singlePlatformFallback;
  
  const allEntries = report.entries || [];
  const incomeEntries = allEntries.filter(e => e.type === 'income');
  const expenseEntries = allEntries.filter(e => e.type === 'expense');

  const totalIncome = report.totalIncome || 0;
  const totalExpenses = report.totalExpenses || 0;
  const netSavings = report.netSavings || 0;

  // -- CALCULATIONS --
  const activeDates = [...new Set(allEntries.map(e => e.date))].sort();
  const activeDaysCount = activeDates.length;
  
  const savingsRate = totalIncome > 0 ? ((netSavings / totalIncome) * 100).toFixed(1) : '0.0';
  const expenseRatio = totalIncome > 0 ? ((totalExpenses / totalIncome) * 100).toFixed(1) : '0.0';
  
  const avgDailyIncome = activeDaysCount > 0 ? (totalIncome / activeDaysCount) : 0;
  const avgDailyExpense = activeDaysCount > 0 ? (totalExpenses / activeDaysCount) : 0;
  const avgDailyProfit = activeDaysCount > 0 ? (netSavings / activeDaysCount) : 0;
  const avgTransactionSize = allEntries.length > 0 ? ((totalIncome + totalExpenses) / allEntries.length) : 0;

  const largestSingleIncome = incomeEntries.length > 0 ? Math.max(...incomeEntries.map(e => e.amount)) : 0;
  const largestSingleExpense = expenseEntries.length > 0 ? Math.max(...expenseEntries.map(e => e.amount)) : 0;

  // Group by date
  const dateMap = {};
  allEntries.forEach(e => {
    if (!dateMap[e.date]) dateMap[e.date] = { inc: 0, exp: 0, count: 0 };
    if (e.type === 'income') dateMap[e.date].inc += e.amount;
    if (e.type === 'expense') dateMap[e.date].exp += e.amount;
    dateMap[e.date].count++;
  });

  let highestEarningDay = { date: 'None', amount: 0 };
  let highestSpendingDay = { date: 'None', amount: 0 };
  let mostActiveDay = { date: 'None', count: 0 };

  for (const [date, data] of Object.entries(dateMap)) {
    if (data.inc > highestEarningDay.amount) highestEarningDay = { date, amount: data.inc };
    if (data.exp > highestSpendingDay.amount) highestSpendingDay = { date, amount: data.exp };
    if (data.count > mostActiveDay.count) mostActiveDay = { date, count: data.count };
  }

  // Streaks
  let longestStreak = 0;
  let currentStreak = 0;
  let prevDate = null;
  activeDates.forEach(dateStr => {
    const d = new Date(`${dateStr}T00:00:00`);
    if (prevDate) {
      const diffTime = Math.abs(d - prevDate);
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
      if (diffDays === 1) currentStreak++;
      else currentStreak = 1;
    } else {
      currentStreak = 1;
    }
    if (currentStreak > longestStreak) longestStreak = currentStreak;
    prevDate = d;
  });

  // Group by Week (Simple 5 weeks binning based on day of month)
  const weeklyData = [
    { label: 'Week 1', inc: 0, exp: 0, count: 0 },
    { label: 'Week 2', inc: 0, exp: 0, count: 0 },
    { label: 'Week 3', inc: 0, exp: 0, count: 0 },
    { label: 'Week 4', inc: 0, exp: 0, count: 0 }
  ];
  allEntries.forEach(e => {
    const d = parseInt(e.date.split('-')[2], 10);
    let w = 0;
    if (d <= 7) w = 0;
    else if (d <= 14) w = 1;
    else if (d <= 21) w = 2;
    else w = 3;
    if (e.type === 'income') weeklyData[w].inc += e.amount;
    if (e.type === 'expense') weeklyData[w].exp += e.amount;
    weeklyData[w].count++;
  });

  let mostProfitableWeek = { label: 'None', profit: -Infinity };
  let mostActiveWeek = { label: 'None', count: 0 };
  weeklyData.forEach(w => {
    const profit = w.inc - w.exp;
    if (profit > mostProfitableWeek.profit) mostProfitableWeek = { label: w.label, profit };
    if (w.count > mostActiveWeek.count) mostActiveWeek = { label: w.label, count: w.count };
  });



  // Category analysis
  const incCatMap = {};
  const expCatMap = {};
  allEntries.forEach(e => {
    const map = e.type === 'income' ? incCatMap : expCatMap;
    const c = e.category || 'Uncategorized';
    if (!map[c]) map[c] = { amount: 0, count: 0 };
    map[c].amount += e.amount;
    map[c].count++;
  });

  const getTopCat = (map) => {
    const sorted = Object.entries(map).sort((a, b) => b[1].amount - a[1].amount);
    return sorted.length > 0 ? sorted[0][0] : 'None';
  };
  const largestIncomeCat = getTopCat(incCatMap);
  const largestExpenseCat = getTopCat(expCatMap);

  const expCatsSorted = Object.entries(expCatMap).map(([cat, data]) => ({
    name: cat, amount: data.amount, count: data.count, percent: totalExpenses > 0 ? ((data.amount / totalExpenses) * 100) : 0
  })).sort((a, b) => b.amount - a.amount);
  
  const incCatsSorted = Object.entries(incCatMap).map(([cat, data]) => ({
    name: cat, amount: data.amount, count: data.count, percent: totalIncome > 0 ? ((data.amount / totalIncome) * 100) : 0
  })).sort((a, b) => b.amount - a.amount);

  // Platforms analysis
  const platformsUsed = new Set();
  let hasRemarks = false;
  const platformMap = {};
  allEntries.forEach(e => {
    if (e.platform) {
      platformsUsed.add(e.platform);
      if (!platformMap[e.platform]) platformMap[e.platform] = { income: 0, count: 0 };
      if (e.type === 'income') {
        platformMap[e.platform].income += e.amount;
      }
      platformMap[e.platform].count++;
    }
    if (e.note && e.note.trim() !== '') hasRemarks = true;
  });
  
  const isMultiPlatform = platformsUsed.size > 1 || allPlatforms.length > 1;
  const showPlatformColumn = platformsUsed.size > 0;
  const showRemarksColumn = hasRemarks;

  const sortedPlatforms = Object.entries(platformMap).map(([plat, data]) => ({
    name: plat, income: data.income, count: data.count,
    percent: totalIncome > 0 ? ((data.income / totalIncome) * 100) : 0
  })).sort((a, b) => b.income - a.income);

  // Helper for KPI Cards
  const kpi = (label, value, colorClass = 'text-primary') => `
    <div class="summary-card">
      <div class="summary-label">${label}</div>
      <div class="summary-value ${colorClass}">${value}</div>
    </div>
  `;




  // Table Generator
  const generateTableRows = (entries, type) => {
    if (!entries || entries.length === 0) {
      const colSpan = 3 + (showPlatformColumn ? 1 : 0) + (showRemarksColumn ? 1 : 0);
      return `<tr><td colspan="${colSpan}" class="empty-state">No ${type} entries this month</td></tr>`;
    }
    return entries.map(e => `
      <tr>
        <td>${escapeHtml(formatEntryDay(e.date))}</td>
        <td>${escapeHtml(e.category || 'None')}</td>
        ${showPlatformColumn ? `<td>${escapeHtml(e.platform || 'General')}</td>` : ''}
        ${showRemarksColumn ? `<td>${escapeHtml(e.note || '')}</td>` : ''}
        <td class="amount ${type === 'income' ? 'text-income' : 'text-expense'}">
          ${type === 'expense' ? '-' : ''}Rs ${fmt(e.amount)}
        </td>
      </tr>
    `).join('');
  };

  const theadHtml = `<tr>
    <th width="15%">Date</th>
    <th width="35%">Category</th>
    ${showPlatformColumn ? `<th width="20%">Platform</th>` : ''}
    ${showRemarksColumn ? `<th width="20%">Notes</th>` : ''}
    <th class="amount" width="10%">Amount</th>
  </tr>`;

  // Compact pie chart for side-by-side layout
  const generateCompactPie = (title, dataArr, colors) => {
    if (!dataArr || dataArr.length === 0) return `<div style="flex:1;text-align:center;"><div class="section-title" style="margin-top:0;">${title}</div><div class="empty-state" style="padding:20px;">No data</div></div>`;
    let currentOffset = 0;
    const C = 2 * Math.PI * 80;
    let circles = '';
    let legend = '';
    dataArr.slice(0, 5).forEach((item, i) => {
      const color = colors[i % colors.length];
      const dash = (item.percent / 100) * C;
      circles += `<circle cx="100" cy="100" r="80" fill="transparent" stroke="${color}" stroke-width="30" stroke-dasharray="${dash} ${C}" stroke-dashoffset="${-currentOffset}" transform="rotate(-90 100 100)" />`;
      currentOffset += dash;
      legend += `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;padding:6px 10px;background:var(--surface-high);border-radius:6px;"><div style="display:flex;align-items:center;"><div style="width:10px;height:10px;border-radius:5px;background:${color};margin-right:8px;"></div><span style="font-size:13px;font-weight:600;">${item.name}</span></div><span style="font-size:13px;font-weight:800;color:#fff;">${item.percent.toFixed(0)}%</span></div>`;
    });
    return `
      <div style="flex:1;">
        <div class="section-title" style="margin-top:0;text-align:center;">${title}</div>
        <div style="display:flex;align-items:center;gap:20px;">
          <svg viewBox="0 0 200 200" width="160" height="160">
            <circle cx="100" cy="100" r="80" fill="transparent" stroke="var(--surface-high)" stroke-width="30" />
            ${circles}
          </svg>
          <div style="flex:1;">${legend}</div>
        </div>
      </div>
    `;
  };

  // Compact bar chart (shorter height)
  const generateCompactBarChart = (weekly) => {
    let maxVal = Math.max(...weekly.map(w => Math.max(w.inc, w.exp)));
    if (maxVal === 0) maxVal = 1;
    const chartH = 160;
    const scale = chartH / maxVal;
    let bars = '';
    let labels = '';
    const bw = 28;
    const gap = 10;
    const groupW = bw * 2 + gap;
    const spacing = 24;
    weekly.forEach((wk, i) => {
      const x = i * (groupW + spacing) + 30;
      const hInc = Math.max(wk.inc * scale, 2);
      const hExp = Math.max(wk.exp * scale, 2);
      bars += `<rect x="${x}" y="${chartH + 20 - hInc}" width="${bw}" height="${hInc}" fill="var(--income)" rx="3"/>`;
      bars += `<rect x="${x + bw + gap}" y="${chartH + 20 - hExp}" width="${bw}" height="${hExp}" fill="var(--expense)" rx="3"/>`;
      labels += `<text x="${x + bw + gap/2}" y="${chartH + 45}" fill="var(--text-muted)" font-size="11" font-weight="600" text-anchor="middle">${wk.label.replace('Week ', 'W')}</text>`;
    });
    const totalW = weekly.length * (groupW + spacing) + 60;
    return `<svg width="100%" viewBox="0 0 ${totalW} ${chartH + 55}"><line x1="0" y1="${chartH + 20}" x2="${totalW}" y2="${chartH + 20}" stroke="var(--surface-high)" stroke-width="1.5"/>${bars}${labels}</svg>`;
  };

  // Compact line chart (shorter height)
  const generateCompactLineChart = (data) => {
    if (data.length === 0) return '<div style="padding:20px;text-align:center;color:var(--text-dim);">No data</div>';
    const maxVal = Math.max(...data.map(d => d.value));
    const minVal = Math.min(0, ...data.map(d => d.value));
    const range = maxVal - minVal || 1;
    const chartH = 140;
    const chartW = 500;
    const scale = chartH / range;
    const step = chartW / (Math.max(data.length - 1, 1));
    let path = `M 0 ${chartH - (data[0].value - minVal) * scale}`;
    let dots = '';
    data.forEach((d, i) => {
      const x = i * step;
      const y = chartH - (d.value - minVal) * scale;
      if (i > 0) path += ` L ${x} ${y}`;
      dots += `<circle cx="${x}" cy="${y}" r="3" fill="var(--primary)" />`;
      if (i === 0 || i === data.length - 1) {
        dots += `<text x="${x}" y="${y - 10}" fill="var(--text-muted)" font-size="11" text-anchor="middle">${fmt(d.value)}</text>`;
      }
    });
    return `<svg width="100%" viewBox="-15 -15 ${chartW + 30} ${chartH + 30}"><path d="${path}" fill="none" stroke="var(--primary)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${dots}</svg>`;
  };

  // Reporting period calculation
  let repYear = new Date().getFullYear();
  let repMonth = new Date().getMonth() + 1;
  if (activeDates.length > 0) {
    const parts = activeDates[0].split('-');
    repYear = parseInt(parts[0], 10);
    repMonth = parseInt(parts[1], 10);
  }
  const lastDay = new Date(repYear, repMonth, 0).getDate();

  const generateCategorySummaryTable = (title, dataArr) => {
    if (!dataArr || dataArr.length === 0) return '';
    const rows = dataArr.map(d => `
      <tr>
        <td>${d.name}</td>
        <td style="text-align:center;">${d.count}</td>
        <td class="amount">Rs ${fmt(d.amount)}</td>
        <td class="amount">${d.percent.toFixed(1)}%</td>
      </tr>
    `).join('');
    
    return `
      <div style="flex:1;">
        <div class="section-title" style="margin-top:24px;">${title}</div>
        <table class="ledger-table" style="margin-top:12px;">
          <thead>
            <tr>
              <th width="40%">Category</th>
              <th width="20%" style="text-align:center;">Transactions</th>
              <th class="amount" width="20%">Amount</th>
              <th class="amount" width="20%">Percentage</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    `;
  };

  // HTML Assembly
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>RideXpense Monthly Statement</title>
      <style>
        :root {
          --bg: #0f1117;
          --surface: #1a1d24;
          --surface-high: #282a30;
          --primary: #272854;
          --secondary: #60a5fa;
          --tertiary: #4de082;
          --text-primary: #f8fafc;
          --text-dim: #94a3b8;
          --text-muted: #64748b;
          --income: #4ade80;
          --expense: #f87171;
        }
        body { font-family: 'Inter', sans-serif; background-color: var(--bg); color: var(--text-primary); margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .page { padding: 40px; box-sizing: border-box; page-break-after: always; display: flex; flex-direction: column; min-height: 100vh; position: relative; }
        .page-header { border-bottom: 2px solid var(--surface-high); padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-end; }
        .page-title { font-size: 24px; font-weight: 800; color: #fff; letter-spacing: -0.5px; }
        .page-subtitle { font-size: 14px; color: var(--text-dim); font-weight: 500; }
        
        .section-title { font-size: 16px; font-weight: 700; color: var(--text-dim); text-transform: uppercase; letter-spacing: 1px; margin-bottom: 16px; margin-top: 32px; border-bottom: 1px solid var(--surface-high); padding-bottom: 8px;}
        
        .summary-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 40px; margin-top: 60px; margin-bottom: 40px; }
        .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
        .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-bottom: 20px; }
        
        .summary-card { background: var(--surface); padding: 48px 32px; border-radius: 16px; border: 1px solid var(--surface-high); display: flex; flex-direction: column; justify-content: center; align-items: center; }
        .summary-label { color: var(--text-dim); font-size: 14px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 16px; text-align: center; }
        .summary-value { font-size: 36px; font-weight: 800; letter-spacing: -0.5px; text-align: center; }
        .text-income { color: var(--income); }
        .text-expense { color: var(--expense); }
        .text-primary { color: #fff; }
        .text-secondary { color: var(--secondary); }
        
        /* Highlight Insight Boxes */
        .insight-box { background: var(--surface); border-left: 6px solid var(--secondary); padding: 32px 32px; border-radius: 8px 16px 16px 8px; margin-bottom: 16px; display: flex; align-items: center; gap: 24px; min-height: 100px; }
        .insight-icon { width: 56px; height: 56px; border-radius: 28px; background: rgba(96, 165, 250, 0.1); display: flex; align-items: center; justify-content: center; color: var(--secondary); font-size: 28px; font-weight: bold; flex-shrink: 0; }
        .insight-text { font-size: 18px; line-height: 1.6; color: var(--text-primary); font-weight: 500; }

        /* Tables */
        .ledger-table { width: 100%; border-collapse: collapse; margin-top: 10px; page-break-inside: auto; }
        .ledger-table tr { page-break-inside: avoid; page-break-after: auto; }
        .ledger-table th { background: var(--surface-high); color: var(--text-dim); text-transform: uppercase; font-size: 12px; font-weight: 600; padding: 12px 16px; text-align: left; letter-spacing: 0.5px; }
        .ledger-table td { padding: 16px; border-bottom: 1px solid var(--surface-high); color: var(--text-primary); font-size: 14px; font-weight: 500; }
        .ledger-table th.amount, .ledger-table td.amount { text-align: right; }
        .ledger-table tbody tr:nth-child(even) { background: rgba(26, 29, 36, 0.5); }
        
        /* Cover */
        .cover-wrap { flex: 1; display: flex; flex-direction: column; justify-content: flex-start; padding-top: 40px; }
        .cover-logo { font-size: 20px; font-weight: 800; color: var(--secondary); letter-spacing: 2px; text-transform: uppercase; margin-bottom: 24px; }
        .cover-title { font-size: 48px; font-weight: 800; color: #fff; letter-spacing: -1px; margin-bottom: 16px; line-height: 1.1; }
        .cover-sub { font-size: 18px; color: var(--text-muted); margin-bottom: 60px; }
        .cover-details { background: var(--surface); padding: 32px 40px; border-radius: 16px; width: 100%; box-sizing: border-box; border: 1px solid var(--surface-high); }
        .cover-row { display: flex; justify-content: space-between; border-bottom: 1px solid var(--surface-high); padding: 14px 0; }
        .cover-row:last-child { border-bottom: none; }
        .cover-label { color: var(--text-dim); font-weight: 600; text-transform: uppercase; font-size: 13px; letter-spacing: 1px; }
        .cover-val { color: #fff; font-weight: 700; font-size: 15px; }
      </style>
    </head>
    <body>
      <div class="page">
        <div class="cover-wrap">
          <div class="cover-logo">RideXpense</div>
          <div class="cover-title">${report.monthLabel} Financial Statement</div>
          <div class="cover-sub">Because Every Drop of Fuel Counts.</div>
          <div class="cover-details">
            <div class="cover-row">
              <span class="cover-label">Reporting Period</span>
              <span class="cover-val">01 ${report.monthLabel} - ${lastDay} ${report.monthLabel}</span>
            </div>
            <div class="cover-row">
              <span class="cover-label">Generated On</span>
              <span class="cover-val">${new Date().toLocaleString('en', { month: 'long', day: '2-digit', year: 'numeric' })}</span>
            </div>
            <div class="cover-row">
              <span class="cover-label">Prepared For</span>
              <span class="cover-val" style="display:flex;align-items:center;gap:10px;">
                ${showProfilePhoto && typeof profileImage === 'string' && profileImage.startsWith('data:image/')
                  ? `<img src="${profileImage}" style="width:28px;height:28px;border-radius:14px;object-fit:cover;" />`
                  : ''}
                <span>${escapeHtml(profile?.name || 'Driver')}${showDriverType ? ` &bull; ${escapeHtml(driverType)}` : ''}</span>
              </span>
            </div>
            <div class="cover-row">
              <span class="cover-label">Status</span>
              <span class="cover-val text-income">GENERATED</span>
            </div>
            ${showPlatform && platformHeader && platformHeader !== 'None' ? `
            <div class="cover-row">
              <span class="cover-label">Platforms</span>
              <span class="cover-val">${escapeHtml(platformHeader)}</span>
            </div>` : ''}
          </div>
        </div>
      </div>

            <!-- PAGE 2: EXECUTIVE SUMMARY -->
      <div class="page">
        <div class="page-title">Executive Summary</div>
        <div class="summary-grid">
          ${kpi('Total Income', 'Rs ' + fmt(totalIncome), 'text-income')}
          ${kpi('Total Expenses', 'Rs ' + fmt(totalExpenses), 'text-expense')}
          ${kpi('Net Savings', 'Rs ' + fmt(netSavings), netSavings >= 0 ? 'text-income' : 'text-expense')}
          ${kpi('Savings Rate', savingsRate + '%')}
          ${kpi('Total Transactions', allEntries.length)}
          ${kpi('Active Days', activeDaysCount)}
        </div>
      </div>

      <!-- PAGE 3: FINANCIAL COMPOSITION -->
      <div class="page">
        <div class="page-title">Financial Composition</div>
        <div class="dual-col">
          ${generateCompactPie('Income Distribution', incCatsSorted.length > 0 ? incCatsSorted : (isMultiPlatform ? sortedPlatforms : []), ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899'])}
          ${generateCompactPie('Expense Distribution', expCatsSorted, ['#ef4444', '#f97316', '#f59e0b', '#eab308', '#ff7f50', '#f43f5e', '#2dd4bf', '#a0522d'])}
        </div>
        <div class="dual-col" style="margin-top: 40px;">
          ${generateCategorySummaryTable('Income Category Summary', incCatsSorted)}
          ${generateCategorySummaryTable('Expense Category Summary', expCatsSorted)}
        </div>
      </div>

      <!-- PAGE 4: WEEKLY CASH FLOW -->
      <div class="page">
        <div class="page-title">Financial Trends</div>
        <div class="section-title" style="margin-top:0;">Weekly Cash Flow</div>
        <div class="chart-panel">
          ${generateCompactBarChart(weeklyData)}
          <div style="display:flex;justify-content:center;gap:24px;margin-top:12px;">
            <div style="display:flex;align-items:center;gap:6px;"><div style="width:12px;height:12px;border-radius:3px;background:var(--income);"></div><span style="font-size:12px;color:var(--text-muted);font-weight:600;">Income</span></div>
            <div style="display:flex;align-items:center;gap:6px;"><div style="width:12px;height:12px;border-radius:3px;background:var(--expense);"></div><span style="font-size:12px;color:var(--text-muted);font-weight:600;">Expense</span></div>
          </div>
        </div>
        <table class="ledger-table" style="margin-top:100px;">
          <thead><tr><th>Week</th><th class="amount">Income</th><th class="amount">Expenses</th><th class="amount">Net</th><th class="amount">Transactions</th></tr></thead>
          <tbody>
            ${weeklyData.map(w => `<tr><td style="font-weight:700;">${w.label}</td><td class="amount text-income">Rs ${fmt(w.inc)}</td><td class="amount text-expense">Rs ${fmt(w.exp)}</td><td class="amount ${(w.inc - w.exp) >= 0 ? 'text-income' : 'text-expense'}">Rs ${fmt(w.inc - w.exp)}</td><td class="amount">${w.count}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>

      <!-- PAGE 5: PLATFORM INTELLIGENCE (CONDITIONAL) -->
      ${isMultiPlatform && sortedPlatforms.length > 0 ? `
      <div class="page">
        <div class="page-title">Platform Intelligence</div>
        <div style="max-width: 50%; margin: 0 auto;">
          ${generateCompactPie('Platform Contribution', sortedPlatforms, ['#10b981', '#3b82f6', '#fcd34d', '#8b5cf6', '#ef4444'])}
        </div>
        <div class="section-title" style="margin-top:28px;">Platform Statistics</div>
        <table class="ledger-table">
          <thead>
            <tr><th width="40%">Platform</th><th width="20%" class="amount">Income</th><th width="15%" class="amount">Count</th><th width="15%" class="amount">Avg/Txn</th><th width="10%" class="amount">Share</th></tr>
          </thead>
          <tbody>
            ${sortedPlatforms.map(p => `
              <tr>
                <td style="font-weight:700;">${p.name}</td>
                <td class="amount text-income">Rs ${fmt(p.income)}</td>
                <td class="amount">${p.count}</td>
                <td class="amount">Rs ${fmt(p.count > 0 ? p.income / p.count : 0)}</td>
                <td class="amount">${p.percent.toFixed(1)}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>` : ''}

      <!-- PAGE 6: MONTHLY HIGHLIGHTS -->
      <div class="page">
        <div class="page-title">Monthly Highlights</div>
        <div class="grid-2" style="margin-top: 80px; gap: 48px;">
          ${Number(savingsRate) > 0 ? `
            <div class="insight-box">
              <div class="insight-icon">💰</div>
              <div class="insight-text">You retained <b>${savingsRate}%</b> of your income after expenses this month.</div>
            </div>` : ''}
          ${largestExpenseCat !== 'None' ? `
            <div class="insight-box">
              <div class="insight-icon">📈</div>
              <div class="insight-text"><b>${largestExpenseCat}</b> represented your largest expense category.</div>
            </div>` : ''}
          ${highestEarningDay.date !== 'None' ? `
            <div class="insight-box">
              <div class="insight-icon">👑</div>
              <div class="insight-text">Your highest earning day was <b>${formatEntryDay(highestEarningDay.date)}</b> with earnings of Rs ${fmt(highestEarningDay.amount)}.</div>
            </div>` : ''}
          ${highestSpendingDay.date !== 'None' ? `
            <div class="insight-box">
              <div class="insight-icon">💸</div>
              <div class="insight-text">Your largest expense occurred on <b>${formatEntryDay(highestSpendingDay.date)}</b> totaling Rs ${fmt(highestSpendingDay.amount)}.</div>
            </div>` : ''}
          ${activeDaysCount > 0 ? `
            <div class="insight-box">
              <div class="insight-icon">📅</div>
              <div class="insight-text">You averaged <b>Rs ${fmt(avgDailyIncome)}</b> in earnings per active day.</div>
            </div>` : ''}
          ${mostProfitableWeek.label !== 'None' ? `
            <div class="insight-box">
              <div class="insight-icon">🚀</div>
              <div class="insight-text">Your most profitable week was <b>${mostProfitableWeek.label}</b>.</div>
            </div>` : ''}
        </div>
      </div>

      <!-- PAGE 7+: DETAILED LEDGER - INCOME -->
      <div class="page">
        <div class="page-title">Detailed Ledger — Income</div>
        <table class="ledger-table" style="margin-top: 60px;">
          <thead>${theadHtml}</thead>
          <tbody>${generateTableRows(incomeEntries, 'income')}</tbody>
        </table>
      </div>

      <!-- DETAILED LEDGER - EXPENSES -->
      <div class="page">
        <div class="page-title">Detailed Ledger — Expenses</div>
        <table class="ledger-table" style="margin-top: 60px;">
          <thead>${theadHtml}</thead>
          <tbody>${generateTableRows(expenseEntries, 'expense')}</tbody>
        </table>
      </div>

      <!-- FINAL PAGE: CLOSING SUMMARY -->
      <div class="page">
        <div class="cover-wrap">
          <div class="cover-logo" style="font-size:28px;">Monthly Outcome</div>

          <div class="cover-details">
            <div class="cover-row"><span class="cover-label">Total Income</span><span class="cover-val text-income">Rs ${fmt(totalIncome)}</span></div>
            <div class="cover-row"><span class="cover-label">Total Expenses</span><span class="cover-val text-expense">Rs ${fmt(totalExpenses)}</span></div>
            <div class="cover-row"><span class="cover-label">Net Savings</span><span class="cover-val ${netSavings >= 0 ? 'text-income' : 'text-expense'}">Rs ${fmt(netSavings)}</span></div>
            <div class="cover-row"><span class="cover-label">Savings Rate</span><span class="cover-val">${savingsRate}%</span></div>
            <div class="cover-row"><span class="cover-label">Total Transactions</span><span class="cover-val">${allEntries.length}</span></div>
            <div class="cover-row"><span class="cover-label">Active Days</span><span class="cover-val">${activeDaysCount}</span></div>
          </div>
          <div style="flex: 1;"></div>
          <div style="text-align: right; color: var(--text-dim); font-size: 12px; margin-top: 40px;">Generated securely by RideXpense &bull; ${new Date().toLocaleString('en', { month: 'short', day: 'numeric', year: 'numeric' })}</div>

        </div>
      </div>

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
        <ProfileAvatar source={profileImage} name={name} size={44} />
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
  const reportHeight = 1600;
  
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
          const h = 500;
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
                  const expenseRows = (report.expenseRows || []).filter(r => r.percent > 0).slice(0, 10);
                  if (expenseRows.length === 0) return null;
                  
                  const C_CIRC = 2 * Math.PI * 100;
                  let currentOffset = 0;
                  const chartColors = ['#2dd4bf', c.secondary, c.tertiary, c.error, '#fcd34d', '#f472b6', '#a855f7', '#38bdf8', '#fbbf24', '#eab308'];
                  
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
                const expenseRows = (report.expenseRows || []).filter(r => r.percent > 0).slice(0, 10);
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
                const expenseRows = (report.expenseRows || []).filter(r => r.percent > 0).slice(0, 10);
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
  const { uid, showCloudDialog } = useAuth();
  const { profile, profileImage, reportPreferences } = useProfile();
  const { addSystemNotification, settings: notificationSettings } = useNotifications();
  const [entries, setEntries] = useState([]);
  const [quota, setQuota] = useState(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState('');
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
      getEntriesCached()
        .then((list) => {
          if (!active) return;
          setEntries((prev) => (prev === list ? prev : list));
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

  useEffect(() => {
    const syncSub = DeviceEventEmitter.addListener('CLOUD_DATA_SYNCED', ({ entries: syncedEntries }) => {
      if (Array.isArray(syncedEntries)) {
        setEntries(syncedEntries);
      } else {
        getEntriesCached().then((list) => setEntries((prev) => (prev === list ? prev : list))).catch(() => {});
      }
    });
    const entriesSub = DeviceEventEmitter.addListener('ENTRIES_UPDATED', (nextList) => {
      if (Array.isArray(nextList)) setEntries(nextList);
    });
    return () => {
      syncSub.remove();
      entriesSub.remove();
    };
  }, []);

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
    profileImage: profileImage && !isPresetAvatar(profileImage) ? profileImage : '',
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

    if (!FileSystem.Paths?.cache) {
      throw new Error('Device storage is not available');
    }

    const uniqueDirName = `report_${Date.now()}`;
    const reportDir = new FileSystem.Directory(FileSystem.Paths.cache, uniqueDirName);
    if (!reportDir.exists) {
      reportDir.create({ intermediates: true, idempotent: true });
    }

    const fileName = getFileName(month, year, 'jpg');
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

  const loadQuota = useCallback(async () => {
    if (!uid) {
      setQuota(null);
      setQuotaError('');
      setQuotaLoading(false);
      return;
    }
    setQuotaLoading(true);
    setQuotaError('');
    try {
      const state = await fetchExportQuota(uid);
      setQuota(state);
    } catch {
      setQuotaError('Connect to the internet to verify your export quota.');
    } finally {
      setQuotaLoading(false);
    }
  }, [uid]);

  useFocusEffect(useCallback(() => {
    loadQuota();
  }, [loadQuota]));

  const formatResetDate = (ms) => {
    if (!ms) return 'next month';
    try {
      return new Date(ms).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return 'next month';
    }
  };

  const openAuthForExport = useCallback(() => {
    navigation.navigate('Main', {
      screen: 'Profile',
      params: { openCloudAuth: true },
    });
  }, [navigation]);

  const showQuotaExceededDialog = useCallback((q) => {
    const resetLabel = formatResetDate(q?.resetsAtMs);
    showCloudDialog({
      tone: 'error',
      icon: 'slash',
      title: 'Monthly Export Limit Reached',
      message: q?.isFirstMonth
        ? `You've used all ${FIRST_MONTH_EXPORT_LIMIT} free exports included in your first month. Your monthly limit of ${MONTHLY_EXPORT_LIMIT} free exports will reset on ${resetLabel}.`
        : `You've used all ${MONTHLY_EXPORT_LIMIT} free exports for this month. Unused exports do not roll over — your quota resets on ${resetLabel}.`,
      details: [
        { label: 'Used This Month', value: `${q?.limit || MONTHLY_EXPORT_LIMIT} / ${q?.limit || MONTHLY_EXPORT_LIMIT}`, valueColor: C.error },
        { label: 'Resets On', value: resetLabel },
      ],
      confirmLabel: 'Got It',
    });
  }, [showCloudDialog]);

  // Pre-flight check BEFORE rendering image/PDF so blocked users fail fast without rendering
  const precheckExportEligibility = useCallback(async () => {
    if (!uid) {
      showCloudDialog({
        tone: 'info',
        icon: 'lock',
        title: 'Sign In to Export',
        message: 'Exporting PDF and JPG reports requires a free RideXpense account. Sign up to get 10 free exports in your first month (3/month after that).',
        details: [
          { label: 'First Month (New Accounts)', value: `${FIRST_MONTH_EXPORT_LIMIT} free exports`, valueColor: C.income },
          { label: 'Following Months', value: `${MONTHLY_EXPORT_LIMIT} free / month` },
        ],
        cancelLabel: 'Cancel',
        confirmLabel: 'Sign In',
        onConfirm: openAuthForExport,
      });
      return false;
    }

    try {
      const latest = await fetchExportQuota(uid);
      setQuota(latest);
      setQuotaError('');
      if (latest.requiresNativeBuild) {
        showCloudDialog({
          tone: 'error',
          icon: 'smartphone',
          title: 'Native Build Required',
          message: 'Report export quota verification requires a Development or Play Store build (not Expo Go).',
          confirmLabel: 'OK',
        });
        return false;
      }
      if (!latest.serverVerified) {
        showCloudDialog({
          tone: 'error',
          icon: 'wifi-off',
          title: 'Internet Required',
          message: 'Internet connection is required to verify your monthly export quota.',
          confirmLabel: 'OK',
        });
        return false;
      }
      if (latest.remaining <= 0) {
        showQuotaExceededDialog(latest);
        return false;
      }
      return true;
    } catch {
      showCloudDialog({
        tone: 'error',
        icon: 'wifi-off',
        title: 'Cannot Verify Quota',
        message: 'Internet connection is required to verify your monthly export quota.',
        confirmLabel: 'OK',
      });
      return false;
    }
  }, [openAuthForExport, showCloudDialog, showQuotaExceededDialog, uid]);

  // Authoritatively consume 1 credit on Firestore server right before sharing (after file is ready)
  const commitExportCredit = useCallback(async () => {
    try {
      const nextQuota = await consumeExportQuota(uid);
      setQuota(nextQuota);
      setQuotaError('');
      return true;
    } catch (err) {
      if (err?.code === 'EXPORT_QUOTA_EXCEEDED') {
        const q = err.quota || quota;
        if (q) setQuota(q);
        showQuotaExceededDialog(q);
        return false;
      }

      showCloudDialog({
        tone: 'error',
        icon: 'wifi-off',
        title: 'Cannot Verify Quota',
        message: err?.message || 'Internet connection is required to verify your monthly export quota.',
        confirmLabel: 'OK',
      });
      return false;
    }
  }, [quota, showCloudDialog, showQuotaExceededDialog, uid]);

  const handleShareReport = useCallback(async () => {
    try {
      setIsSharing(true);
      const eligible = await precheckExportEligibility();
      if (!eligible) return;
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        throw new Error('Native sharing is not available on this device');
      }
      const result = await ensureReportImage();
      // Only deduct export credit once the report image is ready and shareable
      const credited = await commitExportCredit();
      if (!credited) return;
      await Sharing.shareAsync(result.uri, {
        dialogTitle: `Share ${result.fileName}`,
        mimeType: 'image/jpeg',
        UTI: 'public.jpeg',
      });
      
      await addHistoryEntry(report.monthLabel, 'JPG', 'Success', result.uri);

      const now = new Date();

      if (
        notificationSettings?.inAppNotificationsEnabled !== false &&
        notificationSettings?.exportConfirmations !== false
      ) {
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
      }
      trackEvent('report_exported', { format: 'jpg' });
    } catch (error) {
      Alert.alert('Share failed', error?.message || 'Unable to share this report right now.');
    } finally {
      setRenderReportImage(false);
      setIsSharing(false);
    }
  }, [ensureReportImage, addHistoryEntry, addSystemNotification, notificationSettings, report.monthLabel, precheckExportEligibility, commitExportCredit]);

  const handleExportPdf = useCallback(async () => {
    try {
      setIsSharing(true);
      const eligible = await precheckExportEligibility();
      if (!eligible) return;
      const html = generatePdfHtml(report, profile, reportPreferences, profileImage);
      const { uri } = await Print.printToFileAsync({
        html,
        base64: false
      });
      const fileName = `RideXpense-${formatMonthName(month, year)}-${year}-Report.pdf`;
      const reportDir = new FileSystem.Directory(FileSystem.Paths.document, REPORT_DIR_NAME);
      if (!reportDir.exists) {
        reportDir.create({ intermediates: true, idempotent: true });
      }
      const file = new FileSystem.File(reportDir, fileName);
      if (file.exists) {
        file.delete();
      }
      new FileSystem.File(uri).copy(file);

      // Only deduct export credit once the PDF file is successfully created
      const credited = await commitExportCredit();
      if (!credited) return;

      await Sharing.shareAsync(file.uri, {
        dialogTitle: `Share ${fileName}`,
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
      });
      
      await addHistoryEntry(report.monthLabel, 'PDF', 'Success', file.uri);

      const now = new Date();
      if (
        notificationSettings?.inAppNotificationsEnabled !== false &&
        notificationSettings?.exportConfirmations !== false
      ) {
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
      }
      trackEvent('report_exported', { format: 'pdf' });
    } catch (error) {
      Alert.alert('PDF Export failed', error?.message || 'Unable to generate PDF right now.');
    } finally {
      setIsSharing(false);
    }
  }, [profile, profileImage, reportPreferences, report, addSystemNotification, addHistoryEntry, notificationSettings, month, year, precheckExportEligibility, commitExportCredit]);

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
          <TouchableOpacity
            onPress={() => navigation.navigate('ReportPreferences')}
            style={s.backButton}
            hitSlop={10}
            disabled={isSharing}
          >
            <Feather name="sliders" size={19} color={C.primary} />
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <LoadingState />
        ) : (
          <Animated.View style={{ opacity: contentOpacity }}>
            {/* Export Quota / Sign-In Gate Card */}
            {!uid ? (
              <TouchableOpacity activeOpacity={0.86} style={s.quotaCardLocked} onPress={openAuthForExport}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={s.quotaIconWrap}>
                    <Feather name="lock" size={18} color={C.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.quotaTitle}>Sign In Required for Exports</Text>
                    <Text style={s.quotaSub}>
                      Sign up to get <Text style={{ color: C.income, fontWeight: '700' }}>10 free exports</Text> (PDF + JPG) for your first month only, then 3/month.
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={18} color={C.primary} />
                </View>
              </TouchableOpacity>
            ) : (
              <View style={s.quotaCard}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <View style={[s.quotaBadge, quota?.isFirstMonth ? s.quotaBadgeBonus : s.quotaBadgeStandard]}>
                    <Text style={[s.quotaBadgeTxt, { color: quota?.isFirstMonth ? C.income : C.primary }]}>
                      {quota?.isFirstMonth ? 'FIRST MONTH BONUS' : 'MONTHLY QUOTA'}
                    </Text>
                  </View>
                  {quotaError ? (
                    <TouchableOpacity onPress={loadQuota} hitSlop={8}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: C.primary }}>Retry</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={s.quotaCount}>
                      {quotaLoading && !quota
                        ? 'Checking...'
                        : `${quota?.remaining ?? FIRST_MONTH_EXPORT_LIMIT} / ${quota?.limit ?? FIRST_MONTH_EXPORT_LIMIT} left`}
                    </Text>
                  )}
                </View>

                {quota && !quotaError ? (
                  <>
                    <View style={s.quotaTrack}>
                      <View
                        style={[
                          s.quotaFill,
                          {
                            width: `${Math.min(100, Math.max(0, (quota.remaining / (quota.limit || 1)) * 100))}%`,
                            backgroundColor: quota.remaining === 0 ? C.error : (quota.isFirstMonth ? C.income : C.primary),
                          },
                        ]}
                      />
                    </View>
                    <Text style={s.quotaNote}>
                      {quota.isFirstMonth
                        ? `10 free PDF + JPG exports for your first month only (no rollover). After ${formatResetDate(quota.firstMonthEndsAtMs)}: 3 free/month.`
                        : quota.remaining === 0
                          ? `Monthly limit of 3 free PDF + JPG exports reached. Resets on ${formatResetDate(quota.resetsAtMs)} (no rollover).`
                          : `3 free PDF + JPG exports per month (no rollover). Resets on ${formatResetDate(quota.resetsAtMs)}.`}
                    </Text>
                  </>
                ) : quotaError ? (
                  <Text style={[s.quotaNote, { color: C.error }]}>{quotaError}</Text>
                ) : null}
              </View>
            )}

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

                  <TouchableHighlight
                    underlayColor="rgba(255,255,255,0.15)"
                    style={s.secondaryButton}
                    onPress={() => navigation.navigate('ReportPreferences')}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <Feather name="sliders" size={18} color={C.primary} />
                      <Text style={s.secondaryButtonText}>Report Preferences</Text>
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
  quotaCardLocked: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    backgroundColor: 'rgba(192, 193, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(192, 193, 255, 0.28)',
  },
  quotaIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(192, 193, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quotaCard: {
    borderRadius: 20,
    padding: 15,
    marginBottom: 14,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  quotaTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: C.textPrimary,
    marginBottom: 3,
  },
  quotaSub: {
    fontSize: 12,
    color: C.textMuted,
    lineHeight: 17,
  },
  quotaBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  quotaBadgeBonus: {
    backgroundColor: 'rgba(74, 222, 128, 0.14)',
  },
  quotaBadgeStandard: {
    backgroundColor: 'rgba(192, 193, 255, 0.14)',
  },
  quotaBadgeTxt: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  quotaCount: {
    fontSize: 13.5,
    fontWeight: '800',
    color: C.textPrimary,
  },
  quotaTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
    marginBottom: 8,
  },
  quotaFill: {
    height: '100%',
    borderRadius: 999,
  },
  quotaNote: {
    fontSize: 11.5,
    color: C.textDim,
    lineHeight: 16,
  },
});
