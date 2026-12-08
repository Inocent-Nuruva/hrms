import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { addDays, format, isToday, parseISO, startOfWeek } from 'date-fns';
import { useRouter } from 'expo-router';
import { ButtonV1 } from '@fluentui-react-native/button';

import { api } from '../lib/api';
import { COLORS } from '../lib/config';
import { useAuth } from '../hooks/useAuth';
import { useAppAccent } from '../hooks/useAppAccent';
import { useThemePreference } from '../hooks/useThemePreference';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentSystemIcon } from '../components/ui/fluent-system-icon';
import { FluentText as Text } from '../components/ui/fluent-text';
import { FluentActivityIndicator } from '../components/ui/fluent-activity-indicator';

type Row = Record<string, unknown>;

function record(value: unknown): Row | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Row : null;
}
function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
function timeLabel(value: unknown): string {
  const raw = stringValue(value);
  if (!raw) return '—';
  const time = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!time) return raw;
  const hour = Number(time[1]);
  return `${hour % 12 || 12}:${time[2]} ${hour < 12 ? 'AM' : 'PM'}`;
}
function expectedLabel(value: unknown): string {
  const minutes = Number(value);
  if (value == null || !Number.isFinite(minutes) || minutes < 0) return '—';
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}
function dayKind(row: Row): string {
  const holiday = record(row.holiday);
  if (holiday) return 'Holiday';
  if (row.is_off_day === true) return 'Off day';
  if (record(row.shift)) return 'Working';
  return 'Unassigned';
}

