import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentButton } from '../components/ui/fluent-button';
import { FluentInput } from '../components/ui/fluent-input';
import { FluentSwitch } from '../components/ui/fluent-switch';
import { FluentText as Text } from '../components/ui/fluent-text';
import { useAuth } from '../hooks/useAuth';
import { useAppAccent } from '../hooks/useAppAccent';
import { useThemePreference } from '../hooks/useThemePreference';
import { useToast } from '../hooks/useToast';
import { api } from '../lib/api';
import { COLORS } from '../lib/config';
import { HOLIDAY_COUNTRIES, type CatalogHoliday, type HolidayCountry } from '../lib/holiday-admin';

const holidayKey = (holiday: CatalogHoliday) => `${holiday.holiday_date}:${holiday.name.toLowerCase()}`;
const dateLabel = (value: string | null) => value ? new Date(value).toLocaleString() : 'Never';

export default function HolidayAdminScreen() {
  const router = useRouter();
  const auth = useAuth();
  const accent = useAppAccent();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { isDark } = useThemePreference();
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const canManage = ['holidays:create', 'attendance_holidays:create'].some((key) => auth.user?.permissions?.includes(key));

  const [country, setCountry] = React.useState<HolidayCountry>('TZ');
  const [year, setYear] = React.useState(String(new Date().getFullYear()));
  const [loaded, setLoaded] = React.useState<{ country: HolidayCountry; year: number } | null>(null);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [approvalReference, setApprovalReference] = React.useState('');
  const [autoEnabled, setAutoEnabled] = React.useState(false);
  const [autoCountry, setAutoCountry] = React.useState<HolidayCountry>('TZ');
  const [busy, setBusy] = React.useState(false);

  const autoQuery = useQuery({ queryKey: ['mobileHolidayAutoLoad'], queryFn: api.getHolidayAutoLoad, enabled: canManage });
  const catalogQuery = useQuery({ queryKey: ['mobileHolidayCatalog', loaded?.country, loaded?.year], queryFn: () => api.getHolidayCatalog(loaded!.country, loaded!.year), enabled: canManage && loaded !== null });
  const catalog = catalogQuery.data;
  const newHolidays = catalog?.holidays.filter((holiday) => holiday.status === 'new') ?? [];
  const approved = newHolidays.filter((holiday) => selected.includes(holidayKey(holiday)));
  const autoDirty = autoQuery.data && (autoEnabled !== autoQuery.data.enabled || autoCountry !== (autoQuery.data.country ?? 'TZ'));

  React.useEffect(() => {
    if (autoQuery.data) {
      setAutoEnabled(autoQuery.data.enabled);
      setAutoCountry(autoQuery.data.country ?? 'TZ');
      setCountry((current) => loaded ? current : autoQuery.data!.country ?? current);
    }
  }, [autoQuery.data]);
  React.useEffect(() => { setSelected([]); setApprovalReference(''); }, [catalog]);

  const showCountryChoices = (chosen: HolidayCountry, choose: (value: HolidayCountry) => void) => <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.countryChoices}>
    {HOLIDAY_COUNTRIES.map((item) => <Pressable key={item.code} accessibilityRole="radio" accessibilityState={{ checked: chosen === item.code }} onPress={() => choose(item.code)} style={[styles.countryChip, { borderColor: chosen === item.code ? accent : border, backgroundColor: chosen === item.code ? `${accent}22` : surface }]}>
      <Text style={[styles.chipText, { color: foreground }]}>{item.name}</Text>
    </Pressable>)}
  </ScrollView>;
  const body = (text: string) => <Text style={[styles.body, { color: foreground }]}>{text}</Text>;
  const hint = (text: string) => <Text style={[styles.hint, { color: muted }]}>{text}</Text>;
  const title = (text: string) => <Text style={[styles.title, { color: foreground }]}>{text}</Text>;
  const card = [styles.card, { backgroundColor: surface, borderColor: border }];
  const error = (message: string) => <Text accessibilityRole="alert" style={[styles.hint, { color: COLORS.error }]}>{message}</Text>;

  const loadCatalog = () => {
    const yearNumber = Number(year);
    if (!/^\d{4}$/.test(year) || !Number.isInteger(yearNumber) || yearNumber < 1970 || yearNumber > 2100) {
      toast.error('Enter a year from 1970 to 2100.');
      return;
    }
    setSelected([]);
    setApprovalReference('');
    setLoaded({ country, year: yearNumber });
    if (loaded?.country === country && loaded.year === yearNumber) void catalogQuery.refetch();
  };

  const publish = async () => {
    if (!loaded || busy || !approved.length) return;
    if (approved.length > 100) return toast.error('Import up to 100 holidays at a time.');
    if (!approvalReference.trim()) return toast.error('Enter the approved source or sign-off reference.');
    if (approvalReference.length > 500) return toast.error('Keep the reference within 500 characters.');
    setBusy(true);
    try {
      const result = await api.importReviewedHolidays(loaded.country, loaded.year, approvalReference.trim(), approved);
      setSelected([]);
      setApprovalReference('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['mobileHolidayCatalog', loaded.country, loaded.year] }),
        queryClient.invalidateQueries({ queryKey: ['mobileLeaveHolidays'] }),
        queryClient.invalidateQueries({ queryKey: ['mobileHomeHolidays'] }),
      ]);
      toast.success(`${result.added} holidays added. ${result.skipped} already recorded.`);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Could not publish holidays.');
    } finally { setBusy(false); }
  };

  const saveAutoLoad = async () => {
    if (!autoDirty || busy) return;
    setBusy(true);
    try {
      await api.updateHolidayAutoLoad(autoEnabled, autoCountry);
      await queryClient.invalidateQueries({ queryKey: ['mobileHolidayAutoLoad'] });
      toast.success('Automatic holiday load setting saved.');
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Could not save the automatic load setting.');
    } finally { setBusy(false); }
  };

  return <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: background }}>
    <MobileTopBar auth={auth} title="Holiday administration" showBackButton onBackPress={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={autoQuery.isRefetching || catalogQuery.isRefetching} onRefresh={() => void Promise.all([autoQuery.refetch(), ...(loaded ? [catalogQuery.refetch()] : [])])} tintColor={accent} />} keyboardShouldPersistTaps="handled">
      {!canManage ? <View style={card}>{body('You do not have permission to manage holidays.')}</View> : <>
        <View style={card}>
          {title('Load public holidays')}
          {hint('Review country dates before adding them to the company calendar. Movable and religious dates should be checked against an approved source.')}
          {hint('Country')}
          {showCountryChoices(country, (next) => { setCountry(next); setLoaded(null); setSelected([]); })}
          <FluentInput label="Year" value={year} onChangeText={(next) => { setYear(next); setLoaded(null); setSelected([]); }} keyboardType="number-pad" />
          <FluentButton onPress={loadCatalog} disabled={busy}>Load suggestions</FluentButton>
        </View>

        {catalogQuery.isLoading ? <View style={card}>{hint('Loading suggested dates…')}</View> : null}
        {catalogQuery.error ? <View style={card}>{error(catalogQuery.error.message)}<FluentButton appearance="secondary" onPress={() => void catalogQuery.refetch()}>Retry</FluentButton></View> : null}
        {catalog ? <View style={card}>
          {title(`${catalog.country_name} ${catalog.year}`)}
          {hint(`${catalog.holidays.length} suggestions · ${newHolidays.length} new · Source: ${catalog.source === 'google' ? 'Google calendar' : 'Offline calendar'}`)}
          {catalog.warning ? <Text style={[styles.hint, { color: COLORS.warning }]}>{catalog.warning}</Text> : null}
          {newHolidays.length ? <View style={styles.actions}>
            <FluentButton size="small" appearance="secondary" onPress={() => setSelected(newHolidays.map(holidayKey))}>Select all new</FluentButton>
            <FluentButton size="small" appearance="subtle" onPress={() => setSelected([])}>Clear selection</FluentButton>
          </View> : hint('All suggested dates are already recorded or match a moved holiday.')}
          {catalog.holidays.map((holiday) => {
            const selectable = holiday.status === 'new';
            const checked = selected.includes(holidayKey(holiday));
            return <Pressable key={holidayKey(holiday)} accessibilityRole={selectable ? 'checkbox' : 'text'} accessibilityState={selectable ? { checked } : undefined} disabled={!selectable || busy} onPress={() => setSelected((current) => checked ? current.filter((key) => key !== holidayKey(holiday)) : [...current, holidayKey(holiday)])} style={[styles.holidayRow, { borderBottomColor: border }]}>
              <View style={[styles.check, { borderColor: selectable && checked ? accent : border, backgroundColor: selectable && checked ? accent : surface }]}>{selectable && checked ? <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>✓</Text> : null}</View>
              <View style={styles.holidayCopy}>{body(`${holiday.holiday_date} · ${holiday.name}`)}{hint(`${holiday.type === 'RELIGIOUS' ? 'Religious' : 'Public'}${holiday.is_provisional ? ' · Estimated date' : ''} · ${holiday.status === 'new' ? 'New' : holiday.status === 'moved' ? 'Matches a holiday on another date' : 'Already recorded'}`)}{holiday.existing && holiday.status === 'moved' ? hint(`Recorded: ${holiday.existing.holiday_date} · ${holiday.existing.name}`) : null}</View>
            </Pressable>;
          })}
          {catalog.not_in_source.length ? <View style={styles.note}>{body('Previously imported dates missing from this source')}{catalog.not_in_source.map((row) => hint(`${row.holiday_date} · ${row.name}`))}</View> : null}
          {newHolidays.length ? <>
            <FluentInput label="Approved source or sign-off reference" value={approvalReference} onChangeText={setApprovalReference} multiline />
            {hint(`${approved.length} selected. Only selected new dates will be published.`)}
            <FluentButton loading={busy} disabled={busy || !approved.length || !approvalReference.trim()} onPress={() => void publish()}>Publish selected holidays</FluentButton>
          </> : null}
        </View> : null}

        <View style={card}>
          {title('Automatic holiday load')}
          {hint('When enabled, the next year is loaded on 1 January. The backend checks estimated dates weekly. Load the current year above if needed.')}
          {autoQuery.isLoading ? hint('Loading settings…') : null}
          {autoQuery.error ? error(autoQuery.error.message) : null}
          {autoQuery.data ? <>
            <View style={styles.switchRow}><View style={styles.switchCopy}>{body('Enable automatic loading')}{hint(autoEnabled ? 'On' : 'Off')}</View><FluentSwitch checked={autoEnabled} label="Enable automatic holiday loading" onChange={setAutoEnabled} disabled={busy} /></View>
            {hint('Country for automatic loading')}
            {showCountryChoices(autoCountry, setAutoCountry)}
            {hint(`Next load: ${autoQuery.data.next_load_on ?? 'Not scheduled'}`)}
            {hint(`Last loaded: ${dateLabel(autoQuery.data.last_loaded_at)} · Last estimated-date check: ${dateLabel(autoQuery.data.last_checked_at)}`)}
            <FluentButton loading={busy} disabled={busy || !autoDirty} onPress={() => void saveAutoLoad()}>Save automatic load setting</FluentButton>
          </> : null}
        </View>
      </>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 36, gap: 12 },
  card: { borderWidth: 1, borderRadius: 10, padding: 14, gap: 12 },
  title: { fontSize: 19, fontWeight: '700', lineHeight: 26 },
  body: { fontSize: 14, fontWeight: '600', lineHeight: 20 },
  hint: { fontSize: 12, lineHeight: 18 },
  countryChoices: { flexDirection: 'row', gap: 7, paddingVertical: 2 },
  countryChip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  chipText: { fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  holidayRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  holidayCopy: { flex: 1, gap: 3 },
  check: { width: 22, height: 22, borderWidth: 1, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  note: { padding: 10, gap: 5 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchCopy: { flex: 1, gap: 3 },
});
