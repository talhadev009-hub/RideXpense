import React, { useState, useEffect } from 'react';
import {
  Modal,
  Pressable,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';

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

/**
 * Isolated local-state modal for Reset All Data & DEVMODE dummy data seeding.
 */
const ResetDataModal = React.memo(function ResetDataModal({
  visible,
  onClose,
  user,
  vehicle,
  onReset,
  onSeedDummyData,
  onClearDummyData,
}) {
  const [resetStep, setResetStep] = useState(1);
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setResetStep(1);
    setConfirmText('');
    setLoading(false);
  }, [visible]);

  if (!visible) return null;

  const runAction = async (fn) => {
    if (loading) return;
    try {
      setLoading(true);
      await fn?.();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => !loading && onClose?.()}>
      <Pressable style={s.modalOverlay} onPress={() => !loading && onClose?.()}>
        <Pressable style={s.modalCard} onPress={(e) => e.stopPropagation()}>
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
              <Text style={[s.modalSub, { color: C.textPrimary, fontWeight: '600', marginBottom: 8 }]}>
                This will clear all local data on this phone.
              </Text>
              <Text style={{ color: C.tertiary, fontSize: 12, lineHeight: 18, marginBottom: 8 }}>
                {user
                  ? 'Your cloud backup will remain safe. Sign in again after resetting to restore it or start fresh.'
                  : 'Tip: Sign in to Cloud Backup first if you want to restore your rides later.'}
              </Text>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                <TouchableOpacity
                  style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                  onPress={onClose}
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
                placeholder="RESET"
                placeholderTextColor={C.textDim}
                autoCapitalize="none"
                editable={!loading}
              />

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                <TouchableOpacity
                  style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                  onPress={onClose}
                  disabled={loading}
                >
                  <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    s.modalBtn,
                    {
                      backgroundColor: confirmText.trim() === 'DEVMODE' ? C.primary : C.error,
                      flex: 1,
                    },
                  ]}
                  onPress={() => {
                    if (confirmText.trim() === 'DEVMODE') {
                      setResetStep('dev');
                    } else if (confirmText === 'RESET') {
                      setResetStep(3);
                    }
                  }}
                  disabled={confirmText !== 'RESET' && confirmText.trim() !== 'DEVMODE'}
                >
                  <Text
                    style={{
                      color:
                        confirmText.trim() === 'DEVMODE'
                          ? '#0d0096'
                          : confirmText === 'RESET'
                            ? '#5c0006'
                            : C.textMuted,
                      fontWeight: '700',
                    }}
                  >
                    Continue
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {resetStep === 'dev' && (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={[s.modalTitle, { marginBottom: 0 }]}>Developer Mode</Text>
                <View style={{ backgroundColor: 'rgba(192, 193, 255, 0.16)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                  <Text style={{ color: C.primary, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 }}>TEST DATA</Text>
                </View>
              </View>
              <Text style={s.modalSub}>
                Populate 6 months of realistic income & expense entries (including today) across all categories & notes.
              </Text>

              <TouchableOpacity
                style={s.devBtn}
                activeOpacity={0.8}
                disabled={loading}
                onPress={() => runAction(() => onSeedDummyData?.(false))}
              >
                <Feather name="database" size={18} color={C.tertiary} />
                <View style={{ flex: 1 }}>
                  <Text style={s.devBtnText}>
                    Seed 6 Months ({vehicle === 'bike' ? 'Bike' : 'Car'})
                  </Text>
                  <Text style={{ fontSize: 11, color: C.textDim, marginTop: 2 }}>
                    Earnings, Bonus, Fuel, Food, Maintenance & {vehicle === 'bike' ? 'Puncture' : 'Car Wash'}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={s.devBtn}
                activeOpacity={0.8}
                disabled={loading}
                onPress={() => runAction(() => onSeedDummyData?.(true))}
              >
                <MaterialCommunityIcons name="car-multiple" size={18} color={C.secondary} />
                <View style={{ flex: 1 }}>
                  <Text style={s.devBtnText}>Seed 6 Months (Car + Bike)</Text>
                  <Text style={{ fontSize: 11, color: C.textDim, marginTop: 2 }}>
                    Mixed Car & Bike months + unlocks History vehicle filter
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.devBtn, { borderColor: `${C.error}40` }]}
                activeOpacity={0.8}
                disabled={loading}
                onPress={() => runAction(() => onClearDummyData?.())}
              >
                <Feather name="trash-2" size={18} color={C.error} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.devBtnText, { color: C.error }]}>Clear Dummy Data Only</Text>
                  <Text style={{ fontSize: 11, color: C.textDim, marginTop: 2 }}>
                    Removes test entries while keeping your real entries
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: '#282a30', marginTop: 8 }]}
                onPress={onClose}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator size="small" color={C.primary} />
                ) : (
                  <Text style={{ color: C.textMuted, fontWeight: '600' }}>Close</Text>
                )}
              </TouchableOpacity>
            </>
          )}

          {resetStep === 3 && (
            <>
              <Text style={[s.modalTitle, { color: C.error }]}>Are you absolutely sure?</Text>
              <Text style={s.modalSub}>RideXpense will return to its first-install state.</Text>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                <TouchableOpacity
                  style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                  onPress={onClose}
                  disabled={loading}
                >
                  <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.modalBtn, { backgroundColor: C.error, flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 8 }]}
                  onPress={() => runAction(() => onReset?.())}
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
  );
});

export default ResetDataModal;

const s = StyleSheet.create({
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
