import React, { useState, useCallback, useContext, useEffect, useRef, useMemo } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Modal, Pressable, Animated, FlatList, DeviceEventEmitter
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRoute } from '@react-navigation/native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { MonthContext } from '../context/MonthContext';
import { useAuth } from '../context/AuthContext';
import { useProfile } from '../context/ProfileContext';
import { useNotifications } from '../context/NotificationContext';
import { syncEntryDelete } from '../services/cloudSync';
import { getEntriesCached, mutateEntriesCached } from '../services/entriesStore';
import { trackEvent } from '../services/analytics';
import { getMonthlyEntries } from '../utils/analytics';
import ProfileHeader from '../components/ProfileHeader';
import MonthYearPickerModal from '../components/MonthYearPickerModal';


const C = {
  bg:          '#111319',
  surfaceHigh: '#282a30',
  surfaceLow:  '#191b22',
  surface:     '#1e1f26',
  primary:     '#c0c1ff',
  tertiary:    '#4de082',
  error:       '#ffb4ab',
  secondary:   '#a4c9ff',
  textPrimary: '#e2e2eb',
  textMuted:   '#c7c4d7',
  textDim:     '#908fa0',
  amber:       '#fbbf24',
};

const CAT_ICONS = {
  Petrol:             'gas-station',
  Fuel:               'gas-station',
  'Oil Change':       'oil',
  'Car Wash':         'car-wash',
  Food:               'food',
  Maintenance:        'wrench',
  'Bike Maintenance': 'motorbike',
  Puncture:           'tire',
  'Ride Earnings':    'car',
  Earnings:          'car',
  Bonus:              'star',
  Other:              'dots-horizontal',
};

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function mLabel(y, m) {
  return new Date(y,m,1).toLocaleString('en', { month:'long', year:'numeric' });
}

function sumT(arr, t) {
  return arr.filter(e=>e.type===t).reduce((s,e)=>s+(Number(e.amount)||0), 0);
}

function smartDate(dateStr, entryId) {
  const entryDate = new Date(dateStr+'T00:00:00');
  const today = new Date(); today.setHours(0,0,0,0);
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate()-1);
  let timeStr = '';
  const tsMatch = typeof entryId === 'number' ? entryId : /^(\d{13})\b/.exec(String(entryId || ''))?.[1];
  const tsNum = tsMatch ? Number(tsMatch) : NaN;
  if (Number.isFinite(tsNum) && tsNum > 1000000000000) {
    const t = new Date(tsNum);
    timeStr = t.toLocaleTimeString('en', { hour:'numeric', minute:'2-digit', hour12:true });
  } else {
    timeStr = entryDate.toLocaleString('en', { day:'numeric', month:'short' });
  }
  if (entryDate.getTime() === today.getTime()) return `Today, ${timeStr}`;
  if (entryDate.getTime() === yesterday.getTime()) return `Yesterday, ${timeStr}`;
  return `${entryDate.toLocaleString('en',{weekday:'short'})} ${entryDate.getDate()}, ${timeStr}`;
}

