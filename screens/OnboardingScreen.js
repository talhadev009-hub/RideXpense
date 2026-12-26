import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, TouchableWithoutFeedback, Keyboard,
  StyleSheet, Dimensions, Animated, Easing, Image, Alert, ActivityIndicator,
  KeyboardAvoidingView, ScrollView, Platform, Modal, Pressable
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { trackEvent, syncAnalyticsProfileProperties } from '../services/analytics';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useProfile } from '../context/ProfileContext';
import { useAuth } from '../context/AuthContext';
import { syncProfileUpsert } from '../services/cloudSync';
import ProfileAvatar, { GENDER_OPTIONS, isPresetAvatar } from '../components/Avatar';
import AvatarPickerModal from '../components/AvatarPickerModal';
const W = Dimensions.get('window').width;
const H = Dimensions.get('window').height;

const C = {
  bg:          '#0e0f17',
  surface:     '#181922',
  surfaceHigh: '#21222e',
  primary:     '#c0c1ff',
  primaryDim:  '#6366f1',
  text:        '#e8eaf0',
  textMuted:   '#9ca3af',
  textDim:     '#4b5563',
  border:      '#2a2b3d',
  success:     '#4ade80',
};

// Ride app options
const APPS = [
  { key: 'InDriver', label: 'InDriver', icon: 'hail',          color: '#4ade80' },
  { key: 'Yango',    label: 'Yango',    icon: 'routes',         color: '#fbbf24' },
  { key: 'Uber',     label: 'Uber',     icon: 'car',            color: '#c0c1ff' },
  { key: 'Other',    label: 'Other',    icon: 'dots-horizontal', color: '#9ca3af' },
];

const VEHICLE_IMAGES = {
  bike: require('../assets/images/bike.png'),
  car: require('../assets/images/car.png'),
};

// Progress dots — matches screenshot style (wide active dot)
function ProgressDots({ total, current }) {
  return (
    <View style={s.dotsRow}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={[
            s.dot,
            i === current ? s.dotActive : i < current ? s.dotDone : s.dotInactive,
          ]}
        />
      ))}
    </View>
  );
}

