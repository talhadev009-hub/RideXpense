import React, { useRef, useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Pressable,
  Animated,
  PanResponder,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

const C = {
  bg: '#111319',
  surface: '#1e1f26',
  surfaceLow: '#191b22',
  border: '#282a30',
  primary: '#c0c1ff',
  income: '#4de082',
  error: '#ffb4ab',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

function getMonthName(year, monthIndex) {
  return new Date(year, monthIndex, 1).toLocaleString('en', { month: 'short' });
}

/**
 * Isolated local-state Export History modal + Clear History confirmation.
 * Keeps PanResponder, Animated.Value, and clear-modal state completely out of ExportScreen.
 */
const ExportHistoryModal = React.memo(function ExportHistoryModal({
  visible,
  onClose,
  exportHistory = [],
  onClearHistory,
}) {
  const [showClearModal, setShowClearModal] = useState(false);
  const historyPanY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      historyPanY.setValue(0);
    } else {
      setShowClearModal(false);
    }
  }, [visible, historyPanY]);

  const historyPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: (_, gestureState) =>
        gestureState.dy > 5 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx),
      onMoveShouldSetPanResponder: (_, gestureState) =>
        gestureState.dy > 5 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx),
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          historyPanY.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 120 || gestureState.vy > 1.2) {
          Animated.timing(historyPanY, {
            toValue: 800,
            duration: 250,
            useNativeDriver: true,
          }).start(() => {
            onClose?.();
          });
        } else {
          Animated.spring(historyPanY, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 8,
          }).start();
        }
      },
    })
  ).current;

  const handleClearConfirm = async () => {
    await onClearHistory?.();
    setShowClearModal(false);
  };

  return (
    <>
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <Animated.View style={[s.historyModalContainer, { transform: [{ translateY: historyPanY }] }]}>
          <SafeAreaView style={{ flex: 1 }}>
            <View style={s.historyModalHeader} {...historyPanResponder.panHandlers}>
              <View style={{ alignItems: 'center', marginBottom: 16 }}>
                <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.15)' }} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={s.historyModalTitle}>Report History</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                  {exportHistory.length > 0 && (
                    <TouchableOpacity onPress={() => setShowClearModal(true)} hitSlop={10} style={{ padding: 4 }}>
                      <Text style={{ color: C.error, fontSize: 13, fontWeight: '700' }}>Clear</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={s.historyModalCloseBtn} onPress={onClose}>
                    <Feather name="x" size={20} color={C.textPrimary} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <ScrollView style={s.historyModalScroll} contentContainerStyle={s.historyModalContent}>
              {exportHistory.length === 0 ? (
                <View style={s.historyEmptyState}>
                  <Feather name="clock" size={32} color={C.textDim} style={{ marginBottom: 16 }} />
                  <Text style={s.historyEmptyText}>No export history yet.</Text>
                </View>
              ) : (
                <View style={s.historyListWrap}>
                  {exportHistory.map((item) => {
                    const d = new Date(item.date);
                    const formattedDate = `${d.getDate()} ${getMonthName(d.getFullYear(), d.getMonth())} ${d.getFullYear()}`;
                    const isPdf = item.actionType === 'PDF';
                    return (
                      <View key={item.id} style={s.historyCard}>
                        <View style={s.historyCardLeft}>
                          <Text style={s.historyCardTitle}>
                            {item.monthLabel} {isPdf ? 'Detailed Report' : 'Summary Report'}
                          </Text>
                          <Text style={s.historyCardType}>{item.actionType}</Text>
                          <Text style={s.historyCardDate}>Generated {formattedDate}</Text>
                        </View>
                        <View style={s.historyCardRight}>
                          <View
                            style={[
                              s.historyStatusPill,
                              { backgroundColor: item.status === 'Success' ? `${C.income}15` : `${C.error}15` },
                            ]}
                          >
                            <Text
                              style={[
                                s.historyStatusText,
                                { color: item.status === 'Success' ? C.income : C.error },
                              ]}
                            >
                              {item.status}
                            </Text>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </Modal>

      {/* Clear All Confirmation Modal */}
      <Modal visible={showClearModal} transparent animationType="fade" onRequestClose={() => setShowClearModal(false)}>
        <Pressable style={s.modalOverlay} onPress={() => setShowClearModal(false)}>
          <Pressable style={s.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={[s.modalTitle, { color: C.error }]}>Clear History?</Text>
            <Text style={s.modalSub}>This will permanently delete all stored report generation history.</Text>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                onPress={() => setShowClearModal(false)}
              >
                <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: C.error, flex: 1 }]}
                onPress={handleClearConfirm}
              >
                <Text style={{ color: '#5c0006', fontWeight: '700' }}>Clear All</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
});

export default ExportHistoryModal;

const s = StyleSheet.create({
  historyModalContainer: {
    flex: 1,
    backgroundColor: C.bg,
  },
  historyModalHeader: {
    backgroundColor: C.bg,
    width: '100%',
    paddingHorizontal: 18,
    paddingTop: 24,
    paddingBottom: 24,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  historyModalTitle: {
    color: C.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  historyModalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyModalScroll: {
    flex: 1,
  },
  historyModalContent: {
    padding: 18,
    paddingBottom: 40,
  },
  historyEmptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  historyEmptyText: {
    color: C.textDim,
    fontSize: 14,
    fontWeight: '600',
  },
  historyListWrap: {
    gap: 16,
  },
  historyCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 20,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  historyCardLeft: {
    flex: 1,
    paddingRight: 16,
  },
  historyCardTitle: {
    color: C.textPrimary,
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  historyCardType: {
    color: C.primary,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 6,
  },
  historyCardDate: {
    color: C.textDim,
    fontSize: 12,
    fontWeight: '500',
  },
  historyCardRight: {
    alignItems: 'flex-end',
  },
  historyStatusPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  historyStatusText: {
    fontSize: 12,
    fontWeight: '800',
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
