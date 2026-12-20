import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Linking, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';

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

  const openEmail = (subject = '') => {
    Linking.openURL(`mailto:contact.talharasheed@gmail.com?subject=${encodeURIComponent(subject)}`)
      .catch(() => Alert.alert('Error', 'Could not open email client.'));
  };

  const copyEmail = async () => {
    await Clipboard.setStringAsync('contact.talharasheed@gmail.com');
    Alert.alert('Copied', 'Email address copied to clipboard.');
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
          <Text style={s.subtitle}>Because Every Drop of Fuel Counts.</Text>

          <View style={s.infoCard}>
            <Text style={s.body}>
              RideXpense was built for ride-hailing drivers who want a simple and professional way to manage earnings, expenses and business performance.
            </Text>
            <Text style={[s.body, { marginTop: 12 }]}>
              Track daily income, fuel expenses, maintenance costs and business insights in one place while maintaining complete control over your data.
            </Text>
          </View>

          <View style={[s.infoCard, { marginTop: 16 }]}>
            <Text style={s.noteLabel}>DEVELOPER</Text>
            <Text style={[s.body, { marginTop: 4, color: C.textPrimary }]}>RideXpense Team</Text>
          </View>

          <TouchableOpacity style={[s.secondaryBtn, { marginTop: 16 }]} onPress={() => navigation.push('UtilityInfo', { type: 'licenses' })}>
            <Feather name="code" size={18} color={C.textPrimary} />
            <Text style={s.secondaryBtnText}>Open Source Licenses</Text>
          </TouchableOpacity>

          <View style={s.footerMeta}>
            <Text style={s.metaText}>
              {appVersion !== 'Unknown' 
                ? `Version ${appVersion} (Build ${appBuild})` 
                : 'Version Unknown'}
            </Text>
            <Text style={s.metaText}>© 2026 RideXpense</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (type === 'licenses') {
    const licenses = [
      { name: 'React Native', version: '0.81.5', license: 'MIT License' },
      { name: 'Expo', version: '~54.0.35', license: 'MIT License' },
      { name: 'Expo Notifications', version: '~0.32.17', license: 'MIT License' },
      { name: 'Expo Print', version: '~15.0.8', license: 'MIT License' },
      { name: 'Expo Sharing', version: '~14.0.8', license: 'MIT License' },
      { name: 'Expo FileSystem', version: '~17.0.1', license: 'MIT License' },
      { name: 'AsyncStorage', version: '2.2.0', license: 'MIT License' },
      { name: 'React Native Chart Kit', version: '^6.12.0', license: 'MIT License' },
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
    return (
      <SafeAreaView style={s.safeArea}>
        {renderHeader('Feedback')}
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <View style={[s.heroIconWrap, { backgroundColor: `${C.tertiary}18`, marginBottom: 16 }]}>
            <Feather name="message-square" size={28} color={C.tertiary} />
          </View>
          <Text style={s.title}>Send Feedback</Text>
          <Text style={s.subtitle}>Help us improve the RideXpense experience.</Text>

          <View style={s.infoCard}>
            <Text style={s.body}>
              Feedback submissions will be enabled in a future update.
            </Text>
          </View>

          <TouchableOpacity style={[s.actionBtn, { marginTop: 24 }]} onPress={() => openEmail('RideXpense Feedback')}>
            <Feather name="mail" size={18} color="#0d0096" />
            <Text style={s.actionBtnText}>Send Feedback via Email</Text>
          </TouchableOpacity>
        </ScrollView>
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
          
          <View style={s.infoCard}>
            <Text style={s.noteLabel}>1. PRIVACY</Text>
            <Text style={[s.body, { marginTop: 8 }]}>RideXpense currently stores all financial records locally on the user's device.</Text>
            <Text style={[s.body, { marginTop: 8 }]}>We do not collect, access, transmit, analyze or sell earnings, expenses or generated reports.</Text>
            <Text style={[s.body, { marginTop: 8 }]}>Reports remain visible only to the user unless the user explicitly chooses to export or share them.</Text>
            <Text style={[s.body, { marginTop: 8 }]}>Future versions may introduce optional cloud backup and synchronization features. Users will be informed before any cloud functionality is enabled.</Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>2. DATA STORAGE</Text>
            <Text style={[s.body, { marginTop: 8 }]}>All RideXpense data currently remains on the user's device.</Text>
            <Text style={[s.body, { marginTop: 8 }]}>This includes:</Text>
            <View style={{ marginTop: 4, paddingLeft: 8 }}>
              <Text style={s.bulletPoint}>• Income records</Text>
              <Text style={s.bulletPoint}>• Expense records</Text>
              <Text style={s.bulletPoint}>• Analytics</Text>
              <Text style={s.bulletPoint}>• Generated reports</Text>
              <Text style={s.bulletPoint}>• Notification preferences</Text>
            </View>
            <Text style={[s.body, { marginTop: 4 }]}>RideXpense Team cannot access this information.</Text>
            <Text style={[s.body, { marginTop: 8 }]}>Users retain full ownership and control of their data.</Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>3. NOTIFICATIONS</Text>
            <Text style={[s.body, { marginTop: 8 }]}>RideXpense requests notification permission only for:</Text>
            <View style={{ marginTop: 4, paddingLeft: 8 }}>
              <Text style={s.bulletPoint}>• Income reminders</Text>
              <Text style={s.bulletPoint}>• Expense reminders</Text>
              <Text style={s.bulletPoint}>• Monthly insights</Text>
              <Text style={s.bulletPoint}>• Report completion notifications</Text>
            </View>
            <Text style={[s.body, { marginTop: 4 }]}>Internal notifications are designed to assist record keeping and remain non-intrusive.</Text>
            <Text style={[s.body, { marginTop: 8 }]}>Users may disable notifications at any time from system settings.</Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>4. TERMS OF USE</Text>
            <Text style={[s.body, { marginTop: 8 }]}>RideXpense is intended solely as a personal financial tracking tool for ride-hailing drivers.</Text>
            <Text style={[s.body, { marginTop: 8 }]}>The application does not provide:</Text>
            <View style={{ marginTop: 4, paddingLeft: 8 }}>
              <Text style={s.bulletPoint}>• Financial advice</Text>
              <Text style={s.bulletPoint}>• Tax advice</Text>
              <Text style={s.bulletPoint}>• Investment advice</Text>
              <Text style={s.bulletPoint}>• Accounting services</Text>
            </View>
            <Text style={[s.body, { marginTop: 4 }]}>Users remain responsible for verifying the accuracy of exported reports and financial records.</Text>
          </View>

          <View style={s.infoCard}>
            <Text style={s.noteLabel}>5. CONTACT INFORMATION</Text>
            <Text style={[s.body, { marginTop: 8, color: C.textPrimary }]}>Developer: RideXpense Team</Text>
            <Text style={[s.body, { marginTop: 4 }]}>Tagline: Because Every Drop of Fuel Counts.</Text>
            <Text style={[s.body, { marginTop: 4 }]}>Support Email: contact.talharasheed@gmail.com</Text>
            <Text style={[s.body, { marginTop: 4 }]}>Expected Response Time: Within 24 hours</Text>
            
            <View style={{ marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: C.border }}>
              <Text style={s.metaText}>
                {appVersion !== 'Unknown' 
                  ? `Version ${appVersion} (Build ${appBuild})` 
                  : 'Version Unknown'}
              </Text>
              <Text style={s.metaText}>© 2026 RideXpense</Text>
            </View>
          </View>

        </ScrollView>
      </SafeAreaView>
    );
  }

  if (type === 'rate-app') {
    return (
      <SafeAreaView style={s.safeArea}>
        {renderHeader('Rate RideXpense')}
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <View style={[s.heroIconWrap, { backgroundColor: '#fbbf2418', marginBottom: 16 }]}>
            <Feather name="star" size={28} color="#fbbf24" />
          </View>
          <Text style={s.title}>Rate RideXpense</Text>
          <Text style={s.subtitle}>Coming soon to the Play Store!</Text>

          <View style={s.infoCard}>
            <Text style={s.body}>
              Rating will become available after the Play Store launch.
            </Text>
          </View>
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
});
