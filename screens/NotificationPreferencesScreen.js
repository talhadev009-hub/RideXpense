import React, { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { View, Text, StyleSheet, TouchableOpacity, Switch, Linking, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useNotifications } from '../context/NotificationContext';

const C = {
  bg: '#111319',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  secondary: '#a4c9ff',
  success: '#4ade80',
  error: '#ffb4ab',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

function PreferenceRow({ icon, title, subtitle, value, onToggle, disabled }) {
  return (
    <TouchableOpacity 
      style={[s.row, disabled && { opacity: 0.5 }]} 
      activeOpacity={0.82} 
      onPress={() => !disabled && onToggle(!value)}
      disabled={disabled}
    >
      <View style={s.iconWrap}>
        <Feather name={icon} size={18} color={disabled ? C.textDim : C.primary} />
      </View>
      <View style={s.rowText}>
        <Text style={s.rowTitle}>{title}</Text>
        <Text style={s.rowSub}>{subtitle}</Text>
      </View>
      <View pointerEvents="none">
        <Switch
          value={value}
          onValueChange={onToggle}
          trackColor={{ false: '#282a30', true: disabled ? C.surfaceHigh : C.success }}
          thumbColor={disabled ? '#888' : '#fff'}
          disabled={disabled}
        />
      </View>
    </TouchableOpacity>
  );
}

export default function NotificationPreferencesScreen({ navigation }) {
  const { settings, osPermission, updateSettings, checkOSPermission, requestOSPermission } = useNotifications();

  useFocusEffect(
    useCallback(() => {
      checkOSPermission().catch(() => {});
    }, [checkOSPermission])
  );

  const setPreference = (key, value) => {
    updateSettings({ [key]: value }).catch(() => {});
  };

  const pushEnabled = osPermission === 'granted' && settings.pushNotificationsEnabled;
  const inAppEnabled = settings.inAppNotificationsEnabled;
  const channelsActive = pushEnabled || inAppEnabled;

  return (
    <SafeAreaView style={s.safeArea}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backButton} hitSlop={10}>
          <Feather name="arrow-left" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        <View style={s.headerText}>
          <Text style={s.title}>Notifications</Text>
          <Text style={s.subtitle}>Manage your reminders and alerts</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.content}>
        
        {/* OS Permission Status Card */}
        <View style={s.statusCard}>
          <View style={s.statusRow}>
            <View
              style={[
                s.statusIconWrap,
                {
                  backgroundColor:
                    osPermission === 'granted'
                      ? 'rgba(74, 222, 128, 0.14)'
                      : osPermission === 'undetermined'
                        ? 'rgba(164, 201, 255, 0.14)'
                        : 'rgba(255, 180, 171, 0.14)',
                },
              ]}
            >
              <Feather
                name={osPermission === 'granted' ? 'bell' : osPermission === 'undetermined' ? 'bell' : 'bell-off'}
                size={20}
                color={
                  osPermission === 'granted'
                    ? C.success
                    : osPermission === 'undetermined'
                      ? C.secondary
                      : C.error
                }
              />
            </View>
            <View style={s.statusTextWrap}>
              <Text style={s.statusTitle}>Push Notifications Status</Text>
              <View style={s.statusBadgeRow}>
                {osPermission === 'granted' && settings.pushNotificationsEnabled ? (
                  <Text style={[s.statusBadge, { color: C.success }]}>🔔 Active & Enabled</Text>
                ) : osPermission === 'granted' ? (
                  <Text style={[s.statusBadge, { color: C.secondary }]}>🔕 Paused in App</Text>
                ) : osPermission === 'undetermined' ? (
                  <Text style={[s.statusBadge, { color: C.secondary }]}>⏳ Not Set Up</Text>
                ) : (
                  <Text style={[s.statusBadge, { color: C.error }]}>🔕 Disabled</Text>
                )}
              </View>
            </View>
          </View>
          {osPermission !== 'granted' && (
            <View style={s.statusAlert}>
              <Text style={s.statusAlertText}>
                {osPermission === 'undetermined' 
                  ? 'RideXpense needs permission to send you helpful reminders.' 
                  : 'RideXpense cannot send reminders because notification permission is disabled.'}
              </Text>
              {osPermission !== 'undetermined' && (
                <TouchableOpacity 
                  style={s.settingsBtn}
                  onPress={() => Linking.openSettings()}
                >
                  <Text style={s.settingsBtnText}>Open Settings</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        <Text style={s.sectionTitle}>MASTER CONTROLS</Text>
        <View style={s.card}>
          <PreferenceRow
            icon="bell"
            title="Push Notifications"
            subtitle="Receive alerts outside the app"
            value={settings.pushNotificationsEnabled && osPermission === 'granted'}
            onToggle={async (val) => {
              if (osPermission === 'undetermined') {
                await requestOSPermission();
              } else {
                setPreference('pushNotificationsEnabled', val);
              }
            }}
            disabled={osPermission === 'denied' || osPermission === 'unknown'}
          />
          <PreferenceRow
            icon="inbox"
            title="In-App Notifications"
            subtitle="Show alerts inside the Notification Center"
            value={settings.inAppNotificationsEnabled}
            onToggle={(val) => setPreference('inAppNotificationsEnabled', val)}
          />
        </View>

        <Text style={s.sectionTitle}>REMINDERS & ALERTS</Text>
        <View style={s.card}>
          <PreferenceRow
            icon="dollar-sign"
            title="Income Reminders"
            subtitle="Daily reminder to log your earnings"
            value={settings.incomeReminders}
            onToggle={(val) => setPreference('incomeReminders', val)}
            disabled={!channelsActive}
          />
          <PreferenceRow
            icon="shopping-bag"
            title="Expense Reminders"
            subtitle="Daily reminder to log fuel and costs"
            value={settings.expenseReminders}
            onToggle={(val) => setPreference('expenseReminders', val)}
            disabled={!channelsActive}
          />
          <PreferenceRow
            icon="pie-chart"
            title="Monthly Insights"
            subtitle="Get notified when monthly reports are ready"
            value={settings.monthlyInsights}
            onToggle={(val) => setPreference('monthlyInsights', val)}
            disabled={!channelsActive}
          />
          <PreferenceRow
            icon="download"
            title="Export Confirmations"
            subtitle="Confirm when a report is successfully exported"
            value={settings.exportConfirmations}
            onToggle={(val) => setPreference('exportConfirmations', val)}
            disabled={!channelsActive}
          />
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#191b22',
    borderWidth: 1,
    borderColor: '#2a2c33',
  },
  headerText: { flex: 1 },
  title: { color: C.textPrimary, fontSize: 22, fontWeight: '800' },
  subtitle: { marginTop: 3, color: C.textDim, fontSize: 12 },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  
  statusCard: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 20,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  statusIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#191b22',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#2a2c33',
  },
  statusTextWrap: {
    flex: 1,
  },
  statusTitle: {
    color: C.textDim,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 2,
  },
  statusBadge: {
    fontSize: 15,
    fontWeight: '800',
  },
  statusAlert: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: C.surfaceHigh,
  },
  statusAlertText: {
    color: C.textMuted,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 12,
  },
  settingsBtn: {
    backgroundColor: C.surfaceHigh,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  settingsBtnText: {
    color: C.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },

  sectionTitle: {
    color: C.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    backgroundColor: C.surface,
    borderRadius: 20,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
    marginBottom: 24,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: C.surfaceHigh,
    gap: 12,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(192,193,255,0.08)',
  },
  rowText: { flex: 1 },
  rowTitle: { color: C.textPrimary, fontSize: 15, fontWeight: '700' },
  rowSub: { marginTop: 4, color: C.textMuted, fontSize: 12, lineHeight: 17 },
});
