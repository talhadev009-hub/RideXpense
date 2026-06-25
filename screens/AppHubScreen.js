import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useNotifications } from '../context/NotificationContext';

const C = {
  bg: '#0f1117',
  surface: '#1e1f26',
  surfaceLow: '#191b22',
  border: '#2a2c33',
  primary: '#c0c1ff',
  tertiary: '#4de082',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

const FUTURE_BADGE = 'Soon';

function buildMenuItems(unreadCount) {
  return [
    {
      id: 'notifications',
      icon: 'bell',
      title: 'Notifications',
      subtitle: unreadCount > 0 ? `${unreadCount} unread items in your local center` : 'Insights, reminders, and notification history',
      accent: C.primary,
      target: 'Notifications',
      badge: unreadCount > 0 ? (unreadCount > 9 ? '9+' : String(unreadCount)) : null,
    },
    {
      id: 'feedback',
      icon: 'message-square',
      title: 'Feedback',
      subtitle: 'Share ideas to improve the app experience',
      accent: C.tertiary,
      target: 'UtilityInfo',
      params: { type: 'feedback' },
    },
    {
      id: 'rate-app',
      icon: 'star',
      title: 'Rate App',
      subtitle: 'Prepare your store review and rating workflow',
      accent: '#fbbf24',
      target: 'UtilityInfo',
      params: { type: 'rate-app' },
    },
    {
      id: 'support',
      icon: 'life-buoy',
      title: 'Support',
      subtitle: 'Get help, troubleshooting, and support guidance',
      accent: '#a4c9ff',
      target: 'UtilityInfo',
      params: { type: 'support' },
    },
    {
      id: 'about',
      icon: 'info',
      title: 'About',
      subtitle: 'App version, privacy, and product overview',
      accent: '#ffb4ab',
      target: 'UtilityInfo',
      params: { type: 'about' },
    },
    {
      id: 'export',
      icon: 'download',
      title: 'Export Center',
      subtitle: 'Create and share monthly reports',
      accent: C.primary,
      target: 'ExportCenter',
    },
    {
      id: 'backup',
      icon: 'database',
      title: 'Backup / Restore',
      subtitle: 'Local backup and cloud restore architecture is prepared',
      accent: C.textDim,
      disabled: true,
      badge: FUTURE_BADGE,
    },
  ];
}

const HubItem = React.memo(function HubItem({ item, index, onPress }) {
  return (
    <View>
      <TouchableOpacity
        activeOpacity={item.disabled ? 1 : 0.9}
        onPress={() => onPress(item)}
        disabled={item.disabled}
        style={[s.card, item.disabled && s.cardDisabled]}
      >
        <View style={[s.iconWrap, { backgroundColor: `${item.accent}18` }]}>
          <Feather name={item.icon} size={18} color={item.accent} />
        </View>

        <View style={s.cardBody}>
          <View style={s.cardTopRow}>
            <Text style={s.cardTitle}>{item.title}</Text>
            {item.badge ? (
              <View style={[s.badge, item.disabled ? s.badgeMuted : null]}>
                <Text style={[s.badgeText, item.disabled ? s.badgeTextMuted : null]}>{item.badge}</Text>
              </View>
            ) : null}
          </View>
          <Text style={s.cardSubtitle}>{item.subtitle}</Text>
        </View>

        {!item.disabled ? <Feather name="chevron-right" size={18} color={C.textDim} /> : null}
      </TouchableOpacity>
    </View>
  );
});


export default function AppHubScreen({ navigation }) {
  const { unreadCount } = useNotifications();
  const items = useMemo(() => buildMenuItems(unreadCount), [unreadCount]);
  const isNavigating = useRef(false);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      isNavigating.current = false;
    });
    return unsubscribe;
  }, [navigation]);

  const handleItemPress = useCallback((item) => {
    if (!item.target || isNavigating.current) return;
    isNavigating.current = true;
    navigation.navigate(item.target, item.params);
    setTimeout(() => { isNavigating.current = false; }, 600);
  }, [navigation]);

  const renderItem = useCallback(
    ({ item, index }) => <HubItem item={item} index={index} onPress={handleItemPress} />,
    [handleItemPress],
  );

   return (
    <SafeAreaView style={s.safeArea}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.headerBtn} hitSlop={10}>
          <Feather name="arrow-left" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <Text style={s.headerTitle}>Options</Text>
          <Text style={s.headerSub}>Manage your app experience</Text>
        </View>
      </View>

        <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={s.listContent}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews
        initialNumToRender={7}
        maxToRenderPerBatch={7}
        windowSize={7}
        ListFooterComponent={(
          <View style={s.footerNote}>
            <Text style={s.footerText}>
              This hub is local-first today and structured to grow into export, backup, sync, and multi-device tools later.
            </Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: C.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 12,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.border,
  },
  headerCenter: {
    flex: 1,
  },
  headerTitle: {
      color: C.textPrimary,
    fontSize: 24,
    fontWeight: '800',
  },
  headerSub: {
    marginTop: 3,
    color: C.textDim,
    fontSize: 12,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 110,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    marginBottom: 12,
    borderRadius: 22,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  cardDisabled: {
    opacity: 0.72,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    color: C.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  cardSubtitle: {
    marginTop: 5,
    color: C.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
   badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 11,
    backgroundColor: 'rgba(192, 193, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(192, 193, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeMuted: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderColor: 'rgba(255,255,255,0.06)',
  },
  badgeText: {
    color: C.primary,
    fontSize: 11,
    fontWeight: '800',
  },
  badgeTextMuted: {
    color: C.textDim,
  },
  footerNote: {
    marginTop: 6,
    paddingHorizontal: 6,
  },
  footerText: {
    color: C.textDim,
    fontSize: 12,
    lineHeight: 18,
  },
});
