import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
  Easing,
} from 'react-native';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { width: W } = Dimensions.get('window');

const C = {
  bg: '#111319',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  primary: '#c0c1ff',
  secondary: '#a4c9ff',
  tertiary: '#4de082',
  amber: '#fbbf24',
  error: '#ffb4ab',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

// Bottom tab order in MainTabs: 0=Dashboard, 1=History, 2=Add (+), 3=Reports, 4=Profile
// targetArea: 'tab' (0..4) or 'top-menu' (top-left menu drawer for Export Center)
const SLIDES = [
  {
    key: 'dashboard',
    title: 'Your Daily Profit Hub',
    screenBadge: 'Dashboard',
    description:
      'See today’s earnings, monthly income, expenses, net savings, and your expense breakdown chart at a glance. Use the month pill to switch months anytime.',
    tip: 'Swipe the breakdown donut chart left or right to switch between Expenses and Income.',
    icon: 'view-dashboard-outline',
    accent: C.primary,
    targetArea: 'tab',
    tabIndex: 0,
    highlights: ['Today’s Income', 'Net Savings', 'Breakdown Chart'],
  },
  {
    key: 'add',
    title: 'Log Rides & Fuel in Seconds',
    screenBadge: 'Quick Add (+)',
    description:
      'Tap the center + button anytime to record ride earnings or expenses like Fuel, Maintenance, Food, Car Wash, or Puncture.',
    tip: 'Categories automatically adapt based on whether you drive a Car or ride a Bike.',
    icon: 'plus-circle-outline',
    accent: C.tertiary,
    targetArea: 'tab',
    tabIndex: 2,
    highlights: ['Income & Expense', 'Smart Categories', 'Date & Notes'],
  },
  {
    key: 'history',
    title: 'Review & Edit Any Entry',
    screenBadge: 'History',
    description:
      'View every logged entry organized by month. Made a typo? Tap any entry card or its edit icon to update the amount, category, date, or note.',
    tip: 'Edits update your totals, charts, and cloud backup automatically.',
    icon: 'history',
    accent: C.secondary,
    targetArea: 'tab',
    tabIndex: 1,
    highlights: ['Monthly List', 'Tap to Edit', 'Instant Delete'],
  },
  {
    key: 'reports',
    title: 'Track Trends Over Time',
    screenBadge: 'Analytics & Reports',
    description:
      'Compare your income vs. expenses across 3M, 6M, and 12M timeframes to spot your most profitable months and control fuel costs.',
    tip: 'Tap any month summary to jump straight into its detailed entries.',
    icon: 'chart-line',
    accent: C.amber,
    targetArea: 'tab',
    tabIndex: 3,
    highlights: ['3M / 6M / 12M', 'Cash Flow Chart', 'Revenue vs Cost'],
  },
  {
    key: 'export',
    title: 'Share PDF & JPG Reports',
    screenBadge: 'Menu → Export Center',
    description:
      'Open the top-left menu anytime to access the Export Center and Notification Center. Generate clean monthly PDF statements or shareable JPG summaries in one tap.',
    tip: 'Customize whether your photo, vehicle, and ride platforms appear on exports.',
    icon: 'file-export-outline',
    accent: C.primary,
    targetArea: 'top-menu',
    tabIndex: -1,
    highlights: ['PDF Statement', 'JPG Infographic', 'One-Tap Share'],
  },
  {
    key: 'profile',
    title: 'Cloud Backup & Profile',
    screenBadge: 'Settings',
    description:
      'Sign in with Google or Email in Settings to back up your rides to the cloud—so you never lose data if you switch or reset your phone. You can also update your Vehicle, Platforms, and Avatar here.',
    tip: 'RideXpense works 100% offline on the road and syncs automatically when online.',
    icon: 'cloud-check-outline',
    accent: C.tertiary,
    targetArea: 'tab',
    tabIndex: 4,
    highlights: ['Cloud Backup', 'Car / Bike Switch', 'Custom Avatars'],
  },
];

const TAB_LABELS = [
  { label: 'Dashboard', icon: 'view-dashboard-outline' },
  { label: 'History', icon: 'history' },
  { label: 'Add', icon: 'plus' },
  { label: 'Reports', icon: 'chart-bar' },
  { label: 'Settings', icon: 'account-outline' },
];

export default function AppTutorialModal({ visible, onComplete }) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const [navInnerW, setNavInnerW] = useState(W - 34);

  const cardOpacity = useRef(new Animated.Value(0)).current;
  const cardSlide = useRef(new Animated.Value(20)).current;
  const iconScale = useRef(new Animated.Value(0.85)).current;
  const progressAnim = useRef(new Animated.Value(1 / SLIDES.length)).current;
  const spotlightX = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const slide = SLIDES[index];
  const total = SLIDES.length;
  const tabSlotW = navInnerW / 5;

  useEffect(() => {
    if (!visible) {
      setIndex(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.08,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [visible, pulseAnim]);

  useEffect(() => {
    if (!visible) return;

    cardOpacity.setValue(0);
    cardSlide.setValue(18);
    iconScale.setValue(0.82);

    Animated.parallel([
      Animated.timing(cardOpacity, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(cardSlide, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(iconScale, {
        toValue: 1,
        friction: 6,
        tension: 70,
        useNativeDriver: true,
      }),
      Animated.timing(progressAnim, {
        toValue: (index + 1) / total,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();

    if (slide.targetArea === 'tab' && slide.tabIndex >= 0) {
      Animated.spring(spotlightX, {
        toValue: slide.tabIndex * tabSlotW,
        friction: 7,
        tension: 65,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, index, slide.targetArea, slide.tabIndex, tabSlotW, cardOpacity, cardSlide, iconScale, progressAnim, spotlightX, total]);

  const handleNext = () => {
    if (index < total - 1) {
      setIndex(index + 1);
    } else {
      onComplete?.();
    }
  };

  const handleBack = () => {
    if (index > 0) setIndex(index - 1);
  };

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onComplete}>
      <View style={[s.overlay, { paddingTop: insets.top + 10, paddingBottom: Math.max(insets.bottom, 12) }]}>
        {/* Top Bar: Step Counter + Skip */}
        <View style={s.topBar}>
          <View style={s.stepPill}>
            <Text style={s.stepPillTxt}>
              {index + 1} / {total}
            </Text>
          </View>

          {slide.targetArea === 'top-menu' ? (
            <Animated.View style={[s.topMenuSpotlight, { transform: [{ scale: pulseAnim }] }]}>
              <Feather name="menu" size={18} color={C.primary} />
              <Text style={s.topMenuSpotlightTxt}>Top-left Menu</Text>
            </Animated.View>
          ) : (
            <Text style={s.topGuideLabel}>Quick App Guide</Text>
          )}

          <TouchableOpacity onPress={onComplete} hitSlop={10} style={s.skipBtn}>
            <Text style={s.skipTxt}>Skip</Text>
          </TouchableOpacity>
        </View>

        {/* Smooth Progress Bar */}
        <View style={s.progressTrack}>
          <Animated.View
            style={[
              s.progressFill,
              {
                backgroundColor: slide.accent,
                width: progressAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0%', '100%'],
                }),
              },
            ]}
          />
        </View>

        {/* Main Walkthrough Card */}
        <View style={s.centerArea}>
          <Animated.View
            style={[
              s.card,
              {
                opacity: cardOpacity,
                transform: [{ translateY: cardSlide }],
              },
            ]}
          >
            {/* Header Badge & Icon */}
            <View style={s.cardTop}>
              <Animated.View
                style={[
                  s.iconBox,
                  {
                    backgroundColor: `${slide.accent}1F`,
                    borderColor: `${slide.accent}55`,
                    transform: [{ scale: iconScale }],
                  },
                ]}
              >
                <MaterialCommunityIcons name={slide.icon} size={32} color={slide.accent} />
              </Animated.View>

              <View style={[s.screenTag, { borderColor: `${slide.accent}50`, backgroundColor: `${slide.accent}15` }]}>
                <Text style={[s.screenTagTxt, { color: slide.accent }]}>{slide.screenBadge}</Text>
              </View>
            </View>

            <Text style={s.title}>{slide.title}</Text>
            <Text style={s.desc}>{slide.description}</Text>

            {/* Feature Highlight Boxes */}
            <View style={s.highlightRow}>
              {slide.highlights.map((item) => (
                <View key={item} style={s.highlightBox}>
                  <Ionicons name="checkmark-circle" size={14} color={slide.accent} />
                  <Text style={s.highlightTxt}>{item}</Text>
                </View>
              ))}
            </View>

            {/* Pro Tip Box */}
            <View style={s.tipBox}>
              <Feather name="zap" size={14} color={C.amber} style={{ marginTop: 2 }} />
              <Text style={s.tipTxt}>{slide.tip}</Text>
            </View>

            {/* Controls */}
            <View style={s.btnRow}>
              {index > 0 ? (
                <TouchableOpacity style={s.backBtn} onPress={handleBack} activeOpacity={0.8}>
                  <Feather name="arrow-left" size={16} color={C.textMuted} />
                  <Text style={s.backBtnTxt}>Back</Text>
                </TouchableOpacity>
              ) : (
                <View style={s.dotsInline}>
                  {SLIDES.map((sl, i) => (
                    <View
                      key={sl.key}
                      style={[
                        s.dot,
                        i === index && [s.dotActive, { backgroundColor: slide.accent }],
                      ]}
                    />
                  ))}
                </View>
              )}

              <TouchableOpacity
                style={[s.nextBtn, { backgroundColor: slide.accent }]}
                onPress={handleNext}
                activeOpacity={0.85}
              >
                <Text style={s.nextBtnTxt}>
                  {index === total - 1 ? 'Start Using App' : 'Next'}
                </Text>
                <Feather
                  name={index === total - 1 ? 'check' : 'arrow-right'}
                  size={17}
                  color="#0d0096"
                />
              </TouchableOpacity>
            </View>
          </Animated.View>
        </View>

        {/* Animated Bottom Navigation Spotlight Box */}
        <View style={s.navGuideWrap}>
          <Text style={s.navGuideCaption}>
            {slide.targetArea === 'tab'
              ? `Find "${slide.screenBadge}" on the bottom bar:`
              : 'Tap the ☰ menu icon at the top-left of Dashboard'}
          </Text>
          <View
            style={s.navBarMock}
            onLayout={(e) => {
              const measured = e.nativeEvent.layout.width - 2;
              if (measured > 0) setNavInnerW(measured);
            }}
          >
            {slide.targetArea === 'tab' ? (
              <Animated.View
                style={[
                  s.spotlightBox,
                  {
                    width: Math.max(0, tabSlotW - 4),
                    borderColor: slide.accent,
                    backgroundColor: `${slide.accent}22`,
                    transform: [{ translateX: spotlightX }, { scale: pulseAnim }],
                  },
                ]}
              />
            ) : null}

            {TAB_LABELS.map((tab, i) => {
              const isTarget = slide.targetArea === 'tab' && slide.tabIndex === i;
              return (
                <View key={tab.label} style={s.navSlot}>
                  <MaterialCommunityIcons
                    name={tab.icon}
                    size={i === 2 ? 22 : 19}
                    color={isTarget ? slide.accent : C.textDim}
                  />
                  <Text
                    style={[
                      s.navSlotTxt,
                      isTarget && { color: C.textPrimary, fontWeight: '700' },
                    ]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(11, 13, 20, 0.90)',
    paddingHorizontal: 16,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  stepPill: {
    backgroundColor: C.surfaceHigh,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#3a3c46',
  },
  stepPillTxt: {
    color: C.primary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  topGuideLabel: {
    color: C.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  topMenuSpotlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(192, 193, 255, 0.16)',
    borderWidth: 1.5,
    borderColor: C.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  topMenuSpotlightTxt: {
    color: C.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  skipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  skipTxt: {
    color: C.textDim,
    fontSize: 13,
    fontWeight: '600',
  },
  progressTrack: {
    height: 4,
    backgroundColor: C.surfaceHigh,
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  centerArea: {
    flex: 1,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: C.surface,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  iconBox: {
    width: 60,
    height: 60,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screenTag: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  screenTagTxt: {
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: C.textPrimary,
    marginBottom: 8,
  },
  desc: {
    fontSize: 14,
    color: C.textMuted,
    lineHeight: 21,
    marginBottom: 16,
  },
  highlightRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  highlightBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.bg,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
  },
  highlightTxt: {
    color: C.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(251, 191, 36, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.22)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 20,
  },
  tipTxt: {
    flex: 1,
    color: C.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: C.surfaceHigh,
  },
  backBtnTxt: {
    color: C.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  dotsInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: C.surfaceHigh,
  },
  dotActive: {
    width: 18,
  },
  nextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
  },
  nextBtnTxt: {
    color: '#0d0096',
    fontSize: 15,
    fontWeight: '800',
  },
  navGuideWrap: {
    marginTop: 12,
  },
  navGuideCaption: {
    color: C.textDim,
    fontSize: 11,
    textAlign: 'center',
    marginBottom: 8,
    fontWeight: '600',
  },
  navBarMock: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surface,
    borderRadius: 20,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: C.surfaceHigh,
    position: 'relative',
  },
  spotlightBox: {
    position: 'absolute',
    left: 2,
    top: 4,
    bottom: 4,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  navSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  navSlotTxt: {
    fontSize: 10,
    color: C.textDim,
    fontWeight: '500',
  },
});
