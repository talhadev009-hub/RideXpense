import React, { useEffect, useRef, useState } from 'react';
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
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { ProfileProvider } from './context/ProfileContext';
import { trackScreen } from './services/analytics';
import CustomTabBar from './components/CustomTabBar';
import CloudRestoreModal from './components/CloudRestoreModal';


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

export default function App() {
  const [status, setStatus] = useState('loading'); // 'loading' | 'onboarding' | 'main'
  const routeNameRef = useRef(null);

  useEffect(() => {
    const check = async () => {
      try {
        const profile = await AsyncStorage.getItem('rt_profile');
        
        // Prefetch heavy local assets so they don't stutter on first render
        try {
          const carAsset = Image.resolveAssetSource(require('./assets/images/car.png'));
          const bikeAsset = Image.resolveAssetSource(require('./assets/images/bike.png'));
          await Promise.all([
            Image.prefetch(carAsset.uri),
            Image.prefetch(bikeAsset.uri)
          ]);
          // Silently fail asset prefetch
        } catch {}

        if (profile !== null && profile !== undefined) {
          setStatus('main');
        } else {
          setStatus('onboarding');
        }
      } catch (e) {
        setStatus('onboarding');
      }
    };
    check();
  }, []);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('RESET_APP', () => setStatus('onboarding'));
    const restoreSub = DeviceEventEmitter.addListener('CLOUD_BACKUP_RESTORED', () => setStatus('main'));
    return () => {
      sub.remove();
      restoreSub.remove();
    };
  }, []);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      const data = response.notification.request.content.data;
      if (!navigationRef.isReady()) return;
      
      if (data?.actionTarget === 'InsightDetail') {
        navigationRef.navigate('InsightDetail', { ...data.actionParams });
      } else if (data?.actionTarget === 'Add') {
        navigationRef.navigate('Main', {
          screen: 'Add',
          params: { ...data.actionParams }
        });
      } else {
        navigationRef.navigate('Notifications');
      }
    });
    return () => subscription.remove();
  }, []);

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
          <ProfileProvider>
            <NotificationProvider>
              <NavigationContainer
                ref={navigationRef}
                theme={NAV_THEME}
                onReady={() => {
                  const current = navigationRef.getCurrentRoute()?.name;
                  if (current) {
                    routeNameRef.current = current;
                    trackScreen(current);
                  }
                }}
                onStateChange={() => {
                  const prev = routeNameRef.current;
                  const current = navigationRef.getCurrentRoute()?.name;
                  if (current && current !== prev) {
                    routeNameRef.current = current;
                    trackScreen(current);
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
              <CloudRestoreModal />
            </NotificationProvider>
          </ProfileProvider>
        </AuthProvider>
      </MonthProvider>
    </SafeAreaProvider>
  );
}
