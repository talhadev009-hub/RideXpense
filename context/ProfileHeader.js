import React, { useState, useContext } from 'react';
import {
  View, Text, TouchableOpacity, Modal,
  Pressable, TextInput, StyleSheet, Image
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useProfile } from '../context/ProfileContext';
import { NotificationContext } from '../context/NotificationContext';

const C = {
  bg: '#111319',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

export default function ProfileHeader({ onToast }) {
  const { profile, profileImage, updateName, pickImage } = useProfile();
  const { notificationsEnabled, toggleNotifications } = useContext(NotificationContext);
  const [showModal, setShowModal] = useState(false);
  const [tempName, setTempName] = useState('');

  const initials = profile.name ? profile.name.charAt(0).toUpperCase() : 'D';

  const openModal = () => {
    setTempName(profile.name);
    setShowModal(true);
  };

  const saveName = async () => {
    if (!tempName.trim()) return;
    await updateName(tempName);
    setShowModal(false);
    onToast?.('Name updated!');
  };

  const handlePickImage = async () => {
    const success = await pickImage();
    if (success) onToast?.('Profile photo updated!');
  };

  return (
    <>
      <View style={s.header}>
        <TouchableOpacity
          style={s.avatarCircle}
          onPress={openModal}
          activeOpacity={0.85}
        >
          {profileImage ? (
            <Image source={{ uri: profileImage }} style={s.avatarImg} />
          ) : (
            <Text style={s.avatarText}>{initials}</Text>
          )}
        </TouchableOpacity>

        <Text style={s.headerTitle}>Welcome, {profile.name}</Text>
        <View style={{ flex: 1 }} />

        <TouchableOpacity
          style={s.bellWrap}
          onPress={toggleNotifications}
          activeOpacity={0.75}
        >
          <Feather
            name={notificationsEnabled ? 'bell' : 'bell-off'}
            size={22}
            color={notificationsEnabled ? '#c0c1ff' : '#666'}
          />
        </TouchableOpacity>
      </View>

      <Modal visible={showModal} transparent animationType="fade">
        <Pressable style={s.overlay} onPress={() => setShowModal(false)}>
          <Pressable style={s.modalCard} onPress={e => e.stopPropagation()}>

            {/* Large avatar + change photo */}
            <View style={s.modalAvatarWrap}>
              <View style={s.modalAvatar}>
                {profileImage ? (
                  <Image source={{ uri: profileImage }} style={s.modalAvatarImg} />
                ) : (
                  <Text style={s.modalAvatarTxt}>{initials}</Text>
                )}
              </View>
              <TouchableOpacity
                style={s.changePhotoBtn}
                onPress={handlePickImage}
              >
                <Feather name="camera" size={14} color={C.primary} />
                <Text style={s.changePhotoTxt}>Change Photo</Text>
              </TouchableOpacity>
            </View>

            <Text style={s.modalTitle}>Edit Profile</Text>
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
                onPress={() => setShowModal(false)}
              >
                <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: C.primary, flex: 1 }]}
                onPress={saveName}
              >
                <Text style={{ color: '#0d0096', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>

          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 12, gap: 10,
  },
  avatarCircle: {
    width: 42, height: 42, borderRadius: 21,
    backgroundColor: '#33343b', alignItems: 'center',
    justifyContent: 'center', borderWidth: 2,
    borderColor: '#c0c1ff40', overflow: 'hidden',
  },
  avatarImg: { width: 42, height: 42, borderRadius: 21 },
  avatarText: { color: '#c0c1ff', fontSize: 18, fontWeight: '700' },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#e2e2eb' },
  bellWrap: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: '#1e1f26', alignItems: 'center', justifyContent: 'center',
  },
  overlay: {
    flex: 1, backgroundColor: '#00000088',
    justifyContent: 'center', alignItems: 'center',
  },
  modalCard: {
    backgroundColor: '#1e1f26', borderRadius: 24,
    padding: 24, width: '85%', borderWidth: 1, borderColor: '#282a30',
  },
  modalAvatarWrap: { alignItems: 'center', marginBottom: 20 },
  modalAvatar: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: '#33343b', alignItems: 'center',
    justifyContent: 'center', borderWidth: 2,
    borderColor: '#c0c1ff40', overflow: 'hidden', marginBottom: 10,
  },
  modalAvatarImg: { width: 80, height: 80, borderRadius: 40 },
  modalAvatarTxt: { color: '#c0c1ff', fontSize: 32, fontWeight: '700' },
  changePhotoBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 6, paddingHorizontal: 14,
    backgroundColor: '#282a30', borderRadius: 999,
  },
  changePhotoTxt: { color: '#c0c1ff', fontSize: 13, fontWeight: '600' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#e2e2eb', marginBottom: 4 },
  modalSub: { fontSize: 13, color: '#908fa0', marginBottom: 16 },
  modalInput: {
    backgroundColor: '#282a30', borderRadius: 12, padding: 14,
    fontSize: 16, color: '#e2e2eb', borderWidth: 1, borderColor: '#33343b',
  },
  modalBtn: { padding: 14, borderRadius: 12, alignItems: 'center' },
});