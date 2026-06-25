import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, Pressable } from 'react-native';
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

export default function MonthYearPickerModal({ visible, onClose, selectedMonth, selectedYear, onSelect }) {
  const today = new Date();
  
  const [mode, setMode] = useState('month'); // 'month' | 'year'
  const [pickerYear, setPickerYear] = useState(selectedYear || today.getFullYear());
  
  const [yearRangeStart, setYearRangeStart] = useState(Math.floor((selectedYear || today.getFullYear()) / 12) * 12);

  useEffect(() => {
    if (visible) {
      setMode('month');
      setPickerYear(selectedYear || today.getFullYear());
      setYearRangeStart(Math.floor((selectedYear || today.getFullYear()) / 12) * 12);
    }
  }, [visible, selectedYear]);

  const handleLeftArrow = () => {
    if (mode === 'month') {
      setPickerYear(prev => prev - 1);
    } else {
      setYearRangeStart(prev => prev - 12);
    }
  };

  const handleRightArrow = () => {
    if (mode === 'month') {
      if (pickerYear < today.getFullYear()) {
        setPickerYear(prev => prev + 1);
      }
    } else {
      setYearRangeStart(prev => prev + 12);
    }
  };

  let disableNext = false;
  if (mode === 'month') {
    disableNext = pickerYear >= today.getFullYear();
  } else {
    disableNext = yearRangeStart + 11 >= today.getFullYear();
  }

  const handleMonthPress = (idx) => {
    onSelect(idx, pickerYear);
    onClose();
  };

  const handleYearPress = (y) => {
    setPickerYear(y);
    setMode('month');
  };

  const renderMonthView = () => (
    <View style={styles.grid}>
      {MONTHS.map((mName, idx) => {
        const isSelected = idx === selectedMonth && pickerYear === selectedYear;
        const isDisabled = pickerYear === today.getFullYear() && idx > today.getMonth();
        return (
          <TouchableOpacity
            key={mName}
            activeOpacity={0.8}
            disabled={isDisabled}
            onPress={() => handleMonthPress(idx)}
            style={[
              styles.itemWrap,
              isSelected ? styles.itemSelected : styles.itemNormal,
              isDisabled && styles.itemDisabled
            ]}
          >
            <Text style={[
              styles.itemText,
              isSelected ? styles.textSelected : styles.textNormal,
              isDisabled && styles.textDisabled
            ]}>
              {mName}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  const renderYearView = () => {
    const yearsArray = Array.from({ length: 12 }, (_, i) => yearRangeStart + i);
    return (
      <View style={styles.grid}>
        {yearsArray.map(y => {
          const isSelected = y === selectedYear;
          const isDisabled = y > today.getFullYear();
          return (
            <TouchableOpacity
              key={y}
              activeOpacity={0.8}
              disabled={isDisabled}
              onPress={() => handleYearPress(y)}
              style={[
                styles.itemWrap,
                isSelected ? styles.itemSelected : styles.itemNormal,
                isDisabled && styles.itemDisabled
              ]}
            >
              <Text style={[
                styles.itemText,
                isSelected ? styles.textSelected : styles.textNormal,
                isDisabled && styles.textDisabled
              ]}>
                {y}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  const headerLabel = mode === 'month' ? pickerYear.toString() : `${yearRangeStart} - ${yearRangeStart + 11}`;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.card} onPress={e => e.stopPropagation()}>
          
          <View style={styles.header}>
            <TouchableOpacity onPress={handleLeftArrow} hitSlop={15}>
              <Ionicons name="chevron-back" size={24} color={C.textMuted} />
            </TouchableOpacity>
            
            <TouchableOpacity onPress={() => setMode(mode === 'month' ? 'year' : 'month')} activeOpacity={0.7}>
              <Text style={styles.headerTitle}>{headerLabel}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity onPress={handleRightArrow} disabled={disableNext} hitSlop={15}>
              <Ionicons name="chevron-forward" size={24} color={disableNext ? '#464554' : C.textMuted} />
            </TouchableOpacity>
          </View>

          {mode === 'month' ? renderMonthView() : renderYearView()}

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
    padding: 24,
    backgroundColor: '#1e1f26',
    borderWidth: 1,
    borderColor: '#282a30',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#e2e2eb',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  itemWrap: {
    width: '30%',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemNormal: {
    backgroundColor: '#191b22',
  },
  itemSelected: {
    backgroundColor: '#c0c1ff',
  },
  itemDisabled: {
    opacity: 0.3,
  },
  itemText: {
    fontSize: 14,
    fontWeight: '600',
  },
  textNormal: {
    color: '#e2e2eb',
  },
  textSelected: {
    color: '#0d0096',
  },
  textDisabled: {
    color: '#908fa0',
  }
});
