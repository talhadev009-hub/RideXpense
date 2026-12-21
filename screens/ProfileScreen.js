import React, { useState, useContext } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, Modal, Pressable, TextInput, Image, Alert, ActivityIndicator, ScrollView, Platform, DeviceEventEmitter } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather, Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import { useProfile } from '../context/ProfileContext';
import { useAuth } from '../context/AuthContext';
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
  const {
    user,
    syncStatus,
    lastSyncedAt,
    syncError,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signOut,
    syncNow,
  } = useAuth();
  const { resetNotificationState, refreshNotifications } = useNotifications();
  const { setMonth, setYear } = useContext(MonthContext);
  const [showNameModal, setShowNameModal] = useState(false);
  const [tempName, setTempName] = useState(profile?.name || 'Driver');

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authErr, setAuthErr] = useState('');

  const [showResetModal, setShowResetModal] = useState(false);
  const [resetStep, setResetStep] = useState(1);
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);

  const isValidName = tempName.trim().length > 0 && /[A-Za-z]/.test(tempName);

  const handleSaveName = async () => {
    if (!isValidName) return;
    await updateName(tempName.replace(/\s{2,}/g, ' ').trim());
    setShowNameModal(false);
  };

  const handlePickImage = async () => {
    await pickImage();
  };

  const openAuthModal = () => {
    setAuthMode('signin');
    setAuthEmail('');
    setAuthPassword('');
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
    if (!authEmail.trim() || !authPassword) {
      setAuthErr('Please enter your email and password.');
      return;
    }
    setAuthSubmitting(true);
    try {
      if (authMode === 'signup') {
        await signUpWithEmail(authEmail, authPassword);
      } else {
        await signInWithEmail(authEmail, authPassword);
      }
      setShowAuthModal(false);
    } catch (e) {
      setAuthErr(e?.message || 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    setAuthErr('');
    if (!authEmail.trim()) {
      setAuthErr('Enter your email above first, then tap Forgot password.');
      return;
    }
    setAuthSubmitting(true);
    try {
      await sendPasswordReset(authEmail);
      Alert.alert('Reset Email Sent', `Check ${authEmail.trim()} for a password reset link.`);
    } catch (e) {
      setAuthErr(e?.message || 'Could not send reset email.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleManualSync = async () => {
    const res = await syncNow();
    if (res?.synced) {
      const parts = [];
      if (res.uploadedCount > 0) parts.push(`${res.uploadedCount} backed up`);
      if (res.downloadedCount > 0) parts.push(`${res.downloadedCount} restored`);
      Alert.alert('Cloud Backup', parts.length ? `Sync complete: ${parts.join(', ')}.` : 'All your rides are already up to date.');
    } else if (syncError) {
      Alert.alert('Sync Failed', syncError);
    }
  };

  const handleSignOut = () => {
    Alert.alert(
      'Sign Out of Cloud Backup?',
      'Your local entries will stay safely on this phone, but new entries will not sync until you sign in again.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign Out', style: 'destructive', onPress: () => signOut() },
      ]
    );
  };

  const formatSyncTime = (iso) => {
    if (!iso) return 'Not synced yet';
    try {
      const d = new Date(iso);
      return `Last synced ${d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}`;
    } catch {
      return 'Synced';
    }
  };

  const handleReset = async () => {

    try {
      setLoading(true);

      // 0. Sign out of cloud backup if signed in
      if (user) {
        await signOut();
      }

      // 1. Clear all AsyncStorage
      await AsyncStorage.clear();
      await resetNotificationState();

      // 2. Reset profile context manually (important)
      setProfile({ name: 'Driver', vehicle: 'car', platforms: [] });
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
            
            <View style={{ marginLeft: 16, flex: 1, paddingRight: 10 }}>
              <Text style={s.nameText} numberOfLines={2} ellipsizeMode="tail">{profile?.name || 'Driver'}</Text>
              <Text style={s.subText}>
                {profile?.vehicle === 'bike' ? 'Bike Rider' : 'Car Driver'}
                {profile?.platforms?.length ? ` • ${profile.platforms.join(', ')}` : ''}
              </Text>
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
                      ? 'Syncing rides...'
                      : syncStatus === 'error'
                        ? (syncError || 'Sync paused (offline)')
                        : formatSyncTime(lastSyncedAt)}
                  </Text>
                </View>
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
                    <Feather name="refresh-cw" size={17} color={C.secondary} />
                  )}
                </View>
                <Text style={s.actionText}>Sync Now</Text>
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
                <View style={[s.actionIconWrap, { backgroundColor: 'rgba(192, 193, 255, 0.12)' }]}>
                  <Feather name="cloud-off" size={18} color={C.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.actionText}>Cloud Backup</Text>
                  <Text style={{ fontSize: 12, color: C.textDim, marginTop: 2 }}>
                    Back up & restore your rides across devices
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: C.primary, flexDirection: 'row', justifyContent: 'center', gap: 8 }]}
                activeOpacity={0.85}
                onPress={openAuthModal}
              >
                <Feather name="upload-cloud" size={16} color="#0d0096" />
                <Text style={{ color: '#0d0096', fontWeight: '700', fontSize: 14 }}>Sign In to Back Up Data</Text>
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
            onPress={() => navigation.navigate('NotificationPreferences')}
          >
            <View style={[s.actionIconWrap, { backgroundColor: 'rgba(74, 222, 128, 0.1)' }]}>
              <Feather name="bell" size={18} color="#4ade80" />
            </View>
            <Text style={s.actionText}>Notifications</Text>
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
      <Modal visible={showAuthModal} transparent animationType="fade">
        <Pressable style={s.modalOverlay} onPress={() => !authSubmitting && setShowAuthModal(false)}>
          <Pressable style={s.modalCard} onPress={e => e.stopPropagation()}>
            <Text style={s.modalTitle}>
              {authMode === 'signup' ? 'Create Backup Account' : 'Cloud Backup Sign In'}
            </Text>
            <Text style={s.modalSub}>
              Your existing local rides will automatically sync to your account.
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

            <TextInput
              style={[s.modalInput, { marginBottom: 10 }]}
              value={authEmail}
              onChangeText={setAuthEmail}
              placeholder="Email address"
              placeholderTextColor={C.textDim}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!authSubmitting}
            />
            <TextInput
              style={[s.modalInput, { marginBottom: 8 }]}
              value={authPassword}
              onChangeText={setAuthPassword}
              placeholder="Password (min 6 characters)"
              placeholderTextColor={C.textDim}
              secureTextEntry
              autoCapitalize="none"
              editable={!authSubmitting}
              onSubmitEditing={handleEmailAuth}
            />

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
                  setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
                  setAuthErr('');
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
