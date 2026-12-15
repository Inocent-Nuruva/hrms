import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { format, isValid, parseISO } from 'date-fns';

import { api, normalizeList } from '../lib/api';
import { COLORS } from '../lib/config';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentSystemIcon } from '../components/ui/fluent-system-icon';
import { AttendanceDatePicker } from '../components/attendance/AttendanceDatePicker';
import { FluentDateTrigger } from '../components/ui/fluent-date-field';
import { FluentActivityIndicator } from '../components/ui/fluent-activity-indicator';
import { FluentButton } from '../components/ui/fluent-button';
import { FluentText as Text } from '../components/ui/fluent-text';
import type { UseAuthReturn } from '../hooks/useAuth';
import { useThemePreference } from '../hooks/useThemePreference';
import { useAppAccent } from '../hooks/useAppAccent';

type MobileRecord = Record<string, unknown>;

export function MyAttendanceScreen({ auth }: { auth: UseAuthReturn }) {
  const router = useRouter();
  const { date } = useLocalSearchParams<{ date?: string }>();
  // Remount the date browser when a notification opens a different date.
  return (
    <AttendanceHistory
      key={date ?? 'today'}
      auth={auth}
      initialDate={date}
      onBack={() => router.dismissTo('/(tabs)/attendance')}
    />
  );
}

