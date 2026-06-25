import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated, Modal, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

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

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function DatePickerModal({ visible, onClose, onSelectDate, initialDate }) {
  const today = new Date();
  
  const [mode, setMode] = useState('day'); // 'day' | 'month' | 'year'
  const [month, setMonth] = useState(today.getMonth());
  const [year, setYear] = useState(today.getFullYear());
  const [selectedDateState, setSelectedDateState] = useState('');
  
  const fadeAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (visible) {
      setMode('day'); // Reset to day view when opened
      if (initialDate && typeof initialDate === 'string') {
        setSelectedDateState(initialDate);
        const [y, m, d] = initialDate.split('-');
        setYear(parseInt(y, 10));
        setMonth(parseInt(m, 10) - 1);
      } else {
        setMonth(today.getMonth());
        setYear(today.getFullYear());
        const pad = (n) => n.toString().padStart(2, '0');
        setSelectedDateState(`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`);
      }
    }
  }, [visible, initialDate]);

  const animateChange = (callback) => {
    Animated.sequence([
      Animated.timing(fadeAnim, { toValue: 0.5, duration: 100, useNativeDriver: true }),
      Animated.timing(fadeAnim, { toValue: 1, duration: 150, useNativeDriver: true })
    ]).start();
    callback();
  };

  const handleLeftArrow = () => {
    animateChange(() => {
      if (mode === 'day') {
        let newMonth = month - 1;
        let newYear = year;
        if (newMonth < 0) { newMonth = 11; newYear--; }
        setMonth(newMonth);
        setYear(newYear);
      } else if (mode === 'month') {
        setYear(year - 1);
      } else if (mode === 'year') {
        setYear(year - 12);
      }
    });
  };

  const handleRightArrow = () => {
    animateChange(() => {
      if (mode === 'day') {
        let newMonth = month + 1;
        let newYear = year;
        if (newMonth > 11) { newMonth = 0; newYear++; }
        if (newYear > today.getFullYear() || (newYear === today.getFullYear() && newMonth > today.getMonth())) return;
        setMonth(newMonth);
        setYear(newYear);
      } else if (mode === 'month') {
        if (year >= today.getFullYear()) return;
        setYear(year + 1);
      } else if (mode === 'year') {
        if (year + 12 > today.getFullYear()) return; // Wait, we might jump past. The disable logic will handle this
        setYear(year + 12);
      }
    });
  };

  const onHeaderPress = () => {
    animateChange(() => {
      if (mode === 'day') setMode('month');
      else if (mode === 'month') setMode('year');
    });
  };

  const currentYear = today.getFullYear();
  const START_YEAR = 2016;
  const END_YEAR = currentYear + 1;

  const headerLabel = 
    mode === 'day' ? `${MONTHS[month]} ${year}` :
    mode === 'month' ? year.toString() :
    `${START_YEAR} - ${END_YEAR}`;

  let disableNext = false;
  if (mode === 'day') {
    disableNext = month === today.getMonth() && year === today.getFullYear();
  } else if (mode === 'month') {
    disableNext = year >= today.getFullYear();
  } else if (mode === 'year') {
    disableNext = true;
  }

  // --- DAY RENDERER ---
  const renderDayView = () => {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDay = new Date(year, month, 1).getDay();
    const blanks = Array.from({ length: firstDay }, (_, i) => i);
    const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);
    const isCurrentMonthYear = month === today.getMonth() && year === today.getFullYear();

    const handleDayPress = (day) => {
      const pad = (n) => n.toString().padStart(2, '0');
      const selectedDate = `${year}-${pad(month + 1)}-${pad(day)}`;
      setSelectedDateState(selectedDate);
      onSelectDate(selectedDate);
      onClose();
    };

    return (
      <View>
        <View style={styles.weekRow}>
          {DAYS.map(d => <Text key={d} style={styles.weekTxt}>{d}</Text>)}
        </View>
        <View style={styles.grid}>
          {blanks.map(b => <View key={`blank-${b}`} style={styles.dayWrap} />)}
          {daysArray.map(day => {
            const pad = (n) => n.toString().padStart(2, '0');
            const thisDayDate = `${year}-${pad(month + 1)}-${pad(day)}`;
            const isSelected = thisDayDate === selectedDateState;
            const isToday = isCurrentMonthYear && day === today.getDate();
            const isDisabled = isCurrentMonthYear && day > today.getDate();

            return (
              <View key={day} style={styles.dayWrap}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={isDisabled}
                  onPress={() => handleDayPress(day)}
                  style={{ width: '100%', height: '100%' }}
                >
                  <View style={[
                    styles.dayBox,
                    isSelected ? styles.itemSelected : styles.itemNormal,
                    isToday && !isSelected && styles.itemToday,
                    isDisabled && styles.itemDisabled
                  ]}>
                    <Text style={[
                      styles.itemText,
                      isSelected ? styles.textSelected : styles.textNormal,
                      isDisabled && styles.textDisabled
                    ]}>{day}</Text>
                  </View>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  // --- MONTH RENDERER ---
  const renderMonthView = () => {
    const handleMonthPress = (idx) => {
      animateChange(() => {
        setMonth(idx);
        setMode('day');
      });
    };

    return (
      <View style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: 12
      }}>
        {MONTHS.map((mName, idx) => {
          const isSelected = idx === month;
          const isDisabled = year === today.getFullYear() && idx > today.getMonth();
          return (
            <TouchableOpacity
              key={mName}
              activeOpacity={0.8}
              disabled={isDisabled}
              onPress={() => handleMonthPress(idx)}
              style={[
                {
                  width: '30%',
                  paddingVertical: 14,
                  borderRadius: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                isSelected ? { backgroundColor: C.primary } : { backgroundColor: C.surfaceHigh },
                isDisabled && { opacity: 0.3 }
              ]}
            >
              <Text style={{
                fontSize: 14,
                fontWeight: '600',
                color: isSelected ? '#0d0096' : C.textPrimary
              }}>
                {mName}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  // --- YEAR RENDERER ---
  const renderYearView = () => {
    const yearsArray = [];
    for (let y = START_YEAR; y <= END_YEAR; y++) {
      yearsArray.push(y);
    }
    
    const handleYearPress = (y) => {
      if (y > today.getFullYear()) return;
      setYear(y);
      setMode('month');
    };

    return (
      <View style={styles.grid}>
        {yearsArray.map(y => {
          const isSelected = y === year;
          const isDisabled = y > today.getFullYear();
          return (
            <View key={y} style={styles.yearWrap}>
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={isDisabled}
                onPress={() => handleYearPress(y)}
                style={{ width: '100%', aspectRatio: 2 }}
              >
                <View style={[
                  styles.yearBox,
                  isSelected ? styles.itemSelected : styles.itemNormal,
                  isDisabled && styles.itemDisabled
                ]}>
                  <Text style={[
                    styles.itemText,
                    isSelected ? styles.textSelected : styles.textNormal,
                    isDisabled && styles.textDisabled
                  ]}>{y}</Text>
                </View>
              </TouchableOpacity>
            </View>
          );
        })}
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.card} onPress={e => e.stopPropagation()}>
          
          <View style={styles.header}>
            <TouchableOpacity onPress={handleLeftArrow} hitSlop={15}>
              <Ionicons name="chevron-back" size={24} color={C.textMuted} />
            </TouchableOpacity>
            
            <TouchableOpacity onPress={onHeaderPress} activeOpacity={0.7}>
              <Text style={styles.headerTitle}>{headerLabel}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity onPress={handleRightArrow} disabled={disableNext} hitSlop={15}>
              <Ionicons name="chevron-forward" size={24} color={disableNext ? '#464554' : C.textMuted} />
            </TouchableOpacity>
          </View>

          <Animated.View style={{ opacity: fadeAnim }}>
            {mode === 'day' && renderDayView()}
            {mode === 'month' && renderMonthView()}
            {mode === 'year' && renderYearView()}
          </Animated.View>

        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: '#00000088',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    width: '85%',
    borderRadius: 24,
    padding: 20,
    backgroundColor: '#1e1f26', // surface
    borderWidth: 1,
    borderColor: '#282a30',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#e2e2eb',
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  weekTxt: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    color: '#908fa0',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayWrap: { width: '14.28%', aspectRatio: 1, padding: 2 },
  dayBox: { flex: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  monthWrap: { width: '25%', padding: 4 },
  monthBox: { flex: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  yearWrap: { width: '33.33%', padding: 4 },
  yearBox: { flex: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  
  itemNormal: { backgroundColor: '#191b22' },
  itemSelected: { backgroundColor: '#c0c1ff' },
  itemToday: { borderWidth: 1, borderColor: '#a4c9ff' },
  itemDisabled: { opacity: 0.3 },
  
  itemText: { fontSize: 14, fontWeight: '600' },
  textNormal: { color: '#e2e2eb' },
  textSelected: { color: '#0d0096' },
  textDisabled: { color: '#908fa0' }
});
