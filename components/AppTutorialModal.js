import React, { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
  Easing,
} from 'react-native';
import Svg, { Path, Polygon } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTutorial } from '../context/TutorialContext';

const { width: W, height: H } = Dimensions.get('window');

const C = {
  primary: '#c0c1ff',
  tertiary: '#4de082',
  surface: '#1e1f26',
  surfaceHigh: '#282a30',
  textPrimary: '#e2e2eb',
  textMuted: '#c7c4d7',
  textDim: '#908fa0',
};

const ARROW_H = 62;

/**
 * Full-width curved / twisted SVG arrow connecting the tooltip card to the
 * exact horizontal center of the highlighted box with a tangent-aligned
 * solid arrowhead polygon.
 */
function TwistedArrow({ containerW, targetCenterX, pointingUp, twistRight }) {
  const safeW = Math.max(120, containerW || W);
  const sx = safeW * 0.5 + (twistRight ? 26 : -26);
  const sy = pointingUp ? ARROW_H - 4 : 4;
  const ex = Math.max(28, Math.min(safeW - 28, targetCenterX));
  const ey = pointingUp ? 4 : ARROW_H - 4;

  const c1x = sx + (twistRight ? -38 : 38);
  const c1y = pointingUp ? 42 : 20;
  const c2x = ex + (twistRight ? 22 : -22);
  const c2y = pointingUp ? 26 : 36;

  // Tangent vector at end point t=1 points from control point 2 -> end point
  const dx = ex - c2x;
  const dy = ey - c2y;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  // Stop shaft cleanly inside the arrowhead base
  const shaftEndX = ex - ux * 8;
  const shaftEndY = ey - uy * 8;

  // Solid arrowhead triangle aligned exactly with curve tangent
  const baseX = ex - ux * 12;
  const baseY = ey - uy * 12;
  const leftX = baseX + px * 6;
  const leftY = baseY + py * 6;
  const rightX = baseX - px * 6;
  const rightY = baseY - py * 6;

  const pathD = `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${shaftEndX} ${shaftEndY}`;
  const polyPoints = `${ex},${ey} ${leftX},${leftY} ${rightX},${rightY}`;

  return (
    <Svg width={safeW} height={ARROW_H} viewBox={`0 0 ${safeW} ${ARROW_H}`}>
      <Path
        d={pathD}
        stroke={C.primary}
        strokeWidth={2.8}
        strokeLinecap="round"
        fill="none"
      />
      <Polygon points={polyPoints} fill={C.primary} />
    </Svg>
  );
}

