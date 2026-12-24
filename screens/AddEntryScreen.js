import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  ScrollView, StyleSheet, Animated, Keyboard,
  Platform, KeyboardAvoidingView, TouchableWithoutFeedback
} from 'react-native';
import { Ionicons, Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DatePickerModal from '../components/DatePickerModal';
import { useProfile } from '../context/ProfileContext';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { syncEntryUpsert } from '../services/cloudSync';
import { trackEvent } from '../services/analytics';
import { useFocusEffect } from '@react-navigation/native';

const C = {
  bg:             '#111319',
  surfaceHigh:    '#282a30',
  surfaceLow:     '#191b22',
  surfaceHighest: '#33343b',
  primary:        '#c0c1ff',
  tertiary:       '#4de082',
  error:          '#ffb4ab',
  secondary:      '#a4c9ff',
  textPrimary:    '#e2e2eb',
  textMuted:      '#c7c4d7',
  textDim:        '#908fa0',
};

const CATS_INC = [
  { label: 'Earnings', icon: 'car' },
  { label: 'Bonus',    icon: 'star' },
  { label: 'Other',    icon: 'dots-horizontal' },
];

const CATS_CAR = [
  { label: 'Fuel',        icon: 'gas-station' },
  { label: 'Maintenance', icon: 'wrench' },
  { label: 'Food',        icon: 'food' },
  { label: 'Car Wash',    icon: 'car-wash' },
  { label: 'Other',       icon: 'dots-horizontal' },
];

const CATS_BIKE = [
  { label: 'Fuel',        icon: 'gas-station' },
  { label: 'Maintenance', icon: 'wrench' },
  { label: 'Food',        icon: 'food' },
  { label: 'Puncture',    icon: 'tire' },
  { label: 'Other',       icon: 'dots-horizontal' },
];

function formatDateDisplay(d) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  let selected;
  if (typeof d === 'string') {
    const [y, m, day] = d.split('-');
    selected = new Date(y, m - 1, day);
  } else {
    selected = new Date(d);
  }
  selected.setHours(0, 0, 0, 0);

  const diff = Math.round((today - selected) / 86400000);
  if (diff === 0) return 'Today, ' + selected.toLocaleString('en', { day: 'numeric', month: 'long' });
  if (diff === 1) return 'Yesterday, ' + selected.toLocaleString('en', { day: 'numeric', month: 'long' });
  return selected.toLocaleString('en', { weekday: 'short', day: 'numeric', month: 'long' });
}

