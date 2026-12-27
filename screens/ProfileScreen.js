import React, { useState, useContext, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Pressable, TextInput, Alert, ActivityIndicator, ScrollView, Platform, DeviceEventEmitter, BackHandler, Keyboard, KeyboardAvoidingView, InteractionManager } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useProfile } from '../context/ProfileContext';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { MonthContext } from '../context/MonthContext';
import ProfileAvatar, { GENDER_OPTIONS, getGenderLabel } from '../components/Avatar';
import AvatarPickerModal from '../components/AvatarPickerModal';
import { seedDummyData, clearDummyData } from '../services/devSeedData';
import { invalidateEntriesCache } from '../services/entriesStore';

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
    backupMode,
    updateBackupMode,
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
  const [showNameModal, setShowNameModal] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showGenderModal, setShowGenderModal] = useState(false);
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [showPlatformsModal, setShowPlatformsModal] = useState(false);
  const [tempPlatforms, setTempPlatforms] = useState([]);
  const [tempCustomPlatform, setTempCustomPlatform] = useState('');
  const [tempName, setTempName] = useState(profile?.name || 'Driver');

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [authFullName, setAuthFullName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authCity, setAuthCity] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [showAuthConfirmPassword, setShowAuthConfirmPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authErr, setAuthErr] = useState('');

  const [showResetModal, setShowResetModal] = useState(false);
  const [resetStep, setResetStep] = useState(1);
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);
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
  }, [user, cloudDeclined]);

  useEffect(() => {
    if (!showEditProfile) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setShowEditProfile(false);
      return true;
    });
    return () => sub.remove();
  }, [showEditProfile]);

  useEffect(() => {
    const blurUnsub = navigation.addListener('blur', () => {
      setShowEditProfile(false);
    });
    return blurUnsub;
  }, [navigation]);

  useEffect(() => {
    if (!route?.params?.openCloudAuth) return undefined;
    navigation.setParams({ openCloudAuth: undefined });
    if (user) return undefined;

    // Wait for stack/tab screen transition animation to finish before opening the modal
    let timer = null;
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        setAuthMode('signin');
        setAuthFullName(profile?.name && profile.name !== 'Driver' ? profile.name : '');
        setAuthPhone(profile?.phone || '');
        setAuthCity(profile?.city || '');
        setAuthEmail('');
        setAuthPassword('');
        setAuthConfirmPassword('');
        setShowAuthPassword(false);
        setShowAuthConfirmPassword(false);
        setAuthErr('');
        setShowAuthModal(true);
      }, 180);
    });

    return () => {
      task?.cancel?.();
      if (timer) clearTimeout(timer);
    };
  }, [route?.params?.openCloudAuth, user, navigation, profile?.name, profile?.phone, profile?.city]);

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

  const openAuthModal = () => {
    setAuthMode('signin');
    setAuthFullName(profile?.name && profile.name !== 'Driver' ? profile.name : '');
    setAuthPhone(profile?.phone || '');
    setAuthCity(profile?.city || '');
    setAuthEmail('');
    setAuthPassword('');
    setAuthConfirmPassword('');
    setShowAuthPassword(false);
    setShowAuthConfirmPassword(false);
    setAuthErr('');
    setShowAuthModal(true);
  };

  const handleGoogleSignIn = async () => {
    setAuthErr('');
    setAuthSubmitting(true);
    try {
      await signInWithGoogle();
      setShowAuthModal(false);
    } catch (e) {
      if (e?.message && e.message !== 'Sign-in cancelled.') {
        setAuthErr(e.message);
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleEmailAuth = async () => {
    setAuthErr('');
    const cleanEmail = authEmail.trim();
    if (!cleanEmail || !authPassword) {
      setAuthErr('Please enter your email and password.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthErr('Please enter a valid email address.');
      return;
    }
    if (authMode === 'signup') {
      const cleanName = authFullName.replace(/\s{2,}/g, ' ').trim();
      if (!cleanName || !/[A-Za-z]/.test(cleanName)) {
        setAuthErr('Please enter your full name.');
        return;
      }
      if (authPassword.length < 6) {
        setAuthErr('Password should be at least 6 characters.');
        return;
      }
      if (authPassword !== authConfirmPassword) {
        setAuthErr('Passwords do not match.');
        return;
      }
    }
    setAuthSubmitting(true);
    try {
      if (authMode === 'signup') {
        await signUpWithEmail(cleanEmail, authPassword, {
          name: authFullName,
          phone: authPhone,
          city: authCity,
        });
      } else {
        await signInWithEmail(cleanEmail, authPassword);
      }
      // Dismiss keyboard and close form so Android Autofill / Google Password Manager prompts to save credentials
      Keyboard.dismiss();
      setShowAuthModal(false);
    } catch (e) {
      setAuthErr(e?.message || 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    setAuthErr('');
    const cleanEmail = authEmail.trim();
    if (!cleanEmail) {
      setAuthErr('Enter your email above first, then tap Forgot.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthErr('Please enter a valid email address.');
      return;
    }
    setAuthSubmitting(true);
    try {
      await sendPasswordReset(cleanEmail);
      setShowAuthModal(false);
      showCloudDialog({
        tone: 'info',
        icon: 'mail',
        title: 'Check Your Inbox',
        message: `If an account is registered with ${cleanEmail}, a password reset link has been sent. Please check your inbox and spam folder.`,
        confirmLabel: 'Got It',
      });
    } catch (e) {
      setAuthErr(e?.message || 'Could not send reset email.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const formatFullBackupDate = (iso) => {
    if (!iso) return 'Not backed up yet';
    try {
      const d = new Date(iso);
      return `${d.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })} • ${d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}`;
    } catch {
      return 'Backed up';
    }
  };

  const handleManualSync = async () => {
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
          { label: 'Backup Mode', value: backupMode === 'manual' ? 'Manual (Button)' : 'Automatic' },
        ],
        confirmLabel: 'Done',
      });
    } else {
      showCloudDialog({
        tone: 'error',
        icon: 'alert-circle',
        title: 'Backup Failed',
        message: syncError || 'Could not reach the cloud right now. Your rides remain safely stored on this phone.',
        confirmLabel: 'OK',
      });
    }
  };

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

  const handleReset = async () => {

    try {
      setLoading(true);

      // 0. Sign out of cloud backup if signed in
      if (user) {
        await signOut();
      }

      // 1. Clear all AsyncStorage & invalidate in-memory entries cache
      await AsyncStorage.clear();
      invalidateEntriesCache();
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
    } finally {
      setLoading(false);
    }
  };

  const handleSeedDummyData = async (multiVehicle = false) => {
    try {
      setLoading(true);
      const res = await seedDummyData({
        vehicle: profile?.vehicle || 'car',
        multiVehicle,
        months: 6,
      });
      if (multiVehicle) {
        setHasChangedVehicle(true);
      }
      const now = new Date();
      setMonth(now.getMonth());
      setYear(now.getFullYear());
      await refreshNotifications(res.entries, { reason: 'data-change' });
      setShowResetModal(false);
      setConfirmText('');
      Alert.alert(
        'Dummy Data Loaded',
        `Added ${res.addedCount} test entries across ${res.months} months (including today)${multiVehicle ? ' for both Car & Bike' : ''}.\n\nStored in local storage only — never uploaded to Cloud Backup.`
      );
    } catch (e) {
      console.error('Seed dummy data failed:', e);
      Alert.alert('Seed Failed', e?.message || 'Could not seed dummy data.');
    } finally {
      setLoading(false);
    }
  };

  const handleClearDummyData = async () => {
    try {
      setLoading(true);
      const res = await clearDummyData();
      await refreshNotifications(res.entries, { reason: 'data-change' });
      setShowResetModal(false);
      setConfirmText('');
      Alert.alert(
        'Dummy Data Cleared',
        res.removedCount > 0
          ? `Removed ${res.removedCount} test entries. Your real entries remain untouched.`
          : 'No dummy test entries were found.'
      );
    } catch (e) {
      console.error('Clear dummy data failed:', e);
      Alert.alert('Clear Failed', e?.message || 'Could not clear dummy data.');
    } finally {
      setLoading(false);
    }
  };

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
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                <View style={[s.actionIconWrap, { backgroundColor: 'rgba(77, 224, 130, 0.12)' }]}>
                  <Feather name="cloud" size={18} color={C.tertiary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.actionText} numberOfLines={1} ellipsizeMode="tail">
                    {user.email || 'Signed In'}
                  </Text>
                  <Text style={{ fontSize: 12, color: syncStatus === 'error' ? C.error : C.textDim, marginTop: 2 }}>
                    {syncStatus === 'syncing'
                      ? 'Backing up rides...'
                      : syncStatus === 'error'
                        ? (syncError || 'Backup paused (offline)')
                        : formatSyncTime(lastSyncedAt)}
                  </Text>
                </View>
              </View>

              {/* Backup Mode Selector (Automatic vs Manual) */}
              <View style={s.backupModeBox}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={s.backupModeLabel}>BACKUP MODE</Text>
                  <Text style={{ fontSize: 11, color: C.tertiary, fontWeight: '700' }}>
                    {backupMode === 'manual' ? 'Button Push' : 'Real-Time'}
                  </Text>
                </View>
                <View style={s.backupModeRow}>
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
                  {backupMode === 'manual'
                    ? 'New rides save on your phone until you tap Back Up Now.'
                    : 'Every new or edited ride backs up automatically when online.'}
                </Text>
              </View>

              <TouchableOpacity
                style={s.actionRow}
                activeOpacity={0.7}
                onPress={handleManualSync}
                disabled={syncStatus === 'syncing'}
              >
                <View style={[s.actionIconWrap, { backgroundColor: 'rgba(164, 201, 255, 0.12)' }]}>
                  {syncStatus === 'syncing' ? (
                    <ActivityIndicator size="small" color={C.secondary} />
                  ) : (
                    <Feather name="upload-cloud" size={17} color={C.secondary} />
                  )}
                </View>
                <Text style={s.actionText}>Back Up Now</Text>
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
              Alert.alert(
                'App Tutorial',
                'Would you like to play the RideXpense app tutorial again?',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Play Again',
                    onPress: () => {
                      navigation.navigate('Dashboard');
                      setTimeout(() => DeviceEventEmitter.emit('OPEN_APP_TUTORIAL'), 250);
                    },
                  },
                ]
              );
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

      {/* Cloud Auth Modal */}
      <Modal visible={showAuthModal} transparent animationType="fade" onRequestClose={() => !authSubmitting && setShowAuthModal(false)}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={s.modalOverlay} onPress={() => !authSubmitting && setShowAuthModal(false)}>
            <Pressable style={[s.modalCard, { maxHeight: '86%' }]} onPress={e => e.stopPropagation()}>
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={s.modalTitle}>
                  {authMode === 'signup' ? 'Create Backup Account' : 'Cloud Backup Sign In'}
                </Text>
                <Text style={s.modalSub}>
                  {authMode === 'signup'
                    ? 'Create your account to safely back up your rides and profile.'
                    : 'Sign in to sync or restore your rides across devices.'}
                </Text>

                <TouchableOpacity
                  style={[s.modalBtn, { backgroundColor: '#ffffff', flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 14 }]}
                  onPress={handleGoogleSignIn}
                  disabled={authSubmitting}
                >
                  <Ionicons name="logo-google" size={18} color="#111319" />
                  <Text style={{ color: '#111319', fontWeight: '700', fontSize: 14 }}>Continue with Google</Text>
                </TouchableOpacity>

                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: C.surfaceHigh }} />
                  <Text style={{ color: C.textDim, fontSize: 12, marginHorizontal: 10 }}>or with email</Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: C.surfaceHigh }} />
                </View>

                {authMode === 'signup' && (
                  <>
                    <TextInput
                      style={[s.modalInput, { marginBottom: 10 }]}
                      value={authFullName}
                      onChangeText={setAuthFullName}
                      placeholder="Full name"
                      placeholderTextColor={C.textDim}
                      autoCapitalize="words"
                      autoComplete="name"
                      textContentType="name"
                      importantForAutofill="yes"
                      maxLength={25}
                      editable={!authSubmitting}
                    />
                    <TextInput
                      style={[s.modalInput, { marginBottom: 10 }]}
                      value={authPhone}
                      onChangeText={setAuthPhone}
                      placeholder="Phone number (optional)"
                      placeholderTextColor={C.textDim}
                      keyboardType="phone-pad"
                      autoComplete="tel"
                      textContentType="telephoneNumber"
                      importantForAutofill="yes"
                      maxLength={20}
                      editable={!authSubmitting}
                    />
                    <TextInput
                      style={[s.modalInput, { marginBottom: 10 }]}
                      value={authCity}
                      onChangeText={setAuthCity}
                      placeholder="City (optional, e.g. Lahore)"
                      placeholderTextColor={C.textDim}
                      autoCapitalize="words"
                      maxLength={40}
                      editable={!authSubmitting}
                    />
                  </>
                )}

                <TextInput
                  style={[s.modalInput, { marginBottom: 10 }]}
                  value={authEmail}
                  onChangeText={setAuthEmail}
                  placeholder="Email address"
                  placeholderTextColor={C.textDim}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  importantForAutofill="yes"
                  editable={!authSubmitting}
                />

                <View style={[s.passwordInputWrap, { marginBottom: authMode === 'signup' ? 10 : 8 }]}>
                  <TextInput
                    style={s.passwordInputField}
                    value={authPassword}
                    onChangeText={setAuthPassword}
                    placeholder="Password (min 6 characters)"
                    placeholderTextColor={C.textDim}
                    secureTextEntry={!showAuthPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                    textContentType={authMode === 'signup' ? 'newPassword' : 'password'}
                    importantForAutofill="yes"
                    editable={!authSubmitting}
                    onSubmitEditing={authMode === 'signin' ? handleEmailAuth : undefined}
                  />
                  <TouchableOpacity
                    style={s.passwordEyeBtn}
                    onPress={() => setShowAuthPassword((v) => !v)}
                    hitSlop={10}
                    disabled={authSubmitting}
                  >
                    <Feather name={showAuthPassword ? 'eye-off' : 'eye'} size={18} color={C.textDim} />
                  </TouchableOpacity>
                </View>

                {authMode === 'signup' && (
                  <View style={[s.passwordInputWrap, { marginBottom: 8 }]}>
                    <TextInput
                      style={s.passwordInputField}
                      value={authConfirmPassword}
                      onChangeText={setAuthConfirmPassword}
                      placeholder="Confirm password"
                      placeholderTextColor={C.textDim}
                      secureTextEntry={!showAuthConfirmPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="new-password"
                      textContentType="newPassword"
                      importantForAutofill="yes"
                      editable={!authSubmitting}
                      onSubmitEditing={handleEmailAuth}
                    />
                    <TouchableOpacity
                      style={s.passwordEyeBtn}
                      onPress={() => setShowAuthConfirmPassword((v) => !v)}
                      hitSlop={10}
                      disabled={authSubmitting}
                    >
                      <Feather name={showAuthConfirmPassword ? 'eye-off' : 'eye'} size={18} color={C.textDim} />
                    </TouchableOpacity>
                  </View>
                )}

                {authErr ? (
                  <Text style={{ color: C.error, fontSize: 12, marginBottom: 10 }}>{authErr}</Text>
                ) : null}

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                  <TouchableOpacity
                    style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                    onPress={() => setShowAuthModal(false)}
                    disabled={authSubmitting}
                  >
                    <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.modalBtn, { backgroundColor: C.primary, flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 }]}
                    onPress={handleEmailAuth}
                    disabled={authSubmitting}
                  >
                    {authSubmitting ? <ActivityIndicator size="small" color="#0d0096" /> : null}
                    <Text style={{ color: '#0d0096', fontWeight: '700' }}>
                      {authMode === 'signup' ? 'Create Account' : 'Sign In'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
                  <TouchableOpacity
                    onPress={() => {
                      const nextMode = authMode === 'signin' ? 'signup' : 'signin';
                      setAuthMode(nextMode);
                      setShowAuthPassword(false);
                      setShowAuthConfirmPassword(false);
                      setAuthConfirmPassword('');
                      setAuthErr('');
                      if (nextMode === 'signup' && !authFullName && profile?.name && profile.name !== 'Driver') {
                        setAuthFullName(profile.name);
                      }
                    }}
                    disabled={authSubmitting}
                  >
                    <Text style={{ color: C.secondary, fontSize: 13, fontWeight: '600' }}>
                      {authMode === 'signin' ? 'New here? Create account' : 'Already have an account? Sign in'}
                    </Text>
                  </TouchableOpacity>
                  {authMode === 'signin' && (
                    <TouchableOpacity onPress={handlePasswordReset} disabled={authSubmitting}>
                      <Text style={{ color: C.textDim, fontSize: 13 }}>Forgot?</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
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
                <Text style={[s.modalSub, { color: C.textPrimary, fontWeight: '600', marginBottom: 8 }]}>This will clear all local data on this phone.</Text>
                <Text style={{ color: C.tertiary, fontSize: 12, lineHeight: 18, marginBottom: 8 }}>
                  {user
                    ? 'Your cloud backup will remain safe. Sign in again after resetting to restore it or start fresh.'
                    : 'Tip: Sign in to Cloud Backup first if you want to restore your rides later.'}
                </Text>
                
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
                    style={[
                      s.modalBtn,
                      {
                        backgroundColor: confirmText.trim() === 'DEVMODE' ? C.primary : C.error,
                        flex: 1,
                      },
                    ]}
                    onPress={() => {
                      if (confirmText.trim() === 'DEVMODE') {
                        setResetStep('dev');
                      } else if (confirmText === 'RESET') {
                        setResetStep(3);
                      }
                    }}
                    disabled={confirmText !== 'RESET' && confirmText.trim() !== 'DEVMODE'}
                  >
                    <Text
                      style={{
                        color:
                          confirmText.trim() === 'DEVMODE'
                            ? '#0d0096'
                            : confirmText === 'RESET'
                              ? '#5c0006'
                              : C.textMuted,
                        fontWeight: '700',
                      }}
                    >
                      Continue
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {resetStep === 'dev' && (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={[s.modalTitle, { marginBottom: 0 }]}>Developer Mode</Text>
                  <View style={{ backgroundColor: 'rgba(192, 193, 255, 0.16)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                    <Text style={{ color: C.primary, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 }}>TEST DATA</Text>
                  </View>
                </View>
                <Text style={s.modalSub}>
                  Populate 6 months of realistic income & expense entries (including today) across all categories & notes.
                </Text>

                <TouchableOpacity
                  style={s.devBtn}
                  activeOpacity={0.8}
                  disabled={loading}
                  onPress={() => handleSeedDummyData(false)}
                >
                  <Feather name="database" size={18} color={C.tertiary} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.devBtnText}>
                      Seed 6 Months ({profile?.vehicle === 'bike' ? 'Bike' : 'Car'})
                    </Text>
                    <Text style={{ fontSize: 11, color: C.textDim, marginTop: 2 }}>
                      Earnings, Bonus, Fuel, Food, Maintenance & {profile?.vehicle === 'bike' ? 'Puncture' : 'Car Wash'}
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={s.devBtn}
                  activeOpacity={0.8}
                  disabled={loading}
                  onPress={() => handleSeedDummyData(true)}
                >
                  <MaterialCommunityIcons name="car-multiple" size={18} color={C.secondary} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.devBtnText}>Seed 6 Months (Car + Bike)</Text>
                    <Text style={{ fontSize: 11, color: C.textDim, marginTop: 2 }}>
                      Mixed Car & Bike months + unlocks History vehicle filter
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[s.devBtn, { borderColor: `${C.error}40` }]}
                  activeOpacity={0.8}
                  disabled={loading}
                  onPress={handleClearDummyData}
                >
                  <Feather name="trash-2" size={18} color={C.error} />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.devBtnText, { color: C.error }]}>Clear Dummy Data Only</Text>
                    <Text style={{ fontSize: 11, color: C.textDim, marginTop: 2 }}>
                      Removes test entries while keeping your real entries
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[s.modalBtn, { backgroundColor: '#282a30', marginTop: 8 }]}
                  onPress={() => setShowResetModal(false)}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator size="small" color={C.primary} />
                  ) : (
                    <Text style={{ color: C.textMuted, fontWeight: '600' }}>Close</Text>
                  )}
                </TouchableOpacity>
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
