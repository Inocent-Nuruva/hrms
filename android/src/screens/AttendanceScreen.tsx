import { canQueueAttendancePunch } from '../lib/attendance-punch-policy';
import React, { useEffect, useMemo, useState } from 'react';
import { FluentInput } from '../components/ui/fluent-input';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Vibration,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import * as Location from 'expo-location';
import * as LocalAuthentication from 'expo-local-authentication';

import { api, normalizeList, buildMobilePunchPayload, getAttendanceDeviceDescriptor, formatAttendancePunchError } from '../lib/api';
import { authenticateAttendancePunch } from '../lib/biometrics';
import * as SecureStore from '../lib/secure-store';
import { attendanceDeviceApprovalKey, primaryAttendanceChoiceKey } from '../lib/attendance-storage-keys';
import { COLORS } from '../lib/config';
import { DEFAULT_PROFILE_CARD_STYLE, normalizeProfileCardStyle, profilePaletteAccent, profilePaletteForeground } from '../lib/profile-card-background';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { AmbientArtwork } from '../components/auth/auth-scaffold';
import { ScreenTransition } from '../components/ui/screen-transition';
import type { UseAuthReturn } from '../hooks/useAuth';
import { useThemePreference } from '../hooks/useThemePreference';
import { useToast } from '../hooks/useToast';
import { Text } from '../components/ui/text';
import { FluentSystemIcon } from '../components/ui/fluent-system-icon';
import { FluentSwitch } from '../components/ui/fluent-switch';
import { FluentButton } from '../components/ui/fluent-button';
import { AttendanceQrScannerModal } from '../components/attendance/AttendanceQrScannerModal';
import {
  enqueueOfflineAttendancePunch,
  clearOfflineAttendanceNeedsReview,
  flushOfflineAttendancePunches,
  getOfflineAttendanceNeedsReview,
  getOfflineAttendanceQueueStatus,
  type OfflinePunchKind,
  type OfflinePunchNeedsReviewItem,
  type OfflinePunchQueueStatus,
} from '../lib/attendance-offline-queue';

type MobileRecord = Record<string, unknown>;

interface Props {
  auth: UseAuthReturn;
}

