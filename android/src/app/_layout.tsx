import React from 'react';
import { ActivityIndicator, Text, View, StyleSheet, useColorScheme, type TextStyle, type ViewStyle, Platform } from 'react-native';
import { PaperProvider, MD3LightTheme, MD3DarkTheme } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { MobileSessionBoundary } from '../components/mobile-session-boundary';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import {
  Comfortaa_400Regular,
  Comfortaa_500Medium,
  Comfortaa_600SemiBold,
  Comfortaa_700Bold,
  useFonts,
} from '@expo-google-fonts/comfortaa';

import { APP_NAME, COLORS, setAppAccentColor } from '../lib/config';
import { AppBrandName, UmojaMark } from '../components/ui/umoja-logo';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import { NotificationsProvider } from '../hooks/useNotifications';
import { ThemePreferenceProvider, useThemePreference } from '../hooks/useThemePreference';
import { ToastProvider } from '../hooks/useToast';
import { FluentThemeProvider } from '../components/providers/fluent-theme-provider';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { DEFAULT_PROFILE_CARD_STYLE, normalizeProfileCardStyle, profilePaletteAccent, profilePaletteContainer, profilePaletteForeground } from '../lib/profile-card-background';
import { AppAccentProvider } from '../hooks/useAppAccent';
import { FluentDialogProvider } from '../components/ui/fluent-dialog';
import { RequiredPasswordChangeScreen } from '../screens/RequiredPasswordChangeScreen';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 1000 * 60 * 1.5,
      gcTime: 1000 * 60 * 8,
    },
  },
});

