import React from 'react';
import NetInfo from '@react-native-community/netinfo';
import { AppState, BackHandler, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, type TextInput } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import { useRouter } from 'expo-router';

import { MobileTopBar } from '../../components/layout/MobileTopBar';
import { ProfileCardDoodles } from '../../components/ui/profile-card-doodles';
import { FluentSystemIcon } from '../../components/ui/fluent-system-icon';
import { FluentText as Text } from '../../components/ui/fluent-text';
import { FluentInput } from '../../components/ui/fluent-input';
import { FluentButton } from '../../components/ui/fluent-button';
import { FluentSwitch } from '../../components/ui/fluent-switch';
import { FluentSheetHeader } from '../../components/ui/fluent-sheet-header';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { useThemePreference } from '../../hooks/useThemePreference';
import { useAppAccent } from '../../hooks/useAppAccent';
import { api, normalizeList } from '../../lib/api';
import { isStrongNewPassword, NEW_PASSWORD_REQUIREMENTS } from '../../lib/password-rules';
import * as LocalStorage from '../../lib/secure-store';
import { COLORS } from '../../lib/config';
import {
  DEFAULT_PROFILE_CARD_STYLE,
  PROFILE_CARD_ARTWORKS,
  PROFILE_CARD_PALETTES,
  profilePaletteAccent,
  profilePaletteForeground,
  profilePaletteColor,
  normalizeProfileCardStyle,
  type ProfileCardStyle,
} from '../../lib/profile-card-background';

const CARD_STYLE_QUERY_KEY = ['dashboardCardStyle'];

