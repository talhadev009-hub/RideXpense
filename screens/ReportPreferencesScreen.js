import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useProfile } from '../context/ProfileContext';

const C = {
  bg: '#111319',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

function PreferenceRow({ icon, title, subtitle, value, onToggle }) {
  return (
    <TouchableOpacity style={s.row} activeOpacity={0.82} onPress={() => onToggle(!value)}>
      <View style={s.iconWrap}>
        <Feather name={icon} size={18} color={C.primary} />
      </View>
      <View style={s.rowText}>
        <Text style={s.rowTitle}>{title}</Text>
        <Text style={s.rowSub}>{subtitle}</Text>
      </View>
      <View pointerEvents="none">
        <Switch
          value={value}
          onValueChange={onToggle}
          trackColor={{ false: '#282a30', true: '#818cf8' }}
          thumbColor="#fff"
        />
      </View>
    </TouchableOpacity>
  );
}

export default function ReportPreferencesScreen({ navigation }) {
  const { reportPreferences, updateReportPreferences } = useProfile();

  const setPreference = (key, value) => {
    updateReportPreferences({ [key]: value }).catch(() => {});
  };

  return (
    <SafeAreaView style={s.safeArea}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backButton} hitSlop={10}>
          <Feather name="arrow-left" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        <View style={s.headerText}>
          <Text style={s.title}>Report Preferences</Text>
          <Text style={s.subtitle}>Choose what appears in exported reports</Text>
        </View>
      </View>

      <View style={s.content}>
        <View style={s.card}>
          <PreferenceRow
            icon="image"
            title="Profile Picture"
            subtitle="Show your selected photo in report headers"
            value={reportPreferences.showProfilePhoto}
            onToggle={(value) => setPreference('showProfilePhoto', value)}
          />
          <PreferenceRow
            icon="truck"
            title="Driver Type"
            subtitle="Show Car Driver or Bike Driver"
            value={reportPreferences.showDriverType}
            onToggle={(value) => setPreference('showDriverType', value)}
          />
          <PreferenceRow
            icon="navigation"
            title="Platform"
            subtitle="Show Uber, InDrive, Yango, Careem, or Other"
            value={reportPreferences.showPlatform}
            onToggle={(value) => setPreference('showPlatform', value)}
          />
        </View>
      </View>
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
  content: { paddingHorizontal: 20 },
  card: {
    backgroundColor: C.surface,
    borderRadius: 20,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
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
    backgroundColor: 'rgba(192,193,255,0.1)',
  },
  rowText: { flex: 1 },
  rowTitle: { color: C.textPrimary, fontSize: 15, fontWeight: '700' },
  rowSub: { marginTop: 4, color: C.textMuted, fontSize: 12, lineHeight: 17 },
});
