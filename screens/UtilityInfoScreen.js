import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Linking, Alert, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform, DeviceEventEmitter } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as StoreReview from 'expo-store-review';
import Constants from 'expo-constants';
import { useAuth } from '../context/AuthContext';
import { useProfile } from '../context/ProfileContext';
import { FEEDBACK_CATEGORIES, submitFeedback } from '../services/feedbackService';
import { syncSettingsUpsert } from '../services/cloudSync';
import { trackEvent } from '../services/analytics';

const IS_EXPO_GO = Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient';
const getRatedStorageKey = (targetUid) => (targetUid ? `rt_has_rated_user_${targetUid}` : 'rt_has_rated_guest');

const C = {
  bg: '#0f1117',
  surface: '#1e1f26',
  surfaceLow: '#191b22',
  border: '#2a2c33',
  primary: '#c0c1ff',
  tertiary: '#4de082',
  secondary: '#a4c9ff',
  error: '#ffb4ab',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

export default function UtilityInfoScreen({ navigation, route }) {
  const type = route.params?.type || 'about';
  const { user, uid } = useAuth();
  const { profile } = useProfile();

  const [fbCategory, setFbCategory] = useState('feature');
  const [fbMessage, setFbMessage] = useState('');
  const [fbEmail, setFbEmail] = useState(user?.email || '');
  const [fbSending, setFbSending] = useState(false);
  const [fbSent, setFbSent] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [hasRated, setHasRated] = useState(false);
  const [ratingStateLoaded, setRatingStateLoaded] = useState(false);

  useEffect(() => {
    if (user?.email && !fbEmail) {
      setFbEmail(user.email);
    }
  }, [user?.email]);

  useEffect(() => {
    let mounted = true;
    const key = getRatedStorageKey(uid);

    const loadRatedState = async () => {
      try {
        const val = await AsyncStorage.getItem(key);
        if (mounted) {
          setHasRated(val === 'true');
          setRatingStateLoaded(true);
        }
      } catch {
        if (mounted) {
          setHasRated(false);
          setRatingStateLoaded(true);
        }
      }
    };

    setRatingStateLoaded(false);
    loadRatedState();

    const syncSub = DeviceEventEmitter.addListener('CLOUD_DATA_SYNCED', (payload) => {
      if (!mounted || !uid) return;
      if (typeof payload?.hasRatedApp === 'boolean') {
        setHasRated(payload.hasRatedApp);
        setRatingStateLoaded(true);
      } else {
        loadRatedState();
      }
    });

    const focusUnsub = navigation.addListener('focus', loadRatedState);

    return () => {
      mounted = false;
      syncSub.remove();
      focusUnsub();
    };
  }, [uid, type, navigation]);

  const appVersion = Constants.expoConfig?.version || 'Unknown';
  const appBuild = Constants.expoConfig?.android?.versionCode || Constants.expoConfig?.ios?.buildNumber || 'Unknown';

  const renderHeader = (title) => (
    <View style={s.header}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={s.headerBtn} hitSlop={10}>
        <Feather name="arrow-left" size={22} color={C.textPrimary} />
      </TouchableOpacity>
      <Text style={s.headerTitle}>{title}</Text>
    </View>
  );

  const openEmail = (subject = '', body = '') => {
    const query = [`subject=${encodeURIComponent(subject)}`];
    if (body) {
      query.push(`body=${encodeURIComponent(body)}`);
    }
    Linking.openURL(`mailto:contact.talharasheed@gmail.com?${query.join('&')}`)
      .catch(() => Alert.alert('Error', 'Could not open email client.'));
  };

  const openFeedbackEmail = () => {
    const catObj = FEEDBACK_CATEGORIES.find((c) => c.key === fbCategory);
    const categoryLabel = catObj ? catObj.label : 'General';
    const subject = `RideXpense Feedback & Support — ${categoryLabel}`;
    const vehicleLabel = profile?.vehicle === 'bike' ? 'Bike Rider' : 'Car Driver';
    const trimmedMsg = fbMessage.trim();
    const lines = [
      `Category: ${categoryLabel}`,
      `App Version: ${appVersion} (Build ${appBuild})`,
      `Vehicle: ${vehicleLabel}`,
      '',
      'Message:',
      trimmedMsg || '',
    ];
    openEmail(subject, lines.join('\n'));
  };

  const copyEmail = async () => {
    await Clipboard.setStringAsync('contact.talharasheed@gmail.com');
    Alert.alert('Copied', 'Email address copied to clipboard.');
  };

  const openPlayStore = async () => {
    const marketUrl = 'market://details?id=com.talhalabs.ridexpense';
    const webUrl = 'https://play.google.com/store/apps/details?id=com.talhalabs.ridexpense';
    try {
      const canOpenMarket = await Linking.canOpenURL(marketUrl);
      await Linking.openURL(canOpenMarket ? marketUrl : webUrl);
      return true;
    } catch {
      try {
        await Linking.openURL(webUrl);
        return true;
      } catch {
        Alert.alert('Error', 'Could not open Google Play Store.');
        return false;
      }
    }
  };

  const handleRateNow = async () => {
    setReviewLoading(true);
    let completed = false;
    try {
      if (IS_EXPO_GO) {
        completed = await openPlayStore();
      } else {
        const available = await StoreReview.isAvailableAsync();
        if (available) {
          const startMs = Date.now();
          await StoreReview.requestReview();
          const elapsedMs = Date.now() - startMs;
          completed = elapsedMs < 600 ? await openPlayStore() : true;
        } else {
          completed = await openPlayStore();
        }
      }
    } catch {
      completed = await openPlayStore();
    } finally {
      setReviewLoading(false);
    }

    if (completed) {
      trackEvent('in_app_review_requested', { auth_state: uid ? 'signed_in' : 'guest' });
      await AsyncStorage.setItem(getRatedStorageKey(uid), 'true').catch(() => {});
      if (uid) {
        syncSettingsUpsert(uid, { hasRatedApp: true }).catch(() => {});
      }
      setHasRated(true);
    }
  };

  const handleSendFeedback = async () => {
    if (fbMessage.trim().length < 5) {
      Alert.alert('Too Short', 'Please write at least 5 characters so we can understand your feedback.');
      return;
    }
    setFbSending(true);
    try {
      await submitFeedback({
        category: fbCategory,
        message: fbMessage,
        contactEmail: fbEmail,
        vehicle: profile?.vehicle || null,
      });
      trackEvent('feedback_submitted', { category: fbCategory });
      setFbSent(true);
      setFbMessage('');
    } catch (e) {
      Alert.alert('Could Not Send', e?.message || 'Please check your internet connection or send via email below.');
    } finally {
      setFbSending(false);
    }
  };

  if (type === 'about') {
    return (
      <SafeAreaView style={s.safeArea}>
        {renderHeader('About')}
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <View style={[s.heroIconWrap, { backgroundColor: `${C.primary}18`, marginBottom: 16 }]}>
            <Feather name="info" size={28} color={C.primary} />
          </View>
          <Text style={s.title}>RideXpense</Text>
          <Text style={s.subtitle}>See what you actually keep after fuel.</Text>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>PRODUCT OVERVIEW</Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              RideXpense is an offline-first income, expense, and profit tracker built specifically for car drivers and bike riders across ride-hailing and delivery platforms.
            </Text>
            <Text style={[s.body, { marginTop: 10 }]}>
              Log daily ride fares, fuel, oil changes, punctures, car washes, food, and maintenance in seconds to see your real take-home savings rate and monthly trends.
            </Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>KEY CAPABILITIES</Text>
            <View style={{ marginTop: 8, paddingLeft: 4 }}>
              <Text style={s.bulletPoint}>• Live dashboard with monthly KPIs, trend comparisons, and swipeable category charts</Text>
              <Text style={s.bulletPoint}>• Vehicle-smart categories for Car Drivers & Bike Riders with multi-vehicle history filtering</Text>
              <Text style={s.bulletPoint}>• Export Center for detailed PDF reports and summary JPG slides</Text>
              <Text style={s.bulletPoint}>• Optional private Cloud Backup & Sync (Google or Email) with Automatic (Daily, Weekly, Monthly) or Manual modes</Text>
              <Text style={s.bulletPoint}>• Smart local reminders, interactive walkthrough tutorial, and custom driver avatars</Text>
            </View>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>PRIVACY & INDEPENDENCE</Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              Your financial records belong solely to you. RideXpense works offline by default, never sells your personal data, and only uses anonymous aggregated analytics to improve app performance and stability.
            </Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              RideXpense is an independent driver utility and is not affiliated with, endorsed by, or sponsored by any third-party ride-hailing platform.
            </Text>
          </View>

          <View style={[s.infoCard, { marginTop: 16 }]}>
            <Text style={s.noteLabel}>DEVELOPER</Text>
            <Text style={[s.body, { marginTop: 4, color: C.textPrimary }]}>Talha Labs (RideXpense Team)</Text>
            <Text style={[s.body, { marginTop: 2, fontSize: 13 }]}>contact.talharasheed@gmail.com</Text>
          </View>

          <TouchableOpacity style={[s.secondaryBtn, { marginTop: 16 }]} onPress={() => navigation.push('UtilityInfo', { type: 'legal' })}>
            <Feather name="shield" size={18} color={C.tertiary} />
            <Text style={s.secondaryBtnText}>Legal & Privacy Policy</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[s.secondaryBtn, { marginTop: 12 }]} onPress={() => navigation.push('UtilityInfo', { type: 'licenses' })}>
            <Feather name="code" size={18} color={C.textPrimary} />
            <Text style={s.secondaryBtnText}>Open Source Licenses</Text>
          </TouchableOpacity>

          <View style={s.footerMeta}>
            <Text style={s.metaText}>
              {appVersion !== 'Unknown'
                ? `Version ${appVersion} (Build ${appBuild})`
                : 'Version Unknown'}
            </Text>
            <Text style={s.metaText}>© 2026 RideXpense • Talha Labs</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (type === 'licenses') {
    const licenses = [
      { name: 'React Native', version: '0.81.5', license: 'MIT License' },
      { name: 'Expo', version: '~54.0.37', license: 'MIT License' },
      { name: 'React Navigation', version: '^7.14.11', license: 'MIT License' },
      { name: 'React Native Firebase', version: '25.1.0', license: 'Apache-2.0 License' },
      { name: 'Google Sign-In for React Native', version: '^17.0.0', license: 'MIT License' },
      { name: 'Expo Notifications', version: '~0.32.17', license: 'MIT License' },
      { name: 'Expo Print & Sharing', version: '~15.0.8 / ~14.0.8', license: 'MIT License' },
      { name: 'Expo FileSystem', version: '~19.0.24', license: 'MIT License' },
      { name: 'AsyncStorage', version: '2.2.0', license: 'MIT License' },
      { name: 'React Native SVG & Chart Kit', version: '15.12.1 / ^6.12.0', license: 'MIT License' },
    ];

    return (
      <SafeAreaView style={s.safeArea}>
        {renderHeader('Open Source Licenses')}
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          {licenses.map((item, index) => (
            <View key={index} style={[s.infoCard, { marginBottom: 12, padding: 16 }]}>
              <Text style={{ color: C.textPrimary, fontSize: 16, fontWeight: '600', marginBottom: 4 }}>{item.name}</Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: C.textDim, fontSize: 14 }}>Version: {item.version}</Text>
                <Text style={{ color: C.primary, fontSize: 14, fontWeight: '500' }}>{item.license}</Text>
              </View>
            </View>
          ))}
          <View style={[s.infoCard, { marginTop: 12 }]}>
            <Text style={s.body}>
              This application is made possible by the open source community. 
              The software listed above is provided under their respective licenses.
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (type === 'support') {
    return (
      <SafeAreaView style={s.safeArea}>
        {renderHeader('Support')}
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <View style={[s.heroIconWrap, { backgroundColor: `${C.secondary}18`, marginBottom: 16 }]}>
            <Feather name="life-buoy" size={28} color={C.secondary} />
          </View>
          <Text style={s.title}>Need help or found an issue?</Text>
          <Text style={s.subtitle}>Contact us at: contact.talharasheed@gmail.com</Text>

          <View style={s.infoCard}>
            <Text style={s.body}>Typical response time: Within 24 hours.</Text>
          </View>

          <TouchableOpacity style={[s.actionBtn, { marginTop: 24 }]} onPress={() => openEmail('RideXpense Support')}>
            <Feather name="mail" size={18} color="#0d0096" />
            <Text style={s.actionBtnText}>Open Email Client</Text>
          </TouchableOpacity>

          <TouchableOpacity style={s.secondaryBtn} onPress={copyEmail}>
            <Feather name="copy" size={18} color={C.textPrimary} />
            <Text style={s.secondaryBtnText}>Copy Email Address</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (type === 'feedback') {
    const canSubmit = fbMessage.trim().length >= 5 && !fbSending;
    return (
      <SafeAreaView style={s.safeArea}>
        {renderHeader('Feedback & Support')}
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={[s.heroIconWrap, { backgroundColor: `${C.tertiary}18`, marginBottom: 16 }]}>
              <Feather name="message-square" size={28} color={C.tertiary} />
            </View>
            <Text style={s.title}>Feedback & Support</Text>
            <Text style={s.subtitle}>Share ideas, report issues, or get help from our team. Typical response within 24 hours.</Text>

            {fbSent ? (
              <View style={[s.infoCard, { alignItems: 'center', paddingVertical: 28 }]}>
                <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: `${C.tertiary}18`, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
                  <Feather name="check-circle" size={28} color={C.tertiary} />
                </View>
                <Text style={{ color: C.textPrimary, fontSize: 18, fontWeight: '800', marginBottom: 6 }}>
                  Thank You!
                </Text>
                <Text style={[s.body, { textAlign: 'center' }]}>
                  Your feedback has been sent directly to the RideXpense team.
                </Text>
                <TouchableOpacity
                  style={[s.secondaryBtn, { width: '100%', marginTop: 20 }]}
                  onPress={() => setFbSent(false)}
                >
                  <Text style={s.secondaryBtnText}>Send Another Message</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={s.infoCard}>
                  <Text style={s.noteLabel}>CATEGORY</Text>
                  <View style={s.catRow}>
                    {FEEDBACK_CATEGORIES.map((item) => {
                      const active = fbCategory === item.key;
                      return (
                        <TouchableOpacity
                          key={item.key}
                          style={[s.catChip, active && s.catChipActive]}
                          activeOpacity={0.82}
                          onPress={() => setFbCategory(item.key)}
                          disabled={fbSending}
                        >
                          <Feather name={item.icon} size={14} color={active ? '#0d0096' : C.textMuted} />
                          <Text style={[s.catChipTxt, active && s.catChipTxtActive]}>{item.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, marginBottom: 8 }}>
                    <Text style={s.noteLabel}>YOUR MESSAGE</Text>
                    <Text style={{ fontSize: 11, color: C.textDim }}>{fbMessage.length} / 1000</Text>
                  </View>
                  <TextInput
                    style={s.feedbackTextarea}
                    value={fbMessage}
                    onChangeText={setFbMessage}
                    placeholder="Tell us what you'd like to see improved or any issue you noticed..."
                    placeholderTextColor={C.textDim}
                    multiline
                    textAlignVertical="top"
                    maxLength={1000}
                    editable={!fbSending}
                  />

                  <Text style={[s.noteLabel, { marginTop: 16, marginBottom: 8 }]}>CONTACT EMAIL (OPTIONAL)</Text>
                  <TextInput
                    style={s.feedbackInput}
                    value={fbEmail}
                    onChangeText={setFbEmail}
                    placeholder="If you'd like a reply (optional)"
                    placeholderTextColor={C.textDim}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={120}
                    editable={!fbSending}
                  />
                </View>

                <TouchableOpacity
                  style={[s.actionBtn, { marginTop: 20, opacity: canSubmit ? 1 : 0.45 }]}
                  activeOpacity={0.85}
                  onPress={handleSendFeedback}
                  disabled={!canSubmit}
                >
                  {fbSending ? (
                    <ActivityIndicator size="small" color="#0d0096" />
                  ) : (
                    <Feather name="send" size={18} color="#0d0096" />
                  )}
                  <Text style={s.actionBtnText}>{fbSending ? 'Sending...' : 'Send Feedback'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={s.secondaryBtn}
                  onPress={openFeedbackEmail}
                  disabled={fbSending}
                >
                  <Feather name="mail" size={17} color={C.textPrimary} />
                  <Text style={s.secondaryBtnText}>Or Send via Email</Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  if (type === 'legal') {
    return (
      <SafeAreaView style={s.safeArea}>
        {renderHeader('Legal & Privacy')}
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <View style={[s.heroIconWrap, { backgroundColor: '#4ade8018', marginBottom: 16 }]}>
            <Feather name="shield" size={28} color="#4ade80" />
          </View>
          <Text style={s.title}>Legal & Privacy</Text>
          <Text style={s.subtitle}>How RideXpense protects your privacy, handles optional cloud sync, and governs use of the app.</Text>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>1. PRIVACY & LOCAL-FIRST STORAGE</Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              RideXpense is offline-first by default. Your ride income entries, expense entries, profile details, and app preferences are stored locally on your device.
            </Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              We do not sell, rent, or trade your personal or financial data. Exported PDF and JPG reports remain private on your device unless you explicitly choose to share them using your device's share menu.
            </Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>2. OPTIONAL CLOUD BACKUP, AUTH & 7-DAY GRACE PERIOD</Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              Signing in is optional. If you choose to sign in using Google Sign-In or Email & Password (powered by Google Firebase Authentication), RideXpense backs up the following to your private Cloud Firestore account so you can restore your data across devices:
            </Text>
            <View style={{ marginTop: 6, paddingLeft: 8 }}>
              <Text style={s.bulletPoint}>• Income and expense entries (including vehicle tag, category, date, amount, and optional notes)</Text>
              <Text style={s.bulletPoint}>• Driver profile details (name, vehicle type, optional gender, optional phone/city, ride platforms, and preset avatar ID or optional compressed profile photo)</Text>
              <Text style={s.bulletPoint}>• Report preferences, notification preferences, and app rating status</Text>
            </View>
            <Text style={[s.body, { marginTop: 6 }]}>
              You can choose between Automatic Backup (Daily — prioritized at night before midnight, Weekly, or Monthly) or Manual Backup in Backup Options. While offline, your rides remain safely on your phone and sync once internet returns.
            </Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              If you sign in to an account with an existing backup and choose not to restore it, that previous cloud backup is scheduled for permanent deletion after 7 days (verified using network time). You can restore it anytime within those 7 days by signing back in.
            </Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              Each user's cloud data is strictly isolated to their own authenticated account via Firebase Security Rules. You retain full ownership of your data, may sign out anytime while keeping your local rides on your phone, or clear local data and app-private exports via Reset All Data.
            </Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>3. EXPORT CENTER & MONTHLY QUOTAS</Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              Generating monthly PDF and JPG reports requires signing in to an account. New accounts receive 10 free exports during their first 30 days after sign-up (non-rollover), followed by 3 free exports per 30-day cycle.
            </Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              Export usage counters are stored in your private account metadata and verified against Firebase server timestamps to ensure fair, accurate quota tracking.
            </Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>4. ANONYMOUS ANALYTICS & IN-APP FEEDBACK</Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              RideXpense uses Google Analytics for Firebase (GA4) to understand feature usage, monitor app reliability, and improve driver tools. Analytics events include screens visited, general feature actions (such as adding entries or exporting reports), and anonymous driver segments (vehicle type, optional gender, selected platforms, and rounded amount ranges).
            </Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              Your name, email address, phone number, personal entry notes, and exact transaction amounts are never sent to analytics.
            </Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              If you voluntarily submit a message through Feedback & Support, your selected category, message, app version/build, vehicle type, platform, and optional contact email are stored in Cloud Firestore solely so our team can assist you and improve RideXpense.
            </Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>5. LOCAL NOTIFICATIONS & REMINDERS</Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              With your permission, RideXpense schedules on-device local notifications for:
            </Text>
            <View style={{ marginTop: 6, paddingLeft: 8 }}>
              <Text style={s.bulletPoint}>• Daily evening income and expense reminders (only while actively using the app)</Text>
              <Text style={s.bulletPoint}>• Monthly insights and report export confirmations</Text>
              <Text style={s.bulletPoint}>• A one-time cloud backup reminder for active local-only users</Text>
              <Text style={s.bulletPoint}>• Occasional monthly re-engagement nudges if inactive</Text>
            </View>
            <Text style={[s.body, { marginTop: 6 }]}>
              You can customize or disable notifications at any time in Notification Preferences or your device's system settings. Your in-app opt-out choice is respected across app restarts.
            </Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>6. TERMS OF USE, TRADEMARKS & DISCLAIMERS</Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              RideXpense is provided strictly as a personal income and expense tracking tool for drivers. The application does not provide:
            </Text>
            <View style={{ marginTop: 6, paddingLeft: 8 }}>
              <Text style={s.bulletPoint}>• Financial or investment advice</Text>
              <Text style={s.bulletPoint}>• Tax, legal, or accounting services</Text>
            </View>
            <Text style={[s.body, { marginTop: 6 }]}>
              You remain solely responsible for verifying the accuracy of your recorded entries and exported reports before using them for tax, fleet, or financial purposes.
            </Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              Third-party platform names mentioned in the app (such as Uber, InDriver, Yango, or Careem) are trademarks of their respective owners. RideXpense is an independent application and is not affiliated with, endorsed by, or sponsored by any ride-hailing or delivery company.
            </Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>7. CONTACT & DATA DELETION REQUESTS</Text>
            <Text style={[s.body, { marginTop: 8, color: C.textPrimary }]}>Developer: Talha Labs (RideXpense Team)</Text>
            <Text style={[s.body, { marginTop: 4 }]}>Support Email: contact.talharasheed@gmail.com</Text>
            <Text style={[s.body, { marginTop: 4 }]}>Expected Response Time: Within 24 hours</Text>
            <Text style={[s.body, { marginTop: 8 }]}>
              To request permanent deletion of your cloud account or stored backup data at any time, email our support address from your registered account email.
            </Text>

            <View style={{ marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: C.border }}>
              <Text style={s.metaText}>
                {appVersion !== 'Unknown'
                  ? `Version ${appVersion} (Build ${appBuild})`
                  : 'Version Unknown'}
              </Text>
              <Text style={s.metaText}>© 2026 RideXpense • Talha Labs</Text>
            </View>
          </View>

        </ScrollView>
      </SafeAreaView>
    );
  }

  if (type === 'rate-app') {
    const showRateButton = ratingStateLoaded && !hasRated;
    const showThankYou = ratingStateLoaded && hasRated;

    return (
      <SafeAreaView style={s.safeArea}>
        {renderHeader('Rate RideXpense')}
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <View style={[s.heroIconWrap, { backgroundColor: '#fbbf2418', marginBottom: 16 }]}>
            <Feather name="star" size={28} color="#fbbf24" />
          </View>
          <Text style={s.title}>
            {showThankYou ? 'Thank You for Rating!' : 'Enjoying RideXpense?'}
          </Text>
          <Text style={s.subtitle}>
            {showThankYou
              ? 'Your support helps fellow drivers discover RideXpense.'
              : 'Rate RideXpense right inside the app — takes less than 5 seconds.'}
          </Text>

          <View style={s.infoCard}>
            <Text style={s.body}>
              {showThankYou
                ? 'We really appreciate you taking the time to rate RideXpense on Google Play. Keep driving safely and tracking every ride!'
                : 'If RideXpense helps you track your rides, fuel, and real take-home profit, your rating helps fellow drivers discover the app on Google Play!'}
            </Text>
          </View>

          {showRateButton ? (
            <TouchableOpacity
              style={[s.actionBtn, { marginTop: 24 }]}
              activeOpacity={0.85}
              onPress={handleRateNow}
              disabled={reviewLoading}
            >
              {reviewLoading ? (
                <ActivityIndicator size="small" color="#0d0096" />
              ) : (
                <Feather name="star" size={18} color="#0d0096" />
              )}
              <Text style={s.actionBtnText}>Rate Now</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return null;
}

const s = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 18, paddingTop: 8, paddingBottom: 12, gap: 12,
  },
  headerBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: C.surfaceLow,
    borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { color: C.textPrimary, fontSize: 22, fontWeight: '800' },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 60 },
  heroIconWrap: {
    width: 72, height: 72, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
  },
  title: { color: C.textPrimary, fontSize: 28, fontWeight: '800' },
  subtitle: { marginTop: 8, color: C.textMuted, fontSize: 14, lineHeight: 21 },
  infoCard: {
    marginTop: 22, borderRadius: 22, padding: 18, backgroundColor: C.surface,
    borderWidth: 1, borderColor: C.border,
  },
  body: { color: C.textMuted, fontSize: 14, lineHeight: 22 },
  bulletPoint: { color: C.textMuted, fontSize: 14, lineHeight: 24, marginBottom: 4 },
  noteLabel: {
    color: C.primary, fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase',
  },
  footerMeta: { marginTop: 40, alignItems: 'center' },
  metaText: { color: C.textDim, fontSize: 12, marginBottom: 4 },
  actionBtn: {
    backgroundColor: C.primary, borderRadius: 16, height: 56,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
  },
  actionBtnText: { color: '#0d0096', fontSize: 16, fontWeight: '700' },
  secondaryBtn: {
    backgroundColor: C.surfaceLow, borderRadius: 16, height: 56, marginTop: 12,
    borderWidth: 1, borderColor: C.border,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
  },
  secondaryBtnText: { color: C.textPrimary, fontSize: 16, fontWeight: '700' },
  catRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
  },
  catChipActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  catChipTxt: {
    fontSize: 12.5,
    fontWeight: '600',
    color: C.textMuted,
  },
  catChipTxtActive: {
    color: '#0d0096',
    fontWeight: '700',
  },
  feedbackTextarea: {
    backgroundColor: C.bg,
    borderRadius: 14,
    padding: 14,
    minHeight: 120,
    fontSize: 14,
    color: C.textPrimary,
    borderWidth: 1,
    borderColor: C.border,
  },
  feedbackInput: {
    backgroundColor: C.bg,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: C.textPrimary,
    borderWidth: 1,
    borderColor: C.border,
  },
});
