import React, { useEffect, useState } from 'react';
import { Modal, Pressable, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { AVATAR_PRESETS, getPresetAvatar } from './Avatar';

const C = {
  bg: '#111319',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  error: '#ffb4ab',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

const TABS = [
  { key: 'male', label: 'Male' },
  { key: 'female', label: 'Female' },
  { key: 'driver', label: 'Driver' },
];

export default function AvatarPickerModal({
  visible,
  currentSource,
  defaultCategory,
  onClose,
  onSelectAvatar,
  onPickGallery,
  onClear,
}) {
  const activePreset = getPresetAvatar(currentSource);
  const initialTab =
    defaultCategory === 'female' || defaultCategory === 'male'
      ? defaultCategory
      : activePreset?.category || 'male';

  const [tab, setTab] = useState(initialTab);

  useEffect(() => {
    if (visible) {
      setTab(
        defaultCategory === 'female' || defaultCategory === 'male'
          ? defaultCategory
          : activePreset?.category || 'male'
      );
    }
  }, [visible, defaultCategory, activePreset?.category]);

  const filtered = AVATAR_PRESETS.filter((p) => p.category === tab);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.overlay} onPress={onClose}>
        <Pressable style={s.card} onPress={(e) => e.stopPropagation()}>
          <View style={s.headerRow}>
            <View>
              <Text style={s.title}>Choose Profile Avatar</Text>
              <Text style={s.sub}>Select an avatar or upload your photo</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10} style={s.closeBtn}>
              <Feather name="x" size={18} color={C.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={s.tabRow}>
            {TABS.map((item) => {
              const active = tab === item.key;
              return (
                <TouchableOpacity
                  key={item.key}
                  style={[s.tabBtn, active && s.tabBtnActive]}
                  activeOpacity={0.85}
                  onPress={() => setTab(item.key)}
                >
                  <Text style={[s.tabTxt, active && s.tabTxtActive]}>{item.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={s.grid}>
            {filtered.map((preset) => {
              const selected = activePreset?.id === preset.id;
              return (
                <TouchableOpacity
                  key={preset.id}
                  style={[s.gridItem, selected && s.gridItemSelected]}
                  activeOpacity={0.8}
                  onPress={() => {
                    onSelectAvatar?.(preset.id);
                    onClose?.();
                  }}
                >
                  <View style={[s.avatarCircle, { backgroundColor: preset.bg }]}>
                    <MaterialCommunityIcons name={preset.icon} size={30} color={preset.fg} />
                  </View>
                  <Text style={s.avatarLabel} numberOfLines={1}>{preset.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={s.galleryBtn}
            activeOpacity={0.85}
            onPress={async () => {
              onClose?.();
              await onPickGallery?.();
            }}
          >
            <Feather name="image" size={18} color="#0d0096" />
            <Text style={s.galleryBtnText}>Upload from Gallery</Text>
          </TouchableOpacity>

          {currentSource ? (
            <TouchableOpacity
              style={s.removeBtn}
              activeOpacity={0.8}
              onPress={() => {
                onClear?.();
                onClose?.();
              }}
            >
              <Feather name="trash-2" size={15} color={C.error} />
              <Text style={s.removeBtnText}>Use Initials Instead</Text>
            </TouchableOpacity>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: C.surface,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: C.textPrimary,
  },
  sub: {
    fontSize: 12,
    color: C.textDim,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: C.bg,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnActive: {
    backgroundColor: C.surfaceHigh,
  },
  tabTxt: {
    fontSize: 13,
    fontWeight: '600',
    color: C.textDim,
  },
  tabTxtActive: {
    color: C.primary,
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 14,
    marginBottom: 18,
  },
  gridItem: {
    width: '31%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingVertical: 10,
    paddingHorizontal: 4,
    backgroundColor: C.bg,
  },
  gridItemSelected: {
    borderColor: C.primary,
    backgroundColor: 'rgba(192, 193, 255, 0.12)',
  },
  avatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  avatarLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: C.textMuted,
  },
  galleryBtn: {
    backgroundColor: C.primary,
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  galleryBtnText: {
    color: '#0d0096',
    fontSize: 14,
    fontWeight: '700',
  },
  removeBtn: {
    marginTop: 10,
    backgroundColor: C.bg,
    borderRadius: 12,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
  },
  removeBtnText: {
    color: C.error,
    fontSize: 13,
    fontWeight: '600',
  },
});
