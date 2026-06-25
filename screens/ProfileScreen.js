import React, { useState, useContext } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, Modal, Pressable, TextInput, Image, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useProfile } from '../context/ProfileContext';
import { useNotifications } from '../context/NotificationContext';
import { MonthContext } from '../context/MonthContext';

const C = {
  bg: '#111319',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  secondary: '#a4c9ff',
  tertiary: '#4de082',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
  error: '#ffb4ab',
};

export default function ProfileScreen({ navigation }) {
  const { profile, updateName, pickImage, profileImage, setProfile, setProfileImage, updateReportPreferences } = useProfile();
  const { notificationsEnabled, toggleNotifications, resetNotificationState, addSystemNotification, refreshNotifications } = useNotifications();
  const { setMonth, setYear } = useContext(MonthContext);
  const [showNameModal, setShowNameModal] = useState(false);
  const [tempName, setTempName] = useState(profile?.name || 'Driver');

  const [showResetModal, setShowResetModal] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);
  const [devFocusEnabled, setDevFocusEnabled] = useState(true);

  React.useEffect(() => {
    AsyncStorage.getItem('rt_dev_focus').then(v => {
      if (v !== null) setDevFocusEnabled(v === 'true');
    });
  }, []);

  const toggleDevFocus = async (val) => {
    setDevFocusEnabled(val);
    await AsyncStorage.setItem('rt_dev_focus', String(val));
  };

  const handleSaveName = async () => {
    if (!tempName.trim()) return;
    await updateName(tempName);
    setShowNameModal(false);
  };

  const handlePickImage = async () => {
    await pickImage();
  };

  const handleReset = async () => {
    if (confirmText !== 'DELETE') return;

    try {
      setLoading(true);

      // 1. Clear all AsyncStorage
      await AsyncStorage.clear();
      await resetNotificationState();

      // 2. Reset profile context manually (important)
      setProfile({ name: 'Driver', vehicle: 'car', rideApp: '' });
      setProfileImage(null);
      await updateReportPreferences({
        showProfilePhoto: true,
        showDriverType: true,
        showPlatform: true,
      });

      // 3. Reset Month context
      const now = new Date();
      setMonth(now.getMonth());
      setYear(now.getFullYear());

      // 4. Small delay for UX smoothness
      setTimeout(() => {
        // 5. Reset navigation stack
        navigation.reset({
          index: 0,
          routes: [{ name: 'Welcome' }],
        });
      }, 300);

    } catch (e) {
      console.error('Reset failed:', e);
    } finally {
      setLoading(false);
    }
  };

  const initials = profile?.name ? profile.name.charAt(0).toUpperCase() : 'D';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={s.header}>
        <Text style={s.headerTitle}>Settings</Text>
      </View>

      <ScrollView style={s.content} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        
        {/* Profile Info Section */}
        <View style={s.sectionCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
            <TouchableOpacity onPress={handlePickImage} style={s.avatarWrap} activeOpacity={0.85}>
              {profileImage ? (
                <Image source={{ uri: profileImage }} style={s.avatarImg} />
              ) : (
                <View style={s.avatarPlaceholder}>
                  <Text style={s.avatarText}>{initials}</Text>
                </View>
              )}
              <View style={s.avatarEditIcon}>
                <Ionicons name="camera" size={14} color="#000" />
              </View>
            </TouchableOpacity>
            
            <View style={{ marginLeft: 16 }}>
              <Text style={s.nameText}>{profile?.name || 'Driver'}</Text>
              <Text style={s.subText}>{profile?.vehicle === 'bike' ? 'Bike Rider' : 'Car Driver'}</Text>
            </View>
          </View>
          
          <TouchableOpacity style={s.actionRow} onPress={() => { setTempName(profile?.name || ''); setShowNameModal(true); }}>
            <View style={s.actionIconWrap}>
              <Feather name="edit-2" size={18} color={C.primary} />
            </View>
            <Text style={s.actionText}>Change Name</Text>
            <Feather name="chevron-right" size={18} color={C.textDim} style={{ marginLeft: 'auto' }} />
          </TouchableOpacity>
        </View>

        {/* Preferences */}
        <Text style={s.sectionLabel}>PREFERENCES</Text>
        <View style={s.sectionCard}>
          <TouchableOpacity 
            style={s.actionRowNoBorder} 
            activeOpacity={0.7}
            onPress={() => navigation.navigate('ReportPreferences')}
          >
            <View style={[s.actionIconWrap, { backgroundColor: 'rgba(192, 193, 255, 0.1)' }]}>
              <Feather name="file-text" size={18} color={C.primary} />
            </View>
            <Text style={s.actionText}>Report Preferences</Text>
            <Feather name="chevron-right" size={18} color={C.textDim} style={{ marginLeft: 'auto' }} />
          </TouchableOpacity>

          <TouchableOpacity 
            style={s.actionRow} 
            activeOpacity={0.7} 
            onPress={toggleNotifications}
          >
            <View style={[s.actionIconWrap, { backgroundColor: 'rgba(74, 222, 128, 0.1)' }]}>
              <Feather name="bell" size={18} color="#4ade80" />
            </View>
            <Text style={s.actionText}>Notifications</Text>
            <View pointerEvents="none" style={{ marginLeft: 'auto' }}>
              <Switch
                value={notificationsEnabled}
                onValueChange={toggleNotifications}
                trackColor={{ false: '#282a30', true: '#4ade80' }}
                thumbColor="#fff"
              />
            </View>
          </TouchableOpacity>
        </View>

        {/* Developer */}
        {__DEV__ && (
          <>
            <Text style={s.sectionLabel}>DEVELOPER</Text>
            <View style={s.sectionCard}>
              <TouchableOpacity 
                style={s.actionRowNoBorder} 
                activeOpacity={0.7} 
                onPress={() => toggleDevFocus(!devFocusEnabled)}
              >
                <View style={[s.actionIconWrap, { backgroundColor: 'rgba(164, 201, 255, 0.1)' }]}>
                  <Feather name="code" size={18} color={C.secondary} />
                </View>
                <Text style={s.actionText}>Developer Mode</Text>
                <View pointerEvents="none" style={{ marginLeft: 'auto' }}>
                  <Switch
                    value={devFocusEnabled}
                    onValueChange={toggleDevFocus}
                    trackColor={{ false: '#282a30', true: C.secondary }}
                    thumbColor="#fff"
                  />
                </View>
              </TouchableOpacity>
              
              <TouchableOpacity style={s.actionRow} onPress={() => setShowResetModal(true)}>
                <View style={[s.actionIconWrap, { backgroundColor: 'rgba(255, 180, 171, 0.1)' }]}>
                  <Feather name="trash-2" size={18} color={C.error} />
                </View>
                <Text style={[s.actionText, { color: C.error }]}>Reset All Data</Text>
              </TouchableOpacity>
            </View>

            {/* Developer Test Notifications — only visible when Developer Mode is ON */}
            {devFocusEnabled && (
              <>
                <Text style={s.sectionLabel}>DEVELOPER TOOLS</Text>
                <View style={s.sectionCard}>
                  {/* Send Test Notification */}
                  <TouchableOpacity
                    style={s.devBtn}
                    activeOpacity={0.8}
                    onPress={async () => {
                      const now = new Date();
                      await addSystemNotification({
                        id: `test-notification-${now.getTime()}`,
                        subtype: 'test',
                        title: 'RideExpense Test Notification',
                        message: 'Push notifications are working correctly on this device.',
                        createdAt: now.toISOString(),
                        actionTarget: null,
                        metadata: { type: 'test', timestamp: now.toISOString() },
                      });
                      Alert.alert('✅ Test Notification Sent', 'Check Notification Center to verify.');
                    }}
                  >
                    <Feather name="send" size={16} color={C.secondary} />
                    <Text style={s.devBtnText}>Send Test Notification</Text>
                  </TouchableOpacity>

                  {/* Test Income Reminder */}
                  <TouchableOpacity
                    style={s.devBtn}
                    activeOpacity={0.8}
                    onPress={async () => {
                      const now = new Date();
                      await addSystemNotification({
                        id: `test-income-reminder-${now.getTime()}`,
                        subtype: 'income-reminder',
                        title: 'You earned today?',
                        message: 'Log it before you forget.',
                        createdAt: now.toISOString(),
                        actionTarget: 'Add',
                        actionParams: { presetType: 'income', source: 'dev-test' },
                        ctaLabel: 'Add Income',
                        metadata: { type: 'test', timestamp: now.toISOString() },
                      });
                      Alert.alert('✅ Income Reminder Sent', 'Check Notification Center to verify.');
                    }}
                  >
                    <Feather name="dollar-sign" size={16} color={C.tertiary} />
                    <Text style={s.devBtnText}>Test Income Reminder</Text>
                  </TouchableOpacity>

                  {/* Test Expense Reminder */}
                  <TouchableOpacity
                    style={s.devBtn}
                    activeOpacity={0.8}
                    onPress={async () => {
                      const now = new Date();
                      await addSystemNotification({
                        id: `test-expense-reminder-${now.getTime()}`,
                        subtype: 'expense-reminder',
                        title: 'Fuel expense today?',
                        message: 'Keep your records accurate.',
                        createdAt: now.toISOString(),
                        actionTarget: 'Add',
                        actionParams: { presetType: 'expense', source: 'dev-test' },
                        ctaLabel: 'Add Expense',
                        metadata: { type: 'test', timestamp: now.toISOString() },
                      });
                      Alert.alert('✅ Expense Reminder Sent', 'Check Notification Center to verify.');
                    }}
                  >
                    <Feather name="credit-card" size={16} color="#f87171" />
                    <Text style={s.devBtnText}>Test Expense Reminder</Text>
                  </TouchableOpacity>

                  {/* Test Insight Notification */}
                  <TouchableOpacity
                    style={s.devBtn}
                    activeOpacity={0.8}
                    onPress={async () => {
                      const now = new Date();
                      const curMonth = now.getMonth();
                      const curYear = now.getFullYear();
                      const mk = `${curYear}-${String(curMonth + 1).padStart(2, '0')}`;
                      const prevMonth = curMonth === 0 ? 11 : curMonth - 1;
                      const prevYear = curMonth === 0 ? curYear - 1 : curYear;
                      const pmk = `${prevYear}-${String(prevMonth + 1).padStart(2, '0')}`;
                      await addSystemNotification({
                        id: `test-insight-${now.getTime()}`,
                        subtype: 'savings-improved',
                        title: 'Savings improved this month',
                        message: 'You saved Rs 4,500 more than last month.',
                        createdAt: now.toISOString(),
                        actionTarget: 'InsightDetail',
                        actionParams: {
                          analyticsContext: {
                            filter: '3M',
                            targetMonthKey: mk,
                            comparisonMonthKey: pmk,
                            targetInsight: 'savings-improved',
                            targetChart: 'cash-flow',
                            scrollTo: 'cash-flow',
                            tooltip: '+ Rs 4,500 saved',
                          },
                        },
                        ctaLabel: 'View Breakdown',
                        metadata: { type: 'test', timestamp: now.toISOString(), monthKey: mk },
                      });
                      Alert.alert('✅ Insight Notification Sent', 'Check Notification Center to verify.');
                    }}
                  >
                    <Feather name="bar-chart-2" size={16} color={C.primary} />
                    <Text style={s.devBtnText}>Test Insight Notification</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </>
        )}

      </ScrollView>

      {/* Name Edit Modal */}
      <Modal visible={showNameModal} transparent animationType="fade">
        <Pressable style={s.modalOverlay} onPress={() => setShowNameModal(false)}>
          <Pressable style={s.modalCard} onPress={e => e.stopPropagation()}>
            <Text style={s.modalTitle}>Edit Your Name</Text>
            <Text style={s.modalSub}>Updates across the whole app</Text>
            <TextInput
              style={s.modalInput}
              value={tempName}
              onChangeText={setTempName}
              placeholder="Enter your name"
              placeholderTextColor={C.textDim}
              autoFocus
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                onPress={() => setShowNameModal(false)}
              >
                <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: C.primary, flex: 1 }]}
                onPress={handleSaveName}
              >
                <Text style={{ color: '#0d0096', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Reset Confirmation Modal */}
      <Modal visible={showResetModal} transparent animationType="fade">
        <Pressable style={s.modalOverlay} onPress={() => !loading && setShowResetModal(false)}>
          <Pressable style={s.modalCard} onPress={e => e.stopPropagation()}>
            <Text style={[s.modalTitle, { color: C.error }]}>Erase all data?</Text>
            <Text style={s.modalSub}>This will permanently delete all entries, profile, and settings.</Text>
            
            <TextInput
              style={s.modalInput}
              value={confirmText}
              onChangeText={setConfirmText}
              placeholder='Type "DELETE" to confirm'
              placeholderTextColor={C.textDim}
              autoCapitalize="none"
              editable={!loading}
            />
            
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                onPress={() => {
                  setConfirmText('');
                  setShowResetModal(false);
                }}
                disabled={loading}
              >
                <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: C.error, flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 8 }]}
                onPress={handleReset}
                disabled={confirmText !== 'DELETE' || loading}
              >
                {loading ? <ActivityIndicator size="small" color="#fff" /> : null}
                <Text style={{ color: '#5c0006', fontWeight: '700' }}>Delete</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: C.textPrimary,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: C.textDim,
    letterSpacing: 1,
    marginTop: 24,
    marginBottom: 8,
    marginLeft: 4,
  },
  sectionCard: {
    backgroundColor: C.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarImg: {
    width: 64,
    height: 64,
    borderRadius: 32,
  },
  avatarPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: C.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#3a3c46',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '700',
    color: C.primary,
  },
  avatarEditIcon: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: C.primary,
    borderRadius: 12,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: C.surface,
  },
  nameText: {
    fontSize: 20,
    fontWeight: '700',
    color: C.textPrimary,
  },
  subText: {
    fontSize: 14,
    color: C.textMuted,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: C.surfaceHigh,
    marginTop: 8,
  },
  actionRowNoBorder: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  actionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(192, 193, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  actionText: {
    fontSize: 16,
    fontWeight: '500',
    color: C.textPrimary,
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
  },
  modalInput: {
    fontSize: 16,
    color: C.primary,
    backgroundColor: C.bg,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 16,
  },
  modalBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  devBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: C.bg,
    borderRadius: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
  },
  devBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: C.textPrimary,
  },
});
