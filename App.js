import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DarkTheme, NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { View, ActivityIndicator, DeviceEventEmitter, Image, StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DashboardScreen from './screens/DashboardScreen';
import AddEntryScreen from './screens/AddEntryScreen';
import HistoryScreen from './screens/HistoryScreen';
import ReportsScreen from './screens/ReportsScreen';
import ProfileScreen from './screens/ProfileScreen';
import AppHubScreen from './screens/AppHubScreen';
import NotificationsScreen from './screens/NotificationsScreen';
import UtilityInfoScreen from './screens/UtilityInfoScreen';
import InsightDetailScreen from './screens/InsightDetailScreen';
import ExportScreen from './screens/ExportScreen';
import ReportPreferencesScreen from './screens/ReportPreferencesScreen';
import NotificationPreferencesScreen from './screens/NotificationPreferencesScreen';
import OnboardingScreen from './screens/OnboardingScreen';
import { MonthProvider } from './context/MonthContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { TutorialProvider } from './context/TutorialContext';
import { NotificationProvider } from './context/NotificationContext';
import { ProfileProvider } from './context/ProfileContext';
import { trackScreen } from './services/analytics';
import CustomTabBar from './components/CustomTabBar';
import CloudRestoreModal from './components/CloudRestoreModal';
import CloudStatusModal from './components/CloudStatusModal';
import AppTutorialModal from './components/AppTutorialModal';

function GlobalCloudDialogHost() {
  const { cloudDialog, dismissCloudDialog } = useAuth();
  if (!cloudDialog?.visible) return null;
  return (
    <CloudStatusModal
      {...cloudDialog}
      onConfirm={async () => {
        if (typeof cloudDialog.onConfirm === 'function') {
          await cloudDialog.onConfirm();
        }
        dismissCloudDialog();
      }}
      onCancel={() => {
        if (typeof cloudDialog.onCancel === 'function') {
          cloudDialog.onCancel();
        }
        dismissCloudDialog();
      }}
    />
  );
}


const NAV_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: '#c0c1ff',
    background: '#0f1117',
    card: '#0f1117',
    text: '#e2e2eb',
    border: '#252840',
    notification: '#ef4444',
  },
};

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const SECONDARY_SCREEN_OPTIONS = {
  presentation: 'card',
  freezeOnBlur: false,
};

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export const navigationRef = createNavigationContainerRef();

