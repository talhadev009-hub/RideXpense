import React, { useState, useCallback, useRef, useContext, useMemo } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  Dimensions, Animated, PanResponder, Pressable, DeviceEventEmitter, AppState
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Circle, G } from 'react-native-svg';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import {
  getMonthlyEntries,
  calculateTotals,
  getCategoryBreakdown,
} from '../utils/analytics';
import { formatK } from '../utils/format';
import { getEntriesCached } from '../services/entriesStore';
import { MonthContext } from '../context/MonthContext';
import { useProfile } from '../context/ProfileContext';
import { useNotifications } from '../context/NotificationContext';
import { useTutorial } from '../context/TutorialContext';
import ProfileHeader from '../components/ProfileHeader';
import MonthYearPickerModal from '../components/MonthYearPickerModal';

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
  amber: '#fbbf24',
};

const COLORS = {
  Petrol: '#818cf8',
  Fuel: '#38bdf8',
  'Oil Change': '#38bdf8',
  'Car Wash': '#2dd4bf',
  Food: '#fbbf24',
  Maintenance: '#f43f5e',
  'Bike Maintenance': '#d946ef',
  Puncture: '#f97316',
  'Ride Earnings': '#4ade80',
  Earnings: '#4ade80',
  Bonus: '#facc15',
  Other: '#9ca3af',
  Misc: '#9ca3af',
  'Misc.': '#9ca3af',
};

const DiffBadge = React.memo(function DiffBadge({ d, positiveIsGood = true }) {
  if (!d) return null;
  const isGood = positiveIsGood ? d.up : !d.up;
  return (
    <Text style={{ fontSize: 11, color: isGood ? C.tertiary : C.error, marginTop: 4 }}>
      {d.up ? '↑' : '↓'} {d.pct}% vs last month
    </Text>
  );
});

const CAT_ICONS = {
  Petrol: 'gas-station',
  Fuel: 'gas-station',
  'Oil Change': 'oil',
  'Car Wash': 'car-wash',
  Food: 'food',
  Maintenance: 'wrench',
  'Bike Maintenance': 'motorbike',
  Puncture: 'tire',
  'Ride Earnings': 'car',
  Earnings: 'car',
  Bonus: 'star',
  Other: 'dots-horizontal',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function mkKey(y, m) { return y + '-' + String(m + 1).padStart(2, '0'); }
function mLabel(y, m) {
  return new Date(y, m, 1).toLocaleString('en', { month: 'long' }).toUpperCase();
}
function smartDate(dateStr, entryId) {
  const entryDate = new Date(dateStr + 'T00:00:00');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
  let timeStr = '';
  const tsMatch = typeof entryId === 'number' ? entryId : /^(\d{13})\b/.exec(String(entryId || ''))?.[1];
  const tsNum = tsMatch ? Number(tsMatch) : NaN;
  if (Number.isFinite(tsNum) && tsNum > 1000000000000) {
    const t = new Date(tsNum);
    timeStr = t.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit', hour12: true });
  } else {
    timeStr = entryDate.toLocaleString('en', { day: 'numeric', month: 'short' });
  }
  if (entryDate.getTime() === today.getTime()) return `Today, ${timeStr}`;
  if (entryDate.getTime() === yesterday.getTime()) return `Yesterday, ${timeStr}`;
  return `${entryDate.toLocaleString('en', { weekday: 'short' })} ${entryDate.getDate()}, ${timeStr}`;
}

const DonutChart = React.memo(function DonutChart({ data, total, label, totalLabel, size = 130, onPressCenter }) {
  const strokeW = size > 150 ? 18 : 14;
  const radius = (size / 2) - strokeW;
  const circumference = 2 * Math.PI * radius;
  const cx = size / 2, cy = size / 2;
  let offset = 0;

  if (!total || data.length === 0) {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 10, borderColor: '#282a30' }} />
        <TouchableOpacity
          onPress={onPressCenter}
          style={{ position: 'absolute', top: 0, left: 0, width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 11, fontWeight: '700', color: '#c7c4d7', letterSpacing: 1.5, textTransform: 'uppercase' }}>{label}</Text>
          <Text style={{ fontSize: 20, fontWeight: '800', color: '#e2e2eb', marginTop: 2 }}>{totalLabel}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const segments = data.map(item => {
    const pct = item.population / total;
    const dash = pct * circumference;
    const gap = circumference - dash;
    const rot = offset * 360;
    offset += pct;
    return { ...item, dash, gap, rot };
  });

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle cx={cx} cy={cy} r={radius} fill="none" stroke="#282a30" strokeWidth={strokeW} />
        {segments.map((seg, i) => (
          <G key={i} rotation={seg.rot - 90} origin={`${cx}, ${cy}`}>
            <Circle
              cx={cx} cy={cy} r={radius}
              fill="none" stroke={seg.color} strokeWidth={strokeW}
              strokeDasharray={`${seg.dash} ${seg.gap}`}
              strokeLinecap="butt"
            />
          </G>
        ))}
      </Svg>
      <TouchableOpacity
        onPress={onPressCenter}
        style={{ position: 'absolute', top: 0, left: 0, width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ fontSize: 10, fontWeight: '700', color: '#c7c4d7', letterSpacing: 1.5, textTransform: 'uppercase' }}>{label}</Text>
        <Text style={{ fontSize: 20, fontWeight: '800', color: '#e2e2eb', marginTop: 2 }}>{totalLabel}</Text>
      </TouchableOpacity>
    </View>
  );
});