export default function OnboardingScreen({ onDone }) {
  const { setProfile, pickImage, selectAvatar, clearProfileImage, profileImage } = useProfile();
  const { uid, signInWithGoogle, signInWithEmail } = useAuth();
  const [step, setStep]       = useState(0);
  const [name, setName]       = useState('');
  const [gender, setGender]   = useState('');
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showRestoreAuth, setShowRestoreAuth] = useState(false);
  const [restoreEmail, setRestoreEmail] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [showRestorePassword, setShowRestorePassword] = useState(false);
  const [restoreLoading, setRestoreLoading] = useState(false);
  const [restoreErr, setRestoreErr] = useState('');
  
  const isValidName = name.trim().length > 0 && /[A-Za-z]/.test(name);
  const handleNameSubmit = () => {
    if (isValidName) {
      setName(name.replace(/\s{2,}/g, ' ').trim());
      fadeTransition(2);
    }
  };
  const [vehicle, setVehicle] = useState('');
  const [platforms, setPlatforms] = useState([]);
  const [platformName, setPlatformName] = useState('');

  const fadeAnim  = useRef(new Animated.Value(1)).current;
  const scaleAnim = useRef(new Animated.Value(0.8)).current;
  const checkAnim = useRef(new Animated.Value(0)).current;
  const vehicleX  = useRef(new Animated.Value(-80)).current;
  const vehicleFade   = useRef(new Animated.Value(0)).current;
  const roadOpacity   = useRef(new Animated.Value(0)).current;
  const screenFade    = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (step === 4) {
      Animated.parallel([
        Animated.spring(scaleAnim, { toValue: 1, friction: 6, useNativeDriver: true }),
        Animated.timing(checkAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]).start();
    }
  }, [step]);

  const fadeTransition = (nextStep) => {
    Animated.timing(fadeAnim, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => {
      setStep(nextStep);
      Animated.timing(fadeAnim, { toValue: 1, duration: 250, useNativeDriver: true }).start();
    });
  };

  const goBack = () => {
    if (step > 0 && step < 4) fadeTransition(step - 1);
  };

  const finish = async () => {
    let finalPlatforms = platforms.filter(p => p !== 'Other');
    if (platforms.includes('Other') && platformName.trim()) {
      finalPlatforms.push(platformName.trim().slice(0, 30));
    }

    const profilePayload = {
      name: name.trim(),
      vehicle,
      platforms: finalPlatforms,
      ...(gender ? { gender } : {}),
      updatedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem('rt_profile', JSON.stringify(profilePayload));
    setProfile(profilePayload);
    if (uid) {
      syncProfileUpsert(uid, profilePayload, profileImage).catch(() => {});
    }
    syncAnalyticsProfileProperties(profilePayload).catch(() => {});
    trackEvent('onboarding_completed', {
      vehicle,
      gender: gender || 'unset',
      platforms_count: finalPlatforms.length,
      platforms: finalPlatforms.join(',').slice(0, 100) || 'none',
    });
    fadeTransition(4);
  };

  const handleDashboard = () => {
    fadeTransition(5);
    setTimeout(() => {
      vehicleX.setValue(W + 80);
      vehicleFade.setValue(0);
      roadOpacity.setValue(0);
      screenFade.setValue(1);
      Animated.sequence([
        Animated.parallel([
          Animated.timing(vehicleFade,  { toValue: 1, duration: 400, useNativeDriver: true }),
          Animated.timing(roadOpacity,  { toValue: 1, duration: 400, useNativeDriver: true }),
        ]),
        Animated.timing(vehicleX, {
          toValue: -80, duration: 1200,
          easing: Easing.inOut(Easing.quad), useNativeDriver: true,
        }),
        Animated.timing(screenFade, { toValue: 0, duration: 500, useNativeDriver: true }),
      ]).start(() => onDone());
    }, 400);
  };

  const handleRestoreGoogle = async () => {
    setRestoreErr('');
    setRestoreLoading(true);
    try {
      await signInWithGoogle();
      setShowRestoreAuth(false);
    } catch (e) {
      if (e?.message && e.message !== 'Sign-in cancelled.') {
        setRestoreErr(e.message);
      }
    } finally {
      setRestoreLoading(false);
    }
  };

  const handleRestoreEmail = async () => {
    setRestoreErr('');
    if (!restoreEmail.trim() || !restorePassword) {
      setRestoreErr('Please enter your email and password.');
      return;
    }
    setRestoreLoading(true);
    try {
      await signInWithEmail(restoreEmail, restorePassword);
      Keyboard.dismiss();
      setShowRestoreAuth(false);
    } catch (e) {
      setRestoreErr(e?.message || 'Sign-in failed.');
    } finally {
      setRestoreLoading(false);
    }
  };

  const vehicleIcon = vehicle === 'bike' ? 'motorbike' : 'car';
  const vehicleEmoji = vehicle === 'bike' ? '🏍️' : '🚗';

  return (
    <SafeAreaView style={s.bg}>

      {/* Back arrow — matches screenshot */}
      {step > 0 && step < 4 && (
        <TouchableOpacity style={s.backBtn} onPress={goBack} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={C.primary} />
        </TouchableOpacity>
      )}

      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <Animated.View style={[{ flex: 1 }, { opacity: fadeAnim }]} removeClippedSubviews={false}>

        {/* ─── STEP 0 — Welcome ─── */}
        {step === 0 && (
          <View style={s.page}>
            <View style={s.welcomeTop}>
              {/* Logo */}
              <View style={s.logoWrap}>
                <Image
                  source={require('../assets/icon.png')}
                  style={s.logoImg}
                  resizeMode="cover"
                />
              </View>
              <Text style={s.welcomeTitle}>
                Welcome to{'\n'}
                <Text style={{ color: C.primary }}>RideXpense</Text>
              </Text>
              <Text style={s.welcomeSub}>Because Every Drop of Fuel Counts.</Text>
            </View>

            {/* Bottom action */}
            <View style={s.bottomArea}>
              <TouchableOpacity style={s.primaryBtn} onPress={() => fadeTransition(1)}>
                <Text style={s.primaryBtnTxt}>Get Started</Text>
                <Feather name="arrow-right" size={18} color="#0d0096" />
              </TouchableOpacity>
              <TouchableOpacity
                style={s.restoreLinkBtn}
                activeOpacity={0.8}
                onPress={() => {
                  setRestoreEmail('');
                  setRestorePassword('');
                  setShowRestorePassword(false);
                  setRestoreErr('');
                  setShowRestoreAuth(true);
                }}
              >
                <Feather name="cloud" size={15} color={C.primary} />
                <Text style={s.restoreLinkTxt}>Already have a backup? Sign in to restore</Text>
              </TouchableOpacity>
              <ProgressDots total={4} current={0} />
            </View>
          </View>
        )}

        {/* ─── STEP 1 — Name ─── */}
        {step === 1 && (
          <View style={s.page}>
            {/* Progress top right */}
            <View style={s.progressTopRight}>
              <ProgressDots total={4} current={1} />
            </View>

            <ScrollView
              style={s.stepContent}
              contentContainerStyle={{ paddingBottom: 16 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={s.stepTitle}>What's your name?</Text>

              <View style={{ alignItems: 'center', marginBottom: 20 }}>
                <TouchableOpacity
                  style={s.avatarPickBtn}
                  onPress={() => setShowAvatarModal(true)}
                  activeOpacity={0.8}
                >
                  {profileImage ? (
                    <ProfileAvatar source={profileImage} name={name || 'Driver'} size={92} />
                  ) : (
                    <View style={s.avatarPlaceholder}>
                      <Feather name="camera" size={32} color={C.textMuted} />
                    </View>
                  )}
                  <View style={s.avatarBadge}>
                    <Feather name="plus" size={14} color="#0d0096" />
                  </View>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 8 }}>
                <Text style={[s.fieldLabel, { marginBottom: 0 }]}>FULL NAME</Text>
                <Text style={{ fontSize: 12, color: C.textDim }}>{name.length} / 25</Text>
              </View>
              <View style={[s.inputWrap, { flexDirection: 'row', alignItems: 'center' }]}>
                <TextInput
                  style={[s.input, { flex: 1 }]}
                  value={name}
                  onChangeText={setName}
                  placeholder="Enter your name"
                  placeholderTextColor={C.textDim}
                  autoFocus
                  maxLength={25}
                  onSubmitEditing={handleNameSubmit}
                  returnKeyType="next"
                />
                {isValidName && (
                  <TouchableOpacity
                    style={{
                      width: 36, height: 36, backgroundColor: C.primary,
                      borderRadius: 18, alignItems: 'center', justifyContent: 'center',
                      marginLeft: 8,
                    }}
                    onPress={handleNameSubmit}
                  >
                    <Feather name="arrow-right" size={18} color="#0d0096" />
                  </TouchableOpacity>
                )}
                <View style={s.inputUnderline} />
              </View>

              <Text style={[s.fieldLabel, { marginTop: 22, marginBottom: 10 }]}>GENDER (OPTIONAL)</Text>
              <View style={s.genderRow}>
                {GENDER_OPTIONS.map((opt) => {
                  const selected = gender === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[s.genderChip, selected && s.genderChipActive]}
                      activeOpacity={0.82}
                      onPress={() => {
                        const nextGender = gender === opt.key ? '' : opt.key;
                        if (nextGender !== gender && isPresetAvatar(profileImage)) {
                          clearProfileImage();
                        }
                        setGender(nextGender);
                      }}
                    >
                      <MaterialCommunityIcons
                        name={opt.icon}
                        size={16}
                        color={selected ? '#0d0096' : C.textMuted}
                      />
                      <Text style={[s.genderChipTxt, selected && s.genderChipTxtActive]} numberOfLines={1}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            <View style={s.bottomArea}>
              <TouchableOpacity
                style={[s.primaryBtn, !isValidName && s.primaryBtnDisabled]}
                onPress={handleNameSubmit}
                disabled={!isValidName}
              >
                <Text style={[s.primaryBtnTxt, !isValidName && { color: C.textMuted }]}>Next</Text>
                <Feather name="arrow-right" size={18} color={isValidName ? '#0d0096' : C.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ─── STEP 2 — Vehicle ─── */}
        {step === 2 && (
          <View style={s.page}>
            {/* Progress top right */}
            <View style={s.progressTopRight}>
              <ProgressDots total={4} current={2} />
            </View>

            <View style={s.stepContent}>
              <Text style={s.stepTitle}>What do you drive?</Text>
              <Text style={s.stepSub}>Select your primary vehicle type to configure your cockpit.</Text>

                <View style={s.vehicleGrid} renderToHardwareTextureAndroid>
                  {/* Bike card */}
                  <TouchableOpacity
                    style={[s.vehicleCard, { backgroundColor: C.surface }, vehicle === 'bike' && s.vehicleCardActive]}
                    onPress={() => setVehicle('bike')}
                    activeOpacity={0.85}
                  >
                    <View style={s.vehicleImageWrap}>
                      <Image
                        source={VEHICLE_IMAGES.bike}
                        style={s.vehicleImage}
                        resizeMode="contain"
                      />
                    </View>
                    <Text style={[s.vehicleLabel, vehicle === 'bike' && s.vehicleLabelActive]}>
                      Bike
                    </Text>
                  </TouchableOpacity>

                {/* Car card */}
                <TouchableOpacity
                  style={[s.vehicleCard, { backgroundColor: C.surface }, vehicle === 'car' && s.vehicleCardActive]}
                  onPress={() => setVehicle('car')}
                  activeOpacity={0.85}
                >
                  <View style={s.vehicleImageWrap}>
                    <Image
                      source={VEHICLE_IMAGES.car}
                      style={s.vehicleImage}
                      resizeMode="contain"
                    />
                  </View>
                  <Text style={[s.vehicleLabel, vehicle === 'car' && s.vehicleLabelActive]}>
                    Car
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={s.bottomArea}>
              <TouchableOpacity
                style={[s.primaryBtn, !vehicle && s.primaryBtnDisabled]}
                onPress={() => vehicle && fadeTransition(3)}
              >
                <Text style={[s.primaryBtnTxt, !vehicle && { color: C.textMuted }]}>Next</Text>
                <Feather name="arrow-right" size={18} color={vehicle ? '#0d0096' : C.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ─── STEP 3 — Ride App ─── */}
        {step === 3 && (
          <View style={s.page}>
            {/* Back + progress top */}
            <View style={s.progressTopRight}>
              <ProgressDots total={4} current={3} />
            </View>

            <KeyboardAvoidingView 
              style={{ flex: 1 }} 
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
              <ScrollView 
                contentContainerStyle={{ flexGrow: 1 }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <View style={s.stepContent}>
                  <Text style={s.stepTitle}>Which apps do you use?</Text>
                  <Text style={s.stepSub}>Select the platforms you drive with to personalize reports and insights.</Text>

              <View style={s.appGrid} renderToHardwareTextureAndroid>
                {APPS.map(app => {
                  const selected = platforms.includes(app.key);
                  return (
                    <TouchableOpacity
                      key={app.key}
                      style={[s.appCard, selected && s.appCardActive]}
                      onPress={() => setPlatforms(prev => 
                        prev.includes(app.key) 
                          ? prev.filter(p => p !== app.key) 
                          : [...prev, app.key]
                      )}
                      activeOpacity={0.85}
                    >
                      {/* Check icon top right */}
                      <View style={s.appCardCheck}>
                        <Feather
                          name={selected ? 'check-circle' : 'circle'}
                          size={20}
                          color={selected ? C.primary : C.border}
                        />
                      </View>
                      {/* App icon */}
                      <View style={[s.appIconWrap, { backgroundColor: selected ? '#1e1b4b' : '#21222e' }]}>
                        <MaterialCommunityIcons name={app.icon} size={28} color={selected ? C.primary : C.textMuted} />
                      </View>
                      <Text style={[s.appLabel, selected && s.appLabelActive]}>{app.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {platforms.includes('Other') && (
                <View style={{ marginTop: 24 }}>
                  <Text style={s.fieldLabel}>PLATFORM NAME (OPTIONAL)</Text>
                  <View style={s.inputWrap}>
                    <TextInput
                      style={s.input}
                      value={platformName}
                      onChangeText={setPlatformName}
                      placeholder="Enter your platform name"
                      placeholderTextColor={C.textDim}
                    />
                    <View style={s.inputUnderline} />
                  </View>
                </View>
              )}
            </View>
          </ScrollView>

            <View style={[s.bottomArea, { backgroundColor: `${C.bg}cc` }]}>
              <TouchableOpacity
                style={[s.primaryBtn, platforms.length === 0 && s.primaryBtnDisabled]}
                onPress={() => platforms.length > 0 && finish()}
              >
                <Text style={[s.primaryBtnTxt, platforms.length === 0 && { color: C.textMuted }]}>Finish Setup</Text>
                <Feather name="arrow-right" size={18} color={platforms.length > 0 ? '#0d0096' : C.textMuted} />
              </TouchableOpacity>
            </View>
            </KeyboardAvoidingView>
          </View>
        )}

        {/* ─── STEP 4 — All set ─── */}
        {step === 4 && (
          <View style={s.page}>
            <View style={[s.stepContent, { alignItems: 'center', justifyContent: 'center' }]}>
              <Animated.View style={[s.successCircle, {
                transform: [{ scale: scaleAnim }],
                opacity: checkAnim,
              }]}>
                <Feather name="check" size={44} color={C.success} />
              </Animated.View>

              <Text style={[s.stepTitle, { textAlign: 'center' }]}>
                You're all set,{'\n'}{name}! {vehicleEmoji}
              </Text>

              <View style={s.summaryCard}>
                <View style={s.summaryRow}>
                  <Text style={s.summaryLabel}>Vehicle</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <MaterialCommunityIcons name={vehicleIcon} size={18} color={C.primary} />
                    <Text style={s.summaryVal}>{vehicle === 'bike' ? 'Bike' : 'Car'}</Text>
                  </View>
                </View>
                <View style={[s.summaryRow, { borderBottomWidth: 0 }]}>
                  <Text style={s.summaryLabel}>App</Text>
                  <Text style={s.summaryVal}>
                    {platforms.includes('Other') && platformName.trim()
                      ? platforms.filter(p => p !== 'Other').concat(platformName.trim()).join(', ')
                      : platforms.join(', ') || 'None'}
                  </Text>
                </View>
              </View>

              <Text style={s.stepSub}>Because Every Drop of Fuel Counts.</Text>
            </View>

            <View style={s.bottomArea}>
              <TouchableOpacity style={s.primaryBtn} onPress={handleDashboard}>
                <Text style={s.primaryBtnTxt}>Go to Dashboard</Text>
                <Feather name="arrow-right" size={18} color="#0d0096" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ─── STEP 5 — Vehicle animation ─── */}
        {step === 5 && (
          <Animated.View style={[s.animScreen, { opacity: screenFade }]}>
            <Animated.View style={[s.road, { opacity: roadOpacity }]} />
            <Animated.Text style={[s.vehicleAnim, {
              opacity: vehicleFade,
              transform: [{ translateX: vehicleX }],
            }]}>
              {vehicleEmoji}
            </Animated.Text>
            <Animated.Text style={[s.driveText, { opacity: vehicleFade }]}>
              Let's ride, {name}!
            </Animated.Text>
          </Animated.View>
        )}

        </Animated.View>
      </TouchableWithoutFeedback>

      {/* Avatar Picker Modal */}
      <AvatarPickerModal
        visible={showAvatarModal}
        currentSource={profileImage}
        defaultCategory={gender || undefined}
        onClose={() => setShowAvatarModal(false)}
        onSelectAvatar={(id) => selectAvatar(id)}
        onPickGallery={async () => await pickImage()}
        onClear={() => clearProfileImage()}
      />

      {/* Sign In to Restore Cloud Backup Modal */}
      <Modal visible={showRestoreAuth} transparent animationType="fade">
        <Pressable style={s.restoreModalOverlay} onPress={() => !restoreLoading && setShowRestoreAuth(false)}>
          <Pressable style={s.restoreModalCard} onPress={e => e.stopPropagation()}>
            <Text style={s.restoreModalTitle}>Restore Cloud Backup</Text>
            <Text style={s.restoreModalSub}>
              Sign in with your backup account to find and restore your rides.
            </Text>

            <TouchableOpacity
              style={[s.restoreModalBtn, { backgroundColor: '#ffffff', flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 14 }]}
              onPress={handleRestoreGoogle}
              disabled={restoreLoading}
            >
              <Ionicons name="logo-google" size={18} color="#111319" />
              <Text style={{ color: '#111319', fontWeight: '700', fontSize: 14 }}>Continue with Google</Text>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: C.border }} />
              <Text style={{ color: C.textMuted, fontSize: 12, marginHorizontal: 10 }}>or with email</Text>
              <View style={{ flex: 1, height: 1, backgroundColor: C.border }} />
            </View>

            <TextInput
              style={s.restoreModalInput}
              value={restoreEmail}
              onChangeText={setRestoreEmail}
              placeholder="Email address"
              placeholderTextColor={C.textDim}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              importantForAutofill="yes"
              editable={!restoreLoading}
            />
            <View style={s.restorePasswordWrap}>
              <TextInput
                style={s.restorePasswordField}
                value={restorePassword}
                onChangeText={setRestorePassword}
                placeholder="Password"
                placeholderTextColor={C.textDim}
                secureTextEntry={!showRestorePassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                importantForAutofill="yes"
                editable={!restoreLoading}
                onSubmitEditing={handleRestoreEmail}
              />
              <TouchableOpacity
                style={s.restorePasswordEye}
                onPress={() => setShowRestorePassword((v) => !v)}
                hitSlop={10}
                disabled={restoreLoading}
              >
                <Feather name={showRestorePassword ? 'eye-off' : 'eye'} size={18} color={C.textDim} />
              </TouchableOpacity>
            </View>

            {restoreErr ? (
              <Text style={{ color: '#ffb4ab', fontSize: 12, marginBottom: 10 }}>{restoreErr}</Text>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <TouchableOpacity
                style={[s.restoreModalBtn, { backgroundColor: C.surfaceHigh, flex: 1 }]}
                onPress={() => setShowRestoreAuth(false)}
                disabled={restoreLoading}
              >
                <Text style={{ color: C.textMuted, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.restoreModalBtn, { backgroundColor: C.primary, flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 }]}
                onPress={handleRestoreEmail}
                disabled={restoreLoading}
              >
                {restoreLoading ? <ActivityIndicator size="small" color="#0d0096" /> : null}
                <Text style={{ color: '#0d0096', fontWeight: '700' }}>Sign In</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: C.bg },
  restoreLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    marginTop: 4,
  },
  restoreLinkTxt: {
    color: C.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  restoreModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  restoreModalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: C.surface,
    borderRadius: 22,
    padding: 22,
    borderWidth: 1,
    borderColor: C.border,
  },
  restoreModalTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: C.text,
    marginBottom: 6,
  },
  restoreModalSub: {
    fontSize: 13,
    color: C.textMuted,
    marginBottom: 16,
    lineHeight: 19,
  },
  restoreModalInput: {
    fontSize: 15,
    color: C.text,
    backgroundColor: C.bg,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  restorePasswordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.bg,
    borderRadius: 12,
    paddingLeft: 14,
    paddingRight: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: C.border,
  },
  restorePasswordField: {
    flex: 1,
    fontSize: 15,
    color: C.text,
    paddingVertical: 12,
  },
  restorePasswordEye: {
    padding: 6,
  },
  restoreModalBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  genderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  genderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: C.surfaceHigh,
    borderWidth: 1,
    borderColor: C.border,
  },
  genderChipActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  genderChipTxt: {
    fontSize: 13,
    fontWeight: '600',
    color: C.textMuted,
  },
  genderChipTxtActive: {
    color: '#0d0096',
    fontWeight: '700',
  },

  backBtn: {
    position: 'absolute', top: 56, left: 20, zIndex: 10,
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: C.surface,
    alignItems: 'center', justifyContent: 'center',
  },

  // Progress dots
  dotsRow: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { height: 6, borderRadius: 3 },
  dotActive: { width: 24, backgroundColor: C.primary },
  dotDone:   { width: 24, backgroundColor: C.primaryDim },
  dotInactive: { width: 8, backgroundColor: C.border },

  progressTopRight: {
    position: 'absolute', top: 16, right: 20, zIndex: 10,
  },

  // Page layout
  page: { flex: 1, justifyContent: 'space-between' },

  // Welcome screen
  welcomeTop: {
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32,
  },
  logoWrap: {
    width: 120, height: 120, borderRadius: 28,
    overflow: 'hidden', marginBottom: 32,
    shadowColor: '#000', shadowOpacity: 0.4,
    shadowRadius: 20, shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  logoImg: { width: 120, height: 120 },
  welcomeTitle: {
    fontSize: 36, fontWeight: '800', color: C.text,
    textAlign: 'center', lineHeight: 44, marginBottom: 14,
  },
  welcomeSub: {
    fontSize: 16, color: C.textMuted, textAlign: 'center', lineHeight: 24,
  },

  // Step content
  stepContent: { flex: 1, paddingHorizontal: 24, paddingTop: 72 },
  stepTitle: {
    fontSize: 36, fontWeight: '800', color: C.text,
    lineHeight: 44, marginBottom: 12,
  },
  stepSub: {
    fontSize: 15, color: C.textMuted, lineHeight: 22, marginBottom: 32,
  },

  // Name input & Avatar
  avatarPickBtn: {
    width: 96, height: 96, borderRadius: 48,
    backgroundColor: C.surface,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: C.border,
  },
  avatarImg: { width: 92, height: 92, borderRadius: 46 },
  avatarPlaceholder: {
    width: '100%', height: '100%', borderRadius: 46,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarBadge: {
    position: 'absolute', bottom: 0, right: 0,
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: C.primary,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: C.bg,
  },
  fieldLabel: {
    fontSize: 11, fontWeight: '700', color: C.textMuted,
    letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 10,
  },
  inputWrap: { marginBottom: 24 },
  input: {
    fontSize: 22, color: C.text, paddingVertical: 12,
    paddingHorizontal: 4, backgroundColor: C.surface,
    borderRadius: 12, paddingLeft: 16,
  },
  inputUnderline: {
    height: 2, backgroundColor: C.primary,
    borderRadius: 1, marginTop: 2,
  },

  // Vehicle grid — 2 square cards
  vehicleGrid: { flexDirection: 'row', gap: 16, marginTop: 8 },
  vehicleCard: {
    flex: 1, aspectRatio: 1, borderRadius: 20,
    backgroundColor: C.surface,
    alignItems: 'center', justifyContent: 'center',
    gap: 16,
    minHeight: 200,
  },
  vehicleCardActive: { backgroundColor: C.surfaceHigh },
  vehicleImageWrap: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleImage: { width: 56, height: 56 },
  vehicleLabel: { fontSize: 18, fontWeight: '500', color: C.textMuted },
  vehicleLabelActive: { color: C.primary, fontWeight: '700' },

  // App grid — 2x2
  appGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  appCard: {
    width: (W - 48 - 14) / 2,
    minHeight: 140,
    backgroundColor: C.surface,
    borderRadius: 18, padding: 16,
    justifyContent: 'space-between',
  },
  appCardActive: { backgroundColor: C.surfaceHigh },
  appCardCheck: { alignSelf: 'flex-end' },
  appIconWrap: {
    width: 52, height: 52, borderRadius: 26,
    alignItems: 'center', justifyContent: 'center',
  },
  appLabel: { fontSize: 18, fontWeight: '700', color: C.textMuted, marginTop: 8 },
  appLabelActive: { color: C.primary },

  // Bottom action area
  bottomArea: {
    paddingHorizontal: 24, paddingBottom: 32, paddingTop: 12,
    gap: 20, alignItems: 'center',
  },
  primaryBtn: {
    width: '100%', backgroundColor: C.primary,
    paddingVertical: 18, borderRadius: 16,
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 10,
  },
  primaryBtnDisabled: { backgroundColor: C.surface },
  primaryBtnTxt: { fontSize: 17, fontWeight: '700', color: '#0d0096' },

  // All set screen
  successCircle: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: '#052e16', borderWidth: 3,
    borderColor: C.success, alignItems: 'center',
    justifyContent: 'center', marginBottom: 24,
  },
  summaryCard: {
    width: '100%', backgroundColor: C.surface,
    borderRadius: 16, padding: 16, marginBottom: 20,
    borderWidth: 1, borderColor: C.border,
  },
  summaryRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: C.border,
  },
  summaryLabel: { color: C.textMuted, fontSize: 14 },
  summaryVal: { color: C.text, fontSize: 14, fontWeight: '600' },

  // Animation
  animScreen: {
    flex: 1, backgroundColor: C.bg,
    alignItems: 'center', justifyContent: 'center',
  },
  road: {
    position: 'absolute', bottom: H * 0.38,
    width: '100%', height: 3, backgroundColor: '#252840',
  },
  vehicleAnim: { fontSize: 64, position: 'absolute' },
  driveText: {
    position: 'absolute', bottom: H * 0.42,
    color: C.textMuted, fontSize: 16, letterSpacing: 1,
  },
});