export function AttendanceScreen({ auth }: Props) {
  const { isDark } = useThemePreference();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const paletteQuery = useQuery({ queryKey: ['dashboardCardStyle'], queryFn: () => api.getMyDashboardCardStyle(), enabled: auth.isAuthenticated });
  const selectedStyle = normalizeProfileCardStyle(paletteQuery.data ?? DEFAULT_PROFILE_CARD_STYLE);
  const actionColor = profilePaletteAccent(selectedStyle.palette, isDark);
  const actionForeground = profilePaletteForeground(actionColor);
  const queryClient = useQueryClient();
  const router = useRouter();
  const backgroundColor = isDark ? COLORS.backgroundDark : COLORS.background;
  const textColor = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const mutedColor = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const lineColor = isDark ? COLORS.outlineDark : COLORS.outline;
  const [biometricPending, setBiometricPending] = useState(false);
  const [deviceApprovalPending, setDeviceApprovalPending] = useState(false);
  const [deviceStatus, setDeviceStatus] = useState<'NONE' | 'CURRENT_PRIMARY' | 'OTHER_PRIMARY' | null>(null);
  const [deviceConflict, setDeviceConflict] = useState(false);
  const [readiness, setReadiness] = useState<{ locationGranted: boolean; locationCanAskAgain: boolean; locationServices: boolean; biometricReady: boolean; deviceCanCheckIn: boolean } | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(true);
  const [readinessError, setReadinessError] = useState<string | null>(null);
  const [qrScannerVisible, setQrScannerVisible] = useState(false);
  const [qrToken, setQrToken] = useState<string | null>(null);
  const [remoteAttendance, setRemoteAttendance] = useState(false);
  const [exceptionReason, setExceptionReason] = useState('');
  const [offlineQueueStatus, setOfflineQueueStatus] = useState<OfflinePunchQueueStatus>({
    queuedCount: 0,
    needsReviewCount: 0,
    oldestQueuedAt: null,
  });
  const [offlineNeedsReview, setOfflineNeedsReview] = useState<OfflinePunchNeedsReviewItem[]>([]);
  const toast = useToast();
  const [fingerprintPulse] = React.useState(() => new Animated.Value(1));
  const isFocused = useIsFocused();

  const punchesQuery = useQuery({
    queryKey: ['mobileAttendancePunches'],
    queryFn: async () => normalizeList(await api.listMyPunches({ limit: 30 })),
    enabled: auth.isAuthenticated,
  });

  const todayQuery = useQuery({
    queryKey: ['mobileAttendanceToday'],
    queryFn: async () => asRecord(await api.getMyAttendanceToday()),
    enabled: auth.isAuthenticated,
  });

  const punchPolicyQuery = useQuery({
    queryKey: ['mobileAttendancePolicy', auth.user?.companyId, auth.user?.id],
    queryFn: async () => asRecord(await api.getMyAttendanceMobilePolicy()),
    enabled: auth.isAuthenticated,
  });
  const punchPolicy = React.useMemo(() => punchPolicyQuery.data ?? {}, [punchPolicyQuery.data]);

  const refreshReadiness = React.useCallback(async () => {
    if (!auth.isAuthenticated) return;
    setReadinessLoading(true);
    setReadinessError(null);
    try {
      const descriptor = await getAttendanceDeviceDescriptor();
      const [permission, locationServices, hardware] = await Promise.all([
        Location.getForegroundPermissionsAsync(),
        Location.hasServicesEnabledAsync(),
        LocalAuthentication.hasHardwareAsync(),
      ]);
      const enrolled = hardware && await LocalAuthentication.isEnrolledAsync();
      let status: 'NONE' | 'CURRENT_PRIMARY' | 'OTHER_PRIMARY' = 'NONE';
      let canCheckIn = false;
      let conflict = false;
      try {
        const device = await api.getMyPrimaryAttendanceDevice(descriptor.deviceIdentifier);
        status = device.status;
        canCheckIn = device.can_check_in;
        conflict = device.device_unavailable_reason === 'ASSIGNED_TO_OTHER_EMPLOYEE';
      } catch (error) {
        const offline = error instanceof TypeError || (error instanceof Error && /network request failed|failed to fetch|network error/i.test(error.message));
        const approvalKey = attendanceDeviceApprovalKey(auth.user?.companyId, auth.user?.id, descriptor.deviceIdentifier);
        const approvedOffline = offline && punchPolicy.allow_offline_punches === true &&
          await SecureStore.getItemAsync(approvalKey).catch(() => null) === 'true';
        if (!approvedOffline) throw error;
        status = 'CURRENT_PRIMARY';
        canCheckIn = true;
      }
      setDeviceStatus(status);
      setDeviceConflict(conflict);
      setReadiness({
        locationGranted: permission.granted,
        locationCanAskAgain: permission.canAskAgain,
        locationServices,
        biometricReady: Boolean(enrolled),
        deviceCanCheckIn: canCheckIn,
      });
    } catch (error) {
      setReadinessError(error instanceof Error ? error.message : 'Could not check attendance readiness.');
    } finally {
      setReadinessLoading(false);
    }
  }, [auth.isAuthenticated, auth.user, punchPolicy]);

  React.useEffect(() => {
    if (isFocused && auth.isAuthenticated) void refreshReadiness();
  }, [auth.isAuthenticated, isFocused, refreshReadiness]);

  const refreshOfflineQueueStatus = React.useCallback(async () => {
    const companyId = auth.user?.companyId;
    const userId = auth.user?.id;
    if (!companyId || userId === undefined || userId === null) return;
    const status = await getOfflineAttendanceQueueStatus(companyId, userId);
    setOfflineQueueStatus(status);
    setOfflineNeedsReview(await getOfflineAttendanceNeedsReview(companyId, userId));
  }, [auth.user?.companyId, auth.user?.id]);

  const sendOrQueuePunch = React.useCallback(async (
    kind: OfflinePunchKind,
    payload: Record<string, unknown>,
  ) => {
    const send = () => kind === 'CHECK_IN' ? api.checkIn(payload) : api.checkOut(payload);
    try {
      return await send();
    } catch (error) {
      if (!canQueueAttendancePunch(punchPolicy, error, payload.qrToken)) throw error;
      const companyId = auth.user?.companyId;
      const userId = auth.user?.id;
      if (!companyId || userId === undefined || userId === null) throw error;
      const queued = await enqueueOfflineAttendancePunch({
        companyId,
        userId,
        kind,
        payload,
      });
      await refreshOfflineQueueStatus();
      return { offlineQueued: true, queueId: queued.id };
    }
  }, [
    auth.user?.companyId,
    auth.user?.id,
    punchPolicy,
    refreshOfflineQueueStatus,
  ]);

  const checkInMutation = useMutation({
    mutationFn: async () => {
      const payload = await buildMobilePunchPayload({ overrideReason: exceptionReason });
      return sendOrQueuePunch('CHECK_IN', {
        ...payload,
        remoteAttendance,
        qrToken: qrToken ?? undefined,
      });
    },
    onSuccess: (result) => {
      const response = asRecord(result);
      if (response?.offlineQueued === true) {
        toast.success('Check-in saved securely on this device. It will be submitted for manager review when you are online.');
        setQrToken(null);
        setExceptionReason('');
        return;
      }
      toast.success('Check-in recorded successfully.');
      setQrToken(null);
      setExceptionReason('');
      Vibration.vibrate([0, 24, 45, 34]);
      void Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['mobileAttendancePunches'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileAttendanceToday'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileMyAttendanceHistory'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileHomePunches'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileHomeAttendanceToday'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileHomeWeeklyAttendance'] }),
      ]);
    },
    onError: (error: unknown) => {
      const message = formatAttendancePunchError(error, 'check-in');
      toast.error(message);
    },
  });

  const checkOutMutation = useMutation({
    mutationFn: async () => {
      const payload = await buildMobilePunchPayload({ overrideReason: exceptionReason });
      return sendOrQueuePunch('CHECK_OUT', {
        ...payload,
        qrToken: qrToken ?? undefined,
        remoteAttendance,
      });
    },
    onSuccess: (result) => {
      const response = asRecord(result);
      if (response?.offlineQueued === true) {
        toast.success('Check-out saved securely on this device. It will be submitted for manager review when you are online.');
        setExceptionReason('');
        setQrToken(null);
        return;
      }
      toast.success('Check-out recorded successfully.');
      setExceptionReason('');
      setQrToken(null);
      Vibration.vibrate([0, 24, 45, 34]);
      void Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['mobileAttendancePunches'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileAttendanceToday'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileMyAttendanceHistory'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileHomePunches'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileHomeAttendanceToday'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileHomeWeeklyAttendance'] }),
      ]);
    },
    onError: (error: unknown) => {
      const message = formatAttendancePunchError(error, 'check-out');
      toast.error(message);
    },
  });

  React.useEffect(() => {
    let active = true;
    let flushing = false;
    const companyId = auth.user?.companyId;
    const userId = auth.user?.id;
    if (!companyId || userId === undefined || userId === null) return;
    const refresh = async () => {
      try {
        const status = await getOfflineAttendanceQueueStatus(companyId, userId);
        const needsReview = await getOfflineAttendanceNeedsReview(companyId, userId);
        if (active) {
          setOfflineQueueStatus(status);
          setOfflineNeedsReview(needsReview);
        }
      } catch {
        // Unsupported platforms keep the queue disabled without blocking online attendance.
      }
    };
    const flush = async () => {
      if (flushing || !active) return;
      flushing = true;
      try {
        const result = await flushOfflineAttendancePunches({
          companyId,
          userId,
          sender: (kind, payload) => kind === 'CHECK_IN'
            ? api.checkIn(payload)
            : api.checkOut(payload),
        });
        await refresh();
        if (result.sent > 0) {
          toast.success(`${result.sent} queued attendance punch(es) submitted for manager review.`);
          await Promise.allSettled([
            queryClient.invalidateQueries({ queryKey: ['mobileAttendancePunches'] }),
            queryClient.invalidateQueries({ queryKey: ['mobileAttendanceToday'] }),
            queryClient.invalidateQueries({ queryKey: ['mobileMyAttendanceHistory'] }),
            queryClient.invalidateQueries({ queryKey: ['mobileHomePunches'] }),
            queryClient.invalidateQueries({ queryKey: ['mobileHomeAttendanceToday'] }),
            queryClient.invalidateQueries({ queryKey: ['mobileHomeWeeklyAttendance'] }),
          ]);
        }
      } catch {
        await refresh();
      } finally {
        flushing = false;
      }
    };
    void refresh();
    void NetInfo.fetch().then((state) => {
      if (state.isConnected) void flush();
    }).catch(() => undefined);
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected) void flush();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [auth.user?.companyId, auth.user?.id, queryClient, toast]);

  const onRefresh = React.useCallback(async () => {
    await Promise.all([
      punchesQuery.refetch(),
      todayQuery.refetch(),
      punchPolicyQuery.refetch(),
      refreshReadiness(),
    ]);
  }, [punchesQuery, todayQuery, punchPolicyQuery, refreshReadiness]);

  const setThisPhoneAsPrimary = React.useCallback(async () => {
    if (deviceConflict || deviceStatus === 'OTHER_PRIMARY') return;
    setDeviceApprovalPending(true);
    try {
      const descriptor = await getAttendanceDeviceDescriptor();
      await api.setPrimaryAttendanceDevice(descriptor);
      const choiceKey = primaryAttendanceChoiceKey(auth.user?.email);
      if (choiceKey) await SecureStore.setItemAsync(choiceKey, 'primary');
      toast.success('This phone is now your primary attendance device.');
      await refreshReadiness();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not set this phone as primary.';
      if (/assigned to another employee|pending request for another employee/i.test(message)) setDeviceConflict(true);
      if (/another phone is already your primary/i.test(message)) setDeviceStatus('OTHER_PRIMARY');
      toast.error(message);
    } finally {
      setDeviceApprovalPending(false);
    }
  }, [auth.user, deviceConflict, deviceStatus, refreshReadiness, toast]);

  const enableLocation = React.useCallback(async () => {
    try {
      if (readiness?.locationCanAskAgain) await Location.requestForegroundPermissionsAsync();
      else await Linking.openSettings();
      await refreshReadiness();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Open Settings and allow location access.'); }
  }, [readiness, refreshReadiness, toast]);

  const enableLocationServices = React.useCallback(async () => {
    try {
      if (Platform.OS === 'android') await Location.enableNetworkProviderAsync();
      else await Linking.openSettings();
      await refreshReadiness();
    } catch {
      toast.info('Turn on device location in Settings, then return to Attendance.');
      await Linking.openSettings().catch(() => {});
    }
  }, [refreshReadiness, toast]);

  const attendanceSummary = useMemo(
    () => buildAttendanceSummary(punchesQuery.data, todayQuery.data),
    [punchesQuery.data, todayQuery.data]
  );
  const primaryAction = attendanceSummary.nextAction === 'out' ? 'out' : 'in';
  const busy = checkInMutation.isPending || checkOutMutation.isPending;
  React.useEffect(() => {
    if (!busy) {
      fingerprintPulse.stopAnimation();
      fingerprintPulse.setValue(1);
      return;
    }
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(fingerprintPulse, { toValue: 1.18, duration: 480, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(fingerprintPulse, { toValue: 0.92, duration: 480, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [busy, fingerprintPulse]);
  const attendanceLoading = punchesQuery.isLoading || todayQuery.isLoading;
  const attendanceReady = !readinessLoading && !readinessError && !punchPolicyQuery.isLoading && !punchPolicyQuery.isError &&
    punchPolicy.allow_mobile_punches === true && readiness?.locationGranted === true && readiness.locationServices &&
    readiness.biometricReady && readiness.deviceCanCheckIn && deviceStatus === 'CURRENT_PRIMARY' && !deviceConflict;
  const actionPending = busy || attendanceLoading || biometricPending || deviceApprovalPending;
  const actionLabel = attendanceLoading
    ? 'Loading attendance…'
    : busy
      ? primaryAction === 'in' ? 'Checking in…' : 'Checking out…'
      : primaryAction === 'in' ? 'Check in' : 'Check out';
  const checkInTime = attendanceSummary.checkInTime;
  const isCheckedIn = primaryAction === 'out';
  const todayLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor }} edges={[]}>
      <AmbientArtwork width={viewportWidth} height={viewportHeight} isDark={isDark} accent={actionColor} />
      <MobileTopBar auth={auth} title="Attendance" variant="centered" />
      {offlineQueueStatus.queuedCount > 0 || offlineNeedsReview.length > 0 ? (
        <View style={{ marginHorizontal: 16, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: isDark ? '#3A2F1D' : '#FFF4D6' }}>
          {offlineQueueStatus.queuedCount > 0 ? (
            <Text style={{ color: textColor, fontWeight: '700' }}>
              {offlineQueueStatus.queuedCount} offline punch(es) waiting to send. They will be held for manager review.
            </Text>
          ) : null}
          {offlineNeedsReview.map((item) => (
            <Text key={item.id} style={{ marginTop: 6, color: textColor, fontSize: 12 }}>
              {item.kind.replace('_', ' ')} from {new Date(item.created_at).toLocaleString()} needs HR review: {item.last_error ?? 'submission rejected'}
            </Text>
          ))}
          {offlineNeedsReview.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                const companyId = auth.user?.companyId;
                const userId = auth.user?.id;
                if (!companyId || userId === undefined || userId === null) return;
                await clearOfflineAttendanceNeedsReview(companyId, userId);
                await refreshOfflineQueueStatus();
              }}
              style={{ marginTop: 8, alignSelf: 'flex-start' }}
            >
              <Text style={{ color: actionColor, fontWeight: '700' }}>Clear reviewed local copies</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={punchesQuery.isFetching || todayQuery.isFetching} onRefresh={onRefresh} colors={[actionColor]} />}
      >
        <ScreenTransition style={{ flex: 1 }}>
          {!attendanceReady ? <View style={styles.readinessPage}>
            <View style={styles.readinessHeading}>
              <FluentSystemIcon name="attendance" size={27} color={actionColor} />
              <Text style={[styles.sectionTitle, { color: textColor }]}>Get ready to record attendance</Text>
              <Text style={[styles.readinessBody, { color: mutedColor }]}>Complete the requirements below before checking in or out on this phone.</Text>
            </View>
            {readinessLoading || punchPolicyQuery.isLoading ? <View style={styles.readinessLoading}><ActivityIndicator size="large" color={actionColor} /><Text style={[styles.readinessBody, { color: mutedColor }]}>Checking this phone…</Text></View> : null}
            {!readinessLoading && (readinessError || punchPolicyQuery.isError) ? <View style={[styles.readinessRow, { borderColor: lineColor, backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface }]}><Text style={[styles.readinessTitle, { color: textColor }]}>Could not check attendance access</Text><Text style={[styles.readinessBody, { color: mutedColor }]}>{readinessError || 'Attendance policy is unavailable.'}</Text><FluentButton size="small" appearance="secondary" onPress={() => { void punchPolicyQuery.refetch(); void refreshReadiness(); }}>Try again</FluentButton></View> : null}
            {!readinessLoading && !readinessError && !punchPolicyQuery.isLoading && !punchPolicyQuery.isError && readiness ? <View style={styles.readinessList}>
              {punchPolicy.allow_mobile_punches !== true ? <View style={[styles.readinessRow, { borderColor: lineColor, backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface }]}><Text style={[styles.readinessTitle, { color: textColor }]}>Mobile attendance is unavailable</Text><Text style={[styles.readinessBody, { color: mutedColor }]}>Your company policy does not currently allow mobile punches. Ask HR to review your attendance options.</Text></View> : null}
              <View style={[styles.readinessRow, { borderColor: lineColor, backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface }]}>
                <View style={styles.readinessRowTop}><FluentSystemIcon name="attendance" size={20} color={actionColor} /><View style={styles.readinessCopy}><Text style={[styles.readinessTitle, { color: textColor }]}>Primary attendance phone</Text><Text style={[styles.readinessBody, { color: mutedColor }]}>{deviceConflict ? 'This phone is assigned to another employee. Ask an administrator to release it before you can enable it.' : deviceStatus === 'OTHER_PRIMARY' ? 'Another phone is your primary attendance device. Ask an administrator to release it before switching.' : deviceStatus === 'CURRENT_PRIMARY' && readiness.deviceCanCheckIn ? 'This phone is approved for your attendance.' : 'Set this phone as your primary attendance device.'}</Text></View><FluentSwitch label="Use this phone as primary attendance device" checked={deviceStatus === 'CURRENT_PRIMARY' && readiness.deviceCanCheckIn} disabled={deviceConflict || deviceStatus !== 'NONE' || deviceApprovalPending || punchPolicy.allow_mobile_punches !== true} onChange={() => void setThisPhoneAsPrimary()} /></View>
                {deviceApprovalPending ? <ActivityIndicator size="small" color={actionColor} /> : null}
              </View>
              <View style={[styles.readinessRow, { borderColor: lineColor, backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface }]}>
                <View style={styles.readinessRowTop}><FluentSystemIcon name="location" size={20} color={actionColor} /><View style={styles.readinessCopy}><Text style={[styles.readinessTitle, { color: textColor }]}>Location access</Text><Text style={[styles.readinessBody, { color: mutedColor }]}>{readiness.locationGranted ? 'Location permission is enabled.' : 'Allow location access so the app can verify your attendance location.'}</Text></View></View>
                {!readiness.locationGranted ? <FluentButton size="small" appearance="secondary" onPress={() => void enableLocation()}>{readiness.locationCanAskAgain ? 'Allow location' : 'Open app settings'}</FluentButton> : null}
                {readiness.locationGranted && !readiness.locationServices ? <><Text style={[styles.readinessBody, { color: mutedColor }]}>Device location is turned off.</Text><FluentButton size="small" appearance="secondary" onPress={() => void enableLocationServices()}>Turn on location</FluentButton></> : null}
              </View>
              <View style={[styles.readinessRow, { borderColor: lineColor, backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface }]}>
                <View style={styles.readinessRowTop}><FluentSystemIcon name="fingerprint" size={20} color={actionColor} /><View style={styles.readinessCopy}><Text style={[styles.readinessTitle, { color: textColor }]}>Device biometrics</Text><Text style={[styles.readinessBody, { color: mutedColor }]}>{readiness.biometricReady ? 'Fingerprint or supported face unlock is ready.' : 'Set up a fingerprint or supported face unlock in your phone security settings.'}</Text></View></View>
                {!readiness.biometricReady ? <FluentButton size="small" appearance="secondary" onPress={() => { toast.info('Add a fingerprint or face unlock in your phone security settings, then return here.'); void Linking.openSettings(); }}>Open settings</FluentButton> : null}
              </View>
              <FluentButton size="small" appearance="subtle" onPress={() => void refreshReadiness()}>Check again</FluentButton>
            </View> : null}
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/(tabs)/attendance/history')} style={styles.readinessHistory}><Text style={{ color: actionColor, fontWeight: '700' }}>View my attendance history</Text><FluentSystemIcon name="chevron-right" size={16} color={actionColor} /></Pressable>
          </View> : <>
          <View style={styles.pageHeading}>
            <View style={styles.headingCopy}>
              <Text style={[styles.sectionTitle, { color: textColor }]}>
                {isCheckedIn ? 'On the clock' : 'Today'}
              </Text>
              <Text style={[styles.dateText, { color: mutedColor }]}>{todayLabel}</Text>
            </View>
            <View style={[styles.statePill, { backgroundColor: `${actionColor}18` }]}>
              <View style={[styles.statusDot, { backgroundColor: actionColor }]} />
              <Text style={[styles.statePillText, { color: actionColor }]}>{isCheckedIn ? 'Checked in' : 'Off duty'}</Text>
            </View>
          </View>

          <View style={styles.metricsSection}>
            <View pointerEvents="none" style={[styles.hoursHaloOuter, { borderColor: `${actionColor}25` }]} />
            <View pointerEvents="none" style={[styles.hoursHaloInner, { borderColor: `${actionColor}35` }]} />
            <HoursWorked
              startedAt={attendanceSummary.checkInAt}
              endedAt={attendanceSummary.checkOutAt}
              breakMinutes={attendanceSummary.breakMinutes}
              fallback={attendanceSummary.totalHours}
              actionColor={actionColor}
              mutedColor={mutedColor}
            />
            <View style={[styles.timeMetricsRow, { borderTopColor: `${actionColor}30` }]}>
              <TimeMetric label="CHECK IN" value={attendanceSummary.checkInTime} actionColor={actionColor} mutedColor={mutedColor} />
              <View style={[styles.metricDivider, { backgroundColor: lineColor }]} />
              <TimeMetric label="CHECK OUT" value={attendanceSummary.checkOutTime} actionColor={actionColor} mutedColor={mutedColor} />
            </View>
          </View>

      <View style={[styles.punchPanel, { backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface, borderColor: lineColor }]}>
        <Text style={[styles.punchPanelTitle, { color: textColor }]}>Record attendance</Text>
        {isCheckedIn && checkInTime !== '--:--' ? <Text style={[styles.punchPanelHelp, { color: mutedColor }]}>Started at {checkInTime}</Text> : null}
        <View style={styles.remoteAttendanceRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.navigationText, { color: textColor }]}>Working remotely</Text>
          </View>
          <FluentSwitch
            label="Working remotely"
            checked={remoteAttendance}
            onChange={setRemoteAttendance}
            disabled={actionPending}
          />
        </View>
        <View style={styles.locationHint}>
          <FluentSystemIcon name="location" size={14} color={mutedColor} />
          <Text style={[styles.locationHintText, { color: mutedColor }]}>Location is included with your attendance record</Text>
        </View>
        {punchPolicy.allow_location_exception_override === true ? (
          <FluentInput
            value={exceptionReason}
            onChangeText={setExceptionReason}
            placeholder="Reason for a location exception (if needed)"
            maxLength={500}
            accessibilityLabel="Location exception reason"
            style={{ minHeight: 42, marginTop: 10 }}
          />
        ) : null}
        {punchPolicy.allow_mobile_punches === false ? (
          <Text style={[styles.locationHintText, { color: mutedColor }]}>Mobile check-in and check-out are disabled by your attendance policy.</Text>
        ) : null}
        <View style={styles.bottomButtonStage}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            disabled={actionPending || punchPolicy.allow_mobile_punches === false}
            onPressIn={() => {
              if (!actionPending) {
                Vibration.vibrate(12);
                Animated.spring(fingerprintPulse, { toValue: 1.18, useNativeDriver: true, speed: 28, bounciness: 9 }).start();
              }
            }}
            onPressOut={() => {
              if (!busy) Animated.spring(fingerprintPulse, { toValue: 1, useNativeDriver: true, speed: 24, bounciness: 5 }).start();
            }}
            onPress={async () => {
              if (actionPending || punchPolicy.allow_mobile_punches === false) return;
              setBiometricPending(true);
              let biometricResult: Awaited<ReturnType<typeof authenticateAttendancePunch>>;
              try {
                biometricResult = await authenticateAttendancePunch();
              } catch {
                toast.error('Biometric verification could not start. Check your phone security settings.');
                return;
              } finally {
                setBiometricPending(false);
              }
              if (biometricResult === 'cancelled') return;
              if (biometricResult === 'unavailable') {
                toast.error('Set up a fingerprint or supported face unlock on this phone before recording attendance.');
                return;
              }
              setDeviceApprovalPending(true);
              try {
                const device = await getAttendanceDeviceDescriptor();
                const approvalKey = attendanceDeviceApprovalKey(auth.user?.companyId, auth.user?.id, String(device.deviceIdentifier));
                const enrollment = await api.getMyPrimaryAttendanceDevice(device.deviceIdentifier);
                setDeviceStatus(enrollment.status);
                if (!enrollment.can_check_in) {
                  await SecureStore.deleteItemAsync(approvalKey).catch(() => {});
                  toast.info(enrollment.status === 'OTHER_PRIMARY'
                    ? 'Attendance is available only on your primary phone. Ask an administrator to release it before changing phones.'
                    : 'Set this phone as your primary attendance device before checking in.');
                  return;
                }
                await SecureStore.setItemAsync(approvalKey, 'true');
              } catch (error) {
                const device = await buildMobilePunchPayload();
                const approvalKey = attendanceDeviceApprovalKey(auth.user?.companyId, auth.user?.id, String(device.deviceIdentifier));
                const previouslyApproved = await SecureStore.getItemAsync(approvalKey).catch(() => null);
                const offline = error instanceof TypeError || (error instanceof Error && /network request failed|failed to fetch|network error/i.test(error.message));
                if (!offline || previouslyApproved !== 'true' || punchPolicy.allow_offline_punches !== true) {
                  toast.error(error instanceof Error ? error.message : 'Could not verify this phone’s attendance approval.');
                  return;
                }
              } finally {
                setDeviceApprovalPending(false);
              }
              if (primaryAction === 'in') void checkInMutation.mutateAsync();
              else { Vibration.vibrate(18); void checkOutMutation.mutateAsync(); }
            }}
            style={({ pressed }) => [
              styles.punchButton,
              { borderColor: actionColor, backgroundColor: actionColor },
              (busy || pressed) && styles.punchButtonBusy,
            ]}
          >
            {actionPending ? <ActivityIndicator size="small" color={actionForeground} /> : (
              <Animated.View style={{ transform: [{ scale: fingerprintPulse }] }}>
                <FluentSystemIcon name="fingerprint" size={24} color={actionForeground} />
              </Animated.View>
            )}
            <Text style={[styles.punchButtonText, { color: actionForeground }]}>{actionLabel}</Text>
          </Pressable>
        </View>
      </View>

          <Text style={[styles.moreTitle, { color: textColor }]}>Explore attendance</Text>
          <View style={[styles.toolList, { backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface, borderColor: lineColor }]}>
            <Pressable accessibilityRole="button" style={[styles.navigationRow, { borderBottomColor: lineColor }]} onPress={() => router.navigate('/(tabs)/attendance/history')}>
              <FluentSystemIcon name="attendance" active={false} size={18} color={actionColor} />
              <Text style={[styles.navigationText, { color: textColor }]}>My attendance</Text>
              <FluentSystemIcon name="chevron-right" size={16} color={mutedColor} />
            </Pressable>
            <Pressable style={[styles.navigationRow, { borderBottomColor: lineColor }]} onPress={() => router.push('/punch-details')}>
              <FluentSystemIcon name="history" active={false} size={18} color={actionColor} />
              <Text style={[styles.navigationText, { color: textColor }]}>Punch history</Text>
              <FluentSystemIcon name="chevron-right" size={16} color={mutedColor} />
            </Pressable>
            <Pressable style={[styles.navigationRow, { borderBottomColor: lineColor }]} onPress={() => setQrScannerVisible(true)}>
              <FluentSystemIcon name="qr" size={18} color={actionColor} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.navigationText, { color: textColor }]}>Scan attendance QR checkpoint</Text>
                <Text style={[styles.locationHintText, { color: mutedColor }]}>{qrToken ? 'Checkpoint scanned and ready' : 'Scan before punching if your workplace requires it'}</Text>
              </View>
              <FluentSystemIcon name="chevron-right" size={16} color={mutedColor} />
            </Pressable>
            <Pressable style={styles.navigationRow} onPress={() => router.push({ pathname: '/my-location', params: { from: 'attendance' } })}>
              <FluentSystemIcon name="location" size={18} color={actionColor} />
              <Text style={[styles.navigationText, { color: textColor }]}>Work location</Text>
              <FluentSystemIcon name="chevron-right" size={16} color={mutedColor} />
            </Pressable>
          </View>
          </>}
        </ScreenTransition>
      </ScrollView>
      <AttendanceQrScannerModal
        visible={qrScannerVisible}
        onClose={() => setQrScannerVisible(false)}
        onScanned={(value) => {
          setQrToken(value);
          setQrScannerVisible(false);
          toast.success('Attendance checkpoint scanned.');
        }}
      />
    </SafeAreaView>
  );
}