function createAppTheme(colorScheme: 'light' | 'dark' | null | 'unspecified' | undefined, accent: string = COLORS.primary) {
  const isDark = colorScheme === 'dark';
  const base = isDark ? MD3DarkTheme : MD3LightTheme;

  return {
    ...base,
    colors: {
      ...base.colors,
      primary: accent,
      onPrimary: profilePaletteForeground(accent),
      primaryContainer: profilePaletteContainer(accent, isDark),
      onPrimaryContainer: isDark ? '#F4F4F5' : '#111111',
      secondary: accent,
      onSecondary: profilePaletteForeground(accent),
      surface: isDark ? COLORS.surfaceDark : COLORS.surface,
      surfaceVariant: isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant,
      onSurface: isDark ? COLORS.onSurfaceDark : COLORS.onSurface,
      onSurfaceVariant: isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant,
      outline: isDark ? COLORS.outlineDark : COLORS.outline,
      background: isDark ? COLORS.backgroundDark : COLORS.background,
      elevation: {
        level0: isDark ? COLORS.backgroundDark : COLORS.background,
        level1: isDark ? '#252423' : '#FFFFFF',
        level2: isDark ? '#2D2C2B' : '#FAFAFA',
        level3: isDark ? '#323130' : '#F5F5F5',
        level4: isDark ? '#3B3A39' : '#F0F0F0',
        level5: isDark ? '#424140' : '#EBEBEB',
      },
      error: COLORS.error,
      onError: '#ffffff',
    },
  };
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Comfortaa_400Regular,
    Comfortaa_500Medium,
    Comfortaa_600SemiBold,
    Comfortaa_700Bold,
  });

  // Same look as the native splash screen, so the hand-over is not noticeable.
  const systemDark = useColorScheme() === 'dark';

  if (!fontsLoaded && !fontError) {
    return (
      <View style={[styles.fontLoader, { backgroundColor: systemDark ? '#14152E' : '#FFFFFF' }]} accessibilityRole="progressbar" accessibilityLabel={`Starting ${APP_NAME}`}>
        <UmojaMark size={96} isDark={systemDark} />
        <AppBrandName systemFont style={[styles.startupName, { color: systemDark ? '#FFFFFF' : '#23245C' }]} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemePreferenceProvider>
          <ThemedApp />
        </ThemePreferenceProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function ThemedApp() {
  const { colorScheme } = useThemePreference();
  return (
    <AuthProvider>
      <PaletteThemedApp colorScheme={colorScheme} />
    </AuthProvider>
  );
}

function PaletteThemedApp({ colorScheme }: { colorScheme: 'light' | 'dark' | null | 'unspecified' | undefined }) {
  const auth = useAuth();
  const styleQuery = useQuery({ queryKey: ['dashboardCardStyle'], queryFn: () => api.getMyDashboardCardStyle(), enabled: auth.isAuthenticated });
  const style = normalizeProfileCardStyle(styleQuery.data ?? DEFAULT_PROFILE_CARD_STYLE);
  const accent = profilePaletteAccent(style.palette, colorScheme === 'dark');
  setAppAccentColor(accent);
  const appTheme = createAppTheme(colorScheme, accent);
  return (
    <AppAccentProvider accent={accent}>
      <PaperProvider theme={appTheme}>
        <FluentThemeProvider isDark={colorScheme === 'dark'}>
          <ToastProvider>
            <FluentDialogProvider>
              <NotificationsProvider key={`${auth.user?.id ?? 'anonymous'}:${auth.user?.companyId ?? ''}`}>
                <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
                <RootNavigator backgroundColor={appTheme.colors.background} />
              </NotificationsProvider>
            </FluentDialogProvider>
          </ToastProvider>
        </FluentThemeProvider>
      </PaperProvider>
    </AppAccentProvider>
  );
}

function RootNavigator({ backgroundColor }: { backgroundColor: string }) {
  const auth = useAuth();

  return (
    <MobileSessionBoundary authenticated={auth.isAuthenticated} logout={() => auth.logout(true)}>
      {auth.isAuthenticated && auth.requiresPasswordChange && !auth.isLoading ? <RequiredPasswordChangeScreen /> : <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="login" />
        <Stack.Screen name="forgot-password" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="company-workspace" />
        <Stack.Screen name="index" />
        <Stack.Screen name="promotions" />
        <Stack.Screen name="shift" />
        <Stack.Screen name="payroll" />
        <Stack.Screen name="kpi" />
        <Stack.Screen name="kpi/[id]" />
        <Stack.Screen name="scorecards" />
        <Stack.Screen name="scorecards/[id]" />
        <Stack.Screen name="evaluations" />
        <Stack.Screen name="evaluations/[id]" />
        <Stack.Screen name="field" />
        <Stack.Screen name="finance" />
        <Stack.Screen name="documents" />
        <Stack.Screen name="downloads" />
        <Stack.Screen name="activities" />
        <Stack.Screen name="leave-approvals" />
        <Stack.Screen name="hr-operations" />
        <Stack.Screen name="employee-access" />
        <Stack.Screen name="holiday-admin" />
        <Stack.Screen name="notifications" />
      </Stack>}

      {(auth.isLoading || auth.isSwitchingCompany) && (
        <View style={[StyleSheet.absoluteFill, styles.loadingOverlay, { backgroundColor }]} accessibilityRole="progressbar" accessibilityLabel={auth.isSwitchingCompany ? 'Switching company' : 'Checking your session'}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={[styles.loadingCopy, { color: backgroundColor === COLORS.backgroundDark ? COLORS.onSurfaceDark : COLORS.onSurface }]}>{auth.isSwitchingCompany ? 'Switching company…' : 'Checking your session…'}</Text>
        </View>
      )}
    </MobileSessionBoundary>
  );
}

const styles = StyleSheet.create<{ fontLoader: ViewStyle; startupName: TextStyle; loadingOverlay: ViewStyle; loadingCopy: TextStyle }>({
  fontLoader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startupName: { marginTop: 16, fontSize: 24 },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  loadingCopy: {
    marginTop: 12,
    color: COLORS.onSurface,
    fontSize: 14,
  },
});
