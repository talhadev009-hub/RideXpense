import React from 'react';
import { View, Image, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export const AVATAR_PREFIX = 'avatar:';

export const GENDER_OPTIONS = [
  { key: 'male', label: 'Male', icon: 'gender-male' },
  { key: 'female', label: 'Female', icon: 'gender-female' },
  { key: 'prefer_not_to_say', label: 'Prefer not to say', icon: 'account-outline' },
];

export function getGenderLabel(gender) {
  const found = GENDER_OPTIONS.find((g) => g.key === gender);
  return found ? found.label : '';
}

export const AVATAR_PRESETS = [
  // Male avatars (m1 - m6)
  { id: 'm1', num: 1, label: 'Classic',   icon: 'face-man',           bg: '#4f46e5', fg: '#ffffff', category: 'male' },
  { id: 'm2', num: 2, label: 'Sharp',     icon: 'face-man-shimmer',   bg: '#0d9488', fg: '#ffffff', category: 'male' },
  { id: 'm3', num: 3, label: 'Captain',   icon: 'account-tie-hat',    bg: '#2563eb', fg: '#ffffff', category: 'male' },
  { id: 'm4', num: 4, label: 'Pro',       icon: 'account-tie',        bg: '#059669', fg: '#ffffff', category: 'male' },
  { id: 'm5', num: 5, label: 'Rider',     icon: 'racing-helmet',      bg: '#ea580c', fg: '#ffffff', category: 'male' },
  { id: 'm6', num: 6, label: 'Executive', icon: 'account-circle',     bg: '#6366f1', fg: '#ffffff', category: 'male' },

  // Female avatars (f1 - f6)
  { id: 'f1', num: 1, label: 'Classic',   icon: 'face-woman',         bg: '#db2777', fg: '#ffffff', category: 'female' },
  { id: 'f2', num: 2, label: 'Shine',     icon: 'face-woman-shimmer', bg: '#7c3aed', fg: '#ffffff', category: 'female' },
  { id: 'f3', num: 3, label: 'Modern',    icon: 'face-woman-outline', bg: '#e11d48', fg: '#ffffff', category: 'female' },
  { id: 'f4', num: 4, label: 'Kind',      icon: 'account-heart',      bg: '#0d9488', fg: '#ffffff', category: 'female' },
  { id: 'f5', num: 5, label: 'Star',      icon: 'crown-outline',      bg: '#f59e0b', fg: '#111319', category: 'female' },
  { id: 'f6', num: 6, label: 'Sunny',     icon: 'star-face',          bg: '#6366f1', fg: '#ffffff', category: 'female' },

  // Neutral / Driver avatars (d1 - d6)
  { id: 'd1', num: 1, label: 'Sedan',     icon: 'car-sports',         bg: '#4f46e5', fg: '#ffffff', category: 'driver' },
  { id: 'd2', num: 2, label: 'Bike',      icon: 'motorbike',          bg: '#059669', fg: '#ffffff', category: 'driver' },
  { id: 'd3', num: 3, label: 'Wheel',     icon: 'steering',           bg: '#0284c7', fg: '#ffffff', category: 'driver' },
  { id: 'd4', num: 4, label: 'Cab',       icon: 'taxi',               bg: '#eab308', fg: '#111319', category: 'driver' },
  { id: 'd5', num: 5, label: 'Fuel',      icon: 'gas-station',        bg: '#0d9488', fg: '#ffffff', category: 'driver' },
  { id: 'd6', num: 6, label: 'Bolt',      icon: 'lightning-bolt',     bg: '#65a30d', fg: '#ffffff', category: 'driver' },
];

const LEGACY_AVATAR_MAP = {
  'male-casual': 'm1',
  'male-pro': 'm2',
  'male-cap': 'm3',
  'male-tie': 'm4',
  'male-helmet': 'm5',
  'male-circle': 'm6',
  'female-classic': 'f1',
  'female-shimmer': 'f2',
  'female-outline': 'f3',
  'female-heart': 'f4',
  'female-crown': 'f5',
  'female-smile': 'f6',
  'car-pro': 'd1',
  'bike-rider': 'd2',
  'steering': 'd3',
  'taxi': 'd4',
  'fuel': 'd5',
  'lightning': 'd6',
};

export function isPresetAvatar(value) {
  return typeof value === 'string' && value.startsWith(AVATAR_PREFIX);
}

export function normalizeAvatarUri(value) {
  if (!isPresetAvatar(value)) return value;
  const rawId = value.slice(AVATAR_PREFIX.length);
  const mappedId = LEGACY_AVATAR_MAP[rawId] || rawId;
  return `${AVATAR_PREFIX}${mappedId}`;
}

export function getPresetAvatar(value) {
  if (!isPresetAvatar(value)) return null;
  const rawId = value.slice(AVATAR_PREFIX.length);
  const id = LEGACY_AVATAR_MAP[rawId] || rawId;
  return AVATAR_PRESETS.find((a) => a.id === id) || null;
}

export function makeAvatarUri(id) {
  const mappedId = LEGACY_AVATAR_MAP[id] || id;
  return `${AVATAR_PREFIX}${mappedId}`;
}

export default function ProfileAvatar({ source, name = 'Driver', size = 40, borderWidth = 0, borderColor = 'transparent' }) {
  const preset = getPresetAvatar(source);
  const radius = size / 2;
  const containerStyle = [
    s.base,
    {
      width: size,
      height: size,
      borderRadius: radius,
      borderWidth,
      borderColor,
    },
  ];

  if (preset) {
    return (
      <View style={[containerStyle, { backgroundColor: preset.bg }]}>
        <MaterialCommunityIcons
          name={preset.icon}
          size={Math.round(size * 0.54)}
          color={preset.fg}
        />
      </View>
    );
  }

  if (source && typeof source === 'string') {
    return (
      <Image
        source={{ uri: source }}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          borderWidth,
          borderColor,
        }}
      />
    );
  }

  const initial = (typeof name === 'string' && name.trim().length > 0)
    ? name.trim().charAt(0).toUpperCase()
    : 'D';

  return (
    <View style={[containerStyle, s.fallbackBg]}>
      <Text style={[s.fallbackText, { fontSize: Math.round(size * 0.4) }]}>
        {initial}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fallbackBg: {
    backgroundColor: '#282a30',
  },
  fallbackText: {
    color: '#c0c1ff',
    fontWeight: '700',
  },
});