function getTodayYmd() {
  const d = new Date();
  const padTwo = (n) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${padTwo(d.getMonth() + 1)}-${padTwo(d.getDate())}`;
}

export default function DashboardScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const now = new Date();
  const { selectedMonth, selectedYear, setMonth, setYear } = useContext(MonthContext);
  const { profile } = useProfile();
  const { osPermission, requestOSPermission } = useNotifications();
  const { active: tutorialActive, checked: tutorialChecked, currentStep, startTutorial, registerTarget } = useTutorial();
  const [entries, setEntries] = useState([]);
  const [todayKey, setTodayKey] = useState(getTodayYmd);
  const [showMonthModal, setShowMonthModal] = useState(false);
  const openMonthModal = useCallback(() => setShowMonthModal(true), []);
  const scrollRef = useRef(null);
  const todayCardRef = useRef(null);
  const incomeCardRef = useRef(null);
  const expenseCardRef = useRef(null);
  const savingsCardRef = useRef(null);
  const rateCardRef = useRef(null);
  const [chartType, setChartType] = useState('expense');
  const typeRef = useRef('expense');
  const scrollY = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const cw = W - 32;

  const switchChart = useCallback((type) => {
    setChartType(type);
    typeRef.current = type;
    Animated.spring(translateX, {
      toValue: type === 'expense' ? 0 : -cw,
      useNativeDriver: true,
    }).start();
  }, [translateX, cw]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 10,
      onPanResponderMove: (_, gesture) => {
        translateX.setValue(
          (typeRef.current === 'expense' ? 0 : -cw) + gesture.dx
        );
      },
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx < -50) {
          switchChart('income');
        } else if (gesture.dx > 50) {
          switchChart('expense');
        } else {
          switchChart(typeRef.current);
        }
      },
    })
  ).current;
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const [toastMsg, setToastMsg] = useState('');

  const showToast = (msg) => {
    setToastMsg(msg);
    Animated.sequence([
      Animated.timing(toastOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.delay(2000),
      Animated.timing(toastOpacity, { toValue: 0, duration: 400, useNativeDriver: true }),
    ]).start();
  };

  const load = useCallback(async () => {
    try {
      const list = await getEntriesCached();
      setEntries((prev) => (prev === list ? prev : list));
    } catch {
      setEntries([]);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    setTodayKey(getTodayYmd());
    load();
  }, [load]));

  React.useEffect(() => {
    const syncSub = DeviceEventEmitter.addListener('CLOUD_DATA_SYNCED', ({ entries: synced }) => {
      if (Array.isArray(synced)) setEntries(synced);
      else load();
    });
    const entriesSub = DeviceEventEmitter.addListener('ENTRIES_UPDATED', (nextList) => {
      if (Array.isArray(nextList)) setEntries(nextList);
    });
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const latestDay = getTodayYmd();
        setTodayKey((prev) => (prev === latestDay ? prev : latestDay));
      }
    });

    // Foreground midnight rollover timer so Today summary refreshes even if tab stays active past 00:00 (A11)
    let midnightTimer = null;
    const scheduleMidnightTick = () => {
      const curr = new Date();
      const nextMidnight = new Date(curr.getFullYear(), curr.getMonth(), curr.getDate() + 1, 0, 0, 1, 0);
      const waitMs = Math.max(1000, nextMidnight.getTime() - curr.getTime());
      midnightTimer = setTimeout(() => {
        const latestDay = getTodayYmd();
        setTodayKey((prev) => (prev === latestDay ? prev : latestDay));
        scheduleMidnightTick();
      }, waitMs);
    };
    scheduleMidnightTick();

    return () => {
      syncSub.remove();
      entriesSub.remove();
      appStateSub.remove();
      if (midnightTimer) clearTimeout(midnightTimer);
    };
  }, [load]);

  const changeMonth = (d) => {
    let nm = selectedMonth + d, ny = selectedYear;
    if (nm > 11) { nm = 0; ny++; }
    if (nm < 0) { nm = 11; ny--; }
    if (ny > now.getFullYear() || (ny === now.getFullYear() && nm > now.getMonth())) return;
    setMonth(nm); setYear(ny);
  };

  const { currentMonthEntries, prevMonthEntries, curTotals, prevTotals } = useMemo(() => {
    const cur = getMonthlyEntries(entries, selectedMonth, selectedYear);
    const cTotals = calculateTotals(cur);
    
    let pm = selectedMonth - 1, py = selectedYear;
    if (pm < 0) { pm = 11; py--; }
    const prv = getMonthlyEntries(entries, pm, py);
    const pTotals = calculateTotals(prv);
    
    return { currentMonthEntries: cur, prevMonthEntries: prv, curTotals: cTotals, prevTotals: pTotals };
  }, [entries, selectedMonth, selectedYear]);

  const inc = curTotals.income;
  const exp = curTotals.expense;
  const net = curTotals.savings;
  const rate = inc > 0 ? Math.round(net / inc * 100) : 0;

  const { dInc, dExp, dNet } = useMemo(() => {
    const getUniqueDays = (arr) => new Set(arr.map(e => e.date)).size;
    const isEligible = 
      getUniqueDays(currentMonthEntries) >= 15 &&
      prevMonthEntries.length >= 5 &&
      getUniqueDays(prevMonthEntries) >= 5;

    const diff = (c, p) => {
      if (!isEligible || !p) return null;
      const d = c - p;
      const pct = Math.round((Math.abs(d) / Math.abs(p)) * 100);
      return { up: d >= 0, pct };
    };
    return {
      dInc: diff(inc, prevTotals.income),
      dExp: diff(exp, prevTotals.expense),
      dNet: diff(net, prevTotals.income - prevTotals.expense)
    };
  }, [inc, exp, net, prevTotals, currentMonthEntries, prevMonthEntries]);

  const { td, tI } = useMemo(() => {
    const todayList = [];
    let total = 0;
    for (let i = 0; i < entries.length; i += 1) {
      const e = entries[i];
      if (e && e.date === todayKey) {
        todayList.push(e);
        if (e.type === 'income') {
          total += Number(e.amount) || 0;
        }
      }
    }
    return { td: todayList, tI: total };
  }, [entries, todayKey]);

  const { expensePieData, incomePieData, totalExpense, totalIncomeBreakdown } = useMemo(() => {
    const getBreakdown = (type) => currentMonthEntries
      .filter(e => e.type === type)
      .reduce((totals, e) => {
        totals[e.category] = (totals[e.category] || 0) + (Number(e.amount) || 0);
        return totals;
      }, {});

    const processPieData = (cats) => {
      const normalizedCats = {};
      Object.entries(cats).forEach(([name, value]) => {
        let nName = name.trim();
        nName = nName.charAt(0).toUpperCase() + nName.slice(1).toLowerCase();
        if (nName.startsWith('Misc') || nName === 'Other') nName = 'Misc.';
        normalizedCats[nName] = (normalizedCats[nName] || 0) + value;
      });

      const sortedCats = Object.entries(normalizedCats)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value);

      const topCategories = sortedCats.slice(0, 3);
      const remaining = sortedCats.slice(3);

      let finalData = [...topCategories];
      if (remaining.length > 0) {
        const miscTotal = remaining.reduce((sum, item) => sum + item.value, 0);
        const existingMisc = finalData.find(d => d.name === 'Misc.');
        if (existingMisc) {
          existingMisc.value += miscTotal;
        } else {
          finalData.push({ name: 'Misc.', value: miscTotal });
        }
      }

      return finalData.map((item, i) => {
        const fallbackColors = ['#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#60a5fa'];
        return {
          name: item.name.toUpperCase(),
          population: item.value,
          color: COLORS[item.name] || fallbackColors[i % fallbackColors.length]
        };
      });
    };

    const expCats = getBreakdown('expense');
    const incCats = getBreakdown('income');

    return {
      expensePieData: processPieData(expCats),
      incomePieData: processPieData(incCats),
      totalExpense: Object.values(expCats).reduce((a, b) => a + b, 0),
      totalIncomeBreakdown: Object.values(incCats).reduce((a, b) => a + b, 0)
    };
  }, [currentMonthEntries]);

  const renderChart = (type, data, total) => (
    <View style={{ width: cw, alignItems: 'center' }}>
      <DonutChart
        data={data} total={total} label={type === 'expense' ? 'Expenses' : 'Income'} totalLabel={`Rs ${formatK(total)}`} size={220}
        onPressCenter={openMonthModal}
      />
      {type === 'income' ? (
        <View style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 32,
          paddingBottom: 8,
          width: '100%',
          paddingHorizontal: 10
        }}>
          {data.length > 0 ? data.map(item => {
            const pct = total > 0
              ? Math.round((item.population / total) * 100)
              : 0;

            return (
              <View
                key={item.name}
                style={{
                  flex: 1,
                  alignItems: 'center'
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <View style={[s.legendDot, { backgroundColor: item.color }]} />
                  <Text style={{ fontSize: 10, fontWeight: '700', color: '#c7c4d7', textTransform: 'uppercase', textAlign: 'center' }} numberOfLines={1}>{item.name}</Text>
                </View>
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#e2e2eb' }}>{pct}%</Text>
              </View>
            );
          }) : (
            <View style={s.chartEmptyState}>
              <Text style={s.chartEmptyText}>No {type} this month</Text>
            </View>
          )}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: '100%', marginTop: 32, paddingBottom: 8, paddingHorizontal: 10, rowGap: 16 }}>
          {data.length > 0 ? data.map((item, index) => (
            <View key={item.name} style={{ width: '50%', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <View style={[s.legendDot, { backgroundColor: item.color }]} />
                <Text style={{ fontSize: 10, fontWeight: '700', color: '#c7c4d7', textTransform: 'uppercase' }} numberOfLines={1}>{item.name}</Text>
              </View>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#e2e2eb' }}>{Math.round(item.population / total * 100)}%</Text>
            </View>
          )) : (
            <View style={s.chartEmptyState}>
              <Text style={s.chartEmptyText}>No {type} this month</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
  const recent = useMemo(
    () =>
      [...currentMonthEntries]
        .sort((a, b) => {
          const dateDiff = String(b.date || '').localeCompare(String(a.date || ''));
          if (dateDiff !== 0) return dateDiff;
          return String(b.id).localeCompare(String(a.id));
        })
        .slice(0, 5),
    [currentMonthEntries],
  );
  const displayName = profile?.name || 'Driver';
  const monthShort = new Date(selectedYear, selectedMonth, 1).toLocaleString('en', { month: 'short' });

  // Time-based Subtitle Logic
  const hour = now.getHours();
  let subtitle = "Drive safely and finish strong.";
  if (hour >= 5 && hour < 12) {
    subtitle = "Have a productive day.";
  } else if (hour >= 12 && hour < 17) {
    subtitle = "Keep tracking every ride.";
  } else if (hour >= 17 && hour < 22) {
    subtitle = "Stay safe on the road.";
  }

  // Register live spotlight target refs for the walkthrough tutorial
  React.useEffect(() => {
    registerTarget('today_summary', todayCardRef);
    registerTarget('total_income', incomeCardRef);
    registerTarget('total_expenses', expenseCardRef);
    registerTarget('net_savings', savingsCardRef);
    registerTarget('savings_rate', rateCardRef);

    let replayTimer = null;
    const replaySub = DeviceEventEmitter.addListener('OPEN_APP_TUTORIAL', () => {
      // Scroll Dashboard cleanly to top BEFORE launching the spotlight tutorial so coordinates align
      scrollRef.current?.scrollTo?.({ y: 0, animated: false });
      if (replayTimer) clearTimeout(replayTimer);
      replayTimer = setTimeout(() => {
        startTutorial();
      }, 120);
    });
    return () => {
      if (replayTimer) clearTimeout(replayTimer);
      replaySub.remove();
    };
  }, [registerTarget, startTutorial]);

  // Reset scroll offset to top when tutorial spotlights Dashboard cards
  React.useEffect(() => {
    if (tutorialActive && currentStep?.screen === 'Dashboard') {
      scrollRef.current?.scrollTo?.({ y: 0, animated: false });
    }
  }, [tutorialActive, currentStep?.screen]);

  // Automatic Notification Request (waits until first-time tutorial finishes)
  React.useEffect(() => {
    let timeout;
    if (tutorialChecked && !tutorialActive && osPermission === 'undetermined') {
      timeout = setTimeout(() => {
        requestOSPermission().catch(() => {});
      }, 900);
    }
    return () => clearTimeout(timeout);
  }, [tutorialChecked, tutorialActive, osPermission, requestOSPermission]);

  const imageScale = scrollY.interpolate({
    inputRange: [-50, 0, 100],
    outputRange: [1.15, 1, 0.9],
    extrapolate: 'clamp',
  });

  const headerTranslateY = scrollY.interpolate({
    inputRange: [-50, 0, 100],
    outputRange: [4, 0, -4],
    extrapolate: 'clamp',
  });

  const greetingOpacity = scrollY.interpolate({
    inputRange: [0, 80],
    outputRange: [1, 0.7],
    extrapolate: 'clamp',
  });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>

      {/* Toast */}
      <Animated.View style={[s.toast, { opacity: toastOpacity }]} pointerEvents="none">
        <Ionicons name="checkmark-circle" size={16} color={C.tertiary} />
        <Text style={s.toastTxt}>{toastMsg}</Text>
      </Animated.View>

      {/* Shared header with profile image + name edit + bell */}
      <View style={{ paddingVertical: 12 }}>
        <Animated.View style={{ transform: [{ translateY: headerTranslateY }, { scale: imageScale }] }}>
          <ProfileHeader onToast={showToast} />
        </Animated.View>
      </View>

      <Animated.ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true }
        )}
        scrollEventThrottle={16}
      >

        {/* Greeting + Month nav */}
        <Animated.View style={[s.monthRow, { opacity: greetingOpacity }]}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={{ fontSize: 20, fontWeight: '800', color: '#e2e2eb' }}>Assalamu Alaikum 👋</Text>
            <Text style={{ fontSize: 20, fontWeight: '800', color: '#e2e2eb', marginTop: 2 }} numberOfLines={1} ellipsizeMode="tail">{displayName}</Text>
            <Text style={{ fontSize: 13, color: C.textDim, marginTop: 4, fontWeight: '500' }}>{subtitle}</Text>
          </View>
          <View style={s.monthPill}>
            <TouchableOpacity onPress={() => changeMonth(-1)} hitSlop={10}>
              <Ionicons name="chevron-back" size={16} color={C.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowMonthModal(true)}>
              <Text style={[s.monthLabel, { color: C.primary }]}>{mLabel(selectedYear, selectedMonth)}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => changeMonth(1)}
              disabled={selectedYear === now.getFullYear() && selectedMonth === now.getMonth()}
              hitSlop={10}
            >
              <Ionicons name="chevron-forward" size={16} color={selectedYear === now.getFullYear() && selectedMonth === now.getMonth() ? '#464554' : C.textMuted} />
            </TouchableOpacity>
          </View>
        </Animated.View>

        {/* Today Summary */}
        <View ref={todayCardRef} collapsable={false} style={s.todayCard}>
          <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 4, backgroundColor: C.primary, borderTopLeftRadius: 24, borderBottomLeftRadius: 24 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <Text style={s.todayLabel}>TODAY'S SUMMARY</Text>
            <Ionicons name="flash" size={18} color={C.tertiary} />
          </View>
          {td.length ? (
            <View style={s.valRow}>
              <Text style={s.todayRs}>Rs </Text>
              <Text style={s.todayAmt}>{Math.round(tI).toLocaleString('en')}</Text>
              <Text style={s.todaySub}> earned today</Text>
            </View>
          ) : (
            <Text style={{ color: C.textDim, fontSize: 14, marginTop: 2 }}>No entries today yet</Text>
          )}
        </View>

        {/* 2x2 Cards */}
        <View style={s.grid}>
          <Pressable ref={incomeCardRef} collapsable={false} delayPressIn={75} style={({ pressed }) => [s.card, pressed && { backgroundColor: 'rgba(74, 222, 128, 0.15)' }]}>
            <View style={[s.cardIconWrap, { backgroundColor: 'rgba(74, 222, 128, 0.1)' }]}>
              <MaterialCommunityIcons name="wallet" size={16} color="#4ade80" />
            </View>
            <Text style={s.cardLabel}>TOTAL INCOME</Text>
            <View style={s.valRow}>
              <Text style={[s.valCurrency, { color: C.tertiary }]}>Rs </Text>
              <Text style={[s.valNum, { color: C.tertiary }]}>{Math.round(inc).toLocaleString('en')}</Text>
            </View>
            <DiffBadge d={dInc} positiveIsGood={true} />
          </Pressable>
          <Pressable ref={expenseCardRef} collapsable={false} delayPressIn={75} style={({ pressed }) => [s.card, pressed && { backgroundColor: 'rgba(244, 63, 94, 0.15)' }]}>
            <View style={[s.cardIconWrap, { backgroundColor: 'rgba(244, 63, 94, 0.1)' }]}>
              <MaterialCommunityIcons name="receipt" size={16} color="#f43f5e" />
            </View>
            <Text style={s.cardLabel}>TOTAL EXPENSES</Text>
            <View style={s.valRow}>
              <Text style={[s.valCurrency, { color: C.error }]}>Rs </Text>
              <Text style={[s.valNum, { color: C.error }]}>{Math.round(exp).toLocaleString('en')}</Text>
            </View>
            <DiffBadge d={dExp} positiveIsGood={false} />
          </Pressable>
          <Pressable ref={savingsCardRef} collapsable={false} delayPressIn={75} style={({ pressed }) => [s.card, pressed && { backgroundColor: net > 0 ? 'rgba(74, 222, 128, 0.15)' : (net < 0 ? 'rgba(244, 63, 94, 0.15)' : 'rgba(192, 193, 255, 0.15)') }]}>
            <View style={[s.cardIconWrap, { backgroundColor: 'rgba(56, 189, 248, 0.1)' }]}>
              <MaterialCommunityIcons name="piggy-bank" size={16} color="#38bdf8" />
            </View>
            <Text style={s.cardLabel}>NET SAVINGS</Text>
            <View style={s.valRow}>
              <Text style={[s.valCurrency, { color: (inc === exp && inc > 0) ? C.primary : C.secondary }]}>Rs </Text>
              <Text style={[s.valNum, { color: (inc === exp && inc > 0) ? C.primary : C.secondary }]}>{Math.round(net).toLocaleString('en')}</Text>
            </View>
            <DiffBadge d={dNet} positiveIsGood={true} />
          </Pressable>
          <Pressable ref={rateCardRef} collapsable={false} delayPressIn={75} style={({ pressed }) => [s.card, pressed && { backgroundColor: rate > 0 ? 'rgba(74, 222, 128, 0.15)' : (rate < 0 ? 'rgba(244, 63, 94, 0.15)' : 'rgba(192, 193, 255, 0.15)') }]}>
            <View style={[s.cardIconWrap, { backgroundColor: 'rgba(192, 193, 255, 0.1)' }]}>
              <MaterialCommunityIcons name="chart-line" size={16} color="#c0c1ff" />
            </View>
            <Text style={s.cardLabel}>SAVINGS RATE</Text>
            <View style={s.valRow}>
              <Text style={[s.valNum, { color: (inc === exp && inc > 0) ? C.primary : C.amber }]}>{rate}</Text>
              <Text style={[s.valCurrency, { color: (inc === exp && inc > 0) ? C.primary : C.amber }]}> %</Text>
            </View>
          </Pressable>
        </View>

        {/* Breakdown */}
        <View style={s.sectionCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <Text style={s.sectionTitle}>BREAKDOWN</Text>
          </View>

          <View style={s.toggleRow}>
            <TouchableOpacity
              style={[s.toggleBtn, chartType === 'expense' && s.activeExpenseToggle]}
              onPress={() => switchChart('expense')}
            >
              <Text style={chartType === 'expense' ? s.activeExpenseText : s.inactiveText}>
                Expenses
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.toggleBtn, chartType === 'income' && s.activeIncomeToggle]}
              onPress={() => switchChart('income')}
            >
              <Text style={chartType === 'income' ? s.activeIncomeText : s.inactiveText}>
                Income
              </Text>
            </TouchableOpacity>
          </View>

          <View style={{ overflow: 'hidden' }}>
            <Animated.View
              {...panResponder.panHandlers}
              style={{
                flexDirection: 'row',
                width: cw * 2,
                transform: [{ translateX }],
              }}
            >
              {renderChart('expense', expensePieData, totalExpense)}
              {renderChart('income', incomePieData, totalIncomeBreakdown)}
            </Animated.View>
          </View>
        </View>

        {/* Recent Entries */}
        <View style={{ marginBottom: 8 }}>
          <View style={s.recentHeader}>
            <Text style={s.sectionTitle}>Recent Entries</Text>
            <TouchableOpacity onPress={() => navigation.navigate('History')}>
              <Text style={{ color: C.primary, fontSize: 13, fontWeight: '500' }}>View All</Text>
            </TouchableOpacity>
          </View>
          {recent.length ? recent.map(e => {
            const isInc = e.type === 'income';
            return (
              <View key={e.id} style={s.entryCard}>
                <View style={[s.entryIconWrap, { backgroundColor: isInc ? `${C.tertiary}25` : `${C.error}25` }]}>
                  <MaterialCommunityIcons
                    name={CAT_ICONS[e.category] || 'dots-horizontal'}
                    size={22}
                    color={isInc ? C.tertiary : C.error}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.entryTitle}>{e.note || e.category}</Text>
                  <Text style={s.entrySub}>{smartDate(e.date, e.id)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[s.entryAmt, { color: isInc ? C.tertiary : C.error }]}>
                    {isInc ? '+ ' : '- '}Rs {Math.round(e.amount).toLocaleString('en')}
                  </Text>
                  <Text style={s.entryType}>{e.category.toUpperCase()}</Text>
                </View>
              </View>
            );
          }) : (
            <Text style={{ color: C.textDim, textAlign: 'center', padding: 20 }}>No entries this month</Text>
          )}
        </View>
      </Animated.ScrollView>

      {/* Month Picker Modal */}
      <MonthYearPickerModal
        visible={showMonthModal}
        selectedMonth={selectedMonth}
        selectedYear={selectedYear}
        onClose={() => setShowMonthModal(false)}
        onSelect={(m, y) => {
          setMonth(m);
          setYear(y);
        }}
      />

    </View>
  );
}

const s = StyleSheet.create({
  toast: { position: 'absolute', bottom: 90, alignSelf: 'center', zIndex: 999, backgroundColor: '#1e1f26', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: '#4de08240', flexDirection: 'row', alignItems: 'center', gap: 8 },
  toastTxt: { color: '#4de082', fontSize: 13, fontWeight: '600' },
  monthRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, marginTop: 4 },
  greeting: { fontSize: 20, fontWeight: '800', color: '#e2e2eb', flex: 1 },
  monthPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#191b22', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, gap: 6 },
  miniMonthPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#282a30', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, gap: 8 },
  monthLabel: { fontSize: 12, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 12 },
  card: { backgroundColor: '#282a30', borderRadius: 24, padding: 18, flex: 1, minWidth: '45%' },
  cardIconWrap: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  cardLabel: { fontSize: 10, fontWeight: '500', color: '#c7c4d7', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 10 },
  valRow: { flexDirection: 'row', alignItems: 'baseline' },
  valCurrency: { fontSize: 17, fontWeight: '700' },
  valNum: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  todayCard: { backgroundColor: '#1e1f26', borderRadius: 24, padding: 20, marginBottom: 16, borderWidth: 1, borderColor: '#282a30', position: 'relative' },
  todayLabel: { fontSize: 12, fontWeight: '700', color: '#c7c4d7', letterSpacing: 0.5, textTransform: 'uppercase' },
  todayRs: { fontSize: 20, fontWeight: '700', color: '#e2e2eb' },
  todayAmt: { fontSize: 32, fontWeight: '800', color: '#e2e2eb', letterSpacing: -1 },
  todaySub: { fontSize: 13, color: '#c7c4d7', alignSelf: 'flex-end', marginBottom: 3 },
  sectionCard: { backgroundColor: '#191b22', borderRadius: 24, padding: 16, marginBottom: 12 },
  sectionTitle: { fontSize: 13, fontWeight: '500', color: '#c7c4d7' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5, flexShrink: 0 },
  legendCat: { flex: 1, fontSize: 12, color: '#e2e2eb' },
  legendPct: { fontSize: 13, fontWeight: '700', color: '#e2e2eb' },
  recentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  entryCard: { backgroundColor: '#282a30', borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  entryIconWrap: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  entryTitle: { fontSize: 15, fontWeight: '500', color: '#e2e2eb' },
  entrySub: { fontSize: 12, color: '#818cf8', marginTop: 2 },
  entryAmt: { fontSize: 15, fontWeight: '700', letterSpacing: -0.3 },
  entryType: { fontSize: 10, color: '#908fa0', letterSpacing: 0.5, marginTop: 2 },
  modalOverlay: { flex: 1, backgroundColor: '#00000088', justifyContent: 'center', alignItems: 'center' },
  modalCard: { backgroundColor: '#1e1f26', borderRadius: 24, padding: 24, width: '85%', borderWidth: 1, borderColor: '#282a30' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#e2e2eb', marginBottom: 6 },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, marginBottom: 20 },
  yearTxt: { fontSize: 20, fontWeight: '700', color: '#e2e2eb', minWidth: 60, textAlign: 'center' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  monthChip: { width: '28%', paddingVertical: 12, borderRadius: 14, backgroundColor: '#282a30', alignItems: 'center' },
  monthChipActive: { backgroundColor: '#c0c1ff' },
  monthChipTxt: { fontSize: 14, fontWeight: '500', color: '#e2e2eb' },
  toggleRow: { flexDirection: 'row', backgroundColor: '#282a30', borderRadius: 999, padding: 4, marginBottom: 16 },
  toggleBtn: { flex: 1, paddingVertical: 6, alignItems: 'center', borderRadius: 999 },
  activeExpenseToggle: { backgroundColor: 'rgba(248,113,113,0.1)' },
  activeIncomeToggle: { backgroundColor: 'rgba(74,222,128,0.1)' },
  activeExpenseText: { color: '#f87171', fontWeight: '700', fontSize: 13 },
  activeIncomeText: { color: '#4ade80', fontWeight: '700', fontSize: 13 },
  inactiveText: { color: '#c7c4d7', fontWeight: '600', fontSize: 13 },
  chartEmptyState: { width: '100%', minHeight: 70, alignItems: 'center', justifyContent: 'center' },
  chartEmptyText: { color: '#908fa0', fontSize: 13, textAlign: 'center' },
});