export default function AppTutorialModal({ currentRoute, onOpenAddTab, onBackToDashboard }) {
  const insets = useSafeAreaInsets();
  const {
    active,
    stepIndex,
    currentStep,
    totalSteps,
    targetVersion,
    nextStep,
    prevStep,
    finishTutorial,
    getTargetRect,
  } = useTutorial();

  const overlayRef = useRef(null);
  const [overlaySize, setOverlaySize] = useState({ width: W, height: H });
  const [rect, setRect] = useState(null);
  const [showFallback, setShowFallback] = useState(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const isVisible = Boolean(active && currentStep && currentStep.screen === currentRoute);

  useEffect(() => {
    if (!active) {
      fadeAnim.setValue(0);
      return;
    }
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [active, fadeAnim]);

  useEffect(() => {
    if (!isVisible) {
      setRect(null);
      setShowFallback(false);
      return;
    }

    let cancelled = false;
    let pollTimer = null;
    let settleTimer = null;

    setRect(null);
    setShowFallback(false);

    const fallbackTimer = setTimeout(() => {
      if (!cancelled) {
        setShowFallback(true);
      }
    }, 350);

    const readRect = async () => {
      const ow = overlaySize.width || W;
      const oh = overlaySize.height || H;

      // Exact computed position for the centered 60x60 '+' button on CustomTabBar (height: 80 + insets.bottom)
      if (currentStep.id === 'add_button') {
        const size = 60;
        return { x: (ow - size) / 2, y: oh - insets.bottom - 70, width: size, height: size };
      }

      const [measured, overlayOrigin] = await Promise.all([
        getTargetRect(currentStep.id),
        new Promise((resolve) => {
          const node = overlayRef.current;
          if (!node || typeof node.measureInWindow !== 'function') {
            resolve({ x: 0, y: 0 });
            return;
          }
          node.measureInWindow((ox, oy) => {
            resolve({ x: ox || 0, y: oy || 0 });
          });
        }),
      ]);

      if (!measured) return null;
      return {
        x: measured.x - overlayOrigin.x,
        y: measured.y - overlayOrigin.y,
        width: measured.width,
        height: measured.height,
      };
    };

    const runMeasure = async (attempt = 0) => {
      if (cancelled) return;
      const result = await readRect();
      if (cancelled) return;

      if (result) {
        clearTimeout(fallbackTimer);
        setShowFallback(false);
        setRect(result);
        // One final settle re-measurement to catch post-scroll / post-transition coordinates
        if (currentStep.id !== 'add_button') {
          settleTimer = setTimeout(async () => {
            if (cancelled) return;
            const settled = await readRect();
            if (!cancelled && settled) {
              setRect(settled);
            }
          }, 160);
        }
        return;
      }

      if (attempt < 30) {
        pollTimer = setTimeout(() => {
          runMeasure(attempt + 1);
        }, 80);
      }
    };

    runMeasure(0);

    return () => {
      cancelled = true;
      clearTimeout(fallbackTimer);
      if (pollTimer) clearTimeout(pollTimer);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, [isVisible, currentStep, targetVersion, getTargetRect, insets.bottom, overlaySize]);

  useEffect(() => {
    if (!isVisible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stepIndex === 0) {
        finishTutorial();
      } else if (currentStep?.id === 'add_toggle' && typeof onBackToDashboard === 'function') {
        prevStep();
        onBackToDashboard();
      } else {
        prevStep();
      }
      return true;
    });
    return () => sub.remove();
  }, [isVisible, stepIndex, currentStep?.id, finishTutorial, prevStep, onBackToDashboard]);

  if (!isVisible) return null;

  const ow = overlaySize.width || W;
  const oh = overlaySize.height || H;
  const pad = currentStep.pad ?? 0;

  const rx = rect ? Math.max(0, rect.x - pad) : ow / 2 - 40;
  const ry = rect ? Math.max(0, rect.y - pad) : oh / 2 - 40;
  const rw = rect ? Math.min(ow - rx, rect.width + pad * 2) : 80;
  const rh = rect ? Math.min(oh - ry, rect.height + pad * 2) : 80;
  const radius = currentStep.radius ?? 20;

  const targetCenterX = rx + rw / 2;
  const twistRight = currentStep.arrowCurve === 'right';

  const spaceBelow = oh - insets.bottom - (ry + rh);
  const spaceAbove = ry - (insets.top + 48);
  const placeBelow = spaceBelow >= 140 || spaceBelow >= spaceAbove;

  const tooltipPositionStyle = !rect
    ? { top: oh * 0.42 }
    : placeBelow
      ? { top: Math.max(insets.top + 52, Math.min(oh - insets.bottom - 136, ry + rh + 2)) }
      : { bottom: Math.max(insets.bottom + 16, Math.min(oh - insets.top - 136, oh - ry + 2)) };

  const handleNextPress = () => {
    if (currentStep.interactiveTarget && typeof onOpenAddTab === 'function') {
      onOpenAddTab();
      nextStep();
      return;
    }
    nextStep();
  };

  const handlePrevPress = () => {
    if (currentStep?.id === 'add_toggle' && typeof onBackToDashboard === 'function') {
      prevStep();
      onBackToDashboard();
      return;
    }
    prevStep();
  };

  return (
    <Animated.View
      ref={overlayRef}
      collapsable={false}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (
          width > 0 &&
          height > 0 &&
          (Math.abs(width - overlaySize.width) > 1 || Math.abs(height - overlaySize.height) > 1)
        ) {
          setOverlaySize({ width, height });
        }
      }}
      style={[s.root, { opacity: fadeAnim }]}
      pointerEvents="box-none"
    >
      {/* Scrim around the exact live UI element (full scrim while measuring) */}
      {rect ? (
        <>
          <View style={[s.scrim, { top: 0, left: 0, right: 0, height: ry }]} />
          <View style={[s.scrim, { top: ry, left: 0, width: rx, height: rh }]} />
          <View style={[s.scrim, { top: ry, left: rx + rw, right: 0, height: rh }]} />
          <View style={[s.scrim, { top: ry + rh, left: 0, right: 0, bottom: 0 }]} />
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, s.scrim]} />
      )}

      {/* Highlight rectangle tightly aligned with the real UI element */}
      {rect ? (
        currentStep.interactiveTarget ? (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleNextPress}
            style={[
              s.highlightRect,
              {
                top: ry,
                left: rx,
                width: rw,
                height: rh,
                borderRadius: radius,
                borderColor: C.tertiary,
              },
            ]}
          />
        ) : (
          <View
            pointerEvents="none"
            style={[
              s.highlightRect,
              {
                top: ry,
                left: rx,
                width: rw,
                height: rh,
                borderRadius: radius,
              },
            ]}
          />
        )
      ) : null}

      {/* Top compact bar: step counter + Skip */}
      <View style={[s.topBar, { top: insets.top + 8 }]}>
        <View style={s.counterPill}>
          <Text style={s.counterTxt}>
            {stepIndex + 1} / {totalSteps}
          </Text>
        </View>
        <TouchableOpacity onPress={finishTutorial} style={s.skipPill} hitSlop={10}>
          <Text style={s.skipTxt}>Skip</Text>
        </TouchableOpacity>
      </View>

      {/* Twisted SVG Arrow + Compact Half-Line Tooltip + Arrow Navigation */}
      {rect || showFallback ? (
        <View
          style={[s.tooltipContainer, tooltipPositionStyle]}
          pointerEvents="box-none"
        >
          {rect && placeBelow ? (
            <TwistedArrow
              containerW={ow}
              targetCenterX={targetCenterX}
              pointingUp={true}
              twistRight={twistRight}
            />
          ) : null}

          <View style={s.tooltipCard}>
            <Text style={s.tooltipText}>{currentStep.text}</Text>

            <View style={s.navRow}>
              <TouchableOpacity
                style={[s.arrowBtn, stepIndex === 0 && s.arrowBtnDisabled]}
                onPress={handlePrevPress}
                disabled={stepIndex === 0}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="arrow-back"
                  size={17}
                  color={stepIndex === 0 ? C.textDim : C.textPrimary}
                />
              </TouchableOpacity>

              <TouchableOpacity
                style={s.nextArrowBtn}
                onPress={handleNextPress}
                activeOpacity={0.85}
              >
                <Text style={s.nextArrowTxt}>
                  {currentStep.interactiveTarget
                    ? 'Open +'
                    : stepIndex === totalSteps - 1
                      ? 'Done'
                      : 'Next'}
                </Text>
                <Ionicons
                  name={stepIndex === totalSteps - 1 ? 'checkmark' : 'arrow-forward'}
                  size={16}
                  color="#0d0096"
                />
              </TouchableOpacity>
            </View>
          </View>

          {rect && !placeBelow ? (
            <TwistedArrow
              containerW={ow}
              targetCenterX={targetCenterX}
              pointingUp={false}
              twistRight={twistRight}
            />
          ) : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
  },
  scrim: {
    position: 'absolute',
    zIndex: 1,
    backgroundColor: 'rgba(8, 10, 16, 0.78)',
  },
  highlightRect: {
    position: 'absolute',
    zIndex: 10,
    borderWidth: 2,
    borderColor: C.primary,
    backgroundColor: 'transparent',
  },
  topBar: {
    position: 'absolute',
    zIndex: 30,
    elevation: 30,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  counterPill: {
    backgroundColor: 'rgba(30, 31, 38, 0.92)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#3a3c46',
  },
  counterTxt: {
    color: C.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  skipPill: {
    backgroundColor: 'rgba(30, 31, 38, 0.85)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#3a3c46',
  },
  skipTxt: {
    color: C.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  tooltipContainer: {
    position: 'absolute',
    zIndex: 30,
    elevation: 30,
    left: 0,
    right: 0,
  },
  tooltipCard: {
    marginHorizontal: 20,
    backgroundColor: '#1a1c24',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(192, 193, 255, 0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    zIndex: 30,
    elevation: 30,
  },
  tooltipText: {
    flex: 1,
    color: C.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  arrowBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: C.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowBtnDisabled: {
    opacity: 0.4,
  },
  nextArrowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: C.primary,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 10,
  },
  nextArrowTxt: {
    color: '#0d0096',
    fontSize: 13,
    fontWeight: '800',
  },
});
