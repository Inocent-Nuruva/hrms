import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
import { FluentButton } from '../components/ui/fluent-button';
import { FluentDateField } from '../components/ui/fluent-date-field';
import { FluentInput } from '../components/ui/fluent-input';
import { showFluentDialog } from '../components/ui/fluent-dialog';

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
function rowsFrom(value: unknown): Row[] {
  const source = Array.isArray(value) ? value : record(value)?.data;
  return Array.isArray(source) ? source.map(record).filter((row): row is Row => Boolean(row)) : [];
}
function dateLabel(value: unknown): string {
  const raw = stringValue(value).slice(0, 10);
  const date = parseISO(raw);
  return raw && !Number.isNaN(date.getTime()) ? format(date, 'd MMM yyyy') : raw || '—';
}

export default function ShiftScreen() {
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const accent = useAppAccent();
  const { isDark } = useThemePreference();
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [filter, setFilter] = useState<string | null>(null);
  const [view, setView] = useState<'schedule' | 'requests'>('schedule');
  const [selectedDate, setSelectedDate] = useState('');
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestType, setRequestType] = useState<'SHIFT_CHANGE' | 'SATURDAY_SWAP'>('SHIFT_CHANGE');
  const [requestDate, setRequestDate] = useState('');
  const [replacementDate, setReplacementDate] = useState('');
  const [shiftId, setShiftId] = useState<number | null>(null);
  const [shiftSearch, setShiftSearch] = useState('');
  const [shiftPickerOpen, setShiftPickerOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const from = format(weekStart, 'yyyy-MM-dd');
  const to = format(addDays(weekStart, 6), 'yyyy-MM-dd');
  const schedule = useQuery({
    queryKey: ['mobileMySchedule', auth.user?.companyId, auth.user?.id, from, to],
    queryFn: async () => api.getMyAttendanceSchedule({ from_date: from, to_date: to }),
    enabled: auth.isAuthenticated,
  });
  const requests = useQuery({
    queryKey: ['mobileMyScheduleRequests', auth.user?.companyId, auth.user?.id],
    queryFn: () => api.listMyScheduleChangeRequests(),
    enabled: auth.isAuthenticated && view === 'requests',
  });
  const shifts = useQuery({
    queryKey: ['mobileRequestableShifts', auth.user?.companyId],
    queryFn: () => api.listRequestableShifts(),
    enabled: auth.isAuthenticated && view === 'requests' && showRequestForm && requestType === 'SHIFT_CHANGE',
  });
  const payload = record(schedule.data);
  const rows = Array.isArray(payload?.days) ? payload.days.map(record).filter((row): row is Row => Boolean(row)) : [];
  const kinds = ['Working', 'Off day', 'Holiday', 'Unassigned'].filter((kind) => rows.some((row) => dayKind(row) === kind));
  const visibleRows = filter ? rows.filter((row) => dayKind(row) === filter) : rows;
  const requestRows = rowsFrom(requests.data);
  const shiftRows = rowsFrom(shifts.data);
  const selectedShift = shiftRows.find((row) => Number(row.id) === shiftId);
  const filteredShifts = shiftRows.filter((row) => stringValue(row.name).toLowerCase().includes(shiftSearch.toLowerCase()));

  const submitRequest = async () => {
    if (!requestDate || !reason.trim() || (requestType === 'SHIFT_CHANGE' ? !shiftId : !replacementDate)) {
      showFluentDialog('Complete the request', 'Choose the date and requested shift or replacement Saturday, then enter a reason.');
      return;
    }
    setSubmitting(true);
    try {
      await api.createMyScheduleChangeRequest({
        request_type: requestType,
        schedule_date: requestDate,
        ...(requestType === 'SHIFT_CHANGE' ? { shift_id: shiftId } : { replacement_date: replacementDate }),
        reason: reason.trim(),
      });
      setShowRequestForm(false);
      setRequestDate('');
      setReplacementDate('');
      setShiftId(null);
      setReason('');
      await queryClient.invalidateQueries({ queryKey: ['mobileMyScheduleRequests'] });
      showFluentDialog('Request submitted', 'Your schedule request has been sent for review.');
    } catch (error) {
      showFluentDialog('Could not submit request', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: background }]}>
      <MobileTopBar auth={auth} title="My shift" showBackButton onBackPress={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={view === 'schedule' ? schedule.isRefetching : requests.isRefetching} onRefresh={() => void (view === 'schedule' ? schedule.refetch() : requests.refetch())} colors={[accent]} />}
      >
        <View accessibilityRole="tablist" style={[styles.tabs, { borderBottomColor: border }]}>
          {([['schedule', 'Schedule'], ['requests', 'Requests']] as const).map(([key, label]) => (
            <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: view === key }} onPress={() => setView(key)} style={[styles.tab, view === key ? { borderBottomColor: accent } : null]}>
              <Text style={[styles.tabText, { color: view === key ? accent : muted }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {view === 'schedule' ? <>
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
        <View style={styles.weekActions}>
          <View style={styles.weekPicker}><FluentDateField label="Jump to date" value={selectedDate} onChange={(value) => { setSelectedDate(value); setFilter(null); setWeekStart(startOfWeek(parseISO(value), { weekStartsOn: 1 })); }} /></View>
          <FluentButton appearance="subtle" onPress={() => { setSelectedDate(''); setFilter(null); setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 })); }}>Current week</FluentButton>
        </View>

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
        </> : <>
          <View style={styles.requestHeading}>
            <View style={styles.headingCopy}>
              <Text style={[styles.sectionTitle, { color: foreground }]}>My schedule requests</Text>
              <Text style={[styles.small, { color: muted }]}>Ask to change a shift or move a Saturday off.</Text>
            </View>
            <FluentButton size="small" onPress={() => setShowRequestForm((current) => !current)}>{showRequestForm ? 'Close' : 'New request'}</FluentButton>
          </View>
          {showRequestForm ? <View style={[styles.requestForm, { backgroundColor: surface, borderColor: border }]}>
            <Text style={[styles.formLabel, { color: foreground }]}>Request type</Text>
            <View style={styles.typeRow}>
              <FluentButton size="small" appearance={requestType === 'SHIFT_CHANGE' ? 'primary' : 'outline'} onPress={() => setRequestType('SHIFT_CHANGE')}>Shift change</FluentButton>
              <FluentButton size="small" appearance={requestType === 'SATURDAY_SWAP' ? 'primary' : 'outline'} onPress={() => setRequestType('SATURDAY_SWAP')}>Move Saturday off</FluentButton>
            </View>
            <FluentDateField label={requestType === 'SHIFT_CHANGE' ? 'Schedule date' : 'Current Saturday off'} value={requestDate} onChange={setRequestDate} />
            {requestType === 'SATURDAY_SWAP' ? <FluentDateField label="Requested Saturday off" value={replacementDate} onChange={setReplacementDate} /> : <>
              <Text style={[styles.formLabel, { color: foreground }]}>Requested shift</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Select requested shift" onPress={() => setShiftPickerOpen((current) => !current)} style={[styles.selector, { backgroundColor: surface, borderColor: border }]}>
                <Text style={{ color: selectedShift ? foreground : muted, flex: 1 }}>{stringValue(selectedShift?.name) || 'Select a shift'}</Text>
                <FluentSystemIcon name="chevron-down" color={muted} size={18} />
              </Pressable>
              {shiftPickerOpen ? <View style={[styles.shiftOptions, { borderColor: border }]}>
                <FluentInput label="Search shifts" value={shiftSearch} onChangeText={setShiftSearch} placeholder="Search shifts" />
                {shifts.isLoading ? <FluentActivityIndicator /> : null}
                {shifts.isError ? <Text style={{ color: muted }}>Could not load available shifts.</Text> : null}
                <ScrollView style={styles.shiftList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {filteredShifts.map((row) => <Pressable key={String(row.id)} accessibilityRole="button" onPress={() => { setShiftId(Number(row.id)); setShiftPickerOpen(false); }} style={[styles.shiftOption, { borderBottomColor: border }]}><Text style={{ color: foreground }}>{stringValue(row.name) || stringValue(row.code)}</Text></Pressable>)}
                  {!shifts.isLoading && !shifts.isError && filteredShifts.length === 0 ? <Text style={{ color: muted }}>No matching shifts.</Text> : null}
                </ScrollView>
              </View> : null}
            </>}
            <FluentInput label="Reason" value={reason} onChangeText={setReason} maxLength={1000} multiline numberOfLines={3} textAlignVertical="top" placeholder="Explain the change" wrapperStyle={styles.reasonField} />
            <View style={styles.formActions}><FluentButton appearance="secondary" onPress={() => setShowRequestForm(false)}>Cancel</FluentButton><FluentButton loading={submitting} disabled={submitting} onPress={() => void submitRequest()}>Submit request</FluentButton></View>
          </View> : null}
          {requests.isLoading ? <View style={styles.center}><FluentActivityIndicator /></View> : null}
          {requests.isError ? <View style={styles.center}><Text style={{ color: foreground }}>Couldn’t load your schedule requests.</Text><FluentButton appearance="subtle" onPress={() => void requests.refetch()}>Try again</FluentButton></View> : null}
          {!requests.isLoading && !requests.isError && requestRows.length === 0 ? <View style={styles.center}><FluentSystemIcon name="shift" color={muted} size={28} /><Text style={{ color: foreground }}>No schedule requests yet</Text></View> : null}
          {requestRows.map((row) => {
            const type = stringValue(row.request_type);
            const status = stringValue(row.status);
            return <View key={String(row.id)} style={[styles.requestRow, { borderBottomColor: border }]}>
              <View style={styles.requestRowTop}><Text style={[styles.requestTitle, { color: foreground }]}>{type === 'SATURDAY_SWAP' ? 'Move a Saturday off' : 'Shift change'}</Text><Text style={[styles.requestStatus, { color: status === 'APPROVED' ? COLORS.success : status === 'REJECTED' ? COLORS.error : accent }]}>{status ? status.toLowerCase() : '—'}</Text></View>
              <Text style={{ color: muted }}>{dateLabel(row.schedule_date)}{row.replacement_date ? ` → ${dateLabel(row.replacement_date)}` : ''}</Text>
              {stringValue(row.reason) ? <Text style={{ color: foreground }}>{stringValue(row.reason)}</Text> : null}
              {stringValue(row.decision_note) ? <Text style={{ color: muted }}>Review note: {stringValue(row.decision_note)}</Text> : null}
            </View>;
          })}
        </>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24, gap: 8 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 10 },
  tab: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabText: { fontSize: 14, fontWeight: '600' },
  weekBar: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8 },
  weekLabel: { flex: 1, alignItems: 'center', gap: 2 },
  small: { fontSize: 11, fontWeight: '600' },
  weekText: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  weekActions: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 },
  weekPicker: { flex: 1, maxWidth: 240 },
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
  requestHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 },
  headingCopy: { flex: 1, gap: 3 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  requestForm: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 14, gap: 12, marginBottom: 10 },
  formLabel: { fontSize: 14 },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  selector: { minHeight: 48, borderWidth: 1, borderRadius: 4, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  shiftOptions: { borderWidth: StyleSheet.hairlineWidth, padding: 8, gap: 6 },
  shiftList: { maxHeight: 180 },
  shiftOption: { minHeight: 42, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8 },
  reasonField: { marginBottom: 0 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  requestRow: { paddingVertical: 12, gap: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  requestRowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  requestTitle: { flex: 1, fontSize: 14, fontWeight: '700' },
  requestStatus: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
});
