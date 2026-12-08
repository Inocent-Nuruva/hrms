import React, { useEffect } from 'react';
import { Tabs, usePathname, useRouter, useRootNavigationState } from 'expo-router';
import {
  BackHandler,
  View,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../hooks/useAuth';
import { COLORS } from '../../lib/config';
import { useThemePreference } from '../../hooks/useThemePreference';
import { FluentActivityIndicator } from '../../components/ui/fluent-activity-indicator';
import { FluentSystemIcon } from '../../components/ui/fluent-system-icon';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { DEFAULT_PROFILE_CARD_STYLE, normalizeProfileCardStyle, profilePaletteAccent } from '../../lib/profile-card-background';

export default function TabLayout() {
  const auth = useAuth();
  const router = useRouter();
  const { isDark } = useThemePreference();
  const insets = useSafeAreaInsets();
  const navigationState = useRootNavigationState();
  const pathname = usePathname();
  const tabHistory = React.useRef<string[]>([]);
  const currentTab = React.useRef<string | null>(null);
  const returningToPreviousTab = React.useRef(false);
  const paletteQuery = useQuery({ queryKey: ['dashboardCardStyle'], queryFn: () => api.getMyDashboardCardStyle(), enabled: auth.isAuthenticated });
  const accent = profilePaletteAccent(normalizeProfileCardStyle(paletteQuery.data ?? DEFAULT_PROFILE_CARD_STYLE).palette, isDark);

  // Protect the entire tab group - redirect to login if session lost.
  // We wait for navigationState?.key so that expo-router's internal linking
  // (getInitialURL promise in useLinking.native) has a mounted navigator to
  // update. Without this, you can get:
  //   "Can't perform a React state update on a component that hasn't mounted yet"
  useEffect(() => {
    if (!navigationState?.key) return;

    if (!auth.isLoading && !auth.isAuthenticated) {
      // Use replace to avoid adding to history stack on cold start
      router.replace('/login');
    }
  }, [auth.isLoading, auth.isAuthenticated, router, navigationState?.key]);

  useEffect(() => {
    const tab = ['/', '/attendance', '/leave', '/payroll', '/settings'].includes(pathname) ? pathname : null;
    if (!tab || tab === currentTab.current) return;
    if (currentTab.current && !returningToPreviousTab.current) tabHistory.current.push(currentTab.current);
    currentTab.current = tab;
    returningToPreviousTab.current = false;
  }, [pathname]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!['/', '/attendance', '/leave', '/payroll', '/settings'].includes(pathname)) return false;
      const previous = tabHistory.current.pop();
      if (!previous) return false;
      returningToPreviousTab.current = true;
      router.navigate(previous as never);
      return true;
    });
    return () => listener.remove();
  }, [pathname, router]);

  if (auth.isLoading || !auth.isAuthenticated) {
    return (
      <View style={styles.center}>
        <FluentActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: accent,
        tabBarInactiveTintColor: isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant,
        tabBarStyle: {
          backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: isDark ? COLORS.outlineDark : COLORS.outline,
          height: 60 + insets.bottom,
          paddingBottom: insets.bottom + 4,
          paddingTop: 4,
          elevation: 0,
        },
        tabBarLabelPosition: 'below-icon',
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarItemStyle: {
          paddingVertical: 2,
        },
        tabBarActiveBackgroundColor: 'transparent',
        sceneStyle: {
          backgroundColor: isDark ? COLORS.backgroundDark : COLORS.background,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => <TabIcon name="home" color={String(color)} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="attendance"
        options={{
          title: 'Attendance',
          tabBarIcon: ({ color, focused }) => <TabIcon name="attendance" color={String(color)} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="leave"
        options={{
          title: 'Leave',
          tabBarIcon: ({ color, focused }) => <TabIcon name="leave" color={String(color)} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="payroll"
        options={{
          title: 'Payroll',
          tabBarIcon: ({ color, focused }) => <TabIcon name="payroll" color={String(color)} focused={focused} />,
        }}
      />
      <Tabs.Screen name="location" options={{ href: null }} />
      <Tabs.Screen name="meetings" options={{ href: null }} />
      <Tabs.Screen
        name="profile"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color, focused }) => <TabIcon name="settings" color={String(color)} focused={focused} />,
        }}
      />
    </Tabs>
  );
}

function TabIcon({ name, color, focused }: {
  name: 'home' | 'attendance' | 'leave' | 'payroll' | 'settings';
  color: string;
  focused: boolean;
}) {
  return (
    <View style={styles.tabIcon}>
      {focused ? <View style={[StyleSheet.absoluteFill, styles.tabIndicator, { backgroundColor: color }]} /> : null}
      <FluentSystemIcon name={name} active={false} color={color} size={21} />
    </View>
  );
}

const styles = StyleSheet.create({
  tabIcon: { width: 48, height: 29, alignItems: 'center', justifyContent: 'center' },
  tabIndicator: { opacity: 0.16, borderRadius: 14 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
