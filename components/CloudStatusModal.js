import React from 'react';
import { Modal, View, Text, TouchableOpacity, ActivityIndicator, StyleSheet, Pressable } from 'react-native';
import { Feather } from '@expo/vector-icons';

const C = {
  bg: '#111319',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  secondary: '#a4c9ff',
  tertiary: '#4de082',
  error: '#ffb4ab',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

const TONE_MAP = {
  success: { color: C.tertiary, bg: 'rgba(77, 224, 130, 0.14)', icon: 'check-circle' },
  info:    { color: C.primary,  bg: 'rgba(192, 193, 255, 0.14)', icon: 'cloud' },
  danger:  { color: C.error,    bg: 'rgba(255, 180, 171, 0.14)', icon: 'log-out' },
  error:   { color: C.error,    bg: 'rgba(255, 180, 171, 0.14)', icon: 'alert-circle' },
};

/**
 * Branded RideXpense modal for Cloud Backup notifications, Sync results, and Sign-Out confirmation.
 * Replaces native system Alert.alert popups with a consistent dark-theme card.
 */
export default function CloudStatusModal({
  visible = false,
  tone = 'info',
  icon,
  title = '',
  message = '',
  details = null, // Array<{ label: string, value: string, valueColor?: string }>
  confirmLabel = 'Got It',
  confirmDestructive = false,
  cancelLabel = null,
  loading = false,
  onConfirm,
  onCancel,
}) {
  if (!visible) return null;

  const palette = TONE_MAP[tone] || TONE_MAP.info;
  const iconName = icon || palette.icon;
  const handleDismiss = () => {
    if (loading) return;
    if (onCancel) onCancel();
    else if (onConfirm) onConfirm();
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={handleDismiss}>
      <Pressable style={s.overlay} onPress={handleDismiss}>
        <Pressable style={s.card} onPress={(e) => e.stopPropagation()}>
          <View style={[s.iconWrap, { backgroundColor: palette.bg }]}>
            <Feather name={iconName} size={26} color={palette.color} />
          </View>

          <Text style={s.title}>{title}</Text>
          {message ? <Text style={s.message}>{message}</Text> : null}

          {Array.isArray(details) && details.length > 0 ? (
            <View style={s.detailsBox}>
              {details.map((row, idx) => (
                <View key={`${row.label}-${idx}`} style={s.detailRow}>
                  <Text style={s.detailLabel}>{row.label}</Text>
                  <Text
                    style={[s.detailValue, row.valueColor ? { color: row.valueColor } : null]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {row.value}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={cancelLabel ? s.btnRow : s.btnCol}>
            {cancelLabel ? (
              <TouchableOpacity
                style={[s.secondaryBtn, { flex: 1 }]}
                activeOpacity={0.82}
                onPress={onCancel}
                disabled={loading}
              >
                <Text style={s.secondaryBtnTxt}>{cancelLabel}</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={[
                s.primaryBtn,
                cancelLabel ? { flex: 1 } : { width: '100%' },
                confirmDestructive ? s.destructiveBtn : null,
              ]}
              activeOpacity={0.85}
              onPress={onConfirm}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color={confirmDestructive ? '#5c0006' : '#0d0096'} />
              ) : null}
              <Text style={[s.primaryBtnTxt, confirmDestructive ? s.destructiveBtnTxt : null]}>
                {confirmLabel}
              </Text>
            </TouchableOpacity>
          </View>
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
    paddingHorizontal: 22,
  },
  card: {
    width: '100%',
    maxWidth: 370,
    backgroundColor: C.surface,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
    alignItems: 'center',
  },
  iconWrap: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: C.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 13.5,
    color: C.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  detailsBox: {
    width: '100%',
    backgroundColor: C.bg,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
    marginBottom: 18,
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  detailLabel: {
    fontSize: 12,
    color: C.textDim,
    fontWeight: '600',
  },
  detailValue: {
    fontSize: 13,
    color: C.textPrimary,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
  },
  btnRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  btnCol: {
    width: '100%',
  },
  primaryBtn: {
    backgroundColor: C.primary,
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnTxt: {
    color: '#0d0096',
    fontSize: 15,
    fontWeight: '700',
  },
  destructiveBtn: {
    backgroundColor: C.error,
  },
  destructiveBtnTxt: {
    color: '#5c0006',
  },
  secondaryBtn: {
    backgroundColor: C.surfaceHigh,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnTxt: {
    color: C.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
});
