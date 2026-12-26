import React from 'react';
import { Modal, View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';

const C = {
  bg: '#111319',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  tertiary: '#4de082',
  error: '#ffb4ab',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

export default function CloudRestoreModal() {
  const {
    pendingBackupOffer,
    backupActionLoading,
    acceptBackupRestore,
    refuseBackupRestore,
  } = useAuth();

  if (!pendingBackupOffer) return null;

  const { entryCount, profileName, email, deleteAfter } = pendingBackupOffer;
  const deleteDateLabel = deleteAfter
    ? new Date(deleteAfter).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })
    : null;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={s.overlay}>
        <View style={s.card}>
          <View style={s.iconWrap}>
            <Feather name="cloud" size={28} color={C.tertiary} />
          </View>

          <Text style={s.title}>Cloud Backup Found</Text>
          <Text style={s.sub}>
            We found an existing RideXpense backup on{' '}
            <Text style={{ color: C.textPrimary, fontWeight: '600' }}>{email || 'your account'}</Text>.
            {' '}Restoring merges it with any rides already on this phone without overwriting them.
          </Text>

          <View style={s.summaryBox}>
            {profileName ? (
              <View style={s.summaryRow}>
                <Text style={s.summaryLabel}>Profile</Text>
                <Text style={s.summaryVal} numberOfLines={1}>{profileName}</Text>
              </View>
            ) : null}
            <View style={s.summaryRow}>
              <Text style={s.summaryLabel}>Saved Entries</Text>
              <Text style={[s.summaryVal, { color: C.tertiary }]}>
                {entryCount} {entryCount === 1 ? 'entry' : 'entries'}
              </Text>
            </View>
            {deleteDateLabel ? (
              <View style={[s.summaryRow, { marginTop: 6 }]}>
                <Text style={[s.summaryLabel, { color: C.error }]}>Scheduled Deletion</Text>
                <Text style={[s.summaryVal, { color: C.error }]}>{deleteDateLabel}</Text>
              </View>
            ) : null}
          </View>

          <TouchableOpacity
            style={s.primaryBtn}
            activeOpacity={0.85}
            onPress={acceptBackupRestore}
            disabled={backupActionLoading}
          >
            {backupActionLoading ? (
              <ActivityIndicator size="small" color="#0d0096" />
            ) : (
              <Feather name="download-cloud" size={18} color="#0d0096" />
            )}
            <Text style={s.primaryBtnTxt}>Restore Backup</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={s.secondaryBtn}
            activeOpacity={0.8}
            onPress={refuseBackupRestore}
            disabled={backupActionLoading}
          >
            <Text style={s.secondaryBtnTxt}>Don't Use Backup</Text>
          </TouchableOpacity>

          <Text style={s.footnote}>
            If you choose not to restore, this backup will be permanently deleted from your account after 7 days.
          </Text>
        </View>
      </View>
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
    maxWidth: 380,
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
    backgroundColor: 'rgba(77, 224, 130, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: C.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  sub: {
    fontSize: 13,
    color: C.textMuted,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  summaryBox: {
    width: '100%',
    backgroundColor: C.bg,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
    marginBottom: 18,
    gap: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  summaryLabel: {
    fontSize: 12,
    color: C.textDim,
    fontWeight: '600',
  },
  summaryVal: {
    fontSize: 13,
    color: C.textPrimary,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: C.primary,
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 10,
  },
  primaryBtnTxt: {
    color: '#0d0096',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    width: '100%',
    backgroundColor: C.surfaceHigh,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  secondaryBtnTxt: {
    color: C.error,
    fontSize: 14,
    fontWeight: '600',
  },
  footnote: {
    fontSize: 11,
    color: C.textDim,
    textAlign: 'center',
    lineHeight: 16,
  },
});
