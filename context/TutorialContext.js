import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';

const TUTORIAL_KEY = 'rt_tutorial_completed';

export const TUTORIAL_STEPS = [
  // Phase 1: Dashboard
  {
    id: 'today_summary',
    screen: 'Dashboard',
    text: "Today's live ride earnings.",
    arrowCurve: 'right',
    radius: 24,
    pad: 0,
  },
  {
    id: 'total_income',
    screen: 'Dashboard',
    text: 'All ride income this month.',
    arrowCurve: 'left',
    radius: 24,
    pad: 0,
  },
  {
    id: 'total_expenses',
    screen: 'Dashboard',
    text: 'Fuel, maintenance & daily costs.',
    arrowCurve: 'right',
    radius: 24,
    pad: 0,
  },
  {
    id: 'net_savings',
    screen: 'Dashboard',
    text: 'Your actual profit after costs.',
    arrowCurve: 'left',
    radius: 24,
    pad: 0,
  },
  {
    id: 'savings_rate',
    screen: 'Dashboard',
    text: 'Percent of earnings you keep.',
    arrowCurve: 'right',
    radius: 24,
    pad: 0,
  },
  {
    id: 'add_button',
    screen: 'Dashboard',
    text: 'Tap + to add an entry.',
    arrowCurve: 'down',
    radius: 30,
    pad: 2,
    interactiveTarget: true,
  },
  // Phase 2: AddEntry
  {
    id: 'add_toggle',
    screen: 'Add',
    text: 'Switch between Expense & Income.',
    arrowCurve: 'left',
    radius: 14,
    pad: 0,
  },
  {
    id: 'add_amount',
    screen: 'Add',
    text: 'Enter the ride fare or cost.',
    arrowCurve: 'right',
    radius: 18,
    pad: 0,
  },
  {
    id: 'add_category',
    screen: 'Add',
    text: 'Pick a category for this entry.',
    arrowCurve: 'left',
    radius: 16,
    pad: 4,
  },
  {
    id: 'add_date',
    screen: 'Add',
    text: 'Choose today or any past date.',
    arrowCurve: 'right',
    radius: 14,
    pad: 0,
  },
  {
    id: 'add_note_save',
    screen: 'Add',
    text: 'Add an optional note & save.',
    arrowCurve: 'left',
    radius: 14,
    pad: 0,
  },
];

const TutorialContext = createContext({
  active: false,
  checked: false,
  stepIndex: 0,
  currentStep: null,
  totalSteps: TUTORIAL_STEPS.length,
  targetVersion: 0,
  startTutorial: () => {},
  nextStep: () => {},
  prevStep: () => {},
  finishTutorial: () => {},
  registerTarget: () => {},
  unregisterTarget: () => {},
  getTargetRect: async () => null,
});

export function TutorialProvider({ children, enabled = true }) {
  const { user, authReady } = useAuth();
  const [active, setActive] = useState(false);
  const [checked, setChecked] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetVersion, setTargetVersion] = useState(0);
  const targetsRef = useRef({});
  const autoCheckStartedRef = useRef(false);
  const manualRunRef = useRef(false);
  const stepIndexRef = useRef(0);

  useEffect(() => {
    stepIndexRef.current = stepIndex;
  }, [stepIndex]);

  // If the user signs in (with or without restoring a backup), never auto-show the tutorial
  useEffect(() => {
    if (!user) return;
    AsyncStorage.setItem(TUTORIAL_KEY, 'true').catch(() => {});
    setChecked(true);
    if (active && !manualRunRef.current) {
      setActive(false);
      stepIndexRef.current = 0;
      setStepIndex(0);
    }
  }, [user, active]);

  useEffect(() => {
    if (!enabled) {
      autoCheckStartedRef.current = false;
      manualRunRef.current = false;
      setActive(false);
      setStepIndex(0);
      stepIndexRef.current = 0;
      return undefined;
    }
    if (!authReady) return undefined;
    if (user) {
      autoCheckStartedRef.current = true;
      setChecked(true);
      AsyncStorage.setItem(TUTORIAL_KEY, 'true').catch(() => {});
      return undefined;
    }
    if (autoCheckStartedRef.current) return undefined;
    autoCheckStartedRef.current = true;

    let mounted = true;
    let timer;
    AsyncStorage.getItem(TUTORIAL_KEY)
      .then((done) => {
        if (!mounted) return;
        if (done !== 'true') {
          timer = setTimeout(() => {
            if (mounted) {
              setStepIndex(0);
              setActive(true);
              setChecked(true);
            }
          }, 600);
        } else {
          setChecked(true);
        }
      })
      .catch(() => {
        if (mounted) setChecked(true);
      });

    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [enabled, authReady, user]);

  const startTutorial = useCallback(() => {
    manualRunRef.current = true;
    stepIndexRef.current = 0;
    setStepIndex(0);
    setActive(true);
  }, []);

  const finishTutorial = useCallback(() => {
    manualRunRef.current = false;
    setActive(false);
    stepIndexRef.current = 0;
    setStepIndex(0);
    AsyncStorage.setItem(TUTORIAL_KEY, 'true').catch(() => {});
  }, []);

  const nextStep = useCallback(() => {
    const next = stepIndexRef.current + 1;
    if (next >= TUTORIAL_STEPS.length) {
      manualRunRef.current = false;
      setActive(false);
      stepIndexRef.current = 0;
      setStepIndex(0);
      AsyncStorage.setItem(TUTORIAL_KEY, 'true').catch(() => {});
    } else {
      stepIndexRef.current = next;
      setStepIndex(next);
    }
  }, []);

  const prevStep = useCallback(() => {
    const prev = Math.max(0, stepIndexRef.current - 1);
    stepIndexRef.current = prev;
    setStepIndex(prev);
  }, []);

  const registerTarget = useCallback((id, ref) => {
    if (id && ref && targetsRef.current[id] !== ref) {
      targetsRef.current[id] = ref;
      setTargetVersion((v) => v + 1);
    }
  }, []);

  const unregisterTarget = useCallback((id) => {
    if (id && targetsRef.current[id]) {
      delete targetsRef.current[id];
    }
  }, []);

  const getTargetRect = useCallback((id) => {
    return new Promise((resolve) => {
      const ref = targetsRef.current[id];
      const node = ref?.current || ref;
      if (!node || typeof node.measureInWindow !== 'function') {
        resolve(null);
        return;
      }
      node.measureInWindow((x, y, width, height) => {
        if (width > 0 && height > 0) {
          resolve({ x, y, width, height });
        } else {
          resolve(null);
        }
      });
    });
  }, []);

  const currentStep = active ? TUTORIAL_STEPS[stepIndex] || null : null;

  const value = useMemo(() => ({
    active,
    checked,
    stepIndex,
    currentStep,
    totalSteps: TUTORIAL_STEPS.length,
    targetVersion,
    startTutorial,
    nextStep,
    prevStep,
    finishTutorial,
    registerTarget,
    unregisterTarget,
    getTargetRect,
  }), [
    active,
    checked,
    stepIndex,
    currentStep,
    targetVersion,
    startTutorial,
    nextStep,
    prevStep,
    finishTutorial,
    registerTarget,
    unregisterTarget,
    getTargetRect,
  ]);

  return (
    <TutorialContext.Provider value={value}>
      {children}
    </TutorialContext.Provider>
  );
}

export function useTutorial() {
  return useContext(TutorialContext);
}
