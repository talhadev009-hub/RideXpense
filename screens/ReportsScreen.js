import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Animated, Dimensions, Easing, AccessibilityInfo, DeviceEventEmitter } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Path, Circle, Line, Text as SvgText, Rect } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import ProfileHeader from '../components/ProfileHeader';
import { getCategoryColor } from '../utils/colors';
import { getEntriesCached } from '../services/entriesStore';

const W = Dimensions.get('window').width;

const C = {
  bg: '#111319',
  surfaceHigh: '#282a30',
  surfaceLow: '#191b22',
  surface: '#1e1f26',
  primary: '#c0c1ff',
  tertiary: '#4de082',
  error: '#ffb4ab',
  secondary: '#a4c9ff',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

const EXPENSE_CATS = ['Fuel', 'Food', 'Maintenance', 'Misc.'];
const INCOME_CATS = ['Earnings', 'Bonus', 'Misc.'];
const TIME_FILTERS = ['3M', '6M', '12M'];
const MONTHS_BY_FILTER = Object.freeze({ '3M': 3, '6M': 6, '12M': 12 });
const PRELOAD_HISTORY_MONTHS = MONTHS_BY_FILTER['12M'] * 2;
const CHART_DRAW_DURATION = 900;
const MINI_CHART_DRAW_DURATION = 820;
const POINT_DELAY = 55;
const SKELETON_MIN_MS = 150;
const SKELETON_MAX_MS = 300;
const easeOutCubic = Easing.out(Easing.cubic);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function fmt(value) {
  return Math.round(value).toLocaleString('en');
}

function fmtK(value) {
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}K`;
  return Math.round(value).toString();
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

function shortMonth(year, month) {
  return new Date(year, month, 1).toLocaleString('en', { month: 'short' }).toUpperCase();
}

function getMonthKey(year, month) {
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

function normalizeCategory(category, type) {
  const raw = typeof category === 'string' && category.trim() ? category.trim() : 'Misc.';
  if (raw === 'Other' || raw === 'Misc' || raw === 'Misc.') return 'Misc.';
  if (type === 'income' && (raw === 'Ride Earnings' || raw === 'Earnings')) return 'Earnings';
  return raw;
}

function createEmptyMonth(year, month) {
  return {
    key: getMonthKey(year, month),
    month,
    year,
    label: shortMonth(year, month),
    income: 0,
    expense: 0,
    net: 0,
    categories: {
      expense: {},
      income: {},
    },
  };
}

function buildInsights(monthlyStats) {
  const list = [];
  const lastMonth = monthlyStats[monthlyStats.length - 1];
  const prevMonth = monthlyStats.length > 1 ? monthlyStats[monthlyStats.length - 2] : null;

  if (lastMonth && prevMonth) {
    if (prevMonth.expense > 0 && lastMonth.expense > prevMonth.expense * 1.1) {
      const pct = Math.round(((lastMonth.expense - prevMonth.expense) / prevMonth.expense) * 100);
      list.push({
        subtype: 'expense-warning',
        icon: 'alert-triangle',
        iconColor: '#fb923c',
        iconBg: '#fb923c18',
        text: `Expenses increased by ${pct}% compared to last month`,
        tag: 'WARNING',
        tagColor: '#fb923c',
      });
    } else if (prevMonth.expense === 0 && lastMonth.expense > 0) {
      list.push({
        subtype: 'expense-warning',
        icon: 'alert-triangle',
        iconColor: '#fb923c',
        iconBg: '#fb923c18',
        text: 'Expenses recorded this month (none recorded last month)',
        tag: 'INFO',
        tagColor: '#fb923c',
      });
    }

    if (lastMonth.net > prevMonth.net) {
      list.push({
        subtype: 'savings-positive',
        icon: 'check-circle',
        iconColor: '#4ade80',
        iconBg: '#4ade8018',
        text: 'You saved more than last month',
        tag: 'POSITIVE',
        tagColor: '#4ade80',
      });
    }

    if (prevMonth.expense > 0 && Math.abs(lastMonth.expense - prevMonth.expense) < prevMonth.expense * 0.05) {
      list.push({
        subtype: 'expense-stable',
        icon: 'arrow-right',
        iconColor: C.secondary,
        iconBg: `${C.secondary}18`,
        text: 'Spending is stabilizing compared to last month',
        tag: 'TREND',
        tagColor: C.secondary,
      });
    }

    if (prevMonth.income > 0 && lastMonth.income > prevMonth.income * 1.1) {
      const pct = Math.round(((lastMonth.income - prevMonth.income) / prevMonth.income) * 100);
      list.push({
        subtype: 'income-positive',
        icon: 'trending-up',
        iconColor: '#4ade80',
        iconBg: '#4ade8018',
        text: `Income grew by ${pct}% compared to last month`,
        tag: 'POSITIVE',
        tagColor: '#4ade80',
      });
    } else if (prevMonth.income === 0 && lastMonth.income > 0) {
      list.push({
        subtype: 'income-positive',
        icon: 'trending-up',
        iconColor: '#4ade80',
        iconBg: '#4ade8018',
        text: 'Income recorded this month (none recorded last month)',
        tag: 'POSITIVE',
        tagColor: '#4ade80',
      });
    }
  }

  if (!list.length) {
    list.push({
      subtype: 'info',
      icon: 'info',
      iconColor: C.textDim,
      iconBg: '#ffffff08',
      text: 'Add more entries for personalized insights',
      tag: 'INFO',
      tagColor: C.textDim,
    });
  }

  return list;
}

function buildTimeframeAnalytics(monthHistory, categories) {
  return TIME_FILTERS.reduce((cache, filterKey) => {
    const monthCount = MONTHS_BY_FILTER[filterKey];
    const sliceStart = monthHistory.length - monthCount;
    const prevSliceStart = Math.max(0, sliceStart - monthCount);
    const windowMonths = monthHistory.slice(sliceStart);
    const previousMonths = monthHistory.slice(prevSliceStart, sliceStart);
    const chartData = windowMonths.map(({ key, month, year, label, income, expense, net }) => ({
      key,
      month,
      year,
      label,
      income,
      expense,
      net,
    }));
    const totalNet = chartData.reduce((sum, month) => sum + month.net, 0);
    const prevNet = previousMonths.reduce((sum, month) => sum + month.net, 0);
    const pctChange = prevNet !== 0 ? Math.round(((totalNet - prevNet) / Math.abs(prevNet)) * 100) : 0;
    const categorySeries = { expense: {}, income: {} };

    ['expense', 'income'].forEach((type) => {
      categories[type].forEach((category) => {
        categorySeries[type][category] = windowMonths.map((month) => ({
          key: month.key,
          value: month.categories[type][category] || 0,
        }));
      });
    });

    cache[filterKey] = {
      chartData,
      labels: chartData.map((month) => month.label),
      totalNet,
      pctChange,
      insights: buildInsights(chartData),
      categorySeries,
    };
    return cache;
  }, {});
}

function distanceBetween(a, b) {
  if (!a || !b) return 0;
  return Math.hypot((b.x || 0) - (a.x || 0), (b.y || 0) - (a.y || 0));
}

function calculatePathLength(points) {
  return points.reduce((sum, point, index) => sum + distanceBetween(points[index - 1], point), 0);
}

function SkeletonBlock({ height, width = '100%', style }) {
  return <View style={[st.skeletonBlock, { height, width }, style]} />;
}

function AnalyticsSkeleton() {
  return (
    <>
      <View style={st.netCard}>
        <SkeletonBlock height={12} width={110} />
        <View style={st.skeletonSummaryRow}>
          <SkeletonBlock height={30} width={160} />
          <SkeletonBlock height={34} width={74} style={{ borderRadius: 999 }} />
        </View>
      </View>

      <View style={st.card}>
        <SkeletonBlock height={18} width={180} />
        <SkeletonBlock height={LINECHART_H} style={{ marginTop: 18, borderRadius: 18 }} />
      </View>

      <View style={st.card}>
        <SkeletonBlock height={18} width={220} />
        <SkeletonBlock height={BARCHART_H} style={{ marginTop: 18, borderRadius: 18 }} />
      </View>

      <View style={[st.card, { minHeight: 330 }]}>
        <SkeletonBlock height={18} width={160} />
        <SkeletonBlock height={10} width={150} style={{ marginTop: 10 }} />
        <View style={st.skeletonToggleRow}>
          <SkeletonBlock height={36} style={{ flex: 1, borderRadius: 12 }} />
          <SkeletonBlock height={36} style={{ flex: 1, borderRadius: 12 }} />
        </View>
        <SkeletonBlock height={42} style={{ marginTop: 14, borderRadius: 16 }} />
        <SkeletonBlock height={22} width={210} style={{ marginTop: 20 }} />
        <SkeletonBlock height={70} style={{ marginTop: 18, borderRadius: 18 }} />
      </View>

      <View style={{ marginTop: 4, marginBottom: 12 }}>
        <SkeletonBlock height={18} width={100} style={{ marginBottom: 14 }} />
        {[0, 1, 2].map((value) => (
          <View key={value} style={st.insightSkeletonCard}>
            <SkeletonBlock height={36} width={36} style={{ borderRadius: 18 }} />
            <View style={{ flex: 1 }}>
              <SkeletonBlock height={14} width="88%" />
              <SkeletonBlock height={10} width={90} style={{ marginTop: 10 }} />
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

function TimeFilter({ selected, onSelect }) {
  const anims = useRef(TIME_FILTERS.map(() => new Animated.Value(1))).current;

  const handlePress = (value, index) => {
    Animated.sequence([
      Animated.timing(anims[index], { toValue: 0.92, duration: 80, useNativeDriver: true }),
      Animated.spring(anims[index], { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();
    onSelect(value);
  };

  return (
    <View style={st.filterRow}>
      {TIME_FILTERS.map((value, index) => {
        const active = selected === value;
        return (
          <Animated.View key={value} style={{ flex: 1, transform: [{ scale: anims[index] }] }}>
            <TouchableOpacity
              onPress={() => handlePress(value, index)}
              activeOpacity={0.8}
              style={[st.filterPill, active && st.filterPillActive]}
            >
              <Text style={[st.filterText, active && st.filterTextActive]}>{value}</Text>
            </TouchableOpacity>
          </Animated.View>
        );
      })}
    </View>
  );
}

const LINECHART_H = 200;
const LineChart = React.memo(function LineChart({ data, highlightedMonthKey, comparisonMonthKey, animationKey, reduceMotion }) {
  const yAxisW = 36;
  const padR = 24;
  const chartW = W - 64;
  const totalW = chartW + yAxisW;
  const chartH = 170;
  const padT = 14;
  const padB = 28;
  const innerW = chartW - padR;
  const innerH = chartH - padT - padB;
  const lineProgress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const pointAnims = useRef([]);

  const chartMetrics = useMemo(() => {
    if (!data.length) return null;

    const allVals = data.flatMap((month) => [month.income, month.expense]);
    const maxV = Math.max(1, ...allVals);
    const minV = Math.min(0, ...allVals);
    const range = maxV - minV || 1;
    const toX = (index) => yAxisW + (index / (data.length - 1 || 1)) * innerW;
    const toY = (value) => padT + innerH - ((value - minV) / range) * innerH;
    const points = data.map((month, index) => ({
      key: month.key,
      label: month.label,
      x: toX(index),
      incomeY: toY(month.income),
      expenseY: toY(month.expense),
      isHighlighted: month.key === highlightedMonthKey,
      isComparison: month.key === comparisonMonthKey,
    }));
    const buildPath = (key) => data
      .map((month, index) => `${index === 0 ? 'M' : 'L'}${toX(index).toFixed(1)},${toY(month[key]).toFixed(1)}`)
      .join(' ');

    return {
      incomePath: buildPath('income'),
      expensePath: buildPath('expense'),
      points,
      lengths: {
        income: calculatePathLength(points.map((point) => ({ x: point.x, y: point.incomeY }))),
        expense: calculatePathLength(points.map((point) => ({ x: point.x, y: point.expenseY }))),
      },
      yTicks: [0, Math.round(maxV / 2), Math.round(maxV)],
      toY,
    };
  }, [comparisonMonthKey, data, highlightedMonthKey, innerH, innerW, padT, yAxisW]);

  if (chartMetrics) {
    pointAnims.current = chartMetrics.points.map((_, index) => pointAnims.current[index] || new Animated.Value(reduceMotion ? 1 : 0));
  }

  useEffect(() => {
    if (!chartMetrics) return undefined;

    lineProgress.stopAnimation();
    pointAnims.current.forEach((anim) => anim.stopAnimation());

    if (reduceMotion) {
      lineProgress.setValue(1);
      pointAnims.current.forEach((anim) => anim.setValue(1));
      return undefined;
    }

    lineProgress.setValue(0);
    pointAnims.current.forEach((anim) => anim.setValue(0));

    const lineAnim = Animated.timing(lineProgress, {
      toValue: 1,
      duration: CHART_DRAW_DURATION,
      easing: easeOutCubic,
      useNativeDriver: false,
    });

    const pointGroup = Animated.stagger(
      POINT_DELAY,
      pointAnims.current.map((anim) => Animated.timing(anim, {
        toValue: 1,
        duration: 180,
        easing: easeOutCubic,
        useNativeDriver: false,
      })),
    );

    const sequence = Animated.sequence([lineAnim, pointGroup]);
    sequence.start();

    return () => sequence.stop();
  }, [animationKey, chartMetrics, lineProgress, reduceMotion]);

  if (!chartMetrics) return <View style={{ height: LINECHART_H }} />;

  const lineDashOffset = (length) => lineProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [Math.max(1, length), 0],
  });

  return (
    <View style={{ height: LINECHART_H }}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16, marginBottom: 12 }}>
        {[['INCOME', '#4ade80'], ['EXPENSES', '#f87171']].map(([label, color]) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
            <Text style={{ fontSize: 10, color: C.textDim, fontWeight: '600', letterSpacing: 0.5 }}>{label}</Text>
          </View>
        ))}
      </View>
      <Svg width={totalW} height={chartH} viewBox={`0 0 ${totalW} ${chartH}`}>
        {chartMetrics.yTicks.map((value, index) => (
          <React.Fragment key={`yt${index}`}>
            <Line x1={yAxisW} x2={totalW} y1={chartMetrics.toY(value)} y2={chartMetrics.toY(value)} stroke="#ffffff0a" strokeWidth={1} />
            <SvgText x={yAxisW - 6} y={chartMetrics.toY(value) + 4} fill={C.textMuted} fontSize={9} fontWeight="600" textAnchor="end">
              {fmtK(value)}
            </SvgText>
          </React.Fragment>
        ))}

        {chartMetrics.points.filter((point) => point.isComparison).map((point) => (
          <Line key={`${point.key}-comparison`} x1={point.x} x2={point.x} y1={10} y2={chartH - padB} stroke="rgba(164, 201, 255, 0.18)" strokeWidth={1} />
        ))}
        {chartMetrics.points.filter((point) => point.isHighlighted).map((point) => (
          <Line key={`${point.key}-highlight`} x1={point.x} x2={point.x} y1={10} y2={chartH - padB} stroke="rgba(192, 193, 255, 0.28)" strokeWidth={2} />
        ))}

        <AnimatedPath
          d={chartMetrics.incomePath}
          fill="none"
          stroke="#4ade80"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeDasharray={`${Math.max(1, chartMetrics.lengths.income)} ${Math.max(1, chartMetrics.lengths.income)}`}
          strokeDashoffset={lineDashOffset(chartMetrics.lengths.income)}
        />
        <AnimatedPath
          d={chartMetrics.expensePath}
          fill="none"
          stroke="#f87171"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeDasharray={`${Math.max(1, chartMetrics.lengths.expense)} ${Math.max(1, chartMetrics.lengths.expense)}`}
          strokeDashoffset={lineDashOffset(chartMetrics.lengths.expense)}
        />
        {chartMetrics.points.map((point, index) => (
          <React.Fragment key={index}>
            <AnimatedCircle
              cx={point.x}
              cy={point.incomeY}
              r={pointAnims.current[index].interpolate({ inputRange: [0, 1], outputRange: [0, point.isHighlighted ? 5.2 : point.isComparison ? 4.2 : 3.5] })}
              fill="#4ade80"
              opacity={pointAnims.current[index].interpolate({ inputRange: [0, 1], outputRange: [0, point.isComparison ? 0.85 : 1] })}
            />
            <AnimatedCircle
              cx={point.x}
              cy={point.expenseY}
              r={pointAnims.current[index].interpolate({ inputRange: [0, 1], outputRange: [0, point.isHighlighted ? 5.2 : point.isComparison ? 4.2 : 3.5] })}
              fill="#f87171"
              opacity={pointAnims.current[index].interpolate({ inputRange: [0, 1], outputRange: [0, point.isComparison ? 0.85 : 1] })}
            />
          </React.Fragment>
        ))}

        {chartMetrics.points.map((point, index) => (
          <SvgText
            key={`l${index}`}
            x={point.x}
            y={chartH - 6}
            fill={point.isHighlighted ? C.primary : point.isComparison ? C.secondary : C.textMuted}
            fontSize={10}
            fontWeight={point.isHighlighted ? '700' : '600'}
            textAnchor="middle"
          >
            {point.label}
          </SvgText>
        ))}
      </Svg>
    </View>
  );
});

const BARCHART_H = 150;
const BarChart = React.memo(function BarChart({ data, highlightedMonthKey, comparisonMonthKey }) {
  const yAxisW = 36;
  const padR = 16;
  const chartW = W - 64;
  const totalW = chartW + yAxisW;
  const chartH = BARCHART_H;
  const padT = 20;
  const padB = 28;
  const innerH = chartH - padT - padB;
  const barsW = chartW - padR;
  const barGroupW = barsW / (data.length || 1);
  const barW = Math.min(16, barGroupW * 0.3);

  const chartMetrics = useMemo(() => {
    const maxV = Math.max(1, ...data.flatMap((month) => [month.income, month.expense]));
    const yTicks = [0, Math.round(maxV / 2), Math.round(maxV)];
    const bars = data.map((month, index) => {
      const cx = yAxisW + barGroupW * index + barGroupW / 2;
      const incomeHeight = Math.max(month.income > 0 ? 3 : 0, (month.income / maxV) * innerH);
      const expenseHeight = Math.max(month.expense > 0 ? 3 : 0, (month.expense / maxV) * innerH);

      return {
        key: month.key,
        label: month.label,
        income: month.income,
        expense: month.expense,
        cx,
        incomeHeight,
        expenseHeight,
        isHighlighted: month.key === highlightedMonthKey,
        isComparison: month.key === comparisonMonthKey,
      };
    });

    return { bars, maxV, yTicks };
  }, [barGroupW, comparisonMonthKey, data, highlightedMonthKey, innerH, yAxisW]);

  return (
    <View style={{ height: BARCHART_H }}>
      <Svg width={totalW} height={chartH} viewBox={`0 0 ${totalW} ${chartH}`}>
        {chartMetrics.yTicks.map((value, index) => {
          const yPos = padT + innerH - (value / chartMetrics.maxV) * innerH;
          return (
            <React.Fragment key={`yt${index}`}>
              <Line x1={yAxisW} x2={totalW} y1={yPos} y2={yPos} stroke="#ffffff08" strokeWidth={1} />
              <SvgText x={yAxisW - 6} y={yPos + 4} fill={C.textDim} fontSize={9} fontWeight="600" textAnchor="end">
                {fmtK(value)}
              </SvgText>
            </React.Fragment>
          );
        })}
        {chartMetrics.bars.map((bar, index) => (
          <React.Fragment key={index}>
            {bar.isHighlighted ? (
              <Rect x={bar.cx - barGroupW / 2 + 4} y={padT - 6} width={barGroupW - 8} height={innerH + 18} rx={12} fill="rgba(192, 193, 255, 0.08)" />
            ) : null}
            <Rect
              x={bar.cx - barW - 2}
              y={padT + innerH - bar.incomeHeight}
              width={barW}
              height={bar.incomeHeight}
              rx={4}
              fill="#4ade80"
              opacity={bar.isHighlighted ? 1 : bar.isComparison ? 0.82 : 0.6}
            />
            <Rect
              x={bar.cx + 2}
              y={padT + innerH - bar.expenseHeight}
              width={barW}
              height={bar.expenseHeight}
              rx={4}
              fill="#f87171"
              opacity={bar.isHighlighted ? 1 : bar.isComparison ? 0.82 : 0.6}
            />
            {bar.isHighlighted ? (
              <>
                <SvgText x={bar.cx - barW / 2 - 2} y={padT + innerH - bar.incomeHeight - 6} fill="#4ade80" fontSize={9} fontWeight="700" textAnchor="middle">
                  {fmtK(bar.income)}
                </SvgText>
                <SvgText x={bar.cx + barW / 2 + 2} y={padT + innerH - bar.expenseHeight - 6} fill="#f87171" fontSize={9} fontWeight="700" textAnchor="middle">
                  {fmtK(bar.expense)}
                </SvgText>
              </>
            ) : null}
            <SvgText
              x={bar.cx}
              y={chartH - 6}
              fill={bar.isHighlighted ? C.primary : bar.isComparison ? C.secondary : C.textDim}
              fontSize={10}
              fontWeight={bar.isHighlighted ? '700' : '600'}
              textAnchor="middle"
            >
              {bar.label}
            </SvgText>
          </React.Fragment>
        ))}
      </Svg>
    </View>
  );
});

const TrendMiniChart = React.memo(function TrendMiniChart({ values, labels, monthKeys, color, highlightedMonthKey, animationKey, reduceMotion }) {
  const padL = 16;
  const padR = 20;
  const w = W - 64;
  const h = 70;
  const chartH = h - 18;
  const hasData = values.some((value) => value > 0);
  const pathProgress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  const chartMetrics = useMemo(() => {
    if (!values.length || !hasData) return null;

    const maxV = Math.max(1, ...values);
    const points = values.map((value, index) => {
      const x = padL + (index / (values.length - 1 || 1)) * (w - padL - padR);
      const y = chartH - (value / maxV) * (chartH - 10) - 5;
      return {
        key: monthKeys[index],
        x,
        y,
        label: labels && labels[index] ? labels[index] : '',
        value,
        segment: `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`,
      };
    });

    return {
      path: points.map((point) => point.segment).join(' '),
      points,
      length: calculatePathLength(points),
    };
  }, [chartH, hasData, labels, monthKeys, padL, padR, values, w]);

  useEffect(() => {
    if (!chartMetrics) return undefined;

    pathProgress.stopAnimation();

    if (reduceMotion) {
      pathProgress.setValue(1);
      return undefined;
    }

    pathProgress.setValue(0);

    const draw = Animated.timing(pathProgress, {
      toValue: 1,
      duration: MINI_CHART_DRAW_DURATION,
      easing: easeOutCubic,
      useNativeDriver: false,
    });
    draw.start();

    return () => draw.stop();
  }, [animationKey, chartMetrics, pathProgress, reduceMotion]);

  if (!values.length) return null;

  if (!chartMetrics) {
    return (
      <View style={{ width: w, height: h, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 12, color: C.textDim }}>No data available</Text>
      </View>
    );
  }

  const pathLength = Math.max(1, chartMetrics.length);
  const pathDashOffset = pathProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [pathLength, 0],
  });

  return (
    <Svg width={w} height={h}>
      <AnimatedPath
        d={chartMetrics.path}
        fill="none"
        stroke={color}
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeDasharray={`${pathLength} ${pathLength}`}
        strokeDashoffset={pathDashOffset}
      />
      {chartMetrics.points.filter((point) => point.key === highlightedMonthKey).map((point) => (
        <Circle key={`${point.key}-focus`} cx={point.x} cy={point.y} r={5} fill={color} />
      ))}
      {chartMetrics.points.map((point, index) => (
        <SvgText
          key={index}
          x={point.x}
          y={h - 2}
          fill={point.key === highlightedMonthKey ? C.primary : C.textMuted}
          fontSize={9}
          fontWeight={point.key === highlightedMonthKey ? '700' : '600'}
          textAnchor="middle"
        >
          {point.label}
        </SvgText>
      ))}
    </Svg>
  );
});

const InsightRow = React.memo(function InsightRow({ icon, iconColor, iconBg, text, tag, tagColor, highlighted, index = 0 }) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 200, delay: index * 120, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 200, delay: index * 120, useNativeDriver: true }),
    ]).start();
  }, [fadeAnim, slideAnim, index]);

  return (
    <Animated.View
      style={[
        st.insightRow,
        highlighted && st.insightRowHighlighted,
        { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
      ]}
    >
      <View style={[st.insightIcon, { backgroundColor: iconBg }]}>
        <Feather name={icon} size={16} color={iconColor} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.insightText}>{text}</Text>
        <Text style={[st.insightTag, { color: tagColor }]}>{tag}</Text>
      </View>
    </Animated.View>
  );
});

export default function ReportsScreen({ route, navigation }) {
  const insets = useSafeAreaInsets();
  const now = new Date();
  const curM = now.getMonth();
  const curY = now.getFullYear();
  const [entries, setEntries] = useState([]);
  const [entriesLoading, setEntriesLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [filter, setFilter] = useState('6M');
  const [catType, setCatType] = useState('expense');
  const [selectedCat, setSelectedCat] = useState(null);
  const [renderBelowFold, setRenderBelowFold] = useState(false);
  const [transitionPhase, setTransitionPhase] = useState('idle');
  const [chartAnimationTick, setChartAnimationTick] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const chartFade = useRef(new Animated.Value(1)).current;
  const catFade = useRef(new Animated.Value(1)).current;
  const catInfoFade = useRef(new Animated.Value(1)).current;
  const catIndicatorFade = useRef(new Animated.Value(1)).current;
  const contentFade = useRef(new Animated.Value(0)).current;
  const scrollViewRef = useRef(null);
  const transitionTimers = useRef([]);
  const loadingTimer = useRef(null);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(Boolean(enabled));
    });
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduceMotion);

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  const clearTransitionTimers = useCallback(() => {
    transitionTimers.current.forEach((timer) => clearTimeout(timer));
    transitionTimers.current = [];
  }, []);

  useEffect(() => clearTransitionTimers, [clearTransitionTimers]);

  const pulseAnimatedValue = useCallback((animatedValue, fromValue) => {
    animatedValue.stopAnimation();
    animatedValue.setValue(fromValue);
    Animated.timing(animatedValue, {
      toValue: 1,
      duration: 140,
      useNativeDriver: true,
    }).start();
  }, []);

  const pulseCategory = useCallback(() => {
    if (reduceMotion) {
      catFade.setValue(1);
      return;
    }
    pulseAnimatedValue(catFade, 0.9);
  }, [catFade, pulseAnimatedValue, reduceMotion]);

  const handleFilterChange = useCallback((value) => {
    if (value === filter) return;
    clearTransitionTimers();
    chartFade.stopAnimation();
    catFade.stopAnimation();

    if (reduceMotion) {
      chartFade.setValue(1);
      catFade.setValue(1);
      setFilter(value);
      setTransitionPhase('idle');
      setChartAnimationTick((tick) => tick + 1);
      return;
    }

    setTransitionPhase('fading');
    chartFade.setValue(1);
    catFade.setValue(1);
    Animated.parallel([
      Animated.timing(chartFade, {
        toValue: 0.8,
        duration: 90,
        easing: easeOutCubic,
        useNativeDriver: true,
      }),
      Animated.timing(catFade, {
        toValue: 0.8,
        duration: 90,
        easing: easeOutCubic,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (!finished) return;
      setTransitionPhase('skeleton');
      const skeletonDuration = Math.min(SKELETON_MAX_MS, Math.max(SKELETON_MIN_MS, 180));
      const timer = setTimeout(() => {
        setFilter(value);
        chartFade.setValue(1);
        catFade.setValue(1);
        setTransitionPhase('idle');
        setChartAnimationTick((tick) => tick + 1);
      }, skeletonDuration);
      transitionTimers.current.push(timer);
    });
  }, [catFade, chartFade, clearTransitionTimers, filter, reduceMotion]);

  const handleCatTypeChange = useCallback((value) => {
    if (value === catType) return;
    pulseCategory();
    setCatType(value);
    setSelectedCat(null);
  }, [catType, pulseCategory]);

  const handleCategorySelect = useCallback((chip) => {
    if (chip === selectedCat) return;
    pulseCategory();
    setSelectedCat(chip);
  }, [pulseCategory, selectedCat]);

  // Accept contextual filter from InsightDetail → View Full Analytics
  useEffect(() => {
    const incoming = route.params?.initialFilter;
    if (incoming && ['3M', '6M', '12M'].includes(incoming)) {
      setFilter(incoming);
      navigation.setParams({ initialFilter: undefined });
    }
  }, [route.params?.initialFilter, navigation]);

  useFocusEffect(useCallback(() => {
    let active = true;
    const loadStartedAt = Date.now();

    if (!hasLoadedOnce) {
      if (loadingTimer.current) clearTimeout(loadingTimer.current);
      setEntriesLoading(true);
    }

    (async () => {
      try {
        const list = await getEntriesCached();
        if (!active) return;
        setEntries((prev) => (prev === list ? prev : list));
      } catch {
        if (!active) return;
        setEntries([]);
      } finally {
        if (!active) return;
        const elapsed = Date.now() - loadStartedAt;
        const remainingSkeletonMs = hasLoadedOnce ? 0 : Math.min(SKELETON_MAX_MS, Math.max(0, SKELETON_MIN_MS - elapsed));
        loadingTimer.current = setTimeout(() => {
          if (!active) return;
          setEntriesLoading(false);
          setHasLoadedOnce(true);
        }, remainingSkeletonMs);
      }
    })();

    return () => {
      active = false;
      if (loadingTimer.current) clearTimeout(loadingTimer.current);
    };
  }, [hasLoadedOnce]));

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

  useEffect(() => {
    if (entriesLoading) {
      contentFade.setValue(0);
      setRenderBelowFold(false);
      return;
    }

    Animated.timing(contentFade, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();

    if (hasLoadedOnce) {
      setRenderBelowFold(true);
    } else {
      const t = setTimeout(() => setRenderBelowFold(true), 250);
      return () => clearTimeout(t);
    }
  }, [contentFade, entriesLoading, hasLoadedOnce]);

  const meets15DayRule = useMemo(() => {
    const currentMonthKey = getMonthKey(curY, curM);
    const { month: prevM, year: prevY } = shiftMonth(curM, curY, -1);
    const previousMonthKey = getMonthKey(prevY, prevM);
    
    const currentEntries = entries.filter(e => typeof e?.date === 'string' && e.date.startsWith(currentMonthKey));
    const previousEntries = entries.filter(e => typeof e?.date === 'string' && e.date.startsWith(previousMonthKey));
    
    const currentUniqueDays = new Set(currentEntries.map(e => e.date.substring(0, 10)));
    const previousUniqueDays = new Set(previousEntries.map(e => e.date.substring(0, 10)));
    
    return currentUniqueDays.size >= 15 && 
           currentEntries.length >= 5 && currentUniqueDays.size >= 5 &&
           previousEntries.length >= 5 && previousUniqueDays.size >= 5;
  }, [entries, curM, curY]);

  const analyticsBase = useMemo(() => {
    const monthMap = new Map();
    const categories = {
      expense: new Set(EXPENSE_CATS),
      income: new Set(INCOME_CATS),
    };

    entries.forEach((entry) => {
      const monthToken = typeof entry?.date === 'string' ? entry.date.slice(0, 7) : '';
      const year = Number(monthToken.slice(0, 4));
      const month = Number(monthToken.slice(5, 7)) - 1;
      const type = entry?.type;
      const amount = Number(entry?.amount) || 0;

      if (!monthToken || !Number.isInteger(year) || !Number.isInteger(month) || month < 0 || month > 11) return;
      if (type !== 'income' && type !== 'expense') return;

      const key = getMonthKey(year, month);
      let bucket = monthMap.get(key);
      if (!bucket) {
        bucket = createEmptyMonth(year, month);
        monthMap.set(key, bucket);
      }

      const category = normalizeCategory(entry?.category, type);
      bucket[type] += amount;
      bucket.net = bucket.income - bucket.expense;
      bucket.categories[type][category] = (bucket.categories[type][category] || 0) + amount;
      categories[type].add(category);
    });

    const monthHistory = [];
    for (let index = PRELOAD_HISTORY_MONTHS - 1; index >= 0; index -= 1) {
      const { month, year } = shiftMonth(curM, curY, -index);
      const key = getMonthKey(year, month);
      monthHistory.push(monthMap.get(key) || createEmptyMonth(year, month));
    }

    return {
      monthHistory,
      categories: {
        expense: [...categories.expense],
        income: [...categories.income],
      },
    };
  }, [curM, curY, entries]);

  const analyticsByFilter = useMemo(
    () => buildTimeframeAnalytics(analyticsBase.monthHistory, analyticsBase.categories),
    [analyticsBase],
  );

  const selectedAnalytics = analyticsByFilter[filter] || analyticsByFilter['6M'];
  const monthlyStats = selectedAnalytics?.chartData || [];
  const totalNet = selectedAnalytics?.totalNet || 0;
  const pctChange = meets15DayRule ? (selectedAnalytics?.pctChange || 0) : 0;
  const insights = meets15DayRule ? (selectedAnalytics?.insights || []) : [];
  const catLabels = selectedAnalytics?.labels || [];
  const catChips = analyticsBase.categories[catType]?.length
    ? analyticsBase.categories[catType]
    : (catType === 'expense' ? EXPENSE_CATS : INCOME_CATS);
  const activeCat = selectedCat && catChips.includes(selectedCat) ? selectedCat : catChips[0];

  const catTrendSeries = useMemo(() => {
    const series = selectedAnalytics?.categorySeries?.[catType]?.[activeCat];
    if (series?.length) return series;
    return monthlyStats.map((month) => ({ key: month.key, value: 0 }));
  }, [activeCat, catType, monthlyStats, selectedAnalytics]);

  const catTrendValues = useMemo(
    () => catTrendSeries.map((item) => item.value),
    [catTrendSeries],
  );

  const catTrendMonthKeys = useMemo(
    () => catTrendSeries.map((item) => item.key),
    [catTrendSeries],
  );

  const categorySummary = useMemo(() => {
    const total = catTrendValues.reduce((sum, value) => sum + value, 0);
    const average = catTrendValues.length ? total / catTrendValues.length : 0;
    const latest = catTrendValues[catTrendValues.length - 1] || 0;
    const diff = average > 0 ? Math.round(((latest - average) / average) * 100) : 0;
    const isPositive = catType === 'income' ? diff > 0 : diff < 0;

    return {
      total,
      diff,
      diffColor: isPositive ? '#4ade80' : '#f87171',
    };
  }, [catTrendValues, catType]);

  useEffect(() => {
    catInfoFade.stopAnimation();
    catIndicatorFade.stopAnimation();

    if (reduceMotion) {
      catInfoFade.setValue(1);
      catIndicatorFade.setValue(1);
      return undefined;
    }

    catInfoFade.setValue(0);
    catIndicatorFade.setValue(0);

    const sequence = Animated.sequence([
      Animated.delay(520),
      Animated.timing(catInfoFade, {
        toValue: 1,
        duration: 220,
        easing: easeOutCubic,
        useNativeDriver: true,
      }),
      Animated.timing(catIndicatorFade, {
        toValue: 1,
        duration: 180,
        easing: easeOutCubic,
        useNativeDriver: true,
      }),
    ]);
    sequence.start();

    return () => sequence.stop();
  }, [activeCat, catIndicatorFade, catInfoFade, catType, filter, reduceMotion]);

  const highlightedMonthKey = null;
  const comparisonMonthKey = null;

  const showAnalyticsSkeleton = entriesLoading && !hasLoadedOnce;
  const showPeriodSkeleton = transitionPhase === 'skeleton';
  const chartAnimationKey = `${filter}-${chartAnimationTick}`;
  const categoryAnimationKey = `${filter}-${catType}-${activeCat}-${chartAnimationTick}`;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      <ProfileHeader />
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 90 }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={100}
      >
        <View style={{ marginTop: 8, marginBottom: 16 }}>
          <Text style={st.heroTitle}>Analytics</Text>
          <Text style={st.heroSub}>Track your financial trends</Text>
        </View>



        <TimeFilter selected={filter} onSelect={handleFilterChange} />

        {showAnalyticsSkeleton || showPeriodSkeleton ? (
          <AnalyticsSkeleton />
        ) : (
          <Animated.View style={{ opacity: contentFade }}>
            <View style={st.netCard}>
              <Text style={st.netLabel}>NET SAVINGS ({filter})</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={st.netValue}>Rs {fmt(totalNet)}</Text>
                {pctChange !== 0 && (
                  <View style={[st.changePill, { backgroundColor: pctChange >= 0 ? '#4ade8015' : '#f8717115' }]}>
                    <Feather name={pctChange >= 0 ? 'trending-up' : 'trending-down'} size={14} color={pctChange >= 0 ? '#4ade80' : '#f87171'} />
                    <Text style={{ color: pctChange >= 0 ? '#4ade80' : '#f87171', fontSize: 12, fontWeight: '700' }}>
                      {pctChange >= 0 ? '+' : ''}
                      {pctChange}%
                    </Text>
                  </View>
                )}
              </View>
            </View>

            <View style={st.card}>
              <Text style={st.cardTitle}>Cash Flow Performance</Text>
              <Animated.View style={{ alignItems: 'center', marginTop: 12, opacity: chartFade }}>
                <LineChart
                  data={monthlyStats}
                  highlightedMonthKey={highlightedMonthKey}
                  comparisonMonthKey={comparisonMonthKey}
                  animationKey={chartAnimationKey}
                  reduceMotion={reduceMotion}
                />
              </Animated.View>
            </View>

            <View style={st.card}>
              <Text style={st.cardTitle}>Monthly Revenue vs Cost</Text>
              <Animated.View style={{ alignItems: 'center', marginTop: 12, opacity: chartFade, minHeight: BARCHART_H }}>
                {renderBelowFold ? (
                  <BarChart
                    data={monthlyStats}
                    highlightedMonthKey={highlightedMonthKey}
                    comparisonMonthKey={comparisonMonthKey}
                  />
                ) : (
                  <SkeletonBlock height={BARCHART_H} width="100%" style={{ borderRadius: 18 }} />
                )}
              </Animated.View>
            </View>

            <View style={[st.card, { minHeight: 330 }]}>
              <Text style={st.cardTitle}>Category Trends</Text>
              <Text style={{ fontSize: 10, color: C.textDim, fontWeight: '600', letterSpacing: 0.8, marginTop: 2, textTransform: 'uppercase' }}>
                Selected category over time
              </Text>

              <View style={st.catToggleRow}>
                {['expense', 'income'].map((value) => (
                  <TouchableOpacity
                    key={value}
                    onPress={() => handleCatTypeChange(value)}
                    style={[
                      st.catToggleBtn,
                      catType === value && (value === 'expense' ? st.catToggleExpenseActive : st.catToggleIncomeActive),
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        st.catToggleText,
                        catType === value && (value === 'expense' ? st.catToggleExpenseTextActive : st.catToggleIncomeTextActive),
                      ]}
                    >
                      {value === 'expense' ? 'Expenses' : 'Income'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={{ marginTop: 12 }}>
                {catType === 'expense' ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {catChips.map((chip) => (
                      <TouchableOpacity
                        key={chip}
                        onPress={() => handleCategorySelect(chip)}
                        style={[st.catChip, activeCat === chip && st.catChipActive]}
                        activeOpacity={0.8}
                      >
                        <Text style={[st.catChipText, activeCat === chip && st.catChipTextActive]}>{chip}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                ) : (
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    {catChips.map((chip) => (
                      <TouchableOpacity
                        key={chip}
                        onPress={() => handleCategorySelect(chip)}
                        style={[st.catChip, { flex: 1, alignItems: 'center' }, activeCat === chip && st.catChipActive]}
                        activeOpacity={0.8}
                      >
                        <Text style={[st.catChipText, activeCat === chip && st.catChipTextActive]}>{chip}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>

              <Animated.View style={{ opacity: catFade }}>
                <Animated.View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 16, marginBottom: 8, opacity: catInfoFade }}>
                  <Text style={{ fontSize: 12, color: C.textDim }}>
                    Total {catType === 'expense' ? 'spent on' : 'earned from'} {activeCat}
                  </Text>
                  <Text style={{ fontSize: 22, fontWeight: '800', color: C.textPrimary }}>Rs {fmt(categorySummary.total)}</Text>
                </Animated.View>

                <View style={{ alignItems: 'center', marginTop: 4, minHeight: 70 }}>
                  {renderBelowFold ? (
                    <TrendMiniChart
                      values={catTrendValues}
                      labels={catLabels}
                      monthKeys={catTrendMonthKeys}
                      color={getCategoryColor(activeCat)}
                      highlightedMonthKey={highlightedMonthKey}
                      animationKey={categoryAnimationKey}
                      reduceMotion={reduceMotion}
                    />
                  ) : (
                    <SkeletonBlock height={70} width="100%" style={{ borderRadius: 18 }} />
                  )}
                </View>

                {meets15DayRule && categorySummary.diff !== 0 && (
                  <Animated.Text style={{ fontSize: 11, color: categorySummary.diffColor, fontWeight: '600', marginTop: 8, letterSpacing: 0.4, opacity: catIndicatorFade, transform: [{ scale: catIndicatorFade.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }], textTransform: 'uppercase' }}>
                    ~ {Math.abs(categorySummary.diff)}% {categorySummary.diff > 0 ? 'higher' : 'lower'} than average
                  </Animated.Text>
                )}
              </Animated.View>
            </View>

            {meets15DayRule && (
              <View style={{ marginTop: 4, marginBottom: 12, minHeight: 200 }}>
                <Text style={[st.cardTitle, { marginBottom: 12 }]}>Insights</Text>
                {renderBelowFold ? insights.map((insight, index) => (
                  <InsightRow
                    key={`${insight.subtype}-${index}`}
                    highlighted={false}
                    index={index}
                    {...insight}
                  />
                )) : (
                  [0, 1].map((value) => (
                    <View key={value} style={st.insightSkeletonCard}>
                      <SkeletonBlock height={36} width={36} style={{ borderRadius: 18 }} />
                      <View style={{ flex: 1 }}>
                        <SkeletonBlock height={14} width="88%" />
                        <SkeletonBlock height={10} width={90} style={{ marginTop: 10 }} />
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}
          </Animated.View>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({

  heroTitle: { fontSize: 32, fontWeight: '800', color: C.textPrimary, letterSpacing: -0.8 },
  heroSub: { marginTop: 4, fontSize: 13, color: C.textMuted },

  filterRow: { flexDirection: 'row', backgroundColor: C.surfaceLow, borderRadius: 16, padding: 5, marginBottom: 16, borderWidth: 1, borderColor: '#2a2c33', gap: 6 },
  filterPill: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 12 },
  filterPillActive: { backgroundColor: C.primary },
  filterText: { fontSize: 14, fontWeight: '700', color: C.textDim },
  filterTextActive: { color: '#0d0096' },

  netCard: { backgroundColor: C.surfaceLow, borderRadius: 20, padding: 18, marginBottom: 14, borderWidth: 1, borderColor: '#2a2c33', minHeight: 104 },
  netLabel: { fontSize: 10, fontWeight: '700', color: C.textDim, letterSpacing: 1.2, marginBottom: 8 },
  netValue: { fontSize: 28, fontWeight: '800', color: C.textPrimary, letterSpacing: -0.5 },
  changePill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },

  card: { backgroundColor: C.surfaceLow, borderRadius: 20, padding: 18, marginBottom: 14, borderWidth: 1, borderColor: '#2a2c33' },
  cardTitle: { fontSize: 18, fontWeight: '700', color: C.textPrimary },

  catToggleRow: { flexDirection: 'row', backgroundColor: C.surface, borderRadius: 12, padding: 3, marginTop: 14, gap: 4 },
  catToggleBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 10 },
  catToggleText: { fontSize: 13, fontWeight: '600', color: C.textDim },
  catToggleExpenseActive: { backgroundColor: 'rgba(248,113,113,0.1)' },
  catToggleIncomeActive: { backgroundColor: 'rgba(74,222,128,0.1)' },
  catToggleExpenseTextActive: { color: '#f87171', fontWeight: '700' },
  catToggleIncomeTextActive: { color: '#4ade80', fontWeight: '700' },

  catChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: C.surface, borderWidth: 1, borderColor: '#2a2c33' },
  catChipActive: { backgroundColor: C.primary, borderColor: C.primary },
  catChipText: { fontSize: 13, fontWeight: '600', color: C.textMuted },
  catChipTextActive: { color: '#0d0096' },

  insightRow: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.surfaceLow, borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#2a2c33' },
  insightRowHighlighted: { borderColor: 'rgba(192, 193, 255, 0.26)', shadowColor: '#c0c1ff', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  insightIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  insightText: { fontSize: 14, fontWeight: '600', color: C.textPrimary },
  insightTag: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginTop: 3 },

  skeletonBlock: {
    backgroundColor: '#262830',
    borderRadius: 12,
  },
  skeletonSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  skeletonToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
  },
  insightSkeletonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: C.surfaceLow,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#2a2c33',
  },
});