function TimeMetric({ label, value, actionColor, mutedColor }: { label: string; value: string; actionColor: string; mutedColor: string }) {
  return (
    <View style={styles.timeMetric}>
      <Text style={[styles.statLabel, { color: mutedColor }]}>{label}</Text>
      <Text style={[styles.statValue, { color: actionColor, textShadowColor: `${actionColor}44` }]}>{value}</Text>
    </View>
  );
}

function HoursWorked({
  startedAt,
  endedAt,
  breakMinutes,
  fallback,
  actionColor,
  mutedColor,
}: {
  startedAt: string;
  endedAt: string;
  breakMinutes: number;
  fallback: string;
  actionColor: string;
  mutedColor: string;
}) {
  const [now, setNow] = React.useState(() => Date.now());
  const [sheen] = React.useState(() => new Animated.Value(1));
  const running = Boolean(startedAt && !endedAt);
  const isFocused = useIsFocused();

  React.useEffect(() => {
    if (!running || !isFocused) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, isFocused]);

  React.useEffect(() => {
    if (!running || !isFocused) return;
    Animated.sequence([
      Animated.timing(sheen, { toValue: 1.035, duration: 180, useNativeDriver: true }),
      Animated.timing(sheen, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
  }, [now, running, isFocused, sheen]);

  const start = startedAt ? new Date(startedAt).getTime() : NaN;
  const end = endedAt ? new Date(endedAt).getTime() : now;
  const netDuration = end - start - breakMinutes * 60_000;
  const duration = Number.isFinite(start) && end >= start
    ? formatDuration(Math.max(0, netDuration))
    : fallback;

  return (
    <View style={styles.hoursMetric}>
      <Text style={[styles.statLabel, { color: mutedColor }]}>HOURS WORKED</Text>
      <Animated.View style={{ transform: [{ scale: running ? sheen : 1 }] }}>
        <Text style={[styles.hoursValue, { color: actionColor, textShadowColor: `${actionColor}55` }]}>{duration}</Text>
      </Animated.View>
      <View style={[styles.hoursSheen, { backgroundColor: actionColor }]} />
    </View>
  );
}



function buildAttendanceSummary(items: unknown[] | undefined, todayRecord: MobileRecord | null | undefined) {
  const todaySummary = asRecord(todayRecord?.summary);
  const recordedBreakMinutes = readNumber(todaySummary, ['break_minutes', 'breakMinutes']);
  const scheduledBreakMinutes = readNumber(todayRecord, ['scheduled_break_minutes', 'scheduledBreakMinutes']);
  const todayKey = readString(todayRecord, ['date']) || new Date().toISOString().slice(0, 10);
  const responsePunches = Array.isArray(todayRecord?.punches) ? todayRecord.punches : [];
  const todayPunches = [...(items || []), ...responsePunches]
    .map((item) => asRecord(item))
    .filter((item): item is MobileRecord => Boolean(item))
    .filter((item) => {
      const stamp = readString(item, ['punched_at', 'punchedAt', 'timestamp', 'created_at', 'createdAt']);
      if (!stamp) return false;
      return new Date(stamp).toISOString().slice(0, 10) === todayKey;
    })
    .sort((a, b) => {
      const left = new Date(readString(a, ['punched_at', 'punchedAt', 'timestamp', 'created_at', 'createdAt']) || 0).getTime();
      const right = new Date(readString(b, ['punched_at', 'punchedAt', 'timestamp', 'created_at', 'createdAt']) || 0).getTime();
      return left - right;
    });

  const checkIn = todayPunches.find((item) => readString(item, ['punch_type', 'punchType', 'type']).toLowerCase().includes('in'));
  const reversed = [...todayPunches].reverse();
  const checkOut = reversed.find((item) => readString(item, ['punch_type', 'punchType', 'type']).toLowerCase().includes('out'));
  const lastPunchType = readString(reversed[0], ['punch_type', 'punchType', 'type']).toLowerCase();
  const firstPunch = asRecord(todayRecord?.first_punch);
  const lastPunch = asRecord(todayRecord?.last_punch);
  const todayCheckIn =
    readString(todaySummary, ['checkInAt', 'check_in_at', 'first_punch', 'first_punch_at']) ||
    (readString(firstPunch, ['punch_type', 'punchType', 'type']).toLowerCase().includes('in')
      ? readString(firstPunch, ['punched_at', 'punchedAt', 'timestamp', 'created_at', 'createdAt'])
      : '');
  const todayCheckOut =
    readString(todaySummary, ['checkOutAt', 'check_out_at', 'last_punch', 'last_punch_at']) ||
    (readString(lastPunch, ['punch_type', 'punchType', 'type']).toLowerCase().includes('out')
      ? readString(lastPunch, ['punched_at', 'punchedAt', 'timestamp', 'created_at', 'createdAt'])
      : '');
  const actionFlags = asRecord(todayRecord?.action_flags);
  const punchState = readString(todayRecord, ['punch_state']).toLowerCase();
  const nextAction =
    readBoolean(actionFlags, ['can_check_out']) ||
    punchState === 'checked_in' ||
    (todayCheckIn && !todayCheckOut)
      ? 'out'
      : lastPunchType.includes('in')
        ? 'out'
        : 'in';

  let totalHours = '00:00:00';
  const checkInValue = todayCheckIn || readString(checkIn, ['punched_at', 'punchedAt', 'timestamp', 'created_at', 'createdAt']);
  const checkOutValue = todayCheckOut || readString(checkOut, ['punched_at', 'punchedAt', 'timestamp', 'created_at', 'createdAt']);
  if (checkInValue && checkOutValue) {
    const start = new Date(checkInValue).getTime();
    const end = new Date(checkOutValue).getTime();
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      const diff = end - start;
      const hours = String(Math.floor(diff / 3600000)).padStart(2, '0');
      const minutes = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
      const seconds = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
      totalHours = `${hours}:${minutes}:${seconds}`;
    }
  }

  return {
    checkInTime: formatTime(checkInValue),
    checkOutTime: formatTime(checkOutValue),
    checkInAt: checkInValue,
    checkOutAt: checkOutValue,
    breakMinutes: recordedBreakMinutes > 0 ? recordedBreakMinutes : scheduledBreakMinutes,
    totalHours,
    nextAction,
  };
}

function formatDuration(durationMs: number) {
  const totalSeconds = Math.floor(durationMs / 1000);
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function asRecord(value: unknown): MobileRecord | null {
  return value && typeof value === 'object' ? (value as MobileRecord) : null;
}

function readString(value: unknown, keys: string[]) {
  const record = asRecord(value);
  if (!record) return '';

  for (const key of keys) {
    const candidate = record[key];
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }

  return '';
}

function readBoolean(value: unknown, keys: string[]) {
  const record = asRecord(value);
  if (!record) return false;

  for (const key of keys) {
    const candidate = record[key];
    if (typeof candidate === 'boolean') return candidate;
    if (typeof candidate === 'string') {
      const normalized = candidate.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
  }

  return false;
}

function readNumber(value: unknown, keys: string[]) {
  const record = asRecord(value);
  if (!record) return 0;

  for (const key of keys) {
    const candidate = record[key];
    const parsed = typeof candidate === 'number' ? candidate : Number(candidate);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return 0;
}

function formatTime(value: string) {
  if (!value) return '--:--';
  try {
    return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '--:--';
  }
}




const styles = StyleSheet.create({
  readinessPage: { flex: 1, paddingTop: 22, gap: 18 },
  readinessHeading: { gap: 8, paddingHorizontal: 2 },
  readinessList: { gap: 12 },
  readinessRow: { borderWidth: 1, borderRadius: 14, padding: 16, gap: 12 },
  readinessRowTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  readinessCopy: { flex: 1, gap: 4 },
  readinessTitle: { fontSize: 15, fontWeight: '700' },
  readinessBody: { fontSize: 12, lineHeight: 19 },
  readinessLoading: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 12 },
  readinessHistory: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: 12 },
  content: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 28,
    flexGrow: 1,
  },
  pageHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  headingCopy: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 23,
    fontWeight: '700',
    marginBottom: 3,
  },
  dateText: {
    fontSize: 14,
    lineHeight: 20,
  },
  statePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
  },
  statePillText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.45,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  statusHelp: {
    fontSize: 11,
    lineHeight: 16,
  },
  punchPanel: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 15,
    paddingBottom: 16,
  },
  punchPanelTitle: { fontSize: 16, fontWeight: '700', lineHeight: 22 },
  punchPanelHelp: { fontSize: 11, lineHeight: 17, marginTop: 3 },
  remoteAttendanceRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 9,
    marginBottom: 5,
  },
  bottomButtonStage: {
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  punchButton: {
    width: '100%',
    minHeight: 54,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
    shadowOpacity: 0,
    elevation: 0,
    zIndex: 1,
  },
  punchButtonBusy: {
    opacity: 0.82,
  },
  punchButtonText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    marginLeft: 0,
  },
  locationHint: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 6,
  },
  locationHintText: {
    fontSize: 11,
    lineHeight: 16,
  },
  metricsSection: {
    position: 'relative',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 8,
  },
  hoursHaloOuter: { position: 'absolute', width: 210, height: 210, borderRadius: 105, borderWidth: 1, top: -30, alignSelf: 'center' },
  hoursHaloInner: { position: 'absolute', width: 156, height: 156, borderRadius: 78, borderWidth: 1, top: -3, alignSelf: 'center' },
  timeMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    marginTop: 22,
    paddingTop: 13,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  timeMetric: {
    flex: 1,
    minHeight: 55,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 34,
    marginHorizontal: 17,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  statLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.45,
  },
  hoursMetric: {
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
    paddingTop: 7,
  },
  hoursValue: {
    fontSize: 39,
    lineHeight: 49,
    fontWeight: '700',
    letterSpacing: 1.2,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 7,
  },
  hoursSheen: {
    width: 70,
    height: 3,
    borderRadius: 2,
    opacity: 0.68,
  },
  moreTitle: {
    marginTop: 20,
    marginBottom: 9,
    fontSize: 15,
    fontWeight: '700',
  },
  toolList: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    overflow: 'hidden',
  },
  navigationRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  navigationText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
});
