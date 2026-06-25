import React, { useState, useContext, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { MonthContext } from '../context/MonthContext';

export default function AddDatePicker({ selectedDate, onDateChange }) {
  const { selectedMonth, selectedYear } = useContext(MonthContext);
  
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const todayDate = now.getDate();
  
  const isCurrentMonthYear = selectedMonth === currentMonth && selectedYear === currentYear;
  
  const [selectedDay, setSelectedDay] = useState(() => {
    if (selectedDate) {
      const d = new Date(selectedDate);
      if (d.getMonth() === selectedMonth && d.getFullYear() === selectedYear) {
        return d.getDate();
      }
    }
    return isCurrentMonthYear ? todayDate : 1;
  });

  const fadeAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.timing(fadeAnim, { toValue: 0.5, duration: 150, useNativeDriver: true }),
      Animated.timing(fadeAnim, { toValue: 1, duration: 150, useNativeDriver: true })
    ]).start();
    
    let newDay = 1;
    if (selectedMonth === currentMonth && selectedYear === currentYear) {
      newDay = todayDate;
    }
    setSelectedDay(newDay);
    
    const pad = (n) => n.toString().padStart(2, '0');
    const selectedDateStr = `${selectedYear}-${pad(selectedMonth + 1)}-${pad(newDay)}`;
    onDateChange(selectedDateStr);
  }, [selectedMonth, selectedYear]);

  const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const handleDayPress = (day) => {
    setSelectedDay(day);
    const pad = (n) => n.toString().padStart(2, '0');
    const selectedDateStr = `${selectedYear}-${pad(selectedMonth + 1)}-${pad(day)}`;
    onDateChange(selectedDateStr);
  };

  const DayButton = ({ day }) => {
    const scaleAnim = useRef(new Animated.Value(1)).current;
    const isSelected = day === selectedDay;
    const isToday = isCurrentMonthYear && day === todayDate;
    const isDisabled = isCurrentMonthYear && day > todayDate;

    const onPressIn = () => {
      if (!isDisabled) {
        Animated.spring(scaleAnim, { toValue: 0.9, useNativeDriver: true }).start();
      }
    };
    
    const onPressOut = () => {
      if (!isDisabled) {
        Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true }).start();
      }
    };

    return (
      <TouchableOpacity
        activeOpacity={0.8}
        disabled={isDisabled}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        onPress={() => handleDayPress(day)}
        style={{ width: '14.28%', padding: 4 }}
      >
        <Animated.View style={[
          styles.dayBox,
          isSelected ? styles.daySelected : styles.dayNormal,
          isToday && !isSelected && styles.dayToday,
          isDisabled && styles.dayDisabled,
          { transform: [{ scale: scaleAnim }] }
        ]}>
          <Text style={[
            styles.dayText,
            isSelected ? styles.textSelected : styles.textNormal,
            isDisabled && styles.textDisabled
          ]}>
            {day}
          </Text>
        </Animated.View>
      </TouchableOpacity>
    );
  };

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      <View style={styles.grid}>
        {daysArray.map(day => (
          <DayButton key={day} day={day} />
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 8,
    marginBottom: 16,
    backgroundColor: '#282a30',
    borderRadius: 18,
    padding: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayBox: {
    aspectRatio: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#191b22', // surfaceLow
  },
  dayNormal: {
    backgroundColor: '#191b22',
  },
  daySelected: {
    backgroundColor: '#c0c1ff', // primary
  },
  dayToday: {
    borderWidth: 1,
    borderColor: '#a4c9ff', // secondary
  },
  dayDisabled: {
    opacity: 0.3,
  },
  dayText: {
    fontSize: 14,
    fontWeight: '600',
  },
  textNormal: {
    color: '#e2e2eb', // textPrimary
  },
  textSelected: {
    color: '#0d0096', // dark text
  },
  textDisabled: {
    color: '#908fa0',
  }
});