export default function ShiftScreen() {
  const auth = useAuth();
  const router = useRouter();
  const accent = useAppAccent();
  const { isDark } = useThemePreference();
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [filter, setFilter] = useState<string | null>(null);
  const from = format(weekStart, 'yyyy-MM-dd');
  const to = format(addDays(weekStart, 6), 'yyyy-MM-dd');
  const schedule = useQuery({
    queryKey: ['mobileMySchedule', auth.user?.companyId, auth.user?.id, from, to],
    queryFn: async () => api.getMyAttendanceSchedule({ from_date: from, to_date: to }),
    enabled: auth.isAuthenticated,
  });
  const payload = record(schedule.data);
  const rows = Array.isArray(payload?.days) ? payload.days.map(record).filter((row): row is Row => Boolean(row)) : [];
  const kinds = ['Working', 'Off day', 'Holiday', 'Unassigned'].filter((kind) => rows.some((row) => dayKind(row) === kind));
  const visibleRows = filter ? rows.filter((row) => dayKind(row) === filter) : rows;

  return (
    <View style={[styles.screen, { backgroundColor: background }]}>
      <MobileTopBar auth={auth} title="My shift" showBackButton onBackPress={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={schedule.isRefetching} onRefresh={() => void schedule.refetch()} colors={[accent]} />}
      >
        <View style={[styles.weekBar, { borderColor: border, backgroundColor: surface }]}>
          <ButtonV1 appearance="subtle" accessibilityLabel="Previous week" onClick={() => { setFilter(null); setWeekStart(addDays(weekStart, -7)); }}>
            <FluentSystemIcon name="chevron-left" color={accent} />
          </ButtonV1>
          <View style={styles.weekLabel}>
            <Text style={[styles.small, { color: muted }]}>WEEK OF</Text>
            <Text style={[styles.weekText, { color: foreground }]}>{format(weekStart, 'd MMM')} – {format(addDays(weekStart, 6), 'd MMM yyyy')}</Text>
          </View>
          <ButtonV1 appearance="subtle" accessibilityLabel="Next week" onClick={() => { setFilter(null); setWeekStart(addDays(weekStart, 7)); }}>
            <FluentSystemIcon name="chevron-right" color={accent} />
          </ButtonV1>
        </View>
        <ButtonV1 appearance="subtle" onClick={() => { setFilter(null); setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 })); }} style={styles.todayButton}>Current week</ButtonV1>

        {rows.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow} contentContainerStyle={styles.filters}>
            {[null, ...kinds].map((kind) => {
              const active = kind === filter;
              const count = kind ? rows.filter((row) => dayKind(row) === kind).length : rows.length;
              return (
                <ButtonV1 key={kind ?? 'all'} appearance={active ? 'primary' : 'outline'} onClick={() => setFilter(kind)}
                  style={active ? { backgroundColor: accent } : undefined}>
                  {kind ?? 'All days'} {count}
                </ButtonV1>
              );
            })}
          </ScrollView>
        ) : null}

        {schedule.isLoading ? <View style={styles.center}><FluentActivityIndicator /></View> : null}
        {schedule.isError ? (
          <View style={styles.center}>
            <Text accessibilityRole="alert" style={{ color: foreground }}>Couldn’t load your schedule.</Text>
            <ButtonV1 appearance="subtle" onClick={() => void schedule.refetch()}>Try again</ButtonV1>
          </View>
        ) : null}
        {!schedule.isLoading && !schedule.isError && rows.length === 0 ? (
          <View style={styles.center}>
            <FluentSystemIcon name="shift" active={false} color={muted} size={28} />
            <Text style={{ color: foreground }}>No scheduled days for this week</Text>
          </View>
        ) : null}

        {visibleRows.map((row, index) => {
          const shift = record(row.shift);
          const timetable = record(row.timetable);
          const holiday = record(row.holiday);
          const kind = dayKind(row);
          const date = stringValue(row.date);
          const parsedDate = parseISO(date);
          const title = kind === 'Working' ? stringValue(shift?.name) || stringValue(shift?.code) || 'Scheduled shift' : kind;
          const start = timeLabel(shift?.start_time ?? shift?.startTime);
          const end = timeLabel(shift?.end_time ?? shift?.endTime);
          const expected = expectedLabel(shift?.expected_work_minutes ?? row.expected_work_minutes);
          return (
            <View key={date || index} style={[styles.dayCard, { backgroundColor: surface, borderColor: border }]}>
              <View style={styles.dayBody}>
                <View style={styles.dayHeader}>
                  <View>
                    <Text style={[styles.dayTitle, { color: foreground }]}>{Number.isNaN(parsedDate.getTime()) ? date : format(parsedDate, 'EEEE, d MMM')}</Text>
                    <Text style={[styles.small, { color: kind === 'Working' ? accent : muted }]}>{kind}</Text>
                  </View>
                  {date && !Number.isNaN(parsedDate.getTime()) && isToday(parsedDate) ? <Text style={[styles.small, { color: accent }]}>TODAY</Text> : null}
                </View>
                <Text style={[styles.shiftName, { color: foreground }]}>{title}</Text>
                {kind === 'Working' ? (
                  <View style={styles.times}>
                    <View style={styles.timeItem}><Text style={[styles.small, { color: muted }]}>START</Text><Text style={[styles.timeValue, { color: foreground }]}>{start}</Text></View>
                    <View style={styles.timeItem}><Text style={[styles.small, { color: muted }]}>END</Text><Text style={[styles.timeValue, { color: foreground }]}>{end}</Text></View>
                    <View style={styles.timeItem}><Text style={[styles.small, { color: muted }]}>EXPECTED</Text><Text style={[styles.timeValue, { color: foreground }]}>{expected}</Text></View>
                  </View>
                ) : null}
                {stringValue(holiday?.name) ? <Text style={{ color: muted }}>{stringValue(holiday?.name)}</Text> : null}
                {stringValue(timetable?.name) ? <Text style={{ color: muted }}>Timetable · {stringValue(timetable?.name)}</Text> : null}
                {stringValue(row.remarks) ? <Text style={{ color: muted }}>{stringValue(row.remarks)}</Text> : null}
              </View>
            </View>
          );
        })}
        {rows.length > 0 && visibleRows.length === 0 ? <Text style={{ color: muted }}>No days match this filter.</Text> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24, gap: 8 },
  weekBar: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8 },
  weekLabel: { flex: 1, alignItems: 'center', gap: 2 },
  small: { fontSize: 11, fontWeight: '600' },
  weekText: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  todayButton: { alignSelf: 'flex-end' },
  filterRow: { marginBottom: 12 },
  filters: { gap: 8, paddingVertical: 4 },
  center: { alignItems: 'center', padding: 24, gap: 8 },
  dayCard: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, overflow: 'hidden' },
  dayBody: { flex: 1, padding: 11, gap: 6 },
  dayHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dayTitle: { fontSize: 13, fontWeight: '700' },
  shiftName: { fontSize: 15, fontWeight: '700' },
  times: { flexDirection: 'row', gap: 8 },
  timeItem: { flex: 1, gap: 2 },
  timeValue: { fontSize: 13, fontWeight: '600' },
});
