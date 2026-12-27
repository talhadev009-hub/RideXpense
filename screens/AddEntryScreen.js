import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, Pressable,
  ScrollView, StyleSheet, Animated, Keyboard, DeviceEventEmitter,
  Platform, KeyboardAvoidingView, TouchableWithoutFeedback, BackHandler
} from 'react-native';
import { Ionicons, Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DatePickerModal from '../components/DatePickerModal';
import CloudBackupPromptModal from '../components/CloudBackupPromptModal';
import { useProfile } from '../context/ProfileContext';
import { useAuth } from '../context/AuthContext';
import { useTutorial } from '../context/TutorialContext';
import { useNotifications } from '../context/NotificationContext';
import { syncEntryUpsert } from '../services/cloudSync';
import { mutateEntriesCached } from '../services/entriesStore';
import { trackEvent, getAmountBucket } from '../services/analytics';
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
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [amount, setAmount]         = useState('');
  const [amountError, setAmountError] = useState('');
  const [isSaving, setIsSaving]       = useState(false);
  const [cat, setCat]               = useState('Fuel');
  const getTodayStr = useCallback(() => {
    const d = new Date();
    const pad2 = (n) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }, []);
  const nowStr = getTodayStr();
  const [date, setDate]             = useState(getTodayStr);
  const [showPicker, setShowPicker] = useState(false);
  const [note, setNote]             = useState('');
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const navTimeout   = useRef(null);
  const isSavingRef  = useRef(false);
  const temporaryDateRef = useRef(false);
  const appliedExportMonthTokenRef = useRef(null);
  
  const [showSuccess, setShowSuccess] = useState(false);
  const [showCloudPrompt, setShowCloudPrompt] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const { profile } = useProfile();
  const { user, uid, signInWithGoogle } = useAuth();
  const { active: tutorialActive, currentStep, registerTarget } = useTutorial();
  const { refreshNotifications } = useNotifications();
  const scrollRef = useRef(null);
  const toggleRef = useRef(null);
  const amountRef = useRef(null);
  const amountInputRef = useRef(null);
  const categoryRef = useRef(null);
  const dateRef = useRef(null);
  const noteRef = useRef(null);

  useEffect(() => {
    registerTarget('add_toggle', toggleRef);
    registerTarget('add_amount', amountRef);
    registerTarget('add_category', categoryRef);
    registerTarget('add_date', dateRef);
    registerTarget('add_note_save', noteRef);
  }, [registerTarget]);

  useEffect(() => {
    if (!tutorialActive || currentStep?.screen !== 'Add') return;
    if (currentStep.id === 'add_date' || currentStep.id === 'add_note_save') {
      scrollRef.current?.scrollToEnd?.({ animated: false });
    } else {
      scrollRef.current?.scrollTo?.({ y: 0, animated: false });
    }
  }, [tutorialActive, currentStep?.screen, currentStep?.id]);

  useFocusEffect(
    useCallback(() => {
      if (!editingId && !temporaryDateRef.current) {
        const freshToday = getTodayStr();
        setDate((prev) => (prev === freshToday ? prev : freshToday));
      }
      return () => {
        setShowSuccess(false);
      };
    }, [editingId, getTodayStr])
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
    setEditingVehicle(editEntry.vehicle === 'car' || editEntry.vehicle === 'bike' ? editEntry.vehicle : null);
    setType(editEntry.type === 'income' ? 'income' : 'expense');
    setAmount(String(editEntry.amount ?? ''));
    setAmountError('');
    setCat(editEntry.category || (editEntry.type === 'income' ? CATS_INC[0].label : 'Fuel'));
    setDate(editEntry.date || nowStr);
    setNote(editEntry.note || '');
    setShowSuccess(false);
    navigation.setParams({ editEntry: undefined });
  }, [navigation, route.params?.editEntry, nowStr]);

  useEffect(() => {
    return () => { if (navTimeout.current) clearTimeout(navTimeout.current); };
  }, []);

  const handleClose = useCallback(() => {
    Keyboard.dismiss();
    if (editingId) {
      setEditingId(null);
      setEditingVehicle(null);
      setAmount('');
      setNote('');
      setDate(nowStr);
      navigation.navigate('History');
      return;
    }
    navigation.goBack();
  }, [editingId, navigation, nowStr]);

  useEffect(() => {
    if (!editingId) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleClose();
      return true;
    });
    return () => sub.remove();
  }, [editingId, handleClose]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('blur', () => {
      if (navTimeout.current) clearTimeout(navTimeout.current);
      if (editingId) {
        setEditingId(null);
        setEditingVehicle(null);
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
    if (isSavingRef.current) return;
    const trimmedAmount = String(amount || '').trim();
    if (!trimmedAmount || !/^\d+(\.\d{1,2})?$/.test(trimmedAmount)) {
      setAmountError('Please enter a valid amount');
      return;
    }
    const amt = Number(trimmedAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setAmountError('Please enter an amount greater than 0');
      return;
    }
    if (amt > 100000000) {
      setAmountError('Amount cannot exceed Rs 100,000,000');
      return;
    }
    const cleanNote = String(note || '').slice(0, 200);
    isSavingRef.current = true;
    setIsSaving(true);
    try {
      if (editingId) {
        // Preserve the permanent unique ID and vehicle tag during edits
        const updatedEntry = {
          id:        editingId,
          type,
          amount:    amt,
          category:  cat,
          date:      date,
          note:      cleanNote,
          updatedAt: new Date().toISOString(),
          ...(editingVehicle ? { vehicle: editingVehicle } : { vehicle }),
        };
        const nextEntries = await mutateEntriesCached((entries) =>
          entries.map((item) => (String(item.id) === String(editingId) ? updatedEntry : item))
        );
        if (uid) {
          syncEntryUpsert(uid, updatedEntry).catch(() => {});
        }
        trackEvent('entry_edited', {
          entry_type: type,
          category: cat,
          vehicle: editingVehicle || vehicle,
          amount_bucket: getAmountBucket(amt),
        });
        setEditingId(null);
        setEditingVehicle(null);
        setAmount('');
        setNote('');
        setDate(nowStr);
        navigation.navigate('History', { toast: 'Entry updated successfully!' });
        refreshNotifications(nextEntries, { reason: 'data-change' }).catch(() => {});
        return;
      }

      const newEntry = {
        id:        `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        type,
        amount:    amt,
        category:  cat,
        date:      date,
        note:      cleanNote,
        vehicle,
        updatedAt: new Date().toISOString(),
      };
      const nextEntries = await mutateEntriesCached((entries) => [...entries, newEntry]);
      if (uid) {
        syncEntryUpsert(uid, newEntry).catch(() => {});
      }
      trackEvent('entry_added', {
        entry_type: type,
        category: cat,
        vehicle,
        amount_bucket: getAmountBucket(amt),
      });
      setAmount(''); setNote('');
      showToast('Entry saved successfully!');
      setShowSuccess(true);
      refreshNotifications(nextEntries, { reason: 'data-change' }).catch(() => {});

      // After tutorial is complete, show a one-time Cloud Backup prompt for active users (once real entries exist)
      const realEntryCount = nextEntries.filter((e) => !String(e?.id || '').startsWith('dev_seed_')).length;
      if (!user && !tutorialActive && realEntryCount >= 1) {
        try {
          const [tutorialDone, promptDone] = await Promise.all([
            AsyncStorage.getItem('rt_tutorial_completed'),
            AsyncStorage.getItem('rt_first_entry_cloud_prompt_done'),
          ]);
          if (tutorialDone === 'true' && promptDone !== 'true') {
            await AsyncStorage.setItem('rt_first_entry_cloud_prompt_done', 'true');
            setTimeout(() => setShowCloudPrompt(true), 450);
          }
        } catch {}
      }
    } catch (e) {
      console.error('Save error:', e);
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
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
        <TouchableOpacity onPress={handleClose} style={{ padding: 4 }}>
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
          ref={scrollRef}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: keyboardHeight > 0 ? keyboardHeight : 12,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="none"
        >
          {/* Toggle */}
          <View ref={toggleRef} collapsable={false} style={s.toggle}>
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
          <View style={{ marginBottom: 20 }}>
            <View ref={amountRef} collapsable={false}>
              <Pressable
                style={[s.amountCard, { marginBottom: 0 }]}
                onPress={() => amountInputRef.current?.focus()}
              >
                <Text style={s.amountLabel}>AMOUNT</Text>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' }}>
                  <Text style={s.amountRs}>₨</Text>
                  <TextInput
                    ref={amountInputRef}
                    style={s.amountInput}
                    value={amount}
                    onChangeText={v => { setAmount(v); setAmountError(''); }}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor="#464554"
                  />
                </View>
                <View style={[s.amountLine, amount && { backgroundColor: C.primary }]} />
                {Boolean(amountError) && (
                  <Text style={s.errorTxt}>{amountError}</Text>
                )}
              </Pressable>
            </View>
          </View>

          {/* Category */}
          <Text style={s.fieldLabel}>CATEGORY</Text>
          <View style={{ marginBottom: 16 }}>
            <View ref={categoryRef} collapsable={false} style={[s.catWrap, { marginBottom: 0 }]}>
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
          </View>

          {/* Date */}
          <Text style={s.fieldLabel}>DATE</Text>
          <View style={{ marginBottom: 12 }}>
            <View ref={dateRef} collapsable={false}>
              <TouchableOpacity style={[s.dateBtn, { marginBottom: 0 }]} onPress={() => setShowPicker(true)}>
                <Feather name="calendar" size={18} color={C.textDim} />
                <Text style={s.dateTxt}>{formatDateDisplay(date)}</Text>
                <Feather name="chevron-right" size={18} color={C.textDim} style={{ marginLeft: 'auto' }} />
              </TouchableOpacity>
            </View>
          </View>

          <DatePickerModal
            visible={showPicker}
            onClose={() => setShowPicker(false)}
            onSelectDate={(d) => { setDate(d); temporaryDateRef.current = (d !== nowStr); }}
            initialDate={date}
          />

          {/* Note */}
          <View ref={noteRef} collapsable={false} style={s.noteCard}>
            <Feather name="edit-3" size={18} color={C.textDim} />
            <TextInput
              style={s.noteInput}
              value={note}
              onChangeText={setNote}
              placeholder="Add a note... (optional)"
              placeholderTextColor="#555e6e"
              multiline
              maxLength={200}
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
              style={[s.saveBtn, isSaving && { opacity: 0.65 }]}
              disabled={isSaving}
              onPress={() => { Keyboard.dismiss(); save(); }}
            >
              <Feather name="check" size={20} color="#0d0096" />
              <Text style={s.saveTxt}>{isSaving ? 'Saving...' : (editingId ? 'Update Entry' : 'Save Entry')}</Text>
            </TouchableOpacity>
          </View>
        )}

      </KeyboardAvoidingView>

      <CloudBackupPromptModal
        visible={showCloudPrompt}
        onGoogleSignIn={async () => {
          await signInWithGoogle();
          await AsyncStorage.removeItem('rt_cloud_backup_declined').catch(() => {});
          DeviceEventEmitter.emit('CLOUD_PROMPT_STATE_CHANGED', { declined: false });
          setShowCloudPrompt(false);
        }}
        onEmailSignIn={() => {
          setShowCloudPrompt(false);
          setShowSuccess(false);
          navigation.navigate('Profile', { openCloudAuth: true });
        }}
        onDecline={async () => {
          await AsyncStorage.setItem('rt_cloud_backup_declined', 'true').catch(() => {});
          DeviceEventEmitter.emit('CLOUD_PROMPT_STATE_CHANGED', { declined: true });
          setShowCloudPrompt(false);
        }}
      />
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