export default function SettingsTab() {
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isDark } = useThemePreference();
  const appAccent = useAppAccent();
  const toast = useToast();
  const [saveError, setSaveError] = React.useState(false);
  const [personalizationOpen, setPersonalizationOpen] = React.useState(false);
  const [section, setSection] = React.useState<'home' | 'security' | 'notifications'>('home');
  const [oldPassword, setOldPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const newPasswordRef = React.useRef<TextInput | null>(null);
  const confirmPasswordRef = React.useRef<TextInput | null>(null);
  const [passwordSaving, setPasswordSaving] = React.useState(false);
  const [passwordSheetOpen, setPasswordSheetOpen] = React.useState(false);
  const closePasswordSheet = () => {
    if (passwordSaving) return;
    setPasswordSheetOpen(false);
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };
  const [biometricBusy, setBiometricBusy] = React.useState(false);
  const [preferenceBusy, setPreferenceBusy] = React.useState<string | null>(null);
  const [preferenceOverrides, setPreferenceOverrides] = React.useState<Record<string, boolean>>({});
  const [mfaSetup, setMfaSetup] = React.useState<{ secret: string; qrCode?: string } | null>(null);
  const [mfaCode, setMfaCode] = React.useState('');
  const [mfaBusy, setMfaBusy] = React.useState(false);
  const [backupCodes, setBackupCodes] = React.useState<string[]>([]);
  React.useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (passwordSheetOpen) { closePasswordSheet(); return true; }
      if (section !== 'home') { setSection('home'); return true; }
      if (personalizationOpen) { setPersonalizationOpen(false); return true; }
      return false;
    });
    return () => subscription.remove();
  }, [section, personalizationOpen, passwordSheetOpen, passwordSaving]);
  const [saving, setSaving] = React.useState(false);
  const [syncPending, setSyncPending] = React.useState(false);
  const syncLock = React.useRef(false);
  const syncRequested = React.useRef(false);
  const syncQueuedStyleRef = React.useRef<() => Promise<void>>(async () => {});
  const persistenceQueue = React.useRef<Promise<void>>(Promise.resolve());
  const latestStyle = React.useRef<ProfileCardStyle>(DEFAULT_PROFILE_CARD_STYLE);
  const storageScope = String(auth.user?.id ?? auth.user?.email ?? 'current-user');
  const localStyleKey = `hrms.dashboard-card-style.v1:${storageScope}`;
  const pendingStyleKey = `hrms.dashboard-card-style.pending.v1:${storageScope}`;
  const styleQuery = useQuery({
    queryKey: CARD_STYLE_QUERY_KEY,
    queryFn: async () => {
      const [localValue, pendingValue, network] = await Promise.all([
        LocalStorage.getItemAsync(localStyleKey).catch(() => null),
        LocalStorage.getItemAsync(pendingStyleKey).catch(() => null),
        NetInfo.fetch(),
      ]);
      const localStyle = parseStyle(localValue);
      const queuedStyle = parseStyle(pendingValue);
      if (queuedStyle) {
        latestStyle.current = queuedStyle;
        return queuedStyle;
      }
      if (!network.isConnected || network.isInternetReachable === false) {
        if (localStyle) {
          latestStyle.current = localStyle;
          return localStyle;
        }
        return DEFAULT_PROFILE_CARD_STYLE;
      }
      try {
        const remoteStyle = normalizeProfileCardStyle(await api.getMyDashboardCardStyle());
        latestStyle.current = remoteStyle;
        await LocalStorage.setItemAsync(localStyleKey, JSON.stringify(remoteStyle));
        return remoteStyle;
      } catch (error) {
        if (localStyle) {
          latestStyle.current = localStyle;
          return localStyle;
        }
        throw error;
      }
    },
    enabled: auth.isAuthenticated,
  });
  const preferencesQuery = useQuery({
    queryKey: ['myNotificationPreferences', auth.user?.id],
    queryFn: async () => await normalizeList(await api.getMyNotificationPreferences()) as Array<Record<string, unknown>>,
    enabled: auth.isAuthenticated && section === 'notifications',
  });
  const securityQuery = useQuery({
    queryKey: ['mySecurityFlags', auth.user?.id],
    queryFn: async () => unwrapObject(await api.getCurrentUser()),
    enabled: auth.isAuthenticated && section === 'security',
    refetchOnMount: 'always',
  });
  const mfaEnabled = readMfaEnabled(securityQuery.data);
  const selectedStyle = normalizeProfileCardStyle(styleQuery.data ?? DEFAULT_PROFILE_CARD_STYLE);
  const backgroundColor = isDark ? COLORS.backgroundDark : COLORS.background;
  const textColor = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const mutedColor = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const signedInEmail = auth.user?.email?.trim().toLowerCase() ?? '';
  const linkedEmail = auth.biometricAccountEmail?.trim().toLowerCase() ?? '';
  const biometricLinkedToAnotherAccount = Boolean(linkedEmail && linkedEmail !== signedInEmail);
  const biometricAvailable = auth.biometricSupported && auth.biometricEnrolled;

  const changeBiometricSignIn = async (enabled: boolean) => {
    if (biometricBusy || biometricLinkedToAnotherAccount) return;
    setBiometricBusy(true);
    try {
      if (enabled) await auth.enableBiometricLogin();
      else await auth.disableBiometricLogin();
      toast.success(enabled ? 'Biometric sign-in enabled for this account.' : 'Biometric sign-in disabled on this device.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update biometric sign-in.');
    } finally {
      setBiometricBusy(false);
    }
  };

  const changePassword = async () => {
    if (!oldPassword || !newPassword) return toast.error('Enter your current and new password.');
    if (newPassword !== confirmPassword) return toast.error('The new passwords do not match.');
    if (!isStrongNewPassword(newPassword)) return toast.error(NEW_PASSWORD_REQUIREMENTS);
    setPasswordSaving(true);
    try {
      await auth.changePassword(oldPassword, newPassword);
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSheetOpen(false);
      toast.success('Password changed.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const setPreference = async (type: string, channel: string, enabled: boolean) => {
    const key = `${type}:${channel}`;
    const previous = preferenceOverrides[key];
    setPreferenceOverrides((current) => ({ ...current, [key]: enabled }));
    setPreferenceBusy(key);
    try {
      await api.setMyNotificationPreference(type, channel, enabled);
      await preferencesQuery.refetch();
      toast.success('Notification preference saved.');
    } catch (error) {
      setPreferenceOverrides((current) => {
        const next = { ...current };
        if (previous === undefined) delete next[key];
        else next[key] = previous;
        return next;
      });
      toast.error(error instanceof Error ? error.message : 'Could not save this preference.');
    } finally {
      setPreferenceBusy(null);
    }
  };

  const startMfa = async () => {
    setMfaBusy(true);
    try {
      const setup = unwrapObject(await api.startTwoFactorSetup());
      const secret = String(setup.secret ?? setup.base32 ?? setup.base32Secret ?? '');
      if (!secret) throw new Error('Authenticator setup did not return a secret.');
      setMfaSetup({ secret, qrCode: String(setup.qrCode ?? setup.qr_code ?? setup.qr ?? '') });
      setMfaCode('');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not start MFA setup.');
    } finally {
      setMfaBusy(false);
    }
  };

  const finishMfa = async () => {
    if (!/^\d{6}$/.test(mfaCode)) return toast.error('Enter the six-digit authenticator code.');
    setMfaBusy(true);
    try {
      const result = mfaEnabled ? await api.disableTwoFactor(mfaCode) : await api.verifyTwoFactorSetup(mfaCode);
      if (!mfaEnabled) setBackupCodes(readBackupCodes(result));
      else setBackupCodes([]);
      setMfaSetup(null);
      setMfaCode('');
      await securityQuery.refetch();
      toast.success(mfaEnabled ? 'MFA disabled.' : 'MFA enabled for web and mobile sign-in.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update MFA.');
    } finally {
      setMfaBusy(false);
    }
  };

  const syncQueuedStyle = React.useCallback(async () => {
    if (syncLock.current) {
      syncRequested.current = true;
      return;
    }
    syncLock.current = true;
    try {
      const network = await NetInfo.fetch();
      if (!network.isConnected || network.isInternetReachable === false) {
        setSyncPending(true);
        setSaving(false);
        return;
      }
      while (true) {
        const queuedValue = await LocalStorage.getItemAsync(pendingStyleKey);
        const queuedStyle = parseStyle(queuedValue);
        if (!queuedStyle) break;
        setSaving(true);
        await api.updateMyDashboardCardStyle(queuedStyle);
        const newestValue = await LocalStorage.getItemAsync(pendingStyleKey);
        if (newestValue === queuedValue) {
          await LocalStorage.deleteItemAsync(pendingStyleKey);
          await LocalStorage.setItemAsync(localStyleKey, JSON.stringify(queuedStyle));
        }
      }
      setSaveError(false);
      setSyncPending(false);
      setSaving(false);
    } catch {
      setSyncPending(true);
      setSaveError(false);
      setSaving(false);
    } finally {
      syncLock.current = false;
      if (syncRequested.current) {
        syncRequested.current = false;
        void syncQueuedStyleRef.current();
      }
    }
  }, [localStyleKey, pendingStyleKey]);

  React.useEffect(() => {
    syncQueuedStyleRef.current = syncQueuedStyle;
  }, [syncQueuedStyle]);

  React.useEffect(() => {
    let active = true;
    const checkPendingAndSync = async () => {
      const queuedStyle = parseStyle(await LocalStorage.getItemAsync(pendingStyleKey));
      if (!active) return;
      if (queuedStyle) {
        latestStyle.current = queuedStyle;
        queryClient.setQueryData(CARD_STYLE_QUERY_KEY, queuedStyle);
        setSyncPending(true);
        void syncQueuedStyle();
      }
    };
    void checkPendingAndSync().catch(() => {});
    const unsubscribe = NetInfo.addEventListener((network) => {
      if (network.isConnected && network.isInternetReachable !== false) void syncQueuedStyle();
      else {
        void LocalStorage.getItemAsync(pendingStyleKey).then((value) => {
          if (parseStyle(value)) setSyncPending(true);
        }).catch(() => {});
      }
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncQueuedStyle();
    });
    return () => {
      active = false;
      unsubscribe();
      appStateSubscription.remove();
    };
  }, [pendingStyleKey, queryClient, syncQueuedStyle]);

  const saveStyle = React.useCallback((next: ProfileCardStyle) => {
    latestStyle.current = next;
    setSaveError(false);
    setSyncPending(true);
    queryClient.setQueryData(CARD_STYLE_QUERY_KEY, next);
    void queryClient.cancelQueries(
      { queryKey: CARD_STYLE_QUERY_KEY, exact: true },
      { revert: false },
    );
    persistenceQueue.current = persistenceQueue.current
      .then(async () => {
        const newestStyle = latestStyle.current;
        const serializedStyle = JSON.stringify(newestStyle);
        await LocalStorage.setItemAsync(localStyleKey, serializedStyle);
        await LocalStorage.setItemAsync(pendingStyleKey, serializedStyle);
        await syncQueuedStyle();
      })
      .catch(() => {
        setSaveError(true);
        setSyncPending(false);
      });
  }, [localStyleKey, pendingStyleKey, queryClient, syncQueuedStyle]);

  if (section === 'home' && !personalizationOpen) return (
    <SafeAreaView style={[styles.screen, { backgroundColor }]} edges={[]}>
      <MobileTopBar auth={auth} title="Settings" />
      <ScrollView contentContainerStyle={styles.landingContent}>
        <View style={styles.settingsList}>
          <SettingsListRow title="Personalization" description="Artwork and color" icon="profile" onPress={() => setPersonalizationOpen(true)} />
          <SettingsListRow title="Company and organization" description={auth.user?.companyName ?? 'Company access'} icon="profile" onPress={() => router.push('/company-workspace')} />
          <SettingsListRow title="Security" description="Password, biometrics and MFA" icon="settings" onPress={() => setSection('security')} />
          <SettingsListRow title="Notifications" description="In-app and push alerts" icon="notifications" onPress={() => setSection('notifications')} last />
        </View>
      </ScrollView>
    </SafeAreaView>
  );

  if (section === 'security') return (
    <SafeAreaView style={[styles.screen, { backgroundColor }]} edges={[]}>
      <MobileTopBar auth={auth} title="Security" showBackButton onBackPress={() => setSection('home')} />
      <ScrollView contentContainerStyle={styles.securityContent}>
        <View style={[styles.securityAction, { borderBottomColor: isDark ? COLORS.outlineDark : COLORS.outline }]}>
          <View style={styles.biometricCopy}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>Password</Text>
            <Text style={[styles.helper, { color: mutedColor }]}>Update the password for your account.</Text>
          </View>
          <FluentButton size="small" appearance="secondary" onPress={() => setPasswordSheetOpen(true)}>Change</FluentButton>
        </View>
        <View style={[styles.securityPanel, { borderBottomColor: isDark ? COLORS.outlineDark : COLORS.outline }]}>
          <View style={styles.biometricRow}>
            <View style={styles.biometricCopy}>
              <Text style={[styles.sectionTitle, { color: textColor }]}>Biometric sign-in</Text>
              <Text style={[styles.helper, { color: mutedColor }]}>
                {biometricLinkedToAnotherAccount
                  ? `Linked to ${auth.biometricAccountEmail}. Sign in to that account to turn it off.`
                  : !auth.biometricSupported
                    ? 'Biometric sign-in is unavailable on this device.'
                    : !auth.biometricEnrolled
                      ? `Set up ${auth.biometricTypeLabel.toLowerCase()} in your device settings first.`
                      : auth.biometricEnabled
                        ? `${auth.biometricTypeLabel} is enabled for ${auth.biometricAccountEmail ?? signedInEmail}.`
                        : `Use ${auth.biometricTypeLabel.toLowerCase()} to sign in to this account on this device.`}
              </Text>
            </View>
            <FluentSwitch
              label="Biometric sign-in on this device"
              checked={auth.biometricEnabled && !biometricLinkedToAnotherAccount}
              disabled={biometricBusy || biometricLinkedToAnotherAccount || !biometricAvailable}
              onChange={(enabled) => void changeBiometricSignIn(enabled)}
            />
          </View>
        </View>
        <View style={[styles.securityPanel, { borderBottomColor: isDark ? COLORS.outlineDark : COLORS.outline }]}>
          <Text style={[styles.sectionTitle, { color: textColor }]}>Multi-factor authentication</Text>
          <Text style={[styles.helper, { color: mutedColor }]}>
            {securityQuery.isLoading ? 'Checking your account…' : mfaEnabled ? 'Enabled for this account on web and mobile.' : 'Protect sign-in with a code from an authenticator app.'}
          </Text>
          {securityQuery.isError ? <Pressable onPress={() => void securityQuery.refetch()}><Text style={{ color: appAccent }}>Could not check MFA status. Tap to retry.</Text></Pressable> : null}
          {mfaSetup ? <>
            {mfaSetup.qrCode ? <Image source={{ uri: /^(data:|https?:)/.test(mfaSetup.qrCode) ? mfaSetup.qrCode : `data:image/png;base64,${mfaSetup.qrCode}` }} style={styles.mfaQr} accessibilityLabel="Authenticator setup QR code" /> : null}
            <Text selectable style={[styles.mfaSecret, { color: textColor }]}>Setup key: {mfaSetup.secret}</Text>
          </> : null}
          {!mfaEnabled && !mfaSetup && !securityQuery.isLoading && !securityQuery.isError ? <FluentButton onPress={() => void startMfa()} disabled={mfaBusy}>Set up MFA</FluentButton> : null}
          {(mfaSetup || mfaEnabled) ? <>
            <FluentInput label={mfaEnabled ? 'Authenticator code to turn off MFA' : 'Six-digit authenticator code'} value={mfaCode} onChangeText={(value) => setMfaCode(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" />
            <FluentButton onPress={() => void finishMfa()} disabled={mfaBusy}>{mfaEnabled ? 'Turn off MFA' : 'Verify and enable MFA'}</FluentButton>
          </> : null}
          {backupCodes.length ? <View style={styles.backupPanel}>
            <Text style={[styles.preferenceLabel, { color: textColor }]}>Save your backup codes</Text>
            <Text style={[styles.helper, { color: mutedColor }]}>These codes can restore access if your authenticator is unavailable. Each code works once.</Text>
            {backupCodes.map((code, index) => <Text key={index} selectable style={[styles.backupCode, { color: textColor }]}>{code}</Text>)}
          </View> : null}
        </View>
      </ScrollView>
      <Modal visible={passwordSheetOpen} transparent animationType="slide" onRequestClose={closePasswordSheet}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.sheetOverlay}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close change password" onPress={closePasswordSheet} style={styles.sheetBackdrop} />
          <SafeAreaView edges={['bottom']} style={[styles.passwordSheet, { backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface }]}>
            <FluentSheetHeader title="Change password" onClose={closePasswordSheet} />
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.passwordSheetContent}>
              <FluentInput label="Current password" value={oldPassword} onChangeText={setOldPassword} secureTextEntry autoCapitalize="none" returnKeyType="next" onSubmitEditing={() => newPasswordRef.current?.focus()} blurOnSubmit={false} />
              <FluentInput inputRef={newPasswordRef} label="New password" value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" returnKeyType="next" onSubmitEditing={() => confirmPasswordRef.current?.focus()} blurOnSubmit={false} />
              <Text style={[styles.helper, { color: isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant }]}>{NEW_PASSWORD_REQUIREMENTS}</Text>
              <FluentInput inputRef={confirmPasswordRef} label="Confirm new password" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoCapitalize="none" returnKeyType="done" />
              <FluentButton onPress={() => void changePassword()} disabled={passwordSaving} loading={passwordSaving} block>{passwordSaving ? 'Saving…' : 'Change password'}</FluentButton>
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );

  if (section === 'notifications') {
    const preferences = preferencesQuery.data ?? [];
    const groups = [
      { label: 'General', type: 'GENERAL' },
      { label: 'Security', type: 'AUTH_SECURITY' },
      { label: 'Leave approvals', type: 'LEAVE_APPROVED' },
      { label: 'Leave rejections', type: 'LEAVE_REJECTED' },
      { label: 'Attendance', type: 'ATTENDANCE_LATE' },
    ];
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor }]} edges={[]}>
        <MobileTopBar auth={auth} title="Notifications" showBackButton onBackPress={() => setSection('home')} />
        <ScrollView contentContainerStyle={styles.notificationsContent}>
          <Text style={[styles.helper, { color: mutedColor, marginBottom: 14, marginTop: 0 }]}>Choose how you receive each alert.</Text>
          {preferencesQuery.isLoading ? <Text style={{ color: mutedColor }}>Loading preferences…</Text> : null}
          {preferencesQuery.isError ? <Pressable onPress={() => void preferencesQuery.refetch()}><Text style={{ color: appAccent }}>Could not load preferences. Tap to retry.</Text></Pressable> : null}
          {!preferencesQuery.isError && !preferencesQuery.isLoading ? groups.map(({ label, type }) => (
            <View key={type} style={[styles.preferenceRow, { borderBottomColor: isDark ? COLORS.outlineDark : COLORS.outline }]}>
              <Text style={[styles.preferenceLabel, { color: textColor }]}>{label}</Text>
              {(['IN_APP', 'PUSH'] as const).map((channel) => {
                const item = preferences.find((entry) => (entry.notification_type ?? entry.notificationType) === type && entry.channel === channel);
                const key = `${type}:${channel}`;
                const checked = preferenceOverrides[key] ?? (item ? (item.is_enabled ?? item.isEnabled) !== false : true);
                return <View key={channel} style={styles.preferenceSwitch}>
                  <Text style={[styles.helper, { color: mutedColor, marginTop: 0 }]}>{channel === 'IN_APP' ? 'In app' : 'Push'}</Text>
                  <FluentSwitch label={`${label} ${channel === 'IN_APP' ? 'in app' : 'push'} notifications`}
                    checked={checked} disabled={preferenceBusy === `${type}:${channel}`}
                    onChange={(next) => void setPreference(type, channel, next)} />
                </View>;
              })}
            </View>
          )) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor }]} edges={[]}>
      <MobileTopBar auth={auth} title="Personalization" showBackButton onBackPress={() => setPersonalizationOpen(false)} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: textColor }]}>Dashboard card artwork</Text>
          <Text style={[styles.groupLabel, { color: textColor }]}>Doodle structure</Text>
          <View style={styles.options}>
            {PROFILE_CARD_ARTWORKS.map((artwork) => {
              const selected = selectedStyle.artwork === artwork.id;
              const palette = PROFILE_CARD_PALETTES.find((item) => item.id === selectedStyle.palette) ?? PROFILE_CARD_PALETTES[0];
              return (
                <Pressable
                  key={artwork.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${artwork.label} doodle`}
                  onPress={() => void saveStyle({ ...selectedStyle, artwork: artwork.id })}
                  style={({ pressed }) => [
                    styles.option,
                    { opacity: pressed ? 0.82 : 1, borderColor: selected ? appAccent : (isDark ? '#475361' : '#C6DAE9'), backgroundColor: isDark ? '#252B32' : '#FFFFFF' },
                  ]}
                >
                  <View style={[styles.preview, { backgroundColor: profilePaletteColor(palette.id, isDark) }]}>
                    <ProfileCardDoodles artwork={artwork.id} onLight={profilePaletteForeground(profilePaletteColor(palette.id, isDark)) !== '#FFFFFF'} />
                  </View>
                  <View style={styles.optionCaption}>
                    <Text style={[styles.optionLabel, { color: textColor }]}>{artwork.label}</Text>
                    <View style={[styles.radio, { borderColor: selected ? appAccent : mutedColor }]}>
                      {selected ? <View style={[styles.radioDot, { backgroundColor: appAccent }]} /> : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.groupLabel, styles.colorLabel, { color: textColor }]}>Color</Text>
          <View style={styles.paletteRow}>
            {PROFILE_CARD_PALETTES.map((palette) => {
              const selected = selectedStyle.palette === palette.id;
              return (
                <Pressable
                  key={palette.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${palette.label} card color`}
                  hitSlop={10}
                  onPress={() => void saveStyle({ ...selectedStyle, palette: palette.id })}
                  style={[styles.paletteOption, selected ? styles.paletteOptionSelected : null, { borderColor: selected ? appAccent : 'transparent' }]}
                >
                  <View style={[styles.swatch, { backgroundColor: palette.id === 'white' ? '#FFFFFF' : profilePaletteColor(palette.id, isDark), borderColor: isDark ? COLORS.outlineDark : COLORS.outline }]}>
                    {palette.id === 'white' ? (
                      <View style={styles.dynamicSwatchSplit}>
                        <View style={styles.dynamicSwatchLight}><View style={styles.dynamicSwatchDarkDot} /></View>
                        <View style={styles.dynamicSwatchDark}><View style={styles.dynamicSwatchLightDot} /></View>
                      </View>
                    ) : null}
                    {selected && palette.id !== 'white' ? <Check size={13} color={profilePaletteForeground(profilePaletteColor(palette.id, isDark))} strokeWidth={3} /> : null}
                  </View>
                  <Text style={[styles.paletteName, { color: mutedColor }]}>{palette.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.buttonThemePreview}>
            <Text style={[styles.helper, { color: mutedColor, marginTop: 0 }]}>Button preview</Text>
            <View style={[styles.finishButtonPreview, { backgroundColor: profilePaletteAccent(selectedStyle.palette, isDark) }]}>
              <Text style={styles.finishButtonPreviewText}>Finish onboarding</Text>
            </View>
          </View>
          <View style={[styles.statusNotice, { backgroundColor: saveError ? '#FDECEB' : isDark ? '#172636' : '#EDF5FB' }]}>
            <FluentSystemIcon name="info" size={18} color={saveError ? '#B42318' : appAccent} />
          <Text style={[styles.helper, { color: saveError ? '#B42318' : mutedColor, marginTop: 0, flex: 1 }]}>
            {saveError
              ? 'Could not save this choice on your device. Please try again.'
              : saving
                ? 'Syncing your choice to your account…'
                : syncPending
                  ? 'Saved on this device. It will sync when you’re connected.'
                  : 'Saved to your account and shared with web and mobile.'}
          </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SettingsListRow({ title, description, icon, onPress, last }: {
  title: string; description: string; icon: 'profile' | 'settings' | 'notifications'; onPress: () => void; last?: boolean;
}) {
  const { isDark } = useThemePreference();
  return <Pressable accessibilityRole="button" accessibilityLabel={`Open ${title}`} onPress={onPress}
    style={[styles.settingsRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: isDark ? COLORS.outlineDark : COLORS.outline }]}>
    <FluentSystemIcon name={icon} size={24} />
    <View style={{ flex: 1, gap: 3 }}>
      <Text style={[styles.personalizationTitle, { color: isDark ? COLORS.onSurfaceDark : COLORS.onSurface }]}>{title}</Text>
      <Text style={[styles.helper, { color: isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant, marginTop: 0 }]}>{description}</Text>
    </View>
    <FluentSystemIcon name="chevron-right" size={20} color={isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant} />
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  landingContent: { paddingTop: 0, paddingBottom: 24 },
  settingsList: { overflow: 'hidden' },
  settingsRow: { minHeight: 64, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 14 },
  landingTitle: { fontSize: 24, lineHeight: 32, fontWeight: '700' },
  settingsCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, overflow: 'hidden' },
  settingsArtwork: { height: 130, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  artworkBadge: { width: 58, height: 58, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  settingsCaption: { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  securityContent: { paddingBottom: 24 },
  securityAction: { minHeight: 68, paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 12 },
  securityPanel: { borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 20, paddingVertical: 16, gap: 12 },
  biometricRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  biometricCopy: { flex: 1 },
  sheetOverlay: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#00000066' },
  passwordSheet: { maxHeight: '82%', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  passwordSheetContent: { padding: 20, gap: 10 },
  mfaQr: { width: 180, height: 180, alignSelf: 'center' },
  mfaSecret: { fontSize: 12, lineHeight: 18 },
  backupPanel: { padding: 12, borderRadius: 8, backgroundColor: '#EDF5FB', gap: 4 },
  backupCode: { fontSize: 13, lineHeight: 20, letterSpacing: 1 },
  statusNotice: { marginTop: 18, borderRadius: 8, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  preferenceRow: { paddingVertical: 15, borderBottomWidth: StyleSheet.hairlineWidth, gap: 12 },
  notificationsContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 30 },
  preferenceLabel: { fontSize: 15, fontWeight: '600' },
  preferenceSwitch: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  personalizationCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, overflow: 'hidden' },
  personalizationArt: { height: 174, overflow: 'hidden', justifyContent: 'center', paddingHorizontal: 28 },
  artSwatches: { position: 'absolute', right: 18, top: 18, flexDirection: 'row', gap: 5 },
  artSwatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.75)' },
  artPreviewCard: { width: '72%', minHeight: 90, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.92)', flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, transform: [{ rotate: '-5deg' }] },
  artPreviewAvatar: { width: 34, height: 34, borderRadius: 17, opacity: 0.6 },
  artPreviewCopy: { flex: 1, gap: 8 },
  artPreviewLine: { height: 7, borderRadius: 4, opacity: 0.7 },
  personalizationCaption: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  personalizationTitle: { fontSize: 17, fontWeight: '700' },
  content: { paddingHorizontal: 20, paddingTop: 0, paddingBottom: 30 },
  title: { fontSize: 21, lineHeight: 29, fontWeight: '400' },
  description: { marginTop: 6, fontSize: 13, lineHeight: 19 },
  section: { marginTop: 12 },
  sectionTitle: { fontSize: 16, lineHeight: 23, fontWeight: '600' },
  helper: { marginTop: 5, fontSize: 12, lineHeight: 18 },
  groupLabel: { marginTop: 18, fontSize: 13, lineHeight: 19, fontWeight: '600' },
  colorLabel: { marginTop: 24 },
  options: { marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: { width: '31%', flexGrow: 1, flexBasis: '28%', overflow: 'hidden', borderWidth: 2, borderRadius: 12 },
  preview: { width: '100%', height: 76, overflow: 'hidden' },
  optionCaption: { minHeight: 36, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  optionLabel: { fontSize: 12, lineHeight: 17 },
  radio: { width: 16, height: 16, borderWidth: 2, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 7, height: 7, borderRadius: 4 },
  paletteRow: { marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  paletteOption: { minWidth: 58, alignItems: 'center', borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 7 },
  paletteOptionSelected: { transform: [{ scale: 1.04 }] },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  dynamicSwatchSplit: { ...StyleSheet.absoluteFill, flexDirection: 'row', overflow: 'hidden', borderRadius: 15 },
  dynamicSwatchLight: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  dynamicSwatchDark: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#111111' },
  dynamicSwatchDarkDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#111111' },
  dynamicSwatchLightDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#FFFFFF' },
  paletteName: { marginTop: 4, fontSize: 9, lineHeight: 12 },
  buttonThemePreview: { marginTop: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  finishButtonPreview: { minHeight: 38, borderRadius: 8, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  finishButtonPreviewText: { color: '#FFFFFF', fontSize: 12, lineHeight: 18, fontWeight: '600' },
});

function parseStyle(value: string | null): ProfileCardStyle | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<ProfileCardStyle>;
    const paletteIsValid = PROFILE_CARD_PALETTES.some((palette) => palette.id === parsed.palette);
    const artworkIsValid = PROFILE_CARD_ARTWORKS.some((artwork) => artwork.id === parsed.artwork);
    return paletteIsValid && artworkIsValid ? normalizeProfileCardStyle(parsed) : null;
  } catch {
    return null;
  }
}

function unwrapObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const root = value as Record<string, unknown>;
  const data = root.data && typeof root.data === 'object' ? root.data as Record<string, unknown> : root;
  const result = data.result && typeof data.result === 'object' ? data.result as Record<string, unknown> : data;
  return result.user && typeof result.user === 'object' ? result.user as Record<string, unknown> : result;
}

function readMfaEnabled(user: Record<string, unknown> | undefined): boolean {
  if (!user) return false;
  const keys = ['is_two_factor_enabled', 'isTwoFactorEnabled', 'two_factor_enabled', 'twoFactorEnabled', 'is_2fa_enabled', 'is2faEnabled', 'mfa_enabled', 'mfaEnabled', 'totp_enabled', 'totpEnabled'];
  for (const key of keys) {
    if (typeof user[key] === 'boolean') return user[key] as boolean;
  }
  const status = user.two_factor_status ?? user.twoFactorStatus;
  if (typeof status === 'string') return status.toUpperCase() === 'ENABLED';
  return false;
}

function readBackupCodes(value: unknown): string[] {
  const result = unwrapObject(value);
  const raw = result.backupCodes ?? result.backup_codes ?? result.recoveryCodes ?? result.recovery_codes;
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
}
