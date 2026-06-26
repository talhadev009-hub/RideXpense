import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  SectionList,
  Animated,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useNotifications } from '../context/NotificationContext';
import {
  buildNotificationSections,
  formatNotificationTimestamp,
  isNotificationActive,
  NOTIFICATION_TYPE,
} from '../utils/notifications';

const C = {
  bg: '#111319',
  surfaceLow: '#191b22',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  tertiary: '#4de082',
  error: '#ffb4ab',
  secondary: '#a4c9ff',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

function getVisuals(notification) {
  switch (notification.type) {
    case NOTIFICATION_TYPE.insight:
      return {
        icon: 'bar-chart-2',
        accent: C.primary,
        softBg: 'rgba(192, 193, 255, 0.14)',
      };
    case NOTIFICATION_TYPE.reminder:
      return {
        icon: 'clock',
        accent: C.tertiary,
        softBg: 'rgba(77, 224, 130, 0.14)',
      };
    case NOTIFICATION_TYPE.system:
    default:
      return {
        icon: 'settings',
        accent: C.secondary,
        softBg: 'rgba(164, 201, 255, 0.14)',
      };
  }
}

const NotificationCard = React.memo(function NotificationCard({
  notification,
  index,
  onPress,
  isScrollLocked,
}) {
  const visuals = getVisuals(notification);
  const startPoint = useRef({ x: 0, y: 0 });
  const movedRef = useRef(false);
  const TAP_MOVE_LIMIT = 10;

  const handlePressIn = useCallback((event) => {
    const { pageX = 0, pageY = 0 } = event.nativeEvent;
    startPoint.current = { x: pageX, y: pageY };
    movedRef.current = false;
  }, []);

  const handleTouchMove = useCallback((event) => {
    const { pageX = 0, pageY = 0 } = event.nativeEvent;
    const dx = Math.abs(pageX - startPoint.current.x);
    const dy = Math.abs(pageY - startPoint.current.y);
    if (dx > TAP_MOVE_LIMIT || dy > TAP_MOVE_LIMIT) {
      movedRef.current = true;
    }
  }, []);

  const handlePress = useCallback(() => {
    if (movedRef.current || isScrollLocked()) return;
    onPress(notification);
  }, [isScrollLocked, notification, onPress]);

  return (
    <View>
      <Pressable
        onPressIn={handlePressIn}
        onTouchMove={handleTouchMove}
        onPress={handlePress}
        style={[
          s.card,
          notification.read ? s.cardRead : s.cardUnread,
        ]}
      >
        <View style={[s.iconWrap, { backgroundColor: visuals.softBg }]}>
          <Feather name={visuals.icon} size={18} color={visuals.accent} />
        </View>

        <View style={s.cardBody}>
          <View style={s.cardTopRow}>
            <Text style={s.cardTitle}>{notification.title}</Text>
            {!notification.read && <View style={s.unreadDot} />}
          </View>
          <Text style={s.cardMessage}>{notification.message}</Text>
          <View style={s.cardFooter}>
            <Text style={s.cardTimestamp}>{formatNotificationTimestamp(notification.createdAt)}</Text>
            {notification.ctaLabel ? (
              <View style={[s.ctaButton, { borderColor: `${visuals.accent}40` }]}>
                <Text style={[s.ctaText, { color: visuals.accent }]}>{notification.ctaLabel}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
    </View>
  );
});

function EmptyState() {
  return (
    <View style={s.emptyWrap}>
      <View style={s.emptyIconWrap}>
        <Feather name="bell-off" size={28} color={C.primary} />
      </View>
      <Text style={s.emptyTitle}>You're all caught up.</Text>
      <Text style={s.emptySub}>
        Insights, reminders and updates will appear here.
      </Text>
    </View>
  );
}

export default function NotificationsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const {
    notifications,
    hydrated,
    completeNotification,
    markAsRead,
    markAllAsRead,
    markNotificationViewed,
    refreshNotifications,
    clearAllNotifications,
  } = useNotifications();
  const [showClearModal, setShowClearModal] = React.useState(false);
  const isScrolling = useRef(false);
  const scrollUnlockTimer = useRef(null);

  const lockScrollInteractions = useCallback(() => {
    if (scrollUnlockTimer.current) clearTimeout(scrollUnlockTimer.current);
    isScrolling.current = true;
  }, []);

  const releaseScrollInteractions = useCallback(() => {
    if (scrollUnlockTimer.current) clearTimeout(scrollUnlockTimer.current);
    scrollUnlockTimer.current = setTimeout(() => {
      isScrolling.current = false;
    }, 140);
  }, []);

  useEffect(() => () => {
    if (scrollUnlockTimer.current) clearTimeout(scrollUnlockTimer.current);
  }, []);

  useEffect(() => {
    refreshNotifications(undefined, { reason: 'notification-center' }).catch(() => {});
  }, [refreshNotifications]);

  const sections = useMemo(
    () => buildNotificationSections(notifications),
    [notifications],
  );

  const centerStats = useMemo(() => {
    const active = notifications.filter(isNotificationActive).length;
    const history = Math.max(0, notifications.length - active);
    return { active, history };
  }, [notifications]);

  const canMarkAllAsRead = useMemo(
    () => notifications.some((notification) => notification.type !== NOTIFICATION_TYPE.reminder && !notification.read),
    [notifications],
  );

  const openNotification = useCallback(async (notification) => {
    if (!notification.actionTarget) return;

    // Insight notifications → dedicated detail screen
    // Catches both new (actionTarget: 'InsightDetail') and legacy (actionTarget: 'Reports') insight notifications
    if (notification.type === NOTIFICATION_TYPE.insight) {
      await markNotificationViewed(notification.id);
      navigation.navigate('InsightDetail', {
        title: notification.title,
        message: notification.message,
        subtype: notification.subtype,
        ...notification.actionParams,
      });
    } else if (notification.actionTarget === 'ExportCenter') {
      if (notification.type === NOTIFICATION_TYPE.reminder) {
        await completeNotification(notification.id);
      } else {
        await markAsRead(notification.id);
      }
      navigation.navigate('ExportCenter', {
        ...notification.actionParams,
        _sourceNotificationId: notification.id,
      });
    } else {
      // Reminder/system notifications → route through tab system
      if (notification.type === NOTIFICATION_TYPE.reminder) {
        await completeNotification(notification.id);
      } else {
        await markAsRead(notification.id);
      }
      navigation.navigate('Main', {
        screen: notification.actionTarget,
        params: {
          ...notification.actionParams,
          _sourceNotificationId: notification.id,
        },
      });
    }
  }, [completeNotification, markAsRead, markNotificationViewed, navigation]);

  const renderItem = useCallback(
    ({ item, index }) => (
      <NotificationCard
        notification={item}
        index={index}
        onPress={openNotification}
        isScrollLocked={() => isScrolling.current}
      />
    ),
    [openNotification],
  );

  const renderSectionHeader = useCallback(
    ({ section }) => <Text style={s.sectionTitle}>{section.title}</Text>,
    [],
  );

  const keyExtractor = useCallback((item) => String(item.id), []);

  return (
    <View style={[s.safeArea, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.headerIconBtn} hitSlop={10}>
          <Feather name="arrow-left" size={22} color={C.textPrimary} />
        </TouchableOpacity>

        <View style={s.headerCenter}>
          <Text style={s.headerTitle} numberOfLines={1} adjustsFontSizeToFit>Notification Center</Text>
          <Text style={s.headerSub} numberOfLines={1}>
            {notifications.length ? `${centerStats.active} active • ${centerStats.history} history` : 'Local notification history'}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {canMarkAllAsRead && (
            <TouchableOpacity onPress={markAllAsRead} style={s.markAllBtn} activeOpacity={0.85}>
              <Text style={s.markAllText} numberOfLines={1}>Mark all</Text>
            </TouchableOpacity>
          )}
          {notifications.length > 0 && (
            <TouchableOpacity onPress={() => setShowClearModal(true)} style={[s.headerIconBtn, { width: 36, height: 36, borderColor: 'rgba(255, 180, 171, 0.2)', backgroundColor: 'rgba(255, 180, 171, 0.05)' }]} activeOpacity={0.7}>
              <Feather name="trash-2" size={16} color={C.error} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {hydrated ? (
        <SectionList
          sections={sections}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          renderSectionHeader={renderSectionHeader}
          ListEmptyComponent={EmptyState}
          onScrollBeginDrag={lockScrollInteractions}
          onMomentumScrollBegin={lockScrollInteractions}
          onScrollEndDrag={releaseScrollInteractions}
          onMomentumScrollEnd={releaseScrollInteractions}
          stickySectionHeadersEnabled={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={sections.length ? s.listContent : s.emptyContent}
          removeClippedSubviews={true}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
        />
      ) : (
        <View style={s.loadingWrap}>
          <ActivityIndicator size="small" color={C.primary} />
          <Text style={s.loadingText}>Loading notifications...</Text>
        </View>
      )}

      {/* Clear All Confirmation Modal */}
      <Modal visible={showClearModal} transparent animationType="fade">
        <Pressable style={s.modalOverlay} onPress={() => setShowClearModal(false)}>
          <Pressable style={s.modalCard} onPress={e => e.stopPropagation()}>
            <Text style={[s.modalTitle, { color: C.error }]}>Clear History?</Text>
            <Text style={s.modalSub}>This will permanently delete all stored notification history.</Text>
            
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                onPress={() => setShowClearModal(false)}
              >
                <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: C.error, flex: 1 }]}
                onPress={async () => {
                  setShowClearModal(false);
                  await clearAllNotifications();
                }}
              >
                <Text style={{ color: '#5c0006', fontWeight: '700' }}>Clear All</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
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
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: '#2a2c33',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: C.textPrimary,
  },
  headerSub: {
    marginTop: 2,
    fontSize: 12,
    color: C.textDim,
  },
  markAllBtn: {
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(192, 193, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(192, 193, 255, 0.16)',
  },
  markAllText: {
    color: C.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 74,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 110,
  },
  emptyContent: {
    flexGrow: 1,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: C.textDim,
    fontSize: 13,
    fontWeight: '600',
  },
  sectionTitle: {
    marginTop: 16,
    marginBottom: 10,
    marginLeft: 4,
    color: C.textDim,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    borderRadius: 22,
    padding: 16,
    marginBottom: 12,
    backgroundColor: C.surface,
    borderWidth: 1,
  },
  cardUnread: {
    borderColor: 'rgba(192, 193, 255, 0.24)',
    shadowColor: '#c0c1ff',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  cardRead: {
    borderColor: '#2a2c33',
    opacity: 0.86,
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    flexShrink: 1,
    color: C.textPrimary,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  unreadDot: {
    marginTop: 7,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.primary,
  },
  cardMessage: {
    marginTop: 6,
    color: C.textMuted,
    fontSize: 13,
    lineHeight: 20,
    flexShrink: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    marginTop: 14,
    gap: 10,
  },
  cardTimestamp: {
    color: C.textDim,
    fontSize: 12,
    fontWeight: '600',
  },
  ctaButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderWidth: 1,
  },
  ctaText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyIconWrap: {
    width: 70,
    height: 70,
    borderRadius: 35,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(192, 193, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(192, 193, 255, 0.18)',
  },
  emptyTitle: {
    marginTop: 18,
    color: C.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },
  emptySub: {
    marginTop: 8,
    color: C.textDim,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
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
    lineHeight: 20,
  },
  modalBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
});
