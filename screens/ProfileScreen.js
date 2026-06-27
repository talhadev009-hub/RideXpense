import React, { useState, useContext } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, Modal, Pressable, TextInput, Image, Alert, ActivityIndicator, ScrollView, Platform, DeviceEventEmitter } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather, Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import Constants, { ExecutionEnvironment } from 'expo-constants';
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
  const insets = useSafeAreaInsets();
  const { profile, updateName, pickImage, profileImage, setProfile, setProfileImage, updateReportPreferences } = useProfile();
  const { notificationsEnabled, toggleNotifications, resetNotificationState, addSystemNotification, refreshNotifications, clearAllNotifications, lastReceivedAt } = useNotifications();
  const { setMonth, setYear } = useContext(MonthContext);
  const [showNameModal, setShowNameModal] = useState(false);
  const [tempName, setTempName] = useState(profile?.name || 'Driver');

  const [showResetModal, setShowResetModal] = useState(false);
  const [resetStep, setResetStep] = useState(1);
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);
  const [devFocusEnabled, setDevFocusEnabled] = useState(true);
  const [permissionStatus, setPermissionStatus] = useState('unknown');
  const [pushToken, setPushToken] = useState('');

  React.useEffect(() => {
    AsyncStorage.getItem('rt_dev_focus').then(v => {
      if (v !== null) setDevFocusEnabled(v === 'true');
    });

    async function loadDevData() {
      const { status } = await Notifications.getPermissionsAsync();
      setPermissionStatus(status);
      if (__DEV__) {
        try {
          const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
          if (isExpoGo) {
            setPushToken('Unavailable in Expo Go (SDK 53+)');
          } else {
            const token = await Notifications.getExpoPushTokenAsync();
            setPushToken(token.data);
          }
        } catch (e) {
          setPushToken('Error fetching token');
        }
      }
    }
    loadDevData();
  }, []);

  const toggleDevFocus = async (val) => {
    setDevFocusEnabled(val);
    await AsyncStorage.setItem('rt_dev_focus', String(val));
  };

  const triggerPushNotification = async (title, body, data, sound = null) => {
    const { status } = await Notifications.getPermissionsAsync();
    let finalStatus = status;
    
    if (status !== 'granted') {
      const { status: newStatus } = await Notifications.requestPermissionsAsync();
      finalStatus = newStatus;
    }
    
    if (finalStatus !== 'granted') {
      Alert.alert('Permission Denied', 'Notifications are disabled for RideXpense.\nEnable them in device settings to receive reminders.');
      return false;
    }

    const soundFile = sound || 'default';
    
    let channelId = 'default';
    if (soundFile === 'income_chime.wav') channelId = 'income';
    else if (soundFile === 'expense_tap.wav') channelId = 'expense';
    else if (soundFile === 'insight_bell.wav') channelId = 'insights';
    else if (soundFile === 'report_success.wav' || soundFile === 'export_success.wav') channelId = 'reports';

    const buildType = Constants.executionEnvironment === ExecutionEnvironment.StoreClient
      ? 'Expo Go'
      : __DEV__
      ? 'Development Build'
      : 'Production/Preview APK';

    const knownSounds = ['income_chime.wav', 'expense_tap.wav', 'insight_bell.wav', 'report_success.wav', 'export_success.wav'];
    const assetFound = knownSounds.includes(soundFile) || soundFile === 'default';


    if (buildType === 'Expo Go' && soundFile !== 'default') {
      Alert.alert(
        'Debug Warning',
        'Expo Go does not support bundled custom notification sounds. Test using an APK build.'
      );
    }

    if (Platform.OS === 'android') {
      let channelSound = soundFile;
      if (channelId === 'reports' && soundFile === 'export_success.wav') {
        channelSound = 'export_success.wav';
      } else if (channelId === 'reports') {
        channelSound = 'report_success.wav';
      }
      
      const androidSound = channelSound === 'default' 
        ? 'default' 
        : channelSound.replace('.wav', '');

      await Notifications.setNotificationChannelAsync(channelId, {
        name: channelId.charAt(0).toUpperCase() + channelId.slice(1) + ' Notifications',
        importance: Notifications.AndroidImportance.HIGH,
        sound: androidSound,
      });
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data,
        sound: soundFile,
        ...((Platform.OS === 'android') ? { channelId } : {}),
      },
      trigger: null, // trigger immediately
    });
    return true;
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
        // 5. Emit event to App.js to set status to onboarding
        DeviceEventEmitter.emit('RESET_APP');
      }, 300);

    } catch (e) {
      console.error('Reset failed:', e);
    } finally {
      setLoading(false);
    }
  };

  const initials = profile?.name ? profile.name.charAt(0).toUpperCase() : 'D';

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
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
        </View>

        {/* Developer Test Notifications */}
        {devFocusEnabled && (
          <>
            <Text style={s.sectionLabel}>DEVELOPER TOOLS</Text>
            <View style={s.sectionCard}>
              <View style={{ marginBottom: 16, padding: 12, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 12 }}>
                <Text style={{ color: C.textDim, fontSize: 12, marginBottom: 4 }}>Permissions: <Text style={{ color: permissionStatus === 'granted' ? C.tertiary : C.error }}>{permissionStatus}</Text></Text>
                {__DEV__ && <Text style={{ color: C.textDim, fontSize: 12, marginBottom: 4 }}>Push Token: {pushToken || 'Loading...'}</Text>}
                <Text style={{ color: C.textDim, fontSize: 12 }}>Last Notification: {lastReceivedAt ? new Date(lastReceivedAt).toLocaleString() : 'None'}</Text>
              </View>

              {/* Send Test Push Notification */}
              <TouchableOpacity
                style={s.devBtn}
                activeOpacity={0.8}
                onPress={async () => {
                  if (!notificationsEnabled) {
                    Alert.alert('Notifications Disabled', 'Please enable notifications in preferences first.');
                    return;
                  }
                  const now = new Date();
                  const title = 'RideXpense Test Notification';
                  const message = 'Push notifications are working correctly on this device.';
                  
                  const pushed = await triggerPushNotification(title, message, {
                    actionTarget: null,
                    timestamp: now.toISOString()
                  });
                  
                  if (!pushed) return;

                  await addSystemNotification({
                    id: `test-notification-${now.getTime()}`,
                    subtype: 'test',
                    title,
                    message,
                    createdAt: now.toISOString(),
                    actionTarget: null,
                    metadata: { type: 'test', timestamp: now.toISOString() },
                  });
                }}
              >
                <Feather name="send" size={16} color={C.secondary} />
                <Text style={s.devBtnText}>Send Test Push Notification</Text>
              </TouchableOpacity>

              {/* Send Test Internal Notification */}
              <TouchableOpacity
                style={s.devBtn}
                activeOpacity={0.8}
                onPress={async () => {
                  if (!notificationsEnabled) {
                    Alert.alert('Notifications Disabled', 'Please enable notifications in preferences first.');
                    return;
                  }
                  const now = new Date();
                  await addSystemNotification({
                    id: `internal-test-${now.getTime()}`,
                    type: 'system',
                    subtype: 'test',
                    title: 'Internal Test Notification',
                    message: 'This notification was generated internally and did not use push.',
                    createdAt: now.toISOString(),
                    read: false,
                    status: 'active',
                    actionTarget: 'Profile',
                    ctaLabel: 'View Settings',
                    metadata: { type: 'test', timestamp: now.toISOString() },
                  });
                  Alert.alert('Triggered', 'Internal notification sent.');
                }}
              >
                <Feather name="inbox" size={16} color={C.primary} />
                <Text style={s.devBtnText}>Send Test Internal Notification</Text>
              </TouchableOpacity>

              {/* Test Income Sound */}
              <TouchableOpacity
                style={s.devBtn}
                activeOpacity={0.8}
                onPress={async () => {
                  if (!notificationsEnabled) {
                    Alert.alert('Notifications Disabled', 'Please enable notifications in preferences first.');
                    return;
                  }
                  const pushed = await triggerPushNotification(
                    'Log Income',
                    'Good days deserve good records. Add today\'s earnings before they slip away.',
                    { actionTarget: 'Add', actionParams: { presetType: 'income', source: 'push-reminder' } },
                    'income_chime.wav'
                  );
                  if (pushed) Alert.alert('Triggered', 'Test Income Sound triggered.');
                }}
              >
                <Feather name="plus-circle" size={16} color={C.income} />
                <Text style={s.devBtnText}>Test Income Sound</Text>
              </TouchableOpacity>

              {/* Test Expense Sound */}
              <TouchableOpacity
                style={s.devBtn}
                activeOpacity={0.8}
                onPress={async () => {
                  if (!notificationsEnabled) {
                    Alert.alert('Notifications Disabled', 'Please enable notifications in preferences first.');
                    return;
                  }
                  const pushed = await triggerPushNotification(
                    'Log Expense',
                    'Fuel expense today? Keep your records accurate.',
                    { actionTarget: 'Add', actionParams: { presetType: 'expense', source: 'push-reminder' } },
                    'expense_tap.wav'
                  );
                  if (pushed) Alert.alert('Triggered', 'Test Expense Sound triggered.');
                }}
              >
                <Feather name="minus-circle" size={16} color={C.expense} />
                <Text style={s.devBtnText}>Test Expense Sound</Text>
              </TouchableOpacity>

              {/* Test Insight Sound */}
              <TouchableOpacity
                style={s.devBtn}
                activeOpacity={0.8}
                onPress={async () => {
                  if (!notificationsEnabled) {
                    Alert.alert('Notifications Disabled', 'Please enable notifications in preferences first.');
                    return;
                  }
                  const pushed = await triggerPushNotification(
                    'Monthly Report',
                    'Your monthly performance report is almost ready.',
                    { actionTarget: 'Reports', actionParams: { source: 'monthly-reminder' } },
                    'insight_bell.wav'
                  );
                  if (pushed) Alert.alert('Triggered', 'Test Insight Sound triggered.');
                }}
              >
                <Feather name="pie-chart" size={16} color={C.primaryDeep} />
                <Text style={s.devBtnText}>Test Insight Sound</Text>
              </TouchableOpacity>

              {/* Test Report Sound */}
              <TouchableOpacity
                style={s.devBtn}
                activeOpacity={0.8}
                onPress={async () => {
                  if (!notificationsEnabled) {
                    Alert.alert('Notifications Disabled', 'Please enable notifications in preferences first.');
                    return;
                  }
                  const now = new Date();
                  const pushed = await triggerPushNotification(
                    'Report Generated Successfully',
                    'Your simulated report was successfully generated and shared.',
                    { actionTarget: 'ExportCenter' },
                    'report_success.wav'
                  );
                  
                  await addSystemNotification({
                    id: `test-export-success-${now.getTime()}`,
                    type: 'system',
                    subtype: 'export-success',
                    title: 'Report Generated Successfully',
                    message: 'Your simulated report was successfully generated and shared.',
                    createdAt: now.toISOString(),
                    read: false,
                    status: 'history',
                    actionTarget: 'ExportCenter',
                    ctaLabel: 'Open Export Center',
                    metadata: { type: 'test', typeOverride: 'export' },
                  });
                  
                  if (pushed) Alert.alert('Triggered', 'Test Report Sound triggered.');
                }}
              >
                <Feather name="check-circle" size={16} color={C.income} />
                <Text style={s.devBtnText}>Test Report Sound</Text>
              </TouchableOpacity>

              {/* Clear Notification History */}
              <TouchableOpacity
                style={s.devBtn}
                activeOpacity={0.8}
                onPress={async () => {
                  await clearAllNotifications();
                  Alert.alert('Cleared', 'Notification history has been cleared.');
                }}
              >
                <Feather name="trash-2" size={16} color={C.error} />
                <Text style={s.devBtnText}>Clear Notification History</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {/* Danger Zone */}
        <Text style={s.sectionLabel}>DANGER ZONE</Text>
        <View style={[s.sectionCard, { borderColor: `${C.error}40` }]}>
          <TouchableOpacity 
            style={s.actionRowNoBorder} 
            activeOpacity={0.7} 
            onPress={() => {
              setResetStep(1);
              setConfirmText('');
              setShowResetModal(true);
            }}
          >
            <View style={[s.actionIconWrap, { backgroundColor: `${C.error}15` }]}>
              <Feather name="alert-triangle" size={18} color={C.error} />
            </View>
            <Text style={[s.actionText, { color: C.error }]}>Reset All Data</Text>
            <Feather name="chevron-right" size={18} color={C.textDim} style={{ marginLeft: 'auto' }} />
          </TouchableOpacity>
        </View>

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
            {resetStep === 1 && (
              <>
                <Text style={[s.modalTitle, { color: C.error }]}>Reset All Data</Text>
                <Text style={s.modalSub}>This will permanently delete:</Text>
                <View style={{ marginBottom: 16 }}>
                  <Text style={{ color: C.textDim, marginBottom: 4 }}>• Income & Expense history</Text>
                  <Text style={{ color: C.textDim, marginBottom: 4 }}>• Analytics & Insights</Text>
                  <Text style={{ color: C.textDim, marginBottom: 4 }}>• Notification & Export history</Text>
                  <Text style={{ color: C.textDim, marginBottom: 4 }}>• Profile & App preferences</Text>
                </View>
                <Text style={[s.modalSub, { color: C.textPrimary, fontWeight: '600' }]}>This action cannot be undone.</Text>
                
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                  <TouchableOpacity
                    style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                    onPress={() => setShowResetModal(false)}
                    disabled={loading}
                  >
                    <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.modalBtn, { backgroundColor: C.error, flex: 1 }]}
                    onPress={() => setResetStep(2)}
                  >
                    <Text style={{ color: '#5c0006', fontWeight: '700' }}>Continue</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {resetStep === 2 && (
              <>
                <Text style={[s.modalTitle, { color: C.error }]}>Confirm Reset</Text>
                <Text style={s.modalSub}>Type RESET to continue</Text>
                
                <TextInput
                  style={s.modalInput}
                  value={confirmText}
                  onChangeText={setConfirmText}
                  placeholder='RESET'
                  placeholderTextColor={C.textDim}
                  autoCapitalize="none"
                  editable={!loading}
                />
                
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                  <TouchableOpacity
                    style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                    onPress={() => setShowResetModal(false)}
                    disabled={loading}
                  >
                    <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.modalBtn, { backgroundColor: C.error, flex: 1 }]}
                    onPress={() => setResetStep(3)}
                    disabled={confirmText !== 'RESET'}
                  >
                    <Text style={{ color: confirmText === 'RESET' ? '#5c0006' : C.textMuted, fontWeight: '700' }}>Continue</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {resetStep === 3 && (
              <>
                <Text style={[s.modalTitle, { color: C.error }]}>Are you absolutely sure?</Text>
                <Text style={s.modalSub}>RideXpense will return to its first-install state.</Text>
                
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                  <TouchableOpacity
                    style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                    onPress={() => setShowResetModal(false)}
                    disabled={loading}
                  >
                    <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.modalBtn, { backgroundColor: C.error, flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 8 }]}
                    onPress={handleReset}
                    disabled={loading}
                  >
                    {loading ? <ActivityIndicator size="small" color="#fff" /> : null}
                    <Text style={{ color: '#5c0006', fontWeight: '700' }}>Reset Everything</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

    </View>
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
