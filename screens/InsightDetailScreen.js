import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Dimensions, Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Path, Circle, Rect, Text as SvgText, Defs, LinearGradient, Stop } from 'react-native-svg';
import { getCategoryColor } from '../utils/colors';

const W = Dimensions.get('window').width;
const CHART_W = W - 72;

const C = {
  bg: '#0f1117',
  surface: '#1e1f26',
  surfaceLow: '#191b22',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  tertiary: '#4de082',
  error: '#ffb4ab',
  secondary: '#a4c9ff',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

/* ────── helpers ────── */

function fmt(v) { return Math.round(v).toLocaleString('en'); }

function shiftMonth(m, y, d) {
  let nm = m + d, ny = y;
  while (nm < 0) { nm += 12; ny--; }
  while (nm > 11) { nm -= 12; ny++; }
  return { month: nm, year: ny };
}

function monthKey(y, m) { return `${y}-${String(m + 1).padStart(2, '0')}`; }

function shortLabel(y, m) {
  return new Date(y, m, 1).toLocaleString('en', { month: 'short' });
}

function fullLabel(y, m) {
  return new Date(y, m, 1).toLocaleString('en', { month: 'long', year: 'numeric' });
}

function normCat(cat, type) {
  const r = typeof cat === 'string' && cat.trim() ? cat.trim() : 'Misc.';
  if (r === 'Other' || r === 'Misc') return 'Misc.';
  if (type === 'income' && (r === 'Ride Earnings' || r === 'Earnings')) return 'Earnings';
  return r;
}

/* ────── micro comparison bar chart ────── */

const ComparisonBars = React.memo(function ComparisonBars({ prev, curr, prevLabel, currLabel, color }) {
  const w = CHART_W;
  const h = 80;
  const barW = 38;
  const maxV = Math.max(1, prev, curr);
  const padT = 22;
  const innerH = h - padT - 18;

  const prevH = Math.max(2, (prev / maxV) * innerH);
  const currH = Math.max(2, (curr / maxV) * innerH);
  const cx1 = w * 0.35;
  const cx2 = w * 0.65;

  return (
    <Svg width={w} height={h}>
      <Rect x={cx1 - barW / 2} y={padT + innerH - prevH} width={barW} height={prevH} rx={8} fill={`${color}60`} />
      <Rect x={cx2 - barW / 2} y={padT + innerH - currH} width={barW} height={currH} rx={8} fill={color} />
      <SvgText x={cx1} y={padT + innerH - prevH - 6} fill={C.textDim} fontSize={10} fontWeight="700" textAnchor="middle">
        {fmt(prev)}
      </SvgText>
      <SvgText x={cx2} y={padT + innerH - currH - 6} fill={C.textPrimary} fontSize={10} fontWeight="700" textAnchor="middle">
        {fmt(curr)}
      </SvgText>
      <SvgText x={cx1} y={h - 2} fill={C.textDim} fontSize={9} fontWeight="600" textAnchor="middle">
        {prevLabel}
      </SvgText>
      <SvgText x={cx2} y={h - 2} fill={C.textPrimary} fontSize={9} fontWeight="600" textAnchor="middle">
        {currLabel}
      </SvgText>
    </Svg>
  );
});

/* ────── micro trend line chart ────── */

const TrendLine = React.memo(function TrendLine({ data, highlightKey, color = C.primary }) {
  const w = CHART_W;
  const h = 110;
  const padL = 32, padR = 16, padT = 14, padB = 22;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const metrics = useMemo(() => {
    if (!data.length) return null;
    const vals = data.map(d => d.value);
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(1, ...vals);
    const range = maxV - minV || 1;
    const points = data.map((d, i) => {
      const x = padL + (i / (data.length - 1 || 1)) * innerW;
      const y = padT + innerH - ((d.value - minV) / range) * innerH;
      return { x, y, ...d };
    });
    const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    // gradient fill path
    const fillPath = `${path} L${points[points.length - 1].x.toFixed(1)},${padT + innerH} L${points[0].x.toFixed(1)},${padT + innerH} Z`;
    return { points, path, fillPath, maxV, minV };
  }, [data, innerW, innerH, padL, padT]);

  if (!metrics) return null;

  return (
    <Svg width={w} height={h}>
      <Defs>
        <LinearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity="0.18" />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Path d={metrics.fillPath} fill="url(#trendFill)" />
      <Path d={metrics.path} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
      {metrics.points.map((p, i) => {
        const isHL = p.key === highlightKey;
        return (
          <React.Fragment key={i}>
            {isHL && <Circle cx={p.x} cy={p.y} r={10} fill={`${color}20`} />}
            <Circle cx={p.x} cy={p.y} r={isHL ? 4.5 : 2.5} fill={isHL ? color : `${color}80`} />
            <SvgText x={p.x} y={h - 3} fill={isHL ? C.primary : C.textDim} fontSize={9} fontWeight={isHL ? '700' : '500'} textAnchor="middle">
              {p.label}
            </SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
});

/* ────── skeleton ────── */

function SkeletonBlock({ height, width = '100%', style }) {
  return <View style={[s.skeletonBlock, { height, width }, style]} />;
}

function InsightSkeleton() {
  return (
    <View style={s.content}>
      {/* Summary card skeleton */}
      <View style={[s.summaryCard, { opacity: 0.6 }]}>
        <SkeletonBlock height={44} width={44} style={{ borderRadius: 16 }} />
        <View style={{ flex: 1, gap: 8 }}>
          <SkeletonBlock height={16} width="75%" />
          <SkeletonBlock height={12} width="90%" />
        </View>
      </View>
      {/* Chart card skeleton */}
      <View style={[s.chartCard, { opacity: 0.5 }]}>
        <SkeletonBlock height={10} width={80} style={{ marginBottom: 14 }} />
        <SkeletonBlock height={100} style={{ borderRadius: 14 }} />
      </View>
      {/* Comparison skeleton */}
      <View style={[s.compCard, { opacity: 0.4 }]}>
        <SkeletonBlock height={10} width={120} style={{ marginBottom: 12 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          <SkeletonBlock height={44} width={80} style={{ borderRadius: 12 }} />
          <SkeletonBlock height={44} width={80} style={{ borderRadius: 12 }} />
        </View>
      </View>
    </View>
  );
}

/* ────── main screen ────── */

export default function InsightDetailScreen({ navigation, route }) {
  const [entries, setEntries] = useState(null);
  const ctx = route.params?.analyticsContext;
  const notification = route.params;

  // Real data hydration from AsyncStorage
  useEffect(() => {
    AsyncStorage.getItem('rt_entries').then(stored => {
      setEntries(stored ? JSON.parse(stored) : []);
    }).catch(() => setEntries([]));
  }, []);

  // Contextual dataset generation — real data, focused subset
  const insightData = useMemo(() => {
    if (!entries || !ctx) return null;

    const now = new Date();
    const curM = now.getMonth();
    const curY = now.getFullYear();
    const filterCount = ctx.filter === '3M' ? 3 : ctx.filter === '12M' ? 12 : 6;

    // Build month buckets from real data
    const months = [];
    for (let i = filterCount - 1; i >= 0; i--) {
      const { month, year } = shiftMonth(curM, curY, -i);
      months.push({
        key: monthKey(year, month), month, year,
        label: shortLabel(year, month),
        fullLabel: fullLabel(year, month),
        income: 0, expense: 0, categoryTotal: 0,
      });
    }

    // Aggregate from real entry data
    entries.forEach(entry => {
      const token = typeof entry?.date === 'string' ? entry.date.slice(0, 7) : '';
      const type = entry?.type;
      const amount = Number(entry?.amount) || 0;
      const bucket = months.find(m => m.key === token);
      if (!bucket || (type !== 'income' && type !== 'expense')) return;
      bucket[type] += amount;

      if (ctx.category && ctx.catType === type) {
        const cat = normCat(entry?.category, type);
        if (cat === ctx.category) bucket.categoryTotal += amount;
      }
    });

    // Identify target + comparison months
    const target = months.find(m => m.key === ctx.targetMonthKey);
    const comp = months.find(m => m.key === ctx.comparisonMonthKey);

    // Determine chart type and build data
    const insight = ctx.targetInsight;
    let trendData, barPrev, barCurr, barPrevLabel, barCurrLabel, barColor;
    let chartType = 'trend'; // 'trend' | 'comparison'

    if (insight === 'fuel-increase' && ctx.category) {
      // Category comparison bars + trend
      chartType = 'comparison';
      barColor = getCategoryColor(ctx.category);
      barPrev = comp?.categoryTotal ?? 0;
      barCurr = target?.categoryTotal ?? 0;
      barPrevLabel = comp?.label ?? '';
      barCurrLabel = target?.label ?? '';
      trendData = months.map(m => ({ key: m.key, label: m.label, value: m.categoryTotal }));
    } else if (insight === 'savings-improved') {
      chartType = 'comparison';
      barColor = C.tertiary;
      barPrev = comp ? comp.income - comp.expense : 0;
      barCurr = target ? target.income - target.expense : 0;
      barPrevLabel = comp?.label ?? '';
      barCurrLabel = target?.label ?? '';
      trendData = months.map(m => ({ key: m.key, label: m.label, value: m.income - m.expense }));
    } else if (insight === 'expense-spike') {
      chartType = 'trend';
      trendData = months.map(m => ({ key: m.key, label: m.label, value: m.expense }));
    } else if (insight === 'income-drop') {
      chartType = 'comparison';
      barColor = '#f87171';
      barPrev = comp?.income ?? 0;
      barCurr = target?.income ?? 0;
      barPrevLabel = comp?.label ?? '';
      barCurrLabel = target?.label ?? '';
      trendData = months.map(m => ({ key: m.key, label: m.label, value: m.income }));
    } else {
      // Fallback: expense trend
      trendData = months.map(m => ({ key: m.key, label: m.label, value: m.expense }));
    }

    // Derive trend color
    let trendColor = C.primary;
    if (insight === 'fuel-increase') trendColor = getCategoryColor(ctx.category || 'Fuel');
    else if (insight === 'savings-improved') trendColor = C.tertiary;
    else if (insight === 'expense-spike') trendColor = '#f87171';
    else if (insight === 'income-drop') trendColor = C.secondary;

    // Compute comparison metrics
    let changePercent = null;
    let changeDirection = null;
    if (chartType === 'comparison' && barPrev > 0) {
      changePercent = Math.round(((barCurr - barPrev) / barPrev) * 100);
      changeDirection = changePercent >= 0 ? 'up' : 'down';
    }

    return {
      chartType,
      trendData, trendColor,
      barPrev, barCurr, barPrevLabel, barCurrLabel, barColor,
      target, comp,
      changePercent, changeDirection,
      filterLabel: ctx.filter,
    };
  }, [entries, ctx]);

  const title = notification?.title || notification?.subtype || 'Insight';
  const message = notification?.message || '';
  const tooltip = ctx?.tooltip;
  const insight = ctx?.targetInsight;

  // Insight-specific icon
  const insightIcon = useMemo(() => {
    if (insight === 'fuel-increase') return 'trending-up';
    if (insight === 'savings-improved') return 'trending-up';
    if (insight === 'expense-spike') return 'alert-triangle';
    if (insight === 'income-drop') return 'trending-down';
    return 'bar-chart-2';
  }, [insight]);

  const insightIconColor = useMemo(() => {
    if (insight === 'fuel-increase') return getCategoryColor('Fuel');
    if (insight === 'savings-improved') return C.tertiary;
    if (insight === 'expense-spike') return '#f87171';
    if (insight === 'income-drop') return C.secondary;
    return C.primary;
  }, [insight]);

  // Navigation: View Full Analytics — pushes directly without going back
  const openFullAnalytics = useCallback(() => {
    // Navigate to Main tabs, then to Reports with contextual filter
    navigation.navigate('Main', {
      screen: 'Reports',
      params: { initialFilter: ctx?.filter },
    });
  }, [navigation, ctx?.filter]);

  // Dismiss: just go back
  const dismiss = useCallback(() => navigation.goBack(), [navigation]);

  return (
    <SafeAreaView style={s.safeArea}>
      <View style={s.header}>
        <TouchableOpacity onPress={dismiss} style={s.headerBtn} hitSlop={10}>
          <Feather name="arrow-left" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Insight</Text>
        <View style={{ width: 40 }} />
      </View>

      {!entries ? (
        <InsightSkeleton />
      ) : (
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>

          {/* ── Headline card ── */}
          <View style={s.summaryCard}>
            <View style={[s.summaryIconWrap, { backgroundColor: `${insightIconColor}18` }]}>
              <Feather name={insightIcon} size={20} color={insightIconColor} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.summaryTitle}>{title}</Text>
              <Text style={s.summaryMessage}>{message}</Text>
            </View>
          </View>

          {/* ── Tooltip chip ── */}
          {tooltip ? (
            <View style={[s.tooltipChip, { backgroundColor: `${insightIconColor}20`, borderColor: `${insightIconColor}30` }]}>
              <Feather name={insightData?.changeDirection === 'down' ? 'trending-down' : 'trending-up'} size={14} color={insightIconColor} />
              <Text style={[s.tooltipText, { color: insightIconColor }]}>{tooltip}</Text>
            </View>
          ) : null}

          {/* ── Comparison bars (when applicable) ── */}
          {insightData?.chartType === 'comparison' && insightData.barPrev != null ? (
            <View style={s.compCard}>
              <Text style={s.compLabel}>MONTH COMPARISON</Text>
              <ComparisonBars
                prev={insightData.barPrev}
                curr={insightData.barCurr}
                prevLabel={insightData.barPrevLabel}
                currLabel={insightData.barCurrLabel}
                color={insightData.barColor}
              />
              {insightData.changePercent != null ? (
                <View style={s.changeRow}>
                  <View style={[s.changePill, { backgroundColor: `${insightData.changeDirection === 'up' ? (insight === 'savings-improved' ? C.tertiary : '#f87171') : (insight === 'income-drop' ? '#f87171' : C.tertiary)}15` }]}>
                    <Feather
                      name={insightData.changeDirection === 'up' ? 'arrow-up-right' : 'arrow-down-right'}
                      size={13}
                      color={insightData.changeDirection === 'up' ? (insight === 'savings-improved' ? C.tertiary : '#f87171') : (insight === 'income-drop' ? '#f87171' : C.tertiary)}
                    />
                    <Text style={[s.changeText, { color: insightData.changeDirection === 'up' ? (insight === 'savings-improved' ? C.tertiary : '#f87171') : (insight === 'income-drop' ? '#f87171' : C.tertiary) }]}>
                      {Math.abs(insightData.changePercent)}% {insightData.changeDirection === 'up' ? 'increase' : 'decrease'}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* ── Trend line chart ── */}
          {insightData?.trendData ? (
            <View style={s.chartCard}>
              <Text style={s.chartLabel}>{insightData.filterLabel} TREND</Text>
              <View style={{ alignItems: 'center', marginTop: 10 }}>
                <TrendLine
                  data={insightData.trendData}
                  highlightKey={ctx?.targetMonthKey}
                  color={insightData.trendColor}
                />
              </View>
            </View>
          ) : null}

          {/* ── Contextual explanation ── */}
          <View style={s.explanationCard}>
            <Text style={s.explanationLabel}>WHAT THIS MEANS</Text>
            <Text style={s.explanationText}>
              {insight === 'fuel-increase'
                ? 'Your fuel spending has risen compared to the previous month. This could be due to longer routes, more trips, or fuel price changes. Monitoring this trend helps plan ahead.'
                : insight === 'savings-improved'
                ? 'Great progress — you saved more this month. Consistent tracking helps maintain this momentum and identify what contributed to the improvement.'
                : insight === 'expense-spike'
                ? 'Your total spending is running above your recent average. Reviewing individual categories can reveal whether this is a one-time event or an emerging pattern.'
                : insight === 'income-drop'
                ? 'Your income is lower than the previous period. This could be seasonal or route-related — tracking consistently will help you spot and plan around the trend.'
                : 'Review your recent financial activity for more context on this insight.'}
            </Text>
          </View>

          {/* ── Action buttons ── */}
          <TouchableOpacity style={s.primaryBtn} activeOpacity={0.85} onPress={openFullAnalytics}>
            <Feather name="bar-chart" size={16} color="#0d0096" />
            <Text style={s.primaryBtnText}>View Full Analytics</Text>
          </TouchableOpacity>

          <TouchableOpacity style={s.secondaryBtn} activeOpacity={0.85} onPress={dismiss}>
            <Feather name="check" size={16} color={C.textDim} />
            <Text style={s.secondaryBtnText}>Dismiss</Text>
          </TouchableOpacity>

        </ScrollView>
      )}
    </SafeAreaView>
  );
}

/* ────── styles ────── */

const s = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
  },
  headerBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: C.surfaceLow,
    borderWidth: 1, borderColor: C.surfaceHigh, alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: C.textPrimary },
  content: { paddingHorizontal: 18, paddingBottom: 40 },

  /* Summary card */
  summaryCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 14,
    backgroundColor: C.surfaceLow, borderRadius: 20, padding: 18,
    borderWidth: 1, borderColor: C.surfaceHigh, marginBottom: 14,
  },
  summaryIconWrap: {
    width: 44, height: 44, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  summaryTitle: { fontSize: 17, fontWeight: '700', color: C.textPrimary, marginBottom: 4 },
  summaryMessage: { fontSize: 13, color: C.textMuted, lineHeight: 20 },

  /* Tooltip */
  tooltipChip: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 14, marginBottom: 14, alignSelf: 'flex-start',
    borderWidth: 1,
  },
  tooltipText: { fontSize: 12, fontWeight: '700' },

  /* Comparison card */
  compCard: {
    backgroundColor: C.surfaceLow, borderRadius: 20, padding: 18,
    borderWidth: 1, borderColor: C.surfaceHigh, marginBottom: 14,
  },
  compLabel: {
    fontSize: 10, fontWeight: '700', color: C.textDim,
    letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 8,
  },
  changeRow: { alignItems: 'center', marginTop: 10 },
  changePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
  },
  changeText: { fontSize: 12, fontWeight: '700' },

  /* Chart card */
  chartCard: {
    backgroundColor: C.surfaceLow, borderRadius: 20, padding: 18,
    borderWidth: 1, borderColor: C.surfaceHigh, marginBottom: 14,
  },
  chartLabel: {
    fontSize: 10, fontWeight: '700', color: C.textDim,
    letterSpacing: 1.2, textTransform: 'uppercase',
  },

  /* Explanation */
  explanationCard: {
    backgroundColor: C.surface, borderRadius: 18, padding: 16,
    borderWidth: 1, borderColor: C.surfaceHigh, marginBottom: 20,
  },
  explanationLabel: {
    fontSize: 10, fontWeight: '700', color: C.textDim,
    letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8,
  },
  explanationText: { fontSize: 13, color: C.textMuted, lineHeight: 21 },

  /* Buttons */
  primaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: C.primary, borderRadius: 16, paddingVertical: 16, marginBottom: 10,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700', color: '#0d0096' },
  secondaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: C.surface, borderRadius: 16, paddingVertical: 14,
    borderWidth: 1, borderColor: C.surfaceHigh,
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '600', color: C.textDim },

  skeletonBlock: { backgroundColor: '#262830', borderRadius: 12 },
});