function MainTabs() {
  return (
    <Tab.Navigator
      tabBar={props => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        sceneStyle: { backgroundColor: '#0f1117' },
      }}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} />
      <Tab.Screen name="History" component={HistoryScreen} />
      <Tab.Screen name="Add" component={AddEntryScreen} />
      <Tab.Screen name="Reports" component={ReportsScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

const VALID_NOTIFICATION_TARGETS = new Set([
  'InsightDetail',
  'Add',
  'History',
  'Reports',
  'Profile',
  'Dashboard',
  'Notifications',
]);

function clearLastNotificationResponseSafe() {
  try {
    if (typeof Notifications.clearLastNotificationResponse === 'function') {
      Notifications.clearLastNotificationResponse();
    } else if (typeof Notifications.clearLastNotificationResponseAsync === 'function') {
      Promise.resolve(Notifications.clearLastNotificationResponseAsync()).catch(() => {});
    }
  } catch {}
}

export default function App() {
  const [status, setStatus] = useState('loading'); // 'loading' | 'onboarding' | 'main'
  const [activeRoute, setActiveRoute] = useState('Dashboard');
  const routeNameRef = useRef(null);
  const pendingNotificationResponseRef = useRef(null);
  const handledNotificationIdRef = useRef(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  const dispatchNotificationResponse = useCallback((response) => {
    const data = response?.notification?.request?.content?.data;
    const actionTarget = typeof data?.actionTarget === 'string' ? data.actionTarget : null;
    const isRideXpenseNotification = Boolean(
      data?.ridexpenseNotification === true ||
      (actionTarget && VALID_NOTIFICATION_TARGETS.has(actionTarget))
    );

    // Ignore non-notification launch intents (e.g. Google Play Store "Open" button
    // extras forwarded by expo-notifications' ExpoNotificationLifecycleListener).
    if (!isRideXpenseNotification) {
      clearLastNotificationResponseSafe();
      return;
    }

    const requestId = response?.notification?.request?.identifier || null;
    if (requestId && handledNotificationIdRef.current === requestId) return;
    if (!navigationRef.isReady() || statusRef.current !== 'main') {
      pendingNotificationResponseRef.current = response;
      return;
    }
    if (requestId) {
      handledNotificationIdRef.current = requestId;
    }
    pendingNotificationResponseRef.current = null;
    clearLastNotificationResponseSafe();

    if (actionTarget === 'InsightDetail') {
      navigationRef.navigate('InsightDetail', { ...(data.actionParams || {}) });
    } else if (actionTarget === 'Add') {
      navigationRef.navigate('Main', {
        screen: 'Add',
        params: { ...(data.actionParams || {}) }
      });
    } else if (actionTarget === 'History') {
      navigationRef.navigate('Main', {
        screen: 'History',
        params: { ...(data.actionParams || {}) }
      });
    } else if (actionTarget === 'Reports') {
      navigationRef.navigate('Main', {
        screen: 'Reports',
        params: { ...(data.actionParams || {}) }
      });
    } else if (actionTarget === 'Profile') {
      navigationRef.navigate('Main', {
        screen: 'Profile',
        params: { ...(data.actionParams || {}) }
      });
    } else if (actionTarget === 'Dashboard') {
      navigationRef.navigate('Main', {
        screen: 'Dashboard',
        params: { ...(data.actionParams || {}) }
      });
    } else if (actionTarget === 'Notifications' || data?.ridexpenseNotification === true) {
      navigationRef.navigate('Notifications');
    }
  }, []);

  useEffect(() => {
    const check = async () => {
      try {
        const profile = await AsyncStorage.getItem('rt_profile');

        let hasValidProfile = false;
        if (profile) {
          try {
            const parsed = JSON.parse(profile);
            hasValidProfile = Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed));
          } catch {
            hasValidProfile = false;
          }
        }

        if (hasValidProfile) {
          setStatus('main');
        } else {
          // Only prefetch onboarding vehicle assets when routing to onboarding, non-blockingly
          try {
            const carAsset = Image.resolveAssetSource(require('./assets/images/car.png'));
            const bikeAsset = Image.resolveAssetSource(require('./assets/images/bike.png'));
            Promise.all([
              carAsset?.uri ? Image.prefetch(carAsset.uri) : Promise.resolve(),
              bikeAsset?.uri ? Image.prefetch(bikeAsset.uri) : Promise.resolve(),
            ]).catch(() => {});
          } catch {}
          setStatus('onboarding');
        }
      } catch (e) {
        setStatus('onboarding');
      }
    };
    check();
  }, []);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('RESET_APP', () => {
      pendingNotificationResponseRef.current = null;
      setStatus('onboarding');
    });
    const restoreSub = DeviceEventEmitter.addListener('CLOUD_BACKUP_RESTORED', () => {
      AsyncStorage.multiSet([
        ['rt_tutorial_completed', 'true'],
        ['rt_first_entry_cloud_prompt_done', 'true'],
      ]).catch(() => {});
      setStatus('main');
    });
    return () => {
      sub.remove();
      restoreSub.remove();
    };
  }, []);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      dispatchNotificationResponse(response);
    });
    return () => subscription.remove();
  }, [dispatchNotificationResponse]);

  // Recover cold-start notification tap once main navigation is mounted (R11)
  useEffect(() => {
    if (status !== 'main') return;
    if (pendingNotificationResponseRef.current && navigationRef.isReady()) {
      dispatchNotificationResponse(pendingNotificationResponseRef.current);
      return;
    }
    Notifications.getLastNotificationResponseAsync()
      .then((lastResponse) => {
        if (lastResponse) {
          dispatchNotificationResponse(lastResponse);
        }
      })
      .catch(() => {});
  }, [status, dispatchNotificationResponse]);

  if (status === 'loading') {
    return (
      <View style={{ flex: 1, backgroundColor: '#0f1117', justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#818cf8" />
      </View>
    );
  }

  return (
    <SafeAreaProvider style={{ backgroundColor: '#0f1117' }}>
    <StatusBar
  barStyle="light-content"
  backgroundColor="#0f1117"
/>

      <MonthProvider>
        <AuthProvider>
          <TutorialProvider enabled={status === 'main'}>
            <ProfileProvider>
              <NotificationProvider>
                <View style={{ flex: 1 }}>
                  <NavigationContainer
                    ref={navigationRef}
                    theme={NAV_THEME}
                    onReady={() => {
                      const current = navigationRef.getCurrentRoute()?.name;
                      if (current) {
                        routeNameRef.current = current;
                        setActiveRoute(current);
                        trackScreen(current);
                      }
                      if (pendingNotificationResponseRef.current && statusRef.current === 'main') {
                        dispatchNotificationResponse(pendingNotificationResponseRef.current);
                      }
                    }}
                    onStateChange={() => {
                      const prev = routeNameRef.current;
                      const current = navigationRef.getCurrentRoute()?.name;
                      if (current) {
                        setActiveRoute(current);
                        if (current !== prev) {
                          routeNameRef.current = current;
                          trackScreen(current);
                        }
                      }
                    }}
                  >
                    <Stack.Navigator
                      screenOptions={{
                        headerShown: false,
                        animation: 'slide_from_right',
                        gestureEnabled: true,
                        freezeOnBlur: false,
                        contentStyle: { backgroundColor: '#0f1117' },
                      }}
                    >
                      {status === 'onboarding' ? (
                        <Stack.Screen name="Onboarding">
                          {props => (
                            <OnboardingScreen
                              {...props}
                              onDone={() => setStatus('main')}
                            />
                          )}
                        </Stack.Screen>
                      ) : (
                        <>
                          <Stack.Screen name="Main" component={MainTabs} />
                          <Stack.Screen name="AppHub" component={AppHubScreen} options={SECONDARY_SCREEN_OPTIONS} />
                          <Stack.Screen name="Notifications" component={NotificationsScreen} options={SECONDARY_SCREEN_OPTIONS} />
                          <Stack.Screen name="ExportCenter" component={ExportScreen} options={SECONDARY_SCREEN_OPTIONS} />
                          <Stack.Screen name="ReportPreferences" component={ReportPreferencesScreen} options={SECONDARY_SCREEN_OPTIONS} />
                          <Stack.Screen name="NotificationPreferences" component={NotificationPreferencesScreen} options={SECONDARY_SCREEN_OPTIONS} />
                          <Stack.Screen name="UtilityInfo" component={UtilityInfoScreen} options={SECONDARY_SCREEN_OPTIONS} />
                          <Stack.Screen name="InsightDetail" component={InsightDetailScreen} options={SECONDARY_SCREEN_OPTIONS} />
                        </>
                      )}
                    </Stack.Navigator>
                  </NavigationContainer>
                  <AppTutorialModal
                    currentRoute={activeRoute}
                    onOpenAddTab={() => {
                      if (navigationRef.isReady()) {
                        navigationRef.navigate('Main', { screen: 'Add' });
                      }
                    }}
                    onBackToDashboard={() => {
                      if (navigationRef.isReady()) {
                        navigationRef.navigate('Main', { screen: 'Dashboard' });
                      }
                    }}
                  />
                  <CloudRestoreModal />
                  <GlobalCloudDialogHost />
                </View>
              </NotificationProvider>
            </ProfileProvider>
          </TutorialProvider>
        </AuthProvider>
      </MonthProvider>
    </SafeAreaProvider>
  );
}
