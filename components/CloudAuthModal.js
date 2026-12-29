import React, { useState, useEffect, useRef } from 'react';
import {
  Modal,
  Pressable,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  StyleSheet,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';

const C = {
  bg: '#111319',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  secondary: '#a4c9ff',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
  error: '#ffb4ab',
};

/**
 * Isolated local-state Cloud Sign-In / Sign-Up modal.
 * Keeping all text input state local prevents re-rendering ProfileScreen on every keystroke.
 */
const CloudAuthModal = React.memo(function CloudAuthModal({
  visible,
  onClose,
  profile,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  sendPasswordReset,
  showCloudDialog,
}) {
  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [authFullName, setAuthFullName] = useState('');
  const passwordInputRef = useRef(null);
  const confirmPasswordInputRef = useRef(null);

  const togglePasswordVisibility = (inputRef, setter) => {
    const wasFocused = Boolean(inputRef.current?.isFocused?.());
    if (Platform.OS === 'android' && wasFocused) {
      inputRef.current?.blur?.();
    }
    setter((v) => !v);
    if (Platform.OS === 'android' && wasFocused) {
      setTimeout(() => {
        inputRef.current?.focus?.();
      }, 40);
    }
  };
  const [authPhone, setAuthPhone] = useState('');
  const [authCity, setAuthCity] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [showAuthConfirmPassword, setShowAuthConfirmPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authErr, setAuthErr] = useState('');

  useEffect(() => {
    if (!visible) return;
    setAuthMode('signin');
    setAuthFullName(profile?.name && profile.name !== 'Driver' ? profile.name : '');
    setAuthPhone(profile?.phone || '');
    setAuthCity(profile?.city || '');
    setAuthEmail('');
    setAuthPassword('');
    setAuthConfirmPassword('');
    setShowAuthPassword(false);
    setShowAuthConfirmPassword(false);
    setAuthErr('');
  }, [visible, profile?.name, profile?.phone, profile?.city]);

  if (!visible) return null;

  const handleGoogleSignIn = async () => {
    setAuthErr('');
    setAuthSubmitting(true);
    try {
      await signInWithGoogle();
      onClose?.();
    } catch (e) {
      if (e?.message && e.message !== 'Sign-in cancelled.') {
        setAuthErr(e.message);
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleEmailAuth = async () => {
    setAuthErr('');
    const cleanEmail = authEmail.trim();
    if (!cleanEmail || !authPassword) {
      setAuthErr('Please enter your email and password.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthErr('Please enter a valid email address.');
      return;
    }
    if (authMode === 'signup') {
      const cleanName = authFullName.replace(/\s{2,}/g, ' ').trim();
      if (!cleanName || !/[A-Za-z]/.test(cleanName)) {
        setAuthErr('Please enter your full name.');
        return;
      }
      if (authPassword.length < 6) {
        setAuthErr('Password should be at least 6 characters.');
        return;
      }
      if (authPassword !== authConfirmPassword) {
        setAuthErr('Passwords do not match.');
        return;
      }
    }
    setAuthSubmitting(true);
    try {
      if (authMode === 'signup') {
        await signUpWithEmail(cleanEmail, authPassword, {
          name: authFullName,
          phone: authPhone,
          city: authCity,
        });
      } else {
        await signInWithEmail(cleanEmail, authPassword);
      }
      // Dismiss keyboard and close form so Android Autofill / Google Password Manager prompts to save credentials
      Keyboard.dismiss();
      onClose?.();
    } catch (e) {
      setAuthErr(e?.message || 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    setAuthErr('');
    const cleanEmail = authEmail.trim();
    if (!cleanEmail) {
      setAuthErr('Enter your email above first, then tap Forgot.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthErr('Please enter a valid email address.');
      return;
    }
    setAuthSubmitting(true);
    try {
      await sendPasswordReset(cleanEmail);
      onClose?.();
      showCloudDialog?.({
        tone: 'info',
        icon: 'mail',
        title: 'Check Your Inbox',
        message: `If an account is registered with ${cleanEmail}, a password reset link has been sent. Please check your inbox and spam folder.`,
        confirmLabel: 'Got It',
      });
    } catch (e) {
      setAuthErr(e?.message || 'Could not send reset email.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => !authSubmitting && onClose?.()}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={s.modalOverlay} onPress={() => !authSubmitting && onClose?.()}>
          <Pressable style={[s.modalCard, { maxHeight: '86%' }]} onPress={(e) => e.stopPropagation()}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={s.modalTitle}>
                {authMode === 'signup' ? 'Create Backup Account' : 'Cloud Backup Sign In'}
              </Text>
              <Text style={s.modalSub}>
                {authMode === 'signup'
                  ? 'Create your account to safely back up your rides and profile.'
                  : 'Sign in to sync or restore your rides across devices.'}
              </Text>

              <TouchableOpacity
                style={[s.modalBtn, { backgroundColor: '#ffffff', flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 14 }]}
                onPress={handleGoogleSignIn}
                disabled={authSubmitting}
              >
                <Ionicons name="logo-google" size={18} color="#111319" />
                <Text style={{ color: '#111319', fontWeight: '700', fontSize: 14 }}>Continue with Google</Text>
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
                <View style={{ flex: 1, height: 1, backgroundColor: C.surfaceHigh }} />
                <Text style={{ color: C.textDim, fontSize: 12, marginHorizontal: 10 }}>or with email</Text>
                <View style={{ flex: 1, height: 1, backgroundColor: C.surfaceHigh }} />
              </View>

              {authMode === 'signup' && (
                <>
                  <TextInput
                    style={[s.modalInput, { marginBottom: 10 }]}
                    value={authFullName}
                    onChangeText={setAuthFullName}
                    placeholder="Full name"
                    placeholderTextColor={C.textDim}
                    autoCapitalize="words"
                    autoComplete="name"
                    textContentType="name"
                    importantForAutofill="yes"
                    maxLength={25}
                    editable={!authSubmitting}
                  />
                  <TextInput
                    style={[s.modalInput, { marginBottom: 10 }]}
                    value={authPhone}
                    onChangeText={setAuthPhone}
                    placeholder="Phone number (optional)"
                    placeholderTextColor={C.textDim}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                    importantForAutofill="yes"
                    maxLength={20}
                    editable={!authSubmitting}
                  />
                  <TextInput
                    style={[s.modalInput, { marginBottom: 10 }]}
                    value={authCity}
                    onChangeText={setAuthCity}
                    placeholder="City (optional, e.g. Lahore)"
                    placeholderTextColor={C.textDim}
                    autoCapitalize="words"
                    maxLength={40}
                    editable={!authSubmitting}
                  />
                </>
              )}

              <TextInput
                style={[s.modalInput, { marginBottom: 10 }]}
                value={authEmail}
                onChangeText={setAuthEmail}
                placeholder="Email address"
                placeholderTextColor={C.textDim}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="email"
                textContentType={authMode === 'signin' ? 'username' : 'emailAddress'}
                importantForAutofill="yes"
                editable={!authSubmitting}
              />

              <View style={[s.passwordInputWrap, { marginBottom: authMode === 'signup' ? 10 : 8 }]}>
                <TextInput
                  ref={passwordInputRef}
                  style={s.passwordInputField}
                  value={authPassword}
                  onChangeText={setAuthPassword}
                  placeholder="Password (min 6 characters)"
                  placeholderTextColor={C.textDim}
                  secureTextEntry={!showAuthPassword}
                  keyboardType={showAuthPassword && Platform.OS === 'android' ? 'visible-password' : 'default'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                  autoComplete={showAuthPassword && Platform.OS === 'android' ? 'off' : (authMode === 'signup' ? 'password-new' : 'password')}
                  textContentType={showAuthPassword && Platform.OS === 'android' ? 'none' : (authMode === 'signup' ? 'newPassword' : 'password')}
                  importantForAutofill={showAuthPassword && Platform.OS === 'android' ? 'no' : 'yes'}
                  editable={!authSubmitting}
                  onSubmitEditing={authMode === 'signin' ? handleEmailAuth : undefined}
                />
                <TouchableOpacity
                  style={s.passwordEyeBtn}
                  onPress={() => togglePasswordVisibility(passwordInputRef, setShowAuthPassword)}
                  hitSlop={10}
                  disabled={authSubmitting}
                >
                  <Feather name={showAuthPassword ? 'eye-off' : 'eye'} size={18} color={C.textDim} />
                </TouchableOpacity>
              </View>

              {authMode === 'signup' && (
                <View style={[s.passwordInputWrap, { marginBottom: 8 }]}>
                  <TextInput
                    ref={confirmPasswordInputRef}
                    style={s.passwordInputField}
                    value={authConfirmPassword}
                    onChangeText={setAuthConfirmPassword}
                    placeholder="Confirm password"
                    placeholderTextColor={C.textDim}
                    secureTextEntry={!showAuthConfirmPassword}
                    keyboardType={showAuthConfirmPassword && Platform.OS === 'android' ? 'visible-password' : 'default'}
                    autoCapitalize="none"
                    autoCorrect={false}
                    spellCheck={false}
                    autoComplete={showAuthConfirmPassword && Platform.OS === 'android' ? 'off' : 'password-new'}
                    textContentType={showAuthConfirmPassword && Platform.OS === 'android' ? 'none' : 'newPassword'}
                    importantForAutofill={showAuthConfirmPassword && Platform.OS === 'android' ? 'no' : 'yes'}
                    editable={!authSubmitting}
                    onSubmitEditing={handleEmailAuth}
                  />
                  <TouchableOpacity
                    style={s.passwordEyeBtn}
                    onPress={() => togglePasswordVisibility(confirmPasswordInputRef, setShowAuthConfirmPassword)}
                    hitSlop={10}
                    disabled={authSubmitting}
                  >
                    <Feather name={showAuthConfirmPassword ? 'eye-off' : 'eye'} size={18} color={C.textDim} />
                  </TouchableOpacity>
                </View>
              )}

              {authErr ? (
                <Text style={{ color: C.error, fontSize: 12, marginBottom: 10 }}>{authErr}</Text>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <TouchableOpacity
                  style={[s.modalBtn, { backgroundColor: '#282a30', flex: 1 }]}
                  onPress={onClose}
                  disabled={authSubmitting}
                >
                  <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.modalBtn, { backgroundColor: C.primary, flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 }]}
                  onPress={handleEmailAuth}
                  disabled={authSubmitting}
                >
                  {authSubmitting ? <ActivityIndicator size="small" color="#0d0096" /> : null}
                  <Text style={{ color: '#0d0096', fontWeight: '700' }}>
                    {authMode === 'signup' ? 'Create Account' : 'Sign In'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
                <TouchableOpacity
                  onPress={() => {
                    const nextMode = authMode === 'signin' ? 'signup' : 'signin';
                    setAuthMode(nextMode);
                    setShowAuthPassword(false);
                    setShowAuthConfirmPassword(false);
                    setAuthConfirmPassword('');
                    setAuthErr('');
                    if (nextMode === 'signup' && !authFullName && profile?.name && profile.name !== 'Driver') {
                      setAuthFullName(profile.name);
                    }
                  }}
                  disabled={authSubmitting}
                >
                  <Text style={{ color: C.secondary, fontSize: 13, fontWeight: '600' }}>
                    {authMode === 'signin' ? 'New here? Create account' : 'Already have an account? Sign in'}
                  </Text>
                </TouchableOpacity>
                {authMode === 'signin' && (
                  <TouchableOpacity onPress={handlePasswordReset} disabled={authSubmitting}>
                    <Text style={{ color: C.textDim, fontSize: 13 }}>Forgot?</Text>
                  </TouchableOpacity>
                )}
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
});

export default CloudAuthModal;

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
  passwordInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.bg,
    borderRadius: 12,
    paddingLeft: 16,
    paddingRight: 10,
  },
  passwordInputField: {
    flex: 1,
    fontSize: 16,
    color: C.primary,
    paddingVertical: 12,
  },
  passwordEyeBtn: {
    padding: 6,
  },
  modalBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
});
