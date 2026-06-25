import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, Animated } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useProfile } from '../context/ProfileContext';
import { useNotifications } from '../context/NotificationContext';

const C = {
  bg:          '#111319',
  surface:     '#1e1f26',
  surfaceHigh: '#282a30',
  primary:     '#c0c1ff',
  textMuted:   '#c7c4d7',
  textDim:     '#908fa0',
};

export default function ProfileHeader() {
  const { profile, profileImage } = useProfile();
  const { unreadCount } = useNotifications();
  const navigation = useNavigation();
  const badgeAnim = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    if (unreadCount > 0) {
      Animated.spring(badgeAnim, {
        toValue: 1,
        friction: 4,
        tension: 40,
        useNativeDriver: true,
      }).start();
    } else {
      badgeAnim.setValue(0);
    }
  }, [unreadCount, badgeAnim]);

  const initials = profile?.name ? profile.name.charAt(0).toUpperCase() : 'D';

  return (
    <View style={s.header}>
      <TouchableOpacity hitSlop={10} onPress={() => navigation.navigate('AppHub')} style={s.menuBtn}>
        <Feather name="menu" size={24} color={C.textMuted} />
        {unreadCount > 0 ? (
          <Animated.View style={[s.badge, { transform: [{ scale: badgeAnim }] }]}>
            <Text style={s.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
          </Animated.View>
        ) : null}
      </TouchableOpacity>

      <Text style={s.brandTitle}>RIDEXPENSE</Text>

      <TouchableOpacity
        style={s.avatarCircle}
        onPress={() => navigation.navigate('Profile')}
        activeOpacity={0.85}
      >
        {profileImage ? (
          <Image
            source={{ uri: profileImage }}
            style={{ width: 36, height: 36, borderRadius: 18 }}
          />
        ) : (
          <Text style={s.avatarText}>{initials}</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: C.bg,
  },
  menuBtn: {
    width: 28,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#e2e2eb',
    letterSpacing: 1,
    marginLeft: -10, // Slight optical adjustment
  },
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#33343b',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: C.primary,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -10,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: C.bg,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '800',
  },
});