export default function AddEntryScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const [type, setType]             = useState('expense');
  const [editingId, setEditingId]   = useState(null);
  const [amount, setAmount]         = useState('');
  const [amountError, setAmountError] = useState(false);
  const [cat, setCat]               = useState('Fuel');
  const pad = (n) => n.toString().padStart(2, '0');
  const nowStr = `${new Date().getFullYear()}-${pad(new Date().getMonth() + 1)}-${pad(new Date().getDate())}`;
  const [date, setDate]             = useState(nowStr);
  const [showPicker, setShowPicker] = useState(false);
  const [note, setNote]             = useState('');
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const navTimeout   = useRef(null);
  const temporaryDateRef = useRef(false);
  const appliedExportMonthTokenRef = useRef(null);
  
  const [showSuccess, setShowSuccess] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const { profile } = useProfile();
  const { uid } = useAuth();
  const { refreshNotifications } = useNotifications();

  useFocusEffect(
    useCallback(() => {
      return () => {
        setShowSuccess(false);
      };
    }, [])
  );

  // Track real keyboard height dynamically
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', e => {
      setKeyboardHeight(e.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const showToast = (msg) => {
    setToastMsg(msg);
    Animated.sequence([
      Animated.timing(toastOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.delay(2000),
      Animated.timing(toastOpacity, { toValue: 0, duration: 400, useNativeDriver: true }),
    ]).start();
  };

  const vehicle = profile?.vehicle || 'car';

  // Sync expense category automatically when user switches vehicle (Car <-> Bike)
  useEffect(() => {
    if (editingId || type !== 'expense') return;
    const activeExpCats = vehicle === 'bike' ? CATS_BIKE : CATS_CAR;
    if (!activeExpCats.some((c) => c.label === cat)) {
      setCat(activeExpCats[0].label);
    }
  }, [vehicle, type, cat, editingId]);

  useEffect(() => {
    const editEntry = route.params?.editEntry;
    if (!editEntry || !editEntry.id) return;
    setEditingId(String(editEntry.id));
    setType(editEntry.type === 'income' ? 'income' : 'expense');
    setAmount(String(editEntry.amount ?? ''));
    setAmountError(false);
    setCat(editEntry.category || (editEntry.type === 'income' ? CATS_INC[0].label : 'Fuel'));
    setDate(editEntry.date || nowStr);
    setNote(editEntry.note || '');
    setShowSuccess(false);
    navigation.setParams({ editEntry: undefined });
  }, [navigation, route.params?.editEntry, nowStr]);

  useEffect(() => {
    return () => { if (navTimeout.current) clearTimeout(navTimeout.current); };
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('blur', () => {
      if (navTimeout.current) clearTimeout(navTimeout.current);
      if (editingId) {
        setEditingId(null);
        setAmount('');
        setNote('');
        setDate(nowStr);
      }
      if (temporaryDateRef.current) {
        temporaryDateRef.current = false;
        appliedExportMonthTokenRef.current = null;
        setDate(nowStr);
        navigation.setParams({
          exportMonthDate: undefined,
          exportMonthToken: undefined,
          initialDate: undefined,
          temporaryDate: undefined,
          source: undefined,
        });
      }
    });
    return unsubscribe;
  }, [navigation, nowStr, editingId]);

  const switchType = (t) => {
    setType(t);
    const expCats = vehicle === 'bike' ? CATS_BIKE : CATS_CAR;
    setCat(t === 'income' ? CATS_INC[0].label : expCats[0].label);
  };

  useEffect(() => {
    const presetType = route.params?.presetType;
    if (presetType !== 'expense' && presetType !== 'income') return;
    switchType(presetType);
    navigation.setParams({ presetType: undefined });
  }, [navigation, route.params?.presetType, vehicle]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      const exportMonthDate = route.params?.exportMonthDate;
      const exportMonthToken = route.params?.exportMonthToken;
      if (typeof exportMonthDate === 'string' && exportMonthToken !== appliedExportMonthTokenRef.current) {
        setDate(exportMonthDate);
        temporaryDateRef.current = true;
        appliedExportMonthTokenRef.current = exportMonthToken;
        return;
      }

      const initialDate = route.params?.initialDate;
      if (typeof initialDate === 'string') {
        setDate(initialDate);
        temporaryDateRef.current = Boolean(route.params?.temporaryDate);
      }
    });

    return unsubscribe;
  }, [
    navigation,
    route.params?.exportMonthDate,
    route.params?.exportMonthToken,
    route.params?.initialDate,
    route.params?.temporaryDate,
  ]);



  const save = async () => {
    const amt = parseFloat(amount);
if (!amt || amt <= 0) { setAmountError(true); return; }
    try {
      const existing = await AsyncStorage.getItem('rt_entries');
      const entries  = existing ? JSON.parse(existing) : [];

      if (editingId) {
        // Preserve the permanent unique ID during edits
        const updatedEntry = {
          id:       editingId,
          type,
          amount:   amt,
          category: cat,
          date:     date,
          note,
        };
        const nextEntries = entries.map((item) =>
          String(item.id) === String(editingId) ? updatedEntry : item
        );
        await AsyncStorage.setItem('rt_entries', JSON.stringify(nextEntries));
        if (uid) {
          syncEntryUpsert(uid, updatedEntry).catch(() => {});
        }
        trackEvent('entry_edited', { entry_type: type, category: cat });
        await refreshNotifications(nextEntries, { reason: 'data-change' });
        setEditingId(null);
        setAmount('');
        setNote('');
        setDate(nowStr);
        navigation.navigate('History', { toast: 'Entry updated successfully!' });
        return;
      }

      const newEntry = {
        id:       `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        type,
        amount:   amt,
        category: cat,
        date:     date,
        note,
      };
      entries.push(newEntry);
      await AsyncStorage.setItem('rt_entries', JSON.stringify(entries));
      if (uid) {
        syncEntryUpsert(uid, newEntry).catch(() => {});
      }
      trackEvent('entry_added', { entry_type: type, category: cat });
      await refreshNotifications(entries, { reason: 'data-change' });
      setAmount(''); setNote('');
      showToast('Entry saved successfully!');
      setShowSuccess(true);
    } catch (e) {
      console.error('Save error:', e);
    }
  };

  const baseCats = type === 'income'
    ? CATS_INC.map((c) => (c.label === 'Earnings' ? { ...c, icon: vehicle === 'bike' ? 'motorbike' : 'car' } : c))
    : (vehicle === 'bike' ? CATS_BIKE : CATS_CAR);

  const cats = (editingId && cat && !baseCats.some((c) => c.label === cat))
    ? [...baseCats, { label: cat, icon: cat === 'Car Wash' ? 'car-wash' : (cat === 'Puncture' ? 'tire' : 'dots-horizontal') }]
    : baseCats;

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>

      {/* Toast */}
      <Animated.View style={[s.toast, { opacity: toastOpacity }]} pointerEvents="none">
        <Ionicons name="checkmark-circle" size={16} color="#4de082" />
        <Text style={s.toastTxt}>{toastMsg}</Text>
      </Animated.View>

      {/* Header */}
      <View style={s.cleanHeader}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 4 }}>
          <Ionicons name="close" size={28} color={C.textPrimary} />
        </TouchableOpacity>
        <Text style={s.cleanHeaderTitle}>{editingId ? 'Edit Entry' : 'Add Entry'}</Text>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'padding'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        <ScrollView
          
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: keyboardHeight > 0 ? keyboardHeight : 12,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="none"
        >
          {/* Toggle */}
          <View style={s.toggle}>
            <TouchableOpacity
              style={[s.toggleBtn, type === 'expense' && s.toggleExpenseActive]}
              onPress={() => switchType('expense')}
            >
              <Text style={[s.toggleTxt, type === 'expense' && s.toggleExpenseTxtActive]}>
                Expense
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.toggleBtn, type === 'income' && s.toggleIncomeActive]}
              onPress={() => switchType('income')}
            >
              <Text style={[s.toggleTxt, type === 'income' && s.toggleIncomeTxtActive]}>
                Income
              </Text>
            </TouchableOpacity>
          </View>

          {/* Amount */}
          <View style={s.amountCard}>
            <Text style={s.amountLabel}>AMOUNT</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' }}>
              <Text style={s.amountRs}>₨</Text>
              <TextInput
                style={s.amountInput}
                value={amount}
                onChangeText={v => { setAmount(v); setAmountError(false); }}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor="#464554"
              />
            </View>
            <View style={[s.amountLine, amount && { backgroundColor: C.primary }]} />
            {amountError && (
              <Text style={s.errorTxt}>Please enter an amount</Text>
            )}
          </View>

          {/* Category */}
          <Text style={s.fieldLabel}>CATEGORY</Text>
          <View style={s.catWrap}>
            {cats.map(c => (
              <TouchableOpacity
                key={c.label}
                style={[s.catChip, cat === c.label && s.catChipActive]}
                onPress={() => setCat(c.label)}
              >
                <MaterialCommunityIcons name={c.icon} size={18} color={cat === c.label ? '#d6e5ff' : '#c7c4d7'} />
                <Text style={[s.catChipTxt, cat === c.label && s.catChipTxtActive]}>
                  {c.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Date */}
          <Text style={s.fieldLabel}>DATE</Text>
          <TouchableOpacity style={s.dateBtn} onPress={() => setShowPicker(true)}>
            <Feather name="calendar" size={18} color={C.textDim} />
            <Text style={s.dateTxt}>{formatDateDisplay(date)}</Text>
            <Feather name="chevron-right" size={18} color={C.textDim} style={{ marginLeft: 'auto' }} />
          </TouchableOpacity>

          <DatePickerModal
            visible={showPicker}
            onClose={() => setShowPicker(false)}
            onSelectDate={(d) => { setDate(d); temporaryDateRef.current = (d !== nowStr); }}
            initialDate={date}
          />

          {/* Note */}
          <View style={s.noteCard}>
            <Feather name="edit-3" size={18} color={C.textDim} />
            <TextInput
              style={s.noteInput}
              value={note}
              onChangeText={setNote}
              placeholder="Add a note... (optional)"
              placeholderTextColor="#555e6e"
              multiline

            />
          </View>
        </ScrollView>

        {showSuccess && (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg, zIndex: 100, paddingHorizontal: 24, justifyContent: 'center' }]}>
            <View style={{ alignItems: 'center', marginBottom: 40 }}>
              <Ionicons name="checkmark-circle" size={72} color={C.tertiary} />
              <Text style={{ marginTop: 24, color: C.textPrimary, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>
                {type === 'income' ? 'Income added successfully.' : 'Expense added successfully.'}
              </Text>
            </View>
            <TouchableOpacity 
              style={s.saveBtn}
              onPress={() => setShowSuccess(false)}
            >
              <Ionicons name="add-circle-outline" size={20} color="#0d0096" />
              <Text style={s.saveTxt}>Add Another {type === 'income' ? 'Income' : 'Expense'}</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={{ 
                marginTop: 16, 
                backgroundColor: C.surfaceLow, 
                borderRadius: 16, 
                paddingVertical: 18, 
                flexDirection: 'row', 
                alignItems: 'center', 
                justifyContent: 'center', 
                gap: 10,
                borderWidth: 1,
                borderColor: '#282a30'
              }}
              onPress={() => {
                setShowSuccess(false);
                navigation.navigate('History');
              }}
            >
              <Feather name="clock" size={18} color={C.primary} />
              <Text style={{ fontSize: 17, fontWeight: '700', color: C.primary }}>View History</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Save button — always visible above keyboard */}
        {!showSuccess && (
          <View style={s.saveWrap}>
            <TouchableOpacity
              style={s.saveBtn}
              onPress={() => { Keyboard.dismiss(); save(); }}
            >
              <Feather name="check" size={20} color="#0d0096" />
              <Text style={s.saveTxt}>{editingId ? 'Update Entry' : 'Save Entry'}</Text>
            </TouchableOpacity>
          </View>
        )}

      </KeyboardAvoidingView>
    </View>
    </TouchableWithoutFeedback>
  );
}

const s = StyleSheet.create({
  toast: {
    position: 'absolute', bottom: 100, alignSelf: 'center',
    zIndex: 999, elevation: 10, backgroundColor: '#1e1f26',
    borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10,
    borderWidth: 1, borderColor: '#4de08240',
    flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  toastTxt: { color: '#4de082', fontSize: 13, fontWeight: '600' },

  cleanHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  cleanHeaderTitle: { fontSize: 20, fontWeight: '700', color: '#e2e2eb' },

  toggle: { flexDirection: 'row', backgroundColor: '#191b22', borderRadius: 14, padding: 4, gap: 4, marginBottom: 16 },
  toggleBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  toggleExpenseActive: { backgroundColor: 'rgba(248,113,113,0.1)' },
  toggleIncomeActive:  { backgroundColor: 'rgba(74,222,128,0.1)' },
  toggleTxt:              { fontSize: 14, fontWeight: '500', color: '#c7c4d7' },
  toggleExpenseTxtActive: { color: '#f87171', fontWeight: '700' },
  toggleIncomeTxtActive:  { color: '#4ade80', fontWeight: '700' },

  amountCard: { backgroundColor: '#282a30', borderRadius: 18, padding: 20, alignItems: 'center', marginBottom: 20, overflow: 'hidden' },
  amountLabel: { fontSize: 10, fontWeight: '500', color: '#c7c4d7', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 8 },
  amountRs: { fontSize: 26, fontWeight: '700', color: '#c7c4d7', marginRight: 8 },
  amountInput: { fontSize: 52, fontWeight: '800', color: '#e2e2eb', letterSpacing: -1, textAlign: 'center', minWidth: 120 },
  amountLine: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 2, backgroundColor: 'transparent' },
  errorTxt: { color: '#ffb4ab', fontSize: 12, marginTop: 6, letterSpacing: 0.3 },

  fieldLabel: { fontSize: 10, fontWeight: '500', color: '#c7c4d7', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 10, paddingHorizontal: 2 },
  catWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  catChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#282a30', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999 },
  catChipActive: { backgroundColor: '#0267b8' },
  catChipTxt: { fontSize: 13, fontWeight: '500', color: '#c7c4d7' },
  catChipTxtActive: { color: '#d6e5ff' },

  dateBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#33343b', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 12 },
  dateTxt: { fontSize: 14, fontWeight: '500', color: '#e2e2eb', flex: 1 },

noteCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#33343b', borderRadius: 14, padding: 14, marginBottom: 12 },
  noteInput: { flex: 1, fontSize: 14, color: '#e2e2eb', minHeight: 60 },

  saveWrap: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, backgroundColor: '#111319' },
  saveBtn: { backgroundColor: '#c0c1ff', borderRadius: 16, paddingVertical: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  saveTxt: { fontSize: 17, fontWeight: '700', color: '#0d0096' },
});
