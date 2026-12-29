import React, { useState, useContext, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Pressable, TextInput, Alert, ActivityIndicator, ScrollView, DeviceEventEmitter, BackHandler, InteractionManager, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useProfile } from '../context/ProfileContext';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { MonthContext } from '../context/MonthContext';
import ProfileAvatar, { GENDER_OPTIONS, getGenderLabel } from '../components/Avatar';
import AvatarPickerModal from '../components/AvatarPickerModal';
import CloudAuthModal from '../components/CloudAuthModal';
import ResetDataModal from '../components/ResetDataModal';
import { seedDummyData, clearDummyData } from '../services/devSeedData';
import { grantDevModeExports, clearDevModeExports, DEVMODE_EXPORT_LIMIT } from '../services/exportQuota';
import { invalidateEntriesCache } from '../services/entriesStore';
import { invalidateCloudSession } from '../services/cloudSync';
import * as FileSystem from 'expo-file-system';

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

export default function ProfileScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const { profile, updateName, updateGender, updateVehicle, updatePlatforms, pickImage, selectAvatar, clearProfileImage, profileImage, setHasChangedVehicle, resetProfileState } = useProfile();
  const {
    user,
    syncStatus,
    lastSyncedAt,
    syncError,
    isOnline,
    backupMode,
    backupFrequency,
    updateBackupMode,
    updateBackupFrequency,
    checkOnlineNow,
    showCloudDialog,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signOut,
    syncNow,
  } = useAuth();
  const { resetNotificationState, refreshNotifications } = useNotifications();
  const { setMonth, setYear } = useContext(MonthContext);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showBackupOptions, setShowBackupOptions] = useState(false);
  const freqFadeAnim = useRef(new Animated.Value(backupMode === 'auto' ? 1 : 0)).current;
  const [showNameModal, setShowNameModal] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showGenderModal, setShowGenderModal] = useState(false);
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [showPlatformsModal, setShowPlatformsModal] = useState(false);
  const [tempPlatforms, setTempPlatforms] = useState([]);
  const [tempCustomPlatform, setTempCustomPlatform] = useState('');
  const [tempName, setTempName] = useState(profile?.name || 'Driver');

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [cloudDeclined, setCloudDeclined] = useState(false);

  useEffect(() => {
    let mounted = true;
    const loadDeclined = async () => {
      try {
        const val = await AsyncStorage.getItem('rt_cloud_backup_declined');
        if (mounted) setCloudDeclined(val === 'true');
      } catch {}
    };
    loadDeclined();
    const sub = DeviceEventEmitter.addListener('CLOUD_PROMPT_STATE_CHANGED', (payload) => {
      if (mounted && typeof payload?.declined === 'boolean') {
        setCloudDeclined(payload.declined);
      }
    });
    const focusUnsub = navigation.addListener('focus', loadDeclined);
    return () => {
      mounted = false;
      sub.remove();
      focusUnsub();
    };
  }, [navigation]);

  useEffect(() => {
    if (user && cloudDeclined) {
      setCloudDeclined(false);
      AsyncStorage.removeItem('rt_cloud_backup_declined').catch(() => {});
    }
    if (!user && showBackupOptions) {
      setShowBackupOptions(false);
    }
  }, [user, cloudDeclined, showBackupOptions]);

  useEffect(() => {
    if (backupMode === 'auto') {
      freqFadeAnim.setValue(0);
      Animated.timing(freqFadeAnim, {
        toValue: 1,
        duration: 240,
        useNativeDriver: true,
      }).start();
    } else {
      freqFadeAnim.setValue(0);
    }
  }, [backupMode, showBackupOptions, freqFadeAnim]);

  useEffect(() => {
    if (!showEditProfile && !showBackupOptions) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showBackupOptions) {
        setShowBackupOptions(false);
        return true;
      }
      setShowEditProfile(false);
      return true;
    });
    return () => sub.remove();
  }, [showEditProfile, showBackupOptions]);

  useEffect(() => {
    const blurUnsub = navigation.addListener('blur', () => {
      setShowEditProfile(false);
      setShowBackupOptions(false);
    });
    return blurUnsub;
  }, [navigation]);

  const openCloudAuthTimerRef = useRef(null);
  const openCloudAuthTaskRef = useRef(null);

  useEffect(() => {
    return () => {
      openCloudAuthTaskRef.current?.cancel?.();
      if (openCloudAuthTimerRef.current) {
        clearTimeout(openCloudAuthTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!route?.params?.openCloudAuth) return;
    navigation.setParams({ openCloudAuth: undefined });
    if (user) return;

    // Cancel any previous pending open before scheduling a fresh one
    openCloudAuthTaskRef.current?.cancel?.();
    if (openCloudAuthTimerRef.current) {
      clearTimeout(openCloudAuthTimerRef.current);
      openCloudAuthTimerRef.current = null;
    }

    // Wait for stack/tab screen transition animation to finish before opening the modal.
    // Stored in refs so clearing openCloudAuth param does NOT cancel the timer.
    openCloudAuthTaskRef.current = InteractionManager.runAfterInteractions(() => {
      openCloudAuthTimerRef.current = setTimeout(() => {
        openCloudAuthTimerRef.current = null;
        setShowAuthModal(true);
      }, 180);
    });
  }, [route?.params?.openCloudAuth, user, navigation]);

  const isValidName = tempName.trim().length > 0 && /[A-Za-z]/.test(tempName);

  const handleSaveName = async () => {
    if (!isValidName) return;
    await updateName(tempName.replace(/\s{2,}/g, ' ').trim());
    setShowNameModal(false);
  };

  const handlePickImage = async () => {
    await pickImage();
  };

  const STANDARD_PLATFORMS = ['InDriver', 'Yango', 'Uber'];

  const openPlatformsModal = () => {
    const existing = Array.isArray(profile?.platforms) ? profile.platforms : [];
    const custom = existing.find((p) => !STANDARD_PLATFORMS.includes(p)) || '';
    const selected = existing.filter((p) => STANDARD_PLATFORMS.includes(p));
    if (custom) selected.push('Other');
    setTempPlatforms(selected);
    setTempCustomPlatform(custom);
    setShowPlatformsModal(true);
  };

  const toggleTempPlatform = (key) => {
    setTempPlatforms((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleSavePlatforms = async () => {
    const finalList = tempPlatforms.filter((p) => p !== 'Other');
    if (tempPlatforms.includes('Other') && tempCustomPlatform.trim()) {
      finalList.push(tempCustomPlatform.trim());
    }
    await updatePlatforms(finalList);
    setShowPlatformsModal(false);
  };

  const openAuthModal = useCallback(() => {
    setShowAuthModal(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setShowAuthModal(false);
  }, []);

  const closeResetModal = useCallback(() => {
    setShowResetModal(false);
  }, []);

  const formatFullBackupDate = (iso) => {
    if (!iso) return 'Not backed up yet';
    try {
      const d = new Date(iso);
      return `${d.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })} • ${d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}`;
    } catch {
      return 'Backed up';
    }
  };

  const getFrequencyLabel = (freq) => {
    if (freq === 'weekly') return 'Weekly';
    if (freq === 'monthly') return 'Monthly';
    return 'Daily';
  };

  const handleManualSync = async () => {
    if (!isOnline) {
      showCloudDialog({
        tone: 'info',
        icon: 'wifi-off',
        title: 'No Internet Connection',
        message: 'Backup is unavailable while offline. Your data will be synced once the internet comes back.',
        confirmLabel: 'OK',
      });
      return;
    }
    const res = await syncNow();
    if (res?.synced) {
      const parts = [];
      if (res.uploadedCount > 0) parts.push(`${res.uploadedCount} new/updated backed up`);
      if (res.downloadedCount > 0) parts.push(`${res.downloadedCount} restored`);
      if (res.deletedCount > 0) parts.push(`${res.deletedCount} removed`);

      const message = parts.length > 0
        ? `Backup finished: ${parts.join(', ')}.`
        : backupMode === 'auto'
          ? 'Automatic Backup had already synced your latest rides. Everything in the cloud is verified up to date.'
          : 'All your rides are already safely backed up in the cloud.';

      showCloudDialog({
        tone: 'success',
        icon: 'check-circle',
        title: 'Cloud Backup Complete',
        message,
        details: [
          { label: 'Last Backup', value: formatFullBackupDate(res.syncedAt), valueColor: C.tertiary },
          ...(res.totalEntriesCount !== undefined
            ? [{ label: 'Total Saved Rides', value: `${res.totalEntriesCount} rides` }]
            : []),
          {
            label: 'Backup Mode',
            value: backupMode === 'manual' ? 'Manual' : `Automatic (${getFrequencyLabel(backupFrequency)})`,
          },
        ],
        confirmLabel: 'Done',
      });
    } else if (!res || res.handled) {
      return;
    } else if (res.offline) {
      showCloudDialog({
        tone: 'info',
        icon: 'wifi-off',
        title: 'No Internet Connection',
        message: 'Your data will be synced after the internet comes back.',
        confirmLabel: 'OK',
      });
    } else {
      showCloudDialog({
        tone: 'error',
        icon: 'alert-circle',
        title: 'Backup Failed',
        message: res?.error || syncError || 'Could not reach the cloud right now. Your rides remain safely stored on this phone.',
        confirmLabel: 'OK',
      });
    }
  };

  const handleSyncBeforeReset = useCallback(async () => {
    return syncNow();
  }, [syncNow]);

  const handleSignOut = () => {
    showCloudDialog({
      tone: 'danger',
      icon: 'log-out',
      title: 'Sign Out of Cloud Backup?',
      message: 'Your local rides stay safely on this phone, but new entries will not back up to your account until you sign in again.',
      details: [
        { label: 'Account', value: user?.email || 'Signed In' },
        { label: 'Last Backup', value: formatFullBackupDate(lastSyncedAt) },
      ],
      cancelLabel: 'Cancel',
      confirmLabel: 'Sign Out',
      confirmDestructive: true,
      onConfirm: async () => {
        await signOut();
      },
    });
  };

  const formatSyncTime = (iso) => {
    if (!iso) return 'Last backup: Not backed up yet';
    return `Last backup: ${formatFullBackupDate(iso)}`;
  };

  const handleReset = useCallback(async () => {
    try {
      // 0. Invalidate any active cloud session & sign out if signed in (abort reset if Firebase sign-out fails - N05)
      invalidateCloudSession();
      if (user) {
        await signOut();
      }

      // 0b. Remove app-private generated PDF & cached image report directories (never touches external shared copies - A13)
      try {
        const reportDir = new FileSystem.Directory(FileSystem.Paths.document, 'RideXpenseReports');
        if (reportDir.exists) {
          reportDir.delete();
        }
      } catch {}
      try {
        if (FileSystem.Paths?.cache) {
          const cacheDir = new FileSystem.Directory(FileSystem.Paths.cache);
          const children = typeof cacheDir.list === 'function' ? cacheDir.list() : [];
          for (const item of children) {
            if (item && typeof item.name === 'string' && item.name.startsWith('report_')) {
              try {
                item.delete();
              } catch {}
            }
          }
        }
      } catch {}

      // 1. Fence & drain queued entry writes BEFORE clearing AsyncStorage (A5), then reset notifications
      await invalidateEntriesCache();
      await AsyncStorage.clear();
      await resetNotificationState();

      // 2. Reset profile context in memory without re-writing cleared storage or cloud settings
      resetProfileState();
      setCloudDeclined(false);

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
      setShowResetModal(false);
      showCloudDialog({
        tone: 'error',
        icon: 'alert-circle',
        title: 'Reset Cancelled',
        message: e?.message || 'Could not complete reset cleanly (sign-out failed). Your local data was kept safe — please try again.',
        confirmLabel: 'OK',
      });
    }
  }, [user, signOut, resetNotificationState, resetProfileState, setMonth, setYear, showCloudDialog]);

  const handleSeedDummyData = useCallback(async (multiVehicle = false) => {
    try {
      const res = await seedDummyData({
        vehicle: profile?.vehicle || 'car',
        multiVehicle,
        months: 6,
      });
      await grantDevModeExports(DEVMODE_EXPORT_LIMIT);
      if (multiVehicle) {
        setHasChangedVehicle(true);
      }
      const now = new Date();
      setMonth(now.getMonth());
      setYear(now.getFullYear());
      await refreshNotifications(res.entries, { reason: 'data-change' });
      setShowResetModal(false);
      Alert.alert(
        'Dummy Data Loaded',
        `Added ${res.addedCount} test entries across ${res.months} months (including today)${multiVehicle ? ' for both Car & Bike' : ''} and unlocked ${DEVMODE_EXPORT_LIMIT} free local test exports.\n\nStored in local storage only — never uploaded to Cloud Backup.`
      );
    } catch (e) {
      console.error('Seed dummy data failed:', e);
      Alert.alert('Seed Failed', e?.message || 'Could not seed dummy data.');
    }
  }, [profile?.vehicle, setHasChangedVehicle, setMonth, setYear, refreshNotifications]);

  const handleGrantDevExports = useCallback(async () => {
    try {
      await grantDevModeExports(DEVMODE_EXPORT_LIMIT);
      setShowResetModal(false);
      Alert.alert(
        'Test Exports Unlocked',
        `Granted ${DEVMODE_EXPORT_LIMIT} free PDF + JPG exports in Export Center.\n\nLocal only — never synced to Cloud Backup.`
      );
    } catch (e) {
      Alert.alert('Error', e?.message || 'Could not grant test exports.');
    }
  }, []);

  const handleClearDummyData = useCallback(async () => {
    try {
      const res = await clearDummyData();
      await clearDevModeExports();
      await refreshNotifications(res.entries, { reason: 'data-change' });
      setShowResetModal(false);
      Alert.alert(
        'Dummy Data Cleared',
        res.removedCount > 0
          ? `Removed ${res.removedCount} test entries and cleared local dev export credits. Your real entries remain untouched.`
          : 'Cleared local dev export credits. No dummy test entries were found.'
      );
    } catch (e) {
      console.error('Clear dummy data failed:', e);
      Alert.alert('Clear Failed', e?.message || 'Could not clear dummy data.');
    }
  }, [refreshNotifications]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      {showEditProfile ? (
        <>
          <View style={[s.header, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
            <TouchableOpacity
              onPress={() => setShowEditProfile(false)}
              activeOpacity={0.7}
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: C.surface,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 1,
                borderColor: C.surfaceHigh,
              }}
            >
              <Feather name="arrow-left" size={20} color={C.textPrimary} />
            </TouchableOpacity>
            <Text style={s.headerTitle}>Edit Profile</Text>
          </View>

          <ScrollView style={s.content} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
            {/* Photo & Avatar Section */}
            <View style={[s.sectionCard, { alignItems: 'center', paddingVertical: 22 }]}>
              <TouchableOpacity onPress={() => setShowAvatarModal(true)} style={s.avatarWrap} activeOpacity={0.85}>
                <ProfileAvatar
                  source={profileImage}
                  name={profile?.name}
                  size={88}
                  borderWidth={2}
                  borderColor={C.primary}
                />
                <View style={[s.avatarEditIcon, { width: 28, height: 28, borderRadius: 14 }]}>
                  <Ionicons name="camera" size={15} color="#000" />
                </View>
              </TouchableOpacity>

              <Text style={[s.nameText, { marginTop: 14, textAlign: 'center' }]} numberOfLines={2} ellipsizeMode="tail">
                {profile?.name || 'Driver'}
              </Text>
              <Text style={[s.subText, { textAlign: 'center', marginTop: 3 }]}>
                {profile?.vehicle === 'bike' ? 'Bike Rider' : 'Car Driver'}
                {profile?.platforms?.length ? ` • ${profile.platforms.join(', ')}` : ''}
              </Text>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 16, width: '100%' }}>
                <TouchableOpacity
                  style={[s.modalBtn, { flex: 1, backgroundColor: C.surfaceHigh, borderWidth: 1, borderColor: '#3a3c46', flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 11 }]}
                  activeOpacity={0.82}
                  onPress={() => setShowAvatarModal(true)}
                >
                  <Ionicons name="happy-outline" size={17} color={C.textPrimary} />
                  <Text style={{ color: C.textPrimary, fontWeight: '600', fontSize: 13 }}>Avatars</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.modalBtn, { flex: 1, backgroundColor: C.surfaceHigh, borderWidth: 1, borderColor: '#3a3c46', flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 11 }]}
                  activeOpacity={0.82}
                  onPress={handlePickImage}
                >
                  <Feather name="image" size={16} color={C.textPrimary} />
                  <Text style={{ color: C.textPrimary, fontWeight: '600', fontSize: 13 }}>Upload Photo</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Profile Details Section */}
            <Text style={s.sectionLabel}>PROFILE DETAILS</Text>
            <View style={s.sectionCard}>
              <TouchableOpacity
                style={s.actionRowNoBorder}
                activeOpacity={0.7}
                onPress={() => { setTempName(profile?.name || ''); setShowNameModal(true); }}
              >
                <View style={s.actionIconWrap}>
                  <Feather name="edit-2" size={18} color={C.primary} />
                </View>
                <Text style={s.actionText}>Change Name</Text>
                <Text
                  style={{ fontSize: 13, color: C.textDim, marginLeft: 'auto', marginRight: 6, maxWidth: 130 }}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {profile?.name || 'Driver'}
                </Text>
                <Feather name="chevron-right" size={18} color={C.textDim} />
              </TouchableOpacity>

              <TouchableOpacity style={s.actionRow} activeOpacity={0.7} onPress={() => setShowGenderModal(true)}>
                <View style={[s.actionIconWrap, { backgroundColor: 'rgba(164, 201, 255, 0.12)' }]}>
                  <MaterialCommunityIcons name="account-outline" size={19} color={C.secondary} />
                </View>
                <Text style={s.actionText}>Gender</Text>
                <Text style={{ fontSize: 13, color: C.textDim, marginLeft: 'auto', marginRight: 6 }}>
                  {getGenderLabel(profile?.gender) || 'Prefer not to say'}
                </Text>
                <Feather name="chevron-right" size={18} color={C.textDim} />
              </TouchableOpacity>

              <TouchableOpacity style={s.actionRow} activeOpacity={0.7} onPress={() => setShowVehicleModal(true)}>
                <View style={[s.actionIconWrap, { backgroundColor: 'rgba(77, 224, 130, 0.12)' }]}>
                  <MaterialCommunityIcons
                    name={profile?.vehicle === 'bike' ? 'motorbike' : 'car'}
                    size={19}
                    color={C.tertiary}
                  />
                </View>
                <Text style={s.actionText}>Vehicle</Text>
                <Text style={{ fontSize: 13, color: C.textDim, marginLeft: 'auto', marginRight: 6 }}>
                  {profile?.vehicle === 'bike' ? 'Bike Rider' : 'Car Driver'}
                </Text>
                <Feather name="chevron-right" size={18} color={C.textDim} />
              </TouchableOpacity>

              <TouchableOpacity style={s.actionRow} activeOpacity={0.7} onPress={openPlatformsModal}>
                <View style={[s.actionIconWrap, { backgroundColor: 'rgba(192, 193, 255, 0.12)' }]}>
                  <MaterialCommunityIcons name="apps" size={19} color={C.primary} />
                </View>
                <Text style={s.actionText}>Ride Platforms</Text>
                <Text
                  style={{ fontSize: 13, color: C.textDim, marginLeft: 'auto', marginRight: 6, maxWidth: 130 }}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {profile?.platforms?.length ? profile.platforms.join(', ') : 'None'}
                </Text>
                <Feather name="chevron-right" size={18} color={C.textDim} />
              </TouchableOpacity>
            </View>
          </ScrollView>
        </>
      ) : showBackupOptions && user ? (
        <>
          <View style={[s.header, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
            <TouchableOpacity
              onPress={() => setShowBackupOptions(false)}
              activeOpacity={0.7}
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: C.surface,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 1,
                borderColor: C.surfaceHigh,
              }}
            >
              <Feather name="arrow-left" size={20} color={C.textPrimary} />
            </TouchableOpacity>
            <Text style={s.headerTitle}>Backup Options</Text>
          </View>

          <ScrollView style={s.content} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
            {/* Account & Last Backup Summary */}
            <View style={s.sectionCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={[
                    s.actionIconWrap,
                    { backgroundColor: isOnline ? 'rgba(77, 224, 130, 0.12)' : 'rgba(255, 180, 171, 0.12)' },
                  ]}
                >
                  <Feather name={isOnline ? 'cloud' : 'wifi-off'} size={18} color={isOnline ? C.tertiary : C.error} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.actionText} numberOfLines={1} ellipsizeMode="tail">
                    {user.email || 'Signed In'}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12,
                      color: !isOnline || syncStatus === 'error' ? C.error : C.textDim,
                      marginTop: 2,
                    }}
                  >
                    {!isOnline
                      ? 'Offline — your data will be synced after the internet comes back'
                      : syncStatus === 'syncing'
                        ? 'Backing up rides...'
                        : syncStatus === 'error'
                          ? (syncError || 'Backup paused (offline)')
                          : formatSyncTime(lastSyncedAt)}
                  </Text>
                </View>
              </View>
            </View>

            {!isOnline ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  backgroundColor: 'rgba(255, 180, 171, 0.10)',
                  borderWidth: 1,
                  borderColor: 'rgba(255, 180, 171, 0.28)',
                  borderRadius: 14,
                  padding: 12,
                  marginTop: 14,
                }}
              >
                <Feather name="wifi-off" size={16} color={C.error} />
                <Text style={{ flex: 1, fontSize: 12, color: C.error, lineHeight: 17 }}>
                  No internet connection. Your data will be synced after the internet comes back. You can still change backup frequency below.
                </Text>
              </View>
            ) : null}

            {/* Backup Mode Card (Automatic vs Manual — disabled when offline) */}
            <Text style={s.sectionLabel}>BACKUP MODE</Text>
            <View style={[s.sectionCard, !isOnline && { opacity: 0.55 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <Text style={s.backupModeLabel}>SELECT MODE</Text>
                <Text style={{ fontSize: 11, color: isOnline ? C.tertiary : C.textDim, fontWeight: '700' }}>
                  {backupMode === 'manual' ? 'Manual' : 'Automatic'}
                </Text>
              </View>
              <View style={[s.backupModeRow, { backgroundColor: C.bg }]}>
                {[
                  { key: 'auto', label: 'Automatic', icon: 'zap' },
                  { key: 'manual', label: 'Manual', icon: 'upload-cloud' },
                ].map((opt) => {
                  const active = backupMode === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[s.backupModePill, active && s.backupModePillActive]}
                      activeOpacity={0.82}
                      disabled={!isOnline}
                      onPress={() => updateBackupMode(opt.key)}
                    >
                      <Feather name={opt.icon} size={13} color={active ? '#0d0096' : C.textMuted} />
                      <Text style={[s.backupModeTxt, active && s.backupModeTxtActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={s.backupModeHint}>
                {!isOnline
                  ? 'Connect to the internet to switch between Automatic and Manual backup.'
                  : backupMode === 'manual'
                    ? 'New rides stay saved on your phone until you tap Back Up Now.'
                    : 'Automatically backs up your rides on schedule when online (recommended).'}
              </Text>
            </View>

            {/* Backup Frequency Card — ONLY shown with fade effect when mode === 'auto' (stays changeable offline!) */}
            {backupMode === 'auto' ? (
              <Animated.View style={{ opacity: freqFadeAnim }}>
                <Text style={s.sectionLabel}>BACKUP FREQUENCY</Text>
                <View style={s.sectionCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <Text style={s.backupModeLabel}>SCHEDULE</Text>
                    <Text style={{ fontSize: 11, color: C.primary, fontWeight: '700' }}>
                      {getFrequencyLabel(backupFrequency)}
                    </Text>
                  </View>
                  <View style={[s.backupModeRow, { backgroundColor: C.bg }]}>
                    {[
                      { key: 'daily', label: 'Daily' },
                      { key: 'weekly', label: 'Weekly' },
                      { key: 'monthly', label: 'Monthly' },
                    ].map((opt) => {
                      const active = backupFrequency === opt.key;
                      return (
                        <TouchableOpacity
                          key={opt.key}
                          style={[s.backupModePill, active && s.backupModePillActive]}
                          activeOpacity={0.82}
                          onPress={() => updateBackupFrequency(opt.key)}
                        >
                          <Text style={[s.backupModeTxt, active && s.backupModeTxtActive]}>
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <Text style={s.backupModeHint}>
                    {backupFrequency === 'weekly'
                      ? 'Backs up your rides automatically once every 7 days.'
                      : backupFrequency === 'monthly'
                        ? 'Backs up your rides automatically once every 30 days.'
                        : 'Backs up automatically every night before midnight (or once internet returns).'}
                  </Text>
                </View>
              </Animated.View>
            ) : null}

            {/* Back Up Now Action Button — disabled when offline */}
            <TouchableOpacity
              style={[
                s.modalBtn,
                {
                  backgroundColor: isOnline ? C.primary : '#282a30',
                  flexDirection: 'row',
                  justifyContent: 'center',
                  gap: 8,
                  marginTop: 22,
                  opacity: !isOnline || syncStatus === 'syncing' ? 0.55 : 1,
                },
              ]}
              activeOpacity={0.85}
              onPress={handleManualSync}
              disabled={!isOnline || syncStatus === 'syncing'}
            >
              {syncStatus === 'syncing' && isOnline ? (
                <ActivityIndicator size="small" color="#0d0096" />
              ) : (
                <Feather
                  name={isOnline ? 'upload-cloud' : 'wifi-off'}
                  size={16}
                  color={isOnline ? '#0d0096' : C.textMuted}
                />
              )}
              <Text style={{ color: isOnline ? '#0d0096' : C.textMuted, fontWeight: '700', fontSize: 15 }}>
                {!isOnline
                  ? 'Offline — Will Sync When Online'
                  : syncStatus === 'syncing'
                    ? 'Backing Up...'
                    : 'Back Up Now'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </>
      ) : (
        <>
          <View style={s.header}>
            <Text style={s.headerTitle}>Settings</Text>
          </View>

          <ScrollView style={s.content} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
            
            {/* Clickable Profile Info Card */}
            <TouchableOpacity
              style={s.sectionCard}
              activeOpacity={0.82}
              onPress={() => setShowEditProfile(true)}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={s.avatarWrap}>
                  <ProfileAvatar
                    source={profileImage}
                    name={profile?.name}
                    size={64}
                    borderWidth={1}
                    borderColor="#3a3c46"
                  />
                  <View style={s.avatarEditIcon}>
                    <Feather name="edit-2" size={12} color="#000" />
                  </View>
                </View>
                
                <View style={{ marginLeft: 16, flex: 1, paddingRight: 8 }}>
                  <Text style={s.nameText} numberOfLines={2} ellipsizeMode="tail">{profile?.name || 'Driver'}</Text>
                  <Text style={s.subText} numberOfLines={1} ellipsizeMode="tail">
                    {profile?.vehicle === 'bike' ? 'Bike Rider' : 'Car Driver'}
                    {profile?.platforms?.length ? ` • ${profile.platforms.join(', ')}` : ''}
                  </Text>
                  <Text style={{ fontSize: 12, color: C.primary, fontWeight: '600', marginTop: 4 }}>
                    Edit profile, avatar & vehicle
                  </Text>
                </View>

                <Feather name="chevron-right" size={20} color={C.textDim} />
              </View>
            </TouchableOpacity>

        {/* Cloud Backup & Sync */}
        <Text style={s.sectionLabel}>CLOUD BACKUP & SYNC</Text>
        <View style={s.sectionCard}>
          {user ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <View
                  style={[
                    s.actionIconWrap,
                    { backgroundColor: isOnline ? 'rgba(77, 224, 130, 0.12)' : 'rgba(255, 180, 171, 0.12)' },
                  ]}
                >
                  <Feather name={isOnline ? 'cloud' : 'wifi-off'} size={18} color={isOnline ? C.tertiary : C.error} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.actionText} numberOfLines={1} ellipsizeMode="tail">
                    {user.email || 'Signed In'}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12,
                      color: !isOnline || syncStatus === 'error' ? C.error : C.textDim,
                      marginTop: 2,
                    }}
                  >
                    {!isOnline
                      ? 'Offline — data will sync after internet comes back'
                      : syncStatus === 'syncing'
                        ? 'Backing up rides...'
                        : syncStatus === 'error'
                          ? (syncError || 'Backup paused (offline)')
                          : formatSyncTime(lastSyncedAt)}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={s.actionRow}
                activeOpacity={0.7}
                onPress={() => {
                  checkOnlineNow().catch(() => {});
                  setShowBackupOptions(true);
                }}
              >
                <View style={[s.actionIconWrap, { backgroundColor: 'rgba(164, 201, 255, 0.12)' }]}>
                  {syncStatus === 'syncing' && isOnline ? (
                    <ActivityIndicator size="small" color={C.secondary} />
                  ) : (
                    <Feather name="sliders" size={17} color={C.secondary} />
                  )}
                </View>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={s.actionText}>Backup Options</Text>
                  <Text style={{ fontSize: 12, color: C.textDim, marginTop: 2 }}>
                    {backupMode === 'manual'
                      ? 'Manual'
                      : `Automatic • ${getFrequencyLabel(backupFrequency)} (recommended)`}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={C.textDim} style={{ marginLeft: 'auto' }} />
              </TouchableOpacity>

              <TouchableOpacity style={s.actionRow} activeOpacity={0.7} onPress={handleSignOut}>
                <View style={[s.actionIconWrap, { backgroundColor: `${C.error}15` }]}>
                  <Feather name="log-out" size={17} color={C.error} />
                </View>
                <Text style={[s.actionText, { color: C.error }]}>Sign Out</Text>
                <Feather name="chevron-right" size={18} color={C.textDim} style={{ marginLeft: 'auto' }} />
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
                <View style={[s.actionIconWrap, { backgroundColor: cloudDeclined ? 'rgba(255, 180, 171, 0.12)' : 'rgba(192, 193, 255, 0.12)' }]}>
                  <Feather name="cloud-off" size={18} color={cloudDeclined ? C.error : C.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={s.actionText}>Cloud Backup</Text>
                    {cloudDeclined ? (
                      <View style={{ backgroundColor: 'rgba(255, 180, 171, 0.14)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: C.error }}>LOCAL ONLY</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={{ fontSize: 12, color: C.textDim, marginTop: 2 }}>
                    {cloudDeclined
                      ? 'Backup was skipped — your rides are saved on this phone only. Sign in anytime to sync.'
                      : 'Back up & restore your rides across devices'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: C.primary, flexDirection: 'row', justifyContent: 'center', gap: 8 }]}
                activeOpacity={0.85}
                onPress={openAuthModal}
              >
                <Feather name="upload-cloud" size={16} color="#0d0096" />
                <Text style={{ color: '#0d0096', fontWeight: '700', fontSize: 14 }}>
                  {cloudDeclined ? 'Enable Cloud Backup' : 'Sign In to Back Up Data'}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Preferences */}
        <Text style={s.sectionLabel}>PREFERENCES</Text>
        <View style={s.sectionCard}>
          <TouchableOpacity 
            style={s.actionRowNoBorder} 
            activeOpacity={0.7} 
            onPress={() => navigation.navigate('NotificationPreferences')}
          >
            <View style={[s.actionIconWrap, { backgroundColor: 'rgba(74, 222, 128, 0.1)' }]}>
              <Feather name="bell" size={18} color="#4ade80" />
            </View>
            <Text style={s.actionText}>Notifications</Text>
            <Feather name="chevron-right" size={18} color={C.textDim} style={{ marginLeft: 'auto' }} />
          </TouchableOpacity>

          <TouchableOpacity
            style={s.actionRow}
            activeOpacity={0.7}
            onPress={() => {
              showCloudDialog({
                tone: 'info',
                icon: 'book-open',
                title: 'App Tutorial',
                message: 'Would you like to replay the RideXpense walkthrough tutorial?',
                cancelLabel: 'Cancel',
                confirmLabel: 'Play Again',
                onConfirm: () => {
                  navigation.navigate('Dashboard');
                  setTimeout(() => DeviceEventEmitter.emit('OPEN_APP_TUTORIAL'), 350);
                },
              });
            }}
          >
            <View style={[s.actionIconWrap, { backgroundColor: 'rgba(164, 201, 255, 0.12)' }]}>
              <Feather name="book-open" size={18} color={C.secondary} />
            </View>
            <Text style={s.actionText}>App Tutorial</Text>
            <Feather name="chevron-right" size={18} color={C.textDim} style={{ marginLeft: 'auto' }} />
          </TouchableOpacity>
        </View>

        {/* Danger Zone */}
        <Text style={s.sectionLabel}>DANGER ZONE</Text>
        <View style={[s.sectionCard, { borderColor: `${C.error}40` }]}>
          <TouchableOpacity 
            style={s.actionRowNoBorder} 
            activeOpacity={0.7} 
            onPress={() => {
              checkOnlineNow().catch(() => {});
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
        </>
      )}

      {/* Avatar Picker Modal */}
      <AvatarPickerModal
        visible={showAvatarModal}
        currentSource={profileImage}
        defaultCategory={profile?.gender}
        onClose={() => setShowAvatarModal(false)}
        onSelectAvatar={(id) => selectAvatar(id)}
        onPickGallery={handlePickImage}
        onClear={() => clearProfileImage()}
      />

      {/* Gender Picker Modal */}
      <Modal visible={showGenderModal} transparent animationType="fade" onRequestClose={() => setShowGenderModal(false)}>
        <Pressable style={s.modalOverlay} onPress={() => setShowGenderModal(false)}>
          <Pressable style={s.modalCard} onPress={e => e.stopPropagation()}>
            <Text style={s.modalTitle}>Select Gender</Text>
            <Text style={s.modalSub}>Optional — helps personalize your avatar options</Text>

            <View style={{ gap: 10 }}>
              {GENDER_OPTIONS.map((opt) => {
                const selected = (profile?.gender || 'prefer_not_to_say') === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 14,
                      borderRadius: 14,
                      backgroundColor: selected ? 'rgba(192, 193, 255, 0.14)' : C.bg,
                      borderWidth: 1,
                      borderColor: selected ? C.primary : C.surfaceHigh,
                    }}
                    activeOpacity={0.82}
                    onPress={async () => {
                      await updateGender(opt.key);
                      setShowGenderModal(false);
                    }}
                  >
                    <MaterialCommunityIcons
                      name={opt.icon}
                      size={20}
                      color={selected ? C.primary : C.textMuted}
                    />
                    <Text style={{ fontSize: 15, fontWeight: selected ? '700' : '500', color: C.textPrimary, flex: 1 }}>
                      {opt.label}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={20} color={C.primary} />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[s.modalBtn, { backgroundColor: '#282a30', marginTop: 14 }]}
              onPress={() => setShowGenderModal(false)}
            >
              <Text style={{ color: C.textMuted, fontWeight: '600' }}>Close</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Vehicle Picker Modal */}
      <Modal visible={showVehicleModal} transparent animationType="fade" onRequestClose={() => setShowVehicleModal(false)}>
        <Pressable style={s.modalOverlay} onPress={() => setShowVehicleModal(false)}>
          <Pressable style={s.modalCard} onPress={e => e.stopPropagation()}>
            <Text style={s.modalTitle}>Select Vehicle</Text>
            <Text style={s.modalSub}>Choose your vehicle type</Text>

            <View style={{ gap: 10 }}>
              {[
                { key: 'car', label: 'Car Driver', icon: 'car' },
                { key: 'bike', label: 'Bike Rider', icon: 'motorbike' },
              ].map((opt) => {
                const selected = (profile?.vehicle || 'car') === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 14,
                      paddingHorizontal: 14,
                      borderRadius: 14,
                      backgroundColor: selected ? 'rgba(192, 193, 255, 0.14)' : C.bg,
                      borderWidth: 1,
                      borderColor: selected ? C.primary : C.surfaceHigh,
                    }}
                    activeOpacity={0.82}
                    onPress={async () => {
                      await updateVehicle(opt.key);
                      setShowVehicleModal(false);
                    }}
                  >
                    <MaterialCommunityIcons
                      name={opt.icon}
                      size={22}
                      color={selected ? C.primary : C.textMuted}
                    />
                    <Text style={{ fontSize: 15, fontWeight: selected ? '700' : '600', color: C.textPrimary, flex: 1 }}>
                      {opt.label}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={20} color={C.primary} />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[s.modalBtn, { backgroundColor: '#282a30', marginTop: 14 }]}
              onPress={() => setShowVehicleModal(false)}
            >
              <Text style={{ color: C.textMuted, fontWeight: '600' }}>Close</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Ride Platforms Picker Modal */}
      <Modal visible={showPlatformsModal} transparent animationType="fade" onRequestClose={() => setShowPlatformsModal(false)}>
        <Pressable style={s.modalOverlay} onPress={() => setShowPlatformsModal(false)}>
          <Pressable style={s.modalCard} onPress={e => e.stopPropagation()}>
            <Text style={s.modalTitle}>Ride Platforms</Text>
            <Text style={s.modalSub}>Choose the platforms you drive for</Text>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              {['InDriver', 'Yango', 'Uber', 'Other'].map((plat) => {
                const selected = tempPlatforms.includes(plat);
                return (
                  <TouchableOpacity
                    key={plat}
                    style={{
                      paddingVertical: 10,
                      paddingHorizontal: 14,
                      borderRadius: 12,
                      backgroundColor: selected ? C.primary : C.bg,
                      borderWidth: 1,
                      borderColor: selected ? C.primary : C.surfaceHigh,
                    }}
                    activeOpacity={0.8}
                    onPress={() => toggleTempPlatform(plat)}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: selected ? '#0d0096' : C.textMuted }}>
                      {plat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {tempPlatforms.includes('Other') ? (
              <TextInput
                style={s.modalInput}
                value={tempCustomPlatform}
                onChangeText={setTempCustomPlatform}
                placeholder="Enter custom platform name"
                placeholderTextColor={C.textDim}
                maxLength={25}
              />
            ) : null}

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                onPress={() => setShowPlatformsModal(false)}
              >
                <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: C.primary, flex: 1 }]}
                onPress={handleSavePlatforms}
              >
                <Text style={{ color: '#0d0096', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Name Edit Modal */}
      <Modal visible={showNameModal} transparent animationType="fade">
        <Pressable style={s.modalOverlay} onPress={() => setShowNameModal(false)}>
          <Pressable style={s.modalCard} onPress={e => e.stopPropagation()}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View>
                <Text style={s.modalTitle}>Edit Your Name</Text>
                <Text style={s.modalSub}>Updates across the whole app</Text>
              </View>
              <Text style={{ fontSize: 12, color: C.textDim, marginTop: 4 }}>{tempName.length} / 25</Text>
            </View>
            <TextInput
              style={s.modalInput}
              value={tempName}
              onChangeText={setTempName}
              placeholder="Enter your name"
              placeholderTextColor={C.textDim}
              autoFocus
              maxLength={25}
              onSubmitEditing={handleSaveName}
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                onPress={() => setShowNameModal(false)}
              >
                <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: isValidName ? C.primary : '#282a30', flex: 1 }]}
                onPress={handleSaveName}
                disabled={!isValidName}
              >
                <Text style={{ color: isValidName ? '#0d0096' : C.textMuted, fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Cloud Auth Modal (isolated local state) */}
      <CloudAuthModal
        visible={showAuthModal}
        onClose={closeAuthModal}
        profile={profile}
        signInWithGoogle={signInWithGoogle}
        signInWithEmail={signInWithEmail}
        signUpWithEmail={signUpWithEmail}
        sendPasswordReset={sendPasswordReset}
        showCloudDialog={showCloudDialog}
      />

      {/* Reset & Developer Mode Modal (isolated local state) */}
      <ResetDataModal
        visible={showResetModal}
        onClose={closeResetModal}
        user={user}
        vehicle={profile?.vehicle}
        isOnline={isOnline}
        onSyncBeforeReset={handleSyncBeforeReset}
        onReset={handleReset}
        onSeedDummyData={handleSeedDummyData}
        onGrantDevExports={handleGrantDevExports}
        onClearDummyData={handleClearDummyData}
      />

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
  passwordInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.bg,
    borderRadius: 12,
    paddingLeft: 16,
    paddingRight: 10,
  },
  passwordInputField: {
    flex: 1,
    fontSize: 16,
    color: C.primary,
    paddingVertical: 12,
  },
  passwordEyeBtn: {
    padding: 6,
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
  backupModeBox: {
    backgroundColor: C.bg,
    borderRadius: 14,
    padding: 12,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
  },
  backupModeLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: C.textDim,
    letterSpacing: 0.9,
  },
  backupModeRow: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderRadius: 11,
    padding: 3,
    gap: 4,
  },
  backupModePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 9,
  },
  backupModePillActive: {
    backgroundColor: C.primary,
  },
  backupModeTxt: {
    fontSize: 12.5,
    fontWeight: '600',
    color: C.textMuted,
  },
  backupModeTxtActive: {
    color: '#0d0096',
    fontWeight: '700',
  },
  backupModeHint: {
    fontSize: 11.5,
    color: C.textDim,
    marginTop: 8,
    lineHeight: 16,
  },
});