function AttendanceHistory({ auth, initialDate, onBack }: {
  auth: UseAuthReturn;
  initialDate?: string;
  onBack: () => void;
}) {
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const today = format(new Date(), 'yyyy-MM-dd');
  const [selected, setSelected] = useState(() => (
    initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) && isValid(parseISO(initialDate)) ? initialDate : today
  ));
  const [pickerOpen, setPickerOpen] = useState(false);
  const isToday = selected === today;

  const history = useQuery({
    queryKey: ['mobileMyAttendanceHistory', auth.user?.companyId, auth.user?.id, selected],
    queryFn: async () => {
      const response = await api.listMyAttendanceHistory({
        from_date: selected,
        to_date: selected,
        limit: 20,
        sortBy: 'attendanceDate',
        sortOrder: 'DESC',
      });
      return (await normalizeList(response)).map(asRecord).filter((record): record is MobileRecord => record !== null);
    },
    enabled: auth.isAuthenticated,
  });
  const todayQuery = useQuery({
    queryKey: ['mobileAttendanceToday'],
    queryFn: async () => asRecord(await api.getMyAttendanceToday()),
    enabled: auth.isAuthenticated && isToday,
  });

  const live = isToday && todayQuery.data?.date === selected ? todayQuery.data : null;
  const records = (history.data ?? []).filter((record) =>
    readString(record, 'attendanceDate', 'attendance_date').slice(0, 10) === selected
  );
  const record = records[0] ?? asRecord(live?.summary);
  const checkIn = readString(record, 'checkInAt', 'check_in_at') || punchTime(live?.first_punch, 'in');
  const checkOut = readString(record, 'checkOutAt', 'check_out_at') || punchTime(live?.last_punch, 'out');
  const work = durationLabel(record?.workMinutes ?? record?.work_minutes);
  const primaryStatus = readString(record, 'primaryStatus', 'primary_status');
  const arrivalStatus = readString(record, 'arrivalStatus', 'arrival_status');
  const status = primaryStatus === 'PENDING' && arrivalStatus === 'OVERDUE_CHECK_IN'
    ? arrivalStatus
    : primaryStatus || readString(record, 'attendanceStatus', 'attendance_status');
  const loading = history.isLoading || (isToday && !record && todayQuery.isLoading);
  const error = history.isError || (isToday && !record && todayQuery.isError);
  const hasData = Boolean(record || checkIn || checkOut);

  const refresh = () => {
    void history.refetch();
    if (isToday) void todayQuery.refetch();
  };

  return (
    <View style={[styles.screen, { backgroundColor: background }]}>
      <MobileTopBar auth={auth} title="My attendance" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={history.isRefetching || (isToday && todayQuery.isRefetching)} onRefresh={refresh} colors={[accent]} />}
      >
        <View style={styles.sectionHeading}>
          <Text accessibilityRole="header" style={[styles.heading, { color: foreground }]}>Daily record</Text>
        </View>
        <FluentDateTrigger label="Attendance date" value={selected} active={pickerOpen} onPress={() => setPickerOpen(true)} />

        {loading && !hasData ? (
          <View style={styles.message}><FluentActivityIndicator /></View>
        ) : null}

        {hasData ? (
          <View style={[styles.recordSurface, { backgroundColor: surface, borderColor: border }]}>
            <View style={styles.workPanel}>
              <View style={styles.sectionHeading}>
                <Text style={[styles.eyebrow, { color: muted }]}>Hours worked</Text>
                <FluentSystemIcon name="attendance" active={false} size={20} color={accent} />
              </View>
              <Text style={[styles.workValue, { color: foreground }]}>{work}</Text>
              {status ? <Text style={[styles.status, { color: muted }]}>{status.replace(/[_-]+/g, ' ').toLowerCase()}</Text> : null}
            </View>
            <View style={[styles.metrics, { borderColor: border }]}>
              <PunchMetric label="Check in" icon="check-in" value={timeLabel(checkIn)} accent={accent} muted={muted} foreground={foreground} />
              <View style={[styles.metricDivider, { backgroundColor: border }]} />
              <PunchMetric label="Check out" icon="check-out" value={timeLabel(checkOut)} accent={accent} muted={muted} foreground={foreground} />
            </View>
          </View>
        ) : null}

        {error ? (
          <View style={styles.message}>
            <Text accessibilityRole="alert" style={{ color: foreground }}>Couldn’t load all attendance details.</Text>
            <FluentButton appearance="subtle" onPress={refresh}>Try again</FluentButton>
          </View>
        ) : !loading && !hasData ? (
          <View style={styles.message}>
            <FluentSystemIcon name="attendance" active={false} size={26} color={muted} />
            <Text style={[styles.date, { color: foreground }]}>No attendance record</Text>
            <Text style={{ color: muted }}>There are no records for this date.</Text>
          </View>
        ) : null}
      </ScrollView>
      {pickerOpen ? (
        <AttendanceDatePicker
          value={selected}
          today={today}
          onClose={() => setPickerOpen(false)}
          onSelect={(value) => {
            setSelected(value);
            setPickerOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}

function PunchMetric({ label, icon, value, accent, muted, foreground }: {
  label: string;
  icon: 'check-in' | 'check-out';
  value: string;
  accent: string;
  muted: string;
  foreground: string;
}) {
  return (
    <View style={styles.metric}>
      <View style={styles.metricLabel}>
        <FluentSystemIcon name={icon} size={16} color={accent} />
        <Text style={[styles.eyebrow, { color: muted }]}>{label}</Text>
      </View>
      <Text style={[styles.metricValue, { color: foreground }]}>{value}</Text>
    </View>
  );
}

function asRecord(value: unknown): MobileRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as MobileRecord : null;
}

function readString(record: MobileRecord | null, ...keys: string[]) {
  for (const key of keys) {
    const value = record?.[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function punchTime(value: unknown, kind: 'in' | 'out') {
  const punch = asRecord(value);
  const type = readString(punch, 'punch_type', 'punchType', 'type').toLowerCase();
  return type.includes(kind) ? readString(punch, 'punched_at', 'punchedAt', 'timestamp') : '';
}

function timeLabel(value: string) {
  const date = new Date(value);
  return isValid(date) ? date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '—';
}

function durationLabel(value: unknown) {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return '—';
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 0) return '—';
  const wholeMinutes = Math.floor(minutes);
  return `${Math.floor(wholeMinutes / 60)}h ${String(wholeMinutes % 60).padStart(2, '0')}m`;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', gap: 12, padding: 16 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { fontSize: 21, fontWeight: '700' },
  dateBar: { flexDirection: 'row', alignItems: 'center', padding: 10, minHeight: 56, gap: 10, borderWidth: 1, borderRadius: 8 },
  dateLabel: { flex: 1, alignItems: 'flex-start', gap: 3 },
  date: { fontSize: 16, fontWeight: '700' },
  eyebrow: { fontSize: 13, fontWeight: '600' },
  recordSurface: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8 },
  workPanel: { padding: 14, gap: 5 },
  workValue: { fontSize: 32, fontWeight: '700', fontVariant: ['tabular-nums'] },
  status: { fontSize: 13, textTransform: 'capitalize' },
  metrics: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  metricDivider: { width: StyleSheet.hairlineWidth },
  metric: { flex: 1, minWidth: 0, padding: 12, gap: 6 },
  metricLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metricValue: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  message: { alignItems: 'center', paddingVertical: 22, gap: 8 },
});
