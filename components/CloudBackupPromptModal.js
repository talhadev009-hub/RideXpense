import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';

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

export default function CloudBackupPromptModal({
  visible,
  onGoogleSignIn,
  onEmailSignIn,
  onDecline,
}) {
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  const handleGoogle = async () => {
    setErr('');
    setSubmitting(true);
    try {
      await onGoogleSignIn?.();
    } catch (e) {
      if (e?.message && e.message !== 'Sign-in cancelled.') {
        setErr(e.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmail = () => {
    if (submitting) return;
    setErr('');
    onEmailSignIn?.();
  };

  const handleDecline = () => {
    if (submitting) return;
    setErr('');
    onDecline?.();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleDecline}
    >
      <Pressable style={s.overlay} onPress={handleDecline}>
        <Pressable style={s.card} onPress={(e) => e.stopPropagation()}>
          <View style={s.iconBadge}>
            <Feather name="upload-cloud" size={28} color={C.primary} />
          </View>

          <Text style={s.title}>Back Up Your Rides?</Text>
          <Text style={s.subtitle}>
            Great first entry! Sign in to automatically back up your income & expenses to the cloud so you never lose your data if you switch or reset your phone.
          </Text>

          {err ? <Text style={s.errText}>{err}</Text> : null}

          <TouchableOpacity
            style={s.googleBtn}
            activeOpacity={0.85}
            onPress={handleGoogle}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#111319" />
            ) : (
              <Ionicons name="logo-google" size={18} color="#111319" />
            )}
            <Text style={s.googleBtnTxt}>Continue with Google</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={s.emailBtn}
            activeOpacity={0.85}
            onPress={handleEmail}
            disabled={submitting}
          >
            <Feather name="mail" size={16} color={C.primary} />
            <Text style={s.emailBtnTxt}>Sign In with Email</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={s.declineBtn}
            activeOpacity={0.7}
            onPress={handleDecline}
            disabled={submitting}
          >
            <Text style={s.declineTxt}>Not Now — Keep Local Only</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: C.surface,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
    alignItems: 'center',
  },
  iconBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(192, 193, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(192, 193, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: C.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    color: C.textMuted,
    textAlign: 'center',
    marginBottom: 20,
  },
  errText: {
    color: C.error,
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 12,
  },
  googleBtn: {
    width: '100%',
    backgroundColor: '#ffffff',
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 10,
  },
  googleBtnTxt: {
    color: '#111319',
    fontSize: 14.5,
    fontWeight: '700',
  },
  emailBtn: {
    width: '100%',
    backgroundColor: C.surfaceHigh,
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(192, 193, 255, 0.22)',
  },
  emailBtnTxt: {
    color: C.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  declineBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  declineTxt: {
    color: C.textDim,
    fontSize: 13,
    fontWeight: '600',
  },
});
