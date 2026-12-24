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
  // Male avatars
  { id: 'male-casual',   label: 'Classic',  icon: 'face-man',           bg: '#4f46e5', fg: '#ffffff', category: 'male' },
  { id: 'male-pro',      label: 'Sharp',    icon: 'face-man-shimmer',   bg: '#0d9488', fg: '#ffffff', category: 'male' },
  { id: 'male-cap',      label: 'Captain',  icon: 'account-tie-hat',    bg: '#2563eb', fg: '#ffffff', category: 'male' },
  { id: 'male-tie',      label: 'Pro',      icon: 'account-tie',        bg: '#059669', fg: '#ffffff', category: 'male' },
  { id: 'male-helmet',   label: 'Rider',    icon: 'racing-helmet',      bg: '#ea580c', fg: '#ffffff', category: 'male' },
  { id: 'male-circle',   label: 'Executive',icon: 'account-circle',     bg: '#6366f1', fg: '#ffffff', category: 'male' },

  // Female avatars
  { id: 'female-classic', label: 'Classic', icon: 'face-woman',         bg: '#db2777', fg: '#ffffff', category: 'female' },
  { id: 'female-shimmer', label: 'Shine',   icon: 'face-woman-shimmer', bg: '#7c3aed', fg: '#ffffff', category: 'female' },
  { id: 'female-outline', label: 'Modern',  icon: 'face-woman-outline', bg: '#e11d48', fg: '#ffffff', category: 'female' },
  { id: 'female-heart',   label: 'Kind',    icon: 'account-heart',      bg: '#0d9488', fg: '#ffffff', category: 'female' },
  { id: 'female-crown',   label: 'Star',    icon: 'crown-outline',      bg: '#f59e0b', fg: '#111319', category: 'female' },
  { id: 'female-smile',   label: 'Sunny',   icon: 'star-face',          bg: '#6366f1', fg: '#ffffff', category: 'female' },

  // Neutral / Driver avatars
  { id: 'car-pro',        label: 'Sedan',   icon: 'car-sports',         bg: '#4f46e5', fg: '#ffffff', category: 'driver' },
  { id: 'bike-rider',     label: 'Bike',    icon: 'motorbike',          bg: '#059669', fg: '#ffffff', category: 'driver' },
  { id: 'steering',       label: 'Wheel',   icon: 'steering',           bg: '#0284c7', fg: '#ffffff', category: 'driver' },
  { id: 'taxi',           label: 'Cab',     icon: 'taxi',               bg: '#eab308', fg: '#111319', category: 'driver' },
  { id: 'fuel',           label: 'Fuel',    icon: 'gas-station',        bg: '#0d9488', fg: '#ffffff', category: 'driver' },
  { id: 'lightning',      label: 'Bolt',    icon: 'lightning-bolt',     bg: '#65a30d', fg: '#ffffff', category: 'driver' },
];

export function isPresetAvatar(value) {
  return typeof value === 'string' && value.startsWith(AVATAR_PREFIX);
}

export function getPresetAvatar(value) {
  if (!isPresetAvatar(value)) return null;
  const id = value.slice(AVATAR_PREFIX.length);
  return AVATAR_PRESETS.find((a) => a.id === id) || null;
}

export function makeAvatarUri(id) {
  return `${AVATAR_PREFIX}${id}`;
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
