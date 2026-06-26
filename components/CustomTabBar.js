import React, { useRef, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const C = {
  bg: '#111319',
  active: '#c0c1ff',
  muted: '#908fa0',
};

const TAB_ORDER = { Dashboard: 0, History: 1, Add: 2, Reports: 3, Profile: 4 };

function getIcon(route, isFocused) {
  switch (route) {
    case 'Dashboard':
      return isFocused ? 'grid' : 'grid-outline';
    case 'History':
      return isFocused ? 'time' : 'time-outline';
    case 'Reports':
      return isFocused ? 'bar-chart' : 'bar-chart-outline';
    case 'Profile':
      return isFocused ? 'person' : 'person-outline';
    default:
      return isFocused ? 'ellipse' : 'ellipse-outline';
  }
}

export default function CustomTabBar({ state, navigation }) {
  const insets = useSafeAreaInsets();
  const focusedRoute = state.routes[state.index]?.name;
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const isNavigating = useRef(false);

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.9,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
    }).start();
  };

  const navigateTab = useCallback((routeName) => {
    if (isNavigating.current || routeName === focusedRoute) return;
    isNavigating.current = true;
    
    navigation.navigate(routeName);
    
    setTimeout(() => { isNavigating.current = false; }, 350);
  }, [focusedRoute, navigation]);

  const renderTab = (routeName, label = routeName) => {
    const isFocused = focusedRoute === routeName;
    return (
      <TouchableOpacity
        key={routeName}
        onPress={() => navigateTab(routeName)}
        style={s.tabItem}
        hitSlop={10}
      >
        <Ionicons
          name={getIcon(routeName, isFocused)}
          size={20}
          color={isFocused ? C.active : C.muted}
        />
        <Text style={[s.label, { color: isFocused ? C.active : C.muted }]}>
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[s.container, { height: 80 + insets.bottom, paddingBottom: insets.bottom }]}>
      <View style={s.side}>
        {renderTab('Dashboard')}
        {renderTab('History')}
      </View>

      <Animated.View
        style={[
          s.addWrapper,
          { transform: [{ scale: scaleAnim }] },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => navigateTab('Add')}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          style={s.addButton}
        >
          <Ionicons name="add" size={28} color="#0d0096" />
        </TouchableOpacity>
      </Animated.View>

      <View style={s.side}>
        {renderTab('Reports', 'Analytics')}
        {renderTab('Profile')}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#111319',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    borderTopWidth: 1,
    borderTopColor: '#282a30',
  },
  side: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 52,
  },
  label: {
    fontSize: 10,
    marginTop: 2,
    textAlign: 'center',
    fontWeight: '600',
  },
  addWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 12,
  },
  addButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#c0c1ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