const HistoryEntryRow = React.memo(function HistoryEntryRow({ item, hasChangedVehicle, onEdit, onDelete }) {
  const isInc = item.type === 'income';
  const accentColor = isInc ? C.tertiary : C.error;
  return (
    <TouchableOpacity
      style={s.entryCard}
      activeOpacity={0.82}
      onPress={() => onEdit(item)}
    >
      <View style={[s.iconWrap, { backgroundColor: isInc ? `${C.tertiary}25` : `${C.error}25` }]}>
        <MaterialCommunityIcons
          name={CAT_ICONS[item.category] || 'dots-horizontal'}
          size={22}
          color={accentColor}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.entryTitle}>{item.note || item.category}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
          <Text style={[s.entrySub, { marginTop: 0 }]}>{smartDate(item.date, item.id)}</Text>
          {hasChangedVehicle && (item.vehicle === 'car' || item.vehicle === 'bike') ? (
            <View style={s.vehicleBadge}>
              <MaterialCommunityIcons
                name={item.vehicle === 'bike' ? 'motorbike' : 'car'}
                size={11}
                color={C.primary}
              />
              <Text style={s.vehicleBadgeTxt}>
                {item.vehicle === 'bike' ? 'Bike' : 'Car'}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        <Text style={[s.entryAmt, { color: accentColor }]}>
          {isInc ? '' : '-'}Rs {Math.round(item.amount).toLocaleString('en')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => onEdit(item)} hitSlop={8}>
            <Ionicons name="create-outline" size={16} color={C.primary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onDelete(item.id)} hitSlop={8}>
            <Ionicons name="close" size={16} color={C.textDim} />
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
});

export default function HistoryScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const now = new Date();
  const route = useRoute();
  const { selectedMonth, selectedYear, setMonth, setYear } = useContext(MonthContext);
  const { refreshNotifications } = useNotifications();
  const [entries, setEntries] = useState([]);
  const [showMonthModal, setShowMonthModal] = useState(false);
  const [localMonth, setLocalMonth] = useState(() => {
    if (
      route.params?.fromReports &&
      typeof route.params.selectedMonth === 'number'
    ) {
      return route.params.selectedMonth;
    }
    return selectedMonth;
  });
  const [localYear, setLocalYear] = useState(() => {
    if (
      route.params?.fromReports &&
      typeof route.params.selectedYear === 'number'
    ) {
      return route.params.selectedYear;
    }
    return selectedYear;
  });
  const { uid } = useAuth();
  const { hasChangedVehicle } = useProfile();
  const [vehicleFilter, setVehicleFilter] = useState('all'); // 'all' | 'car' | 'bike'
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [isReportsView, setIsReportsView] = useState(() => Boolean(route.params?.fromReports));
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const [toastMsg, setToastMsg] = useState('');

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    toastOpacity.stopAnimation();
    Animated.sequence([
      Animated.timing(toastOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.delay(2000),
      Animated.timing(toastOpacity, { toValue: 0, duration: 400, useNativeDriver: true }),
    ]).start();
  }, [toastOpacity]);

  const load = useCallback(async () => {
    try {
      const list = await getEntriesCached();
      setEntries((prev) => (prev === list ? prev : list));
    } catch {
      setEntries([]);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    load();

    return () => {
      setIsReportsView(false);
    };
  }, [load]));

  useEffect(() => {
    const syncSub = DeviceEventEmitter.addListener('CLOUD_DATA_SYNCED', ({ entries: synced }) => {
      if (Array.isArray(synced)) setEntries(synced);
      else load();
    });
    const entriesSub = DeviceEventEmitter.addListener('ENTRIES_UPDATED', (nextList) => {
      if (Array.isArray(nextList)) setEntries(nextList);
    });
    return () => {
      syncSub.remove();
      entriesSub.remove();
    };
  }, [load]);

  useEffect(() => {
    if (route.params?.toast) {
      showToast(route.params.toast);
      navigation.setParams({ toast: undefined });
    }
  }, [route.params?.toast, showToast, navigation]);

  useEffect(() => {
    if (
      route.params?.fromReports &&
      typeof route.params.selectedMonth === 'number' &&
      typeof route.params.selectedYear === 'number'
    ) {
      setLocalMonth(route.params.selectedMonth);
      setLocalYear(route.params.selectedYear);
      setIsReportsView(true);
      navigation.setParams({
        selectedMonth: undefined,
        selectedYear: undefined,
        fromReports: false,
      });
    }
  }, [
    navigation,
    route.params?.fromReports,
    route.params?.selectedMonth,
    route.params?.selectedYear,
  ]);

  useEffect(() => {
    if (!isReportsView) {
      setLocalMonth(selectedMonth);
      setLocalYear(selectedYear);
    }
  }, [selectedMonth, selectedYear, isReportsView]);

  const changeMonth = (d) => {
    let nm = localMonth + d, ny = localYear;
    if (nm > 11) { nm=0; ny++; }
    if (nm < 0)  { nm=11; ny--; }
    if (ny > now.getFullYear() || (ny === now.getFullYear() && nm > now.getMonth())) return;

    setLocalMonth(nm);
    setLocalYear(ny);

    if (!isReportsView) {
      setMonth(nm);
      setYear(ny);
    }
  };

  const selectMonth = (month, year) => {
    setLocalMonth(month);
    setLocalYear(year);

    if (!isReportsView) {
      setMonth(month);
      setYear(year);
    }

    setShowMonthModal(false);
  };

  const del = useCallback((id) => {
    setPendingDeleteId(id);
    setShowDeleteModal(true);
  }, []);

  const handleEditEntry = useCallback((entry) => {
    navigation.navigate('Add', { editEntry: entry });
  }, [navigation]);

  const closeDeleteModal = () => {
    setShowDeleteModal(false);
    setPendingDeleteId(null);
  };

  const confirmDelete = async () => {
    if (pendingDeleteId === null) return;
    const deletedId = pendingDeleteId;
    try {
      const updated = await mutateEntriesCached((latest) =>
        latest.filter((e) => String(e.id) !== String(deletedId))
      );
      if (uid) {
        syncEntryDelete(uid, deletedId).catch(() => {});
      }
      trackEvent('entry_deleted');
      setEntries(updated);
      closeDeleteModal();
      showToast('Entry deleted successfully!');
      refreshNotifications(updated, { reason: 'data-change' }).catch(() => {});
    } catch (e) {
      console.error('Delete error:', e);
    }
  };

  const { sorted, inc, exp } = useMemo(() => {
    const monthlyEntries = getMonthlyEntries(entries, localMonth, localYear);
    const cur = (hasChangedVehicle && vehicleFilter !== 'all')
      ? monthlyEntries.filter((e) => e.vehicle === vehicleFilter)
      : monthlyEntries;
    const sortedList = [...cur].sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.id).localeCompare(String(a.id));
    });
    return {
      sorted: sortedList,
      inc: sumT(cur, 'income'),
      exp: sumT(cur, 'expense'),
    };
  }, [entries, localMonth, localYear, hasChangedVehicle, vehicleFilter]);

  const renderEntryItem = useCallback(
    ({ item }) => (
      <HistoryEntryRow
        item={item}
        hasChangedVehicle={hasChangedVehicle}
        onEdit={handleEditEntry}
        onDelete={del}
      />
    ),
    [hasChangedVehicle, handleEditEntry, del]
  );
  return (
    <View style={{ flex:1, backgroundColor:C.bg, paddingTop: insets.top }}>
      <Animated.View style={[s.toast, { opacity: toastOpacity }]} pointerEvents="none">
        <Ionicons name="checkmark-circle" size={16} color="#4de082" />
        <Text style={s.toastTxt}>{toastMsg}</Text>
      </Animated.View>

      <ProfileHeader />

      <FlatList
        data={sorted}
        keyExtractor={item => String(item.id)}
        contentContainerStyle={{ paddingHorizontal:16, paddingBottom:80 }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        updateCellsBatchingPeriod={50}
        windowSize={5}
        removeClippedSubviews={true}
        ListHeaderComponent={
          <>
            {/* Month navigation */}
            <View style={s.monthRow}>
              <TouchableOpacity onPress={() => changeMonth(-1)} style={s.monthArrowBtn} hitSlop={10}>
                <Ionicons name="chevron-back" size={20} color={C.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setShowMonthModal(true)}>
                <Text style={s.monthLabel}>{mLabel(localYear, localMonth)}</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                onPress={() => changeMonth(1)} 
                style={s.monthArrowBtn} 
                disabled={localYear === now.getFullYear() && localMonth === now.getMonth()}
                hitSlop={10}
              >
                <Ionicons 
                  name="chevron-forward" 
                  size={20} 
                  color={localYear === now.getFullYear() && localMonth === now.getMonth() ? '#464554' : C.textMuted} 
                />
              </TouchableOpacity>
            </View>

            {/* Summary cards */}
            <View style={s.summaryRow}>
              <Pressable delayPressIn={75} style={({ pressed }) => [s.summaryCard, pressed && { backgroundColor: 'rgba(74, 222, 128, 0.15)' }]}>
                <Text style={s.summaryLabel}>INCOME</Text>
                <View style={{ flexDirection:'row', alignItems:'baseline', gap:2, marginTop:8 }}>
                  <Text style={[s.summaryCurrency, { color:C.tertiary }]}>Rs </Text>
                  <Text style={[s.summaryVal, { color:C.tertiary }]}>{Math.round(inc).toLocaleString('en')}</Text>
                </View>
              </Pressable>
              <Pressable delayPressIn={75} style={({ pressed }) => [s.summaryCard, pressed && { backgroundColor: 'rgba(244, 63, 94, 0.15)' }]}>
                <Text style={s.summaryLabel}>EXPENSE</Text>
                <View style={{ flexDirection:'row', alignItems:'baseline', gap:2, marginTop:8 }}>
                  <Text style={[s.summaryCurrency, { color:C.error }]}>-Rs </Text>
                  <Text style={[s.summaryVal, { color:C.error }]}>{Math.round(exp).toLocaleString('en')}</Text>
                </View>
              </Pressable>
            </View>

            {/* Conditional Vehicle Filter (only shown after user has switched vehicles) */}
            {hasChangedVehicle ? (
              <View style={s.vehicleFilterRow}>
                {[
                  { key: 'all', label: 'All Vehicles', icon: 'apps' },
                  { key: 'car', label: 'Car', icon: 'car' },
                  { key: 'bike', label: 'Bike', icon: 'motorbike' },
                ].map((opt) => {
                  const active = vehicleFilter === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[s.vehicleFilterPill, active && s.vehicleFilterPillActive]}
                      activeOpacity={0.82}
                      onPress={() => setVehicleFilter(opt.key)}
                    >
                      <MaterialCommunityIcons
                        name={opt.icon}
                        size={14}
                        color={active ? '#0d0096' : C.textMuted}
                      />
                      <Text style={[s.vehicleFilterTxt, active && s.vehicleFilterTxtActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
          </>
        }
        ListEmptyComponent={
          <View style={s.emptyWrap}>
            <MaterialCommunityIcons name="clipboard-text-outline" size={40} color={C.textDim} />
            <Text style={s.emptyText}>No entries this month</Text>
          </View>
        }
        renderItem={renderEntryItem}
      />

      {/* Month Picker Modal */}
      <MonthYearPickerModal
        visible={showMonthModal}
        selectedMonth={localMonth}
        selectedYear={localYear}
        onClose={() => setShowMonthModal(false)}
        onSelect={selectMonth}
      />

      <Modal visible={showDeleteModal} transparent animationType="fade">
        <Pressable style={s.modalOverlay} onPress={closeDeleteModal}>
          <Pressable style={s.deleteModalCard} onPress={e => e.stopPropagation()}>
            <Text style={s.deleteModalText}>Delete this entry?</Text>
            <View style={s.deleteActions}>
              <TouchableOpacity style={[s.deleteBtn, s.deleteBtnCancel]} onPress={closeDeleteModal}>
                <Text style={s.deleteBtnCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.deleteBtn, s.deleteBtnDelete]} onPress={confirmDelete}>
                <Text style={s.deleteBtnDeleteText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

    </View>
  );
}

const s = StyleSheet.create({
  // Header
  header: { flexDirection:'row', alignItems:'center', paddingHorizontal:16, paddingVertical:12, gap:10 },
  avatarCircle: { width:42, height:42, borderRadius:21, backgroundColor:'#33343b', alignItems:'center', justifyContent:'center', borderWidth:2, borderColor:'#c0c1ff40' },
  avatarText: { color:'#c0c1ff', fontSize:18, fontWeight:'700' },
  headerTitle: { fontSize:18, fontWeight:'700', color:'#e2e2eb' },
  bellWrap: { width:38, height:38, borderRadius:19, backgroundColor:'#1e1f26', alignItems:'center', justifyContent:'center' },
  // Month row
  monthRow: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', backgroundColor:C.surfaceLow, borderRadius:16, paddingVertical:6, paddingHorizontal:8, marginBottom:16 },
  monthArrowBtn: { padding:8, borderRadius:999 },
  monthLabel: { fontSize:16, fontWeight:'600', color:C.primary },
  // Summary
  // Summary
  summaryRow: { flexDirection:'row', gap:16, marginBottom:24 },
  summaryCard: { flex:1, backgroundColor:'#282a30', borderRadius:24, padding:24, borderWidth:1, borderColor:'#33343b' },
  summaryLabel: { fontSize:11, fontWeight:'600', color:'#c7c4d7', letterSpacing:0.5, textTransform:'uppercase' },
  summaryCurrency: { fontSize:15, fontWeight:'600' },
  summaryVal: { fontSize:26, fontWeight:'800', letterSpacing:-0.5 },
  vehicleFilterRow: {
    flexDirection: 'row',
    backgroundColor: '#191b22',
    borderRadius: 14,
    padding: 4,
    gap: 6,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#282a30',
  },
  vehicleFilterPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
  },
  vehicleFilterPillActive: {
    backgroundColor: '#c0c1ff',
  },
  vehicleFilterTxt: {
    fontSize: 12,
    fontWeight: '600',
    color: '#c7c4d7',
  },
  vehicleFilterTxtActive: {
    color: '#0d0096',
    fontWeight: '700',
  },
  vehicleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(192, 193, 255, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  vehicleBadgeTxt: {
    fontSize: 10,
    fontWeight: '700',
    color: '#c0c1ff',
  },
  // List
  // List
  listWrap: { gap: 16 },
  entryCard: { backgroundColor: '#282a30', borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  iconWrap: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  entryTitle: { fontSize: 15, fontWeight: '500', color: '#e2e2eb', marginBottom: 2 },
  entrySub: { fontSize: 12, color: '#818cf8', fontWeight: '500' },
  entryAmt: { fontSize: 15, fontWeight: '700', letterSpacing: -0.3 },
  // Empty state
  emptyWrap: { alignItems:'center', paddingVertical:48, gap:12 },
  emptyText: { color:'#908fa0', fontSize:14 },
  // Modal
  modalOverlay: { flex:1, backgroundColor:'#00000088', justifyContent:'center', alignItems:'center' },
  modalCard: { backgroundColor:'#1e1f26', borderRadius:24, padding:24, width:'90%', borderWidth:1, borderColor:'#282a30' },
  modalTitle: { fontSize:18, fontWeight:'700', color:'#e2e2eb', marginBottom:16 },
  yearRow: { flexDirection:'row', alignItems:'center', justifyContent:'center', gap:24, marginBottom:20 },
  yearTxt: { fontSize:20, fontWeight:'700', color:'#e2e2eb', minWidth:60, textAlign:'center' },
  monthGrid: { flexDirection:'row', flexWrap:'wrap', gap:10, justifyContent:'center' },
  monthChip: { width:'28%', paddingVertical:12, borderRadius:14, backgroundColor:'#282a30', alignItems:'center' },
  monthChipActive: { backgroundColor:'#c0c1ff' },
  monthChipTxt: { fontSize:14, fontWeight:'500', color:'#e2e2eb' },
  deleteModalCard: { backgroundColor:'#1e1f26', borderRadius:20, padding:20, width:'78%', borderWidth:1, borderColor:'#282a30' },
  deleteModalText: { fontSize:16, fontWeight:'600', color:'#e2e2eb', textAlign:'center', marginBottom:16 },
  deleteActions: { flexDirection:'row', gap:10 },
  deleteBtn: { flex:1, paddingVertical:12, borderRadius:12, alignItems:'center' },
  deleteBtnCancel: { backgroundColor:'#282a30' },
  deleteBtnDelete: { backgroundColor:'#93000a40', borderWidth:1, borderColor:'#ffb4ab30' },
  deleteBtnCancelText: { color:'#c7c4d7', fontWeight:'600' },
  deleteBtnDeleteText: { color:'#ffb4ab', fontWeight:'700' },
  toast: {
    position:'absolute',
    bottom:100,
    alignSelf:'center',
    zIndex:999,
    elevation:10,
    backgroundColor:'#1e1f26',
    borderRadius:999,
    paddingHorizontal:16,
    paddingVertical:10,
    borderWidth:1,
    borderColor:'#4de08240',
    flexDirection:'row',
    alignItems:'center',
    gap:8,
  },
  toastTxt: { color:'#4de082', fontSize:13, fontWeight:'600' },
});
