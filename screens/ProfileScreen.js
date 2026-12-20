import React, { useState, useContext } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, Modal, Pressable, TextInput, Image, Alert, ActivityIndicator, ScrollView, Platform, DeviceEventEmitter } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather, Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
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
  const { resetNotificationState, refreshNotifications } = useNotifications();
  const { setMonth, setYear } = useContext(MonthContext);
  const [showNameModal, setShowNameModal] = useState(false);
  const [tempName, setTempName] = useState(profile?.name || 'Driver');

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

  const handleReset = async () => {

    try {
      setLoading(true);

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
