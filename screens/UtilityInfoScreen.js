import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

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

const CONTENT = {
  feedback: {
    icon: 'message-square',
    title: 'Feedback',
    subtitle: 'Product feedback is being shaped into a dedicated local flow.',
    body: 'This area is ready for future issue reports, feature requests, and structured feedback sync once the app adds cloud services.',
    accent: C.tertiary,
  },
  'rate-app': {
    icon: 'star',
    title: 'Rate App',
    subtitle: 'Store review support is prepared for a later release.',
    body: 'We will connect this to the real app store review flow when platform packaging and release distribution are finalized.',
    accent: '#fbbf24',
  },
  support: {
    icon: 'life-buoy',
    title: 'Support',
    subtitle: 'A dedicated support path is planned for troubleshooting and help.',
    body: 'This screen is intentionally simple today so it can later grow into FAQs, recovery tools, and direct support contact without changing the menu architecture.',
    accent: C.secondary,
  },
  about: {
    icon: 'info',
    title: 'About RideExpense',
    subtitle: 'Local-first expense tracking with analytics and notification intelligence.',
    body: 'RideExpense is structured to support notifications, exports, backups, and cloud sync later while keeping today’s experience fast and private on device.',
    accent: C.primary,
  },
};

export default function UtilityInfoScreen({ navigation, route }) {
  const type = route.params?.type || 'about';
  const content = useMemo(() => CONTENT[type] || CONTENT.about, [type]);

  return (
    <SafeAreaView style={s.safeArea}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.headerBtn} hitSlop={10}>
          <Feather name="arrow-left" size={22} color={C.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>{content.title}</Text>
      </View>

      <View style={s.content}>
        <View style={[s.heroIconWrap, { backgroundColor: `${content.accent}18` }]}>
          <Feather name={content.icon} size={28} color={content.accent} />
        </View>

        <Text style={s.title}>{content.title}</Text>
        <Text style={s.subtitle}>{content.subtitle}</Text>

        <View style={s.infoCard}>
          <Text style={s.body}>{content.body}</Text>
        </View>

        <View style={s.noteCard}>
          <Text style={s.noteLabel}>Prepared For Future Scale</Text>
          <Text style={s.noteText}>
            This route is intentionally lightweight today so it can later connect to store reviews, contact flows, help docs, or backend-driven tools without reworking the hub entry structure.
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: C.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 12,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: C.textPrimary,
    fontSize: 22,
    fontWeight: '800',
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  heroIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  title: {
    marginTop: 18,
    color: C.textPrimary,
    fontSize: 28,
    fontWeight: '800',
  },
  subtitle: {
    marginTop: 8,
    color: C.textMuted,
    fontSize: 14,
    lineHeight: 21,
  },
  infoCard: {
    marginTop: 22,
    borderRadius: 22,
    padding: 18,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  body: {
    color: C.textMuted,
    fontSize: 14,
    lineHeight: 22,
  },
  noteCard: {
    marginTop: 14,
    borderRadius: 20,
    padding: 16,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.border,
  },
  noteLabel: {
    color: C.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  noteText: {
    marginTop: 8,
    color: C.textDim,
    fontSize: 13,
    lineHeight: 20,
  },
});
