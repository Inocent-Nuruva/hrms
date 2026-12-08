import React from 'react';
import { FluentInput } from '../components/ui/fluent-input';
import { Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Target } from 'lucide-react-native';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentText as Text } from '../components/ui/fluent-text';
import { FluentButton } from '../components/ui/fluent-button';
import { LoadingIndicator } from '../components/ui/loading-indicator';
import { useAuth } from '../hooks/useAuth';
import { useThemePreference } from '../hooks/useThemePreference';
import { useAppAccent } from '../hooks/useAppAccent';
import { api } from '../lib/api';
import { COLORS } from '../lib/config';
import { formatKpiDate, kpiValue, label, niceStatus, numericCodeFromName, row, targetFor, valueOf, type KpiRow } from '../lib/kpi-mobile';

const measurementOptions = ['numeric', 'percentage', 'currency', 'duration', 'binary', 'milestone', 'qualitative'];
const frequencyOptions = ['monthly', 'quarterly', 'semiannual', 'annual'];
const directionOptions = ['higher', 'lower', 'exact', 'range'];
const proposalStatuses = ['pending_approval', 'rejected', 'withdrawn'];

type ProposalForm = {
  name: string; code: string; category: string; description: string; measurementType: string;
  measurementUnit: string; direction: string; frequency: string; periodId: string; target: string;
};
const blankForm = (): ProposalForm => ({ name: '', code: '', category: '', description: '', measurementType: 'numeric', measurementUnit: '', direction: 'higher', frequency: 'monthly', periodId: '', target: '' });

export default function MyKpisScreen() {
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const assignmentsQuery = useQuery({ queryKey: ['myKpiAssignments'], queryFn: api.listMyKpiAssignments, enabled: auth.isAuthenticated });
  const achievementsQuery = useQuery({ queryKey: ['myKpiAchievements'], queryFn: api.listMyKpiAchievements, enabled: auth.isAuthenticated });
  const periodsQuery = useQuery({ queryKey: ['myKpiPeriods'], queryFn: api.listMyKpiPeriods, enabled: auth.isAuthenticated });
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [periodFilter, setPeriodFilter] = React.useState('all');
  const [periodPickerOpen, setPeriodPickerOpen] = React.useState(false);
  const [filterPeriodSearch, setFilterPeriodSearch] = React.useState('');
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<KpiRow | null>(null);
  const [form, setForm] = React.useState<ProposalForm>(blankForm);
  const [periodSearch, setPeriodSearch] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const assignments = (assignmentsQuery.data ?? []).map(row);
  const achievements = new Map((achievementsQuery.data ?? []).map((item) => {
    const record = row(item);
    return [String(valueOf(record, 'assignmentId', 'assignment_id')), record] as const;
  }));
  const periods = (periodsQuery.data ?? []).map(row);
  const now = new Date();
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const filtered = assignments.filter((assignment) => {
    const period = row(assignment.period);
    const version = row(assignment.definitionVersion);
    const achievement = row(achievements.get(String(assignment.id)));
    const status = label(row(achievement.current), ['status'], 'not_submitted');
    return (periodFilter === 'all' || String(assignment.periodId) === periodFilter)
      && (statusFilter === 'all' || status === statusFilter)
      && (!search.trim() || (label(version, ['name'], '') + ' ' + label(period, ['label'], '')).toLowerCase().includes(search.trim().toLowerCase()));
  });
  const current = filtered.filter((item) => item.status === 'active' && (!row(item.period).startDate || String(row(item.period).startDate).slice(0, 10) <= today) && (!row(item.period).endDate || String(row(item.period).endDate).slice(0, 10) >= today));
  const upcoming = filtered.filter((item) => item.status === 'active' && String(row(item.period).startDate ?? '') > today);
  const previous = filtered.filter((item) => !proposalStatuses.includes(String(item.status)) && !current.includes(item) && !upcoming.includes(item));
  const proposals = assignments.filter((item) => proposalStatuses.includes(String(item.status)) && Number(item.proposalRevision) > 0);
  const refreshing = assignmentsQuery.isRefetching || achievementsQuery.isRefetching || periodsQuery.isRefetching;

  const refresh = async () => {
    await Promise.all([assignmentsQuery.refetch(), achievementsQuery.refetch(), periodsQuery.refetch()]);
  };
  const openProposal = (proposal?: KpiRow) => {
    const version = row(proposal?.definitionVersion);
    const target = row(row(proposal?.currentTarget).target);
    setEditing(proposal ?? null);
    setForm(proposal ? {
      name: label(version, ['name'], ''), code: label(proposal, ['definitionCode'], ''),
      category: label(version, ['category'], ''), description: label(version, ['description'], ''),
      measurementType: label(version, ['measurementType'], 'numeric'),
      measurementUnit: label(version, ['measurementUnit'], ''),
      direction: label(version, ['direction'], 'higher'),
      frequency: label(version, ['frequency'], 'monthly'),
      periodId: String(proposal.periodId ?? ''),
      target: target.min !== undefined ? String(target.min) + ',' + String(target.max) : String(target.value ?? target.description ?? ''),
    } : blankForm());
    setPeriodSearch('');
    setFormOpen(true);
  };
  const saveProposal = async () => {
    if (!form.name.trim() || form.name.length > 160 || !/^\d{5}$/.test(form.code) || !form.category.trim()) {
      Alert.alert('Check the proposal', 'Enter a name, a five-digit code, and a category.');
      return;
    }
    if (!form.periodId) { Alert.alert('Reporting period required', 'Choose a reporting period.'); return; }
    if (form.measurementType === 'currency' && !/^[A-Z]{3}$/.test(form.measurementUnit.trim())) {
      Alert.alert('Currency required', 'Enter a three-letter currency code, such as TZS.'); return;
    }
    if (form.measurementType === 'percentage' && form.measurementUnit !== '%') {
      Alert.alert('Percentage unit', 'Percentage KPIs use % as their unit.'); return;
    }
    if (form.measurementType === 'duration' && !['seconds', 'minutes', 'hours', 'days'].includes(form.measurementUnit)) {
      Alert.alert('Duration unit required', 'Choose seconds, minutes, hours, or days.'); return;
    }
    let target: KpiRow;
    try { target = targetFor(form.measurementType, form.direction, form.target); }
    catch (error) { Alert.alert('Check the target', error instanceof Error ? error.message : 'Enter a target.'); return; }
    const body = {
      code: form.code, name: form.name.trim(), category: form.category.trim(), description: form.description.trim(),
      measurementType: form.measurementType, measurementUnit: form.measurementUnit.trim(),
      direction: form.direction, frequency: form.frequency, periodId: Number(form.periodId),
      preferredPeriodId: Number(form.periodId), target,
    };
    setBusy(true);
    try {
      if (editing) await api.reviseMyKpiProposal(Number(editing.id), { ...body, expectedRevision: Number(editing.proposalRevision) }, editing.status === 'rejected');
      else await api.createMyKpiProposal(body);
      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['myKpiAssignments'] });
      Alert.alert('Proposal sent', editing?.status === 'pending_approval' ? 'Your updated proposal was saved.' : 'Your manager will review this KPI before it becomes active.');
    } catch (error) { Alert.alert('Could not save KPI proposal', error instanceof Error ? error.message : 'Try again.'); }
    finally { setBusy(false); }
  };
  const withdraw = (proposal: KpiRow) => Alert.alert('Withdraw proposal?', 'Your manager will no longer review this proposal.', [
    { text: 'Keep proposal', style: 'cancel' },
    { text: 'Withdraw', style: 'destructive', onPress: async () => {
      try { await api.withdrawMyKpiProposal(Number(proposal.id), Number(proposal.proposalRevision)); await refresh(); }
      catch (error) { Alert.alert('Could not withdraw', error instanceof Error ? error.message : 'Try again.'); }
    } },
  ]);
  const renderAssignment = (assignment: KpiRow) => {
    const version = row(assignment.definitionVersion);
    const period = row(assignment.period);
    const achievement = row(achievements.get(String(assignment.id)));
    const unit = label(version, ['measurementUnit'], '');
    const status = label(row(achievement.current), ['status'], assignment.status === 'active' ? 'not_submitted' : String(assignment.status));
    return <Pressable key={String(assignment.id)} accessibilityRole="button" accessibilityLabel={'Open ' + label(version, ['name'], 'assigned KPI')} onPress={() => router.push({ pathname: '/kpi/[id]', params: { id: String(assignment.id) } })} style={[styles.card, { backgroundColor: surface, borderColor: border }]}>
      <View style={styles.cardTop}><Target size={20} color={accent} /><Text style={[styles.cardTitle, { color: foreground }]}>{label(version, ['name'], 'Assigned KPI')}</Text><ChevronRight size={18} color={muted} /></View>
      <Text style={[styles.small, { color: muted }]}>{label(period, ['label'], 'Reporting period')} · {formatKpiDate(period.startDate)} – {formatKpiDate(period.endDate)}</Text>
      <View style={styles.metrics}><View><Text style={[styles.small, { color: muted }]}>Target</Text><Text style={[styles.metric, { color: foreground }]}>{kpiValue(row(assignment.currentTarget).target, unit)}</Text></View><View><Text style={[styles.small, { color: muted }]}>Actual</Text><Text style={[styles.metric, { color: foreground }]}>{kpiValue(row(achievement.current).actual, unit)}</Text></View></View>
      <Text style={[styles.small, { color: accent }]}>{niceStatus(status)}</Text>
    </Pressable>;
  };
  const section = (title: string, items: KpiRow[], empty?: string) => <View style={styles.section}><Text style={[styles.sectionTitle, { color: foreground }]}>{title} · {items.length}</Text>{items.length ? items.map(renderAssignment) : empty ? <Text style={[styles.small, { color: muted }]}>{empty}</Text> : null}</View>;
  const formField = (key: keyof ProposalForm, title: string, multiline = false) => <View style={styles.field} key={key}><Text style={[styles.small, { color: foreground }]}>{title}</Text><FluentInput accessibilityLabel={title} value={form[key]} onChangeText={(value) => setForm((current) => key === 'name' ? { ...current, name: value, code: !editing && (!current.code || current.code === numericCodeFromName(current.name)) ? numericCodeFromName(value) : current.code } : { ...current, [key]: value })} multiline={multiline} keyboardType={key === 'code' ? 'number-pad' : 'default'} maxLength={key === 'code' ? 5 : undefined} style={[styles.input, multiline ? styles.multiline : null, { borderColor: border, color: foreground, backgroundColor: background }]} /></View>;
  const choice = (title: string, options: string[], selected: string, onSelect: (value: string) => void) => <View style={styles.field}><Text style={[styles.small, { color: foreground }]}>{title}</Text><View style={styles.choices}>{options.map((option) => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: selected === option }} onPress={() => onSelect(option)} style={[styles.choice, { borderColor: selected === option ? accent : border, backgroundColor: selected === option ? accent + '16' : surface }]}><Text style={[styles.small, { color: selected === option ? accent : foreground }]}>{niceStatus(option)}</Text></Pressable>)}</View></View>;

  return <SafeAreaView style={{ flex: 1, backgroundColor: background }}>
    <MobileTopBar auth={auth} title="My KPIs" showBackButton />
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={accent} />}>
      <View style={styles.heading}><View style={{ flex: 1 }}><Text style={[styles.title, { color: foreground }]}>My KPIs</Text><Text style={[styles.small, { color: muted }]}>Your assigned KPIs, results, and proposals for each reporting period.</Text></View><FluentButton size="small" onPress={() => openProposal()}>Propose KPI</FluentButton></View>
      {assignmentsQuery.isLoading || achievementsQuery.isLoading ? <LoadingIndicator /> : null}
      {assignmentsQuery.isError || achievementsQuery.isError ? <View style={[styles.card, { borderColor: border }]}><Text style={{ color: foreground }}>Could not load your KPIs.</Text><FluentButton appearance="subtle" onPress={() => void refresh()}>Retry</FluentButton></View> : null}
      {!assignmentsQuery.isLoading && !assignmentsQuery.isError ? <>
        <FluentInput accessibilityLabel="Search KPI or reporting period" placeholder="Search KPI or reporting period" placeholderTextColor={muted} value={search} onChangeText={setSearch} style={[styles.input, { borderColor: border, color: foreground, backgroundColor: surface }]} />
        {choice('Result status', ['all', 'not_submitted', 'draft', 'submitted', 'under_review', 'returned', 'approved', 'rejected'], statusFilter, setStatusFilter)}
        <View style={styles.field}><Text style={[styles.small, { color: foreground }]}>Reporting period</Text><Pressable accessibilityRole="button" onPress={() => setPeriodPickerOpen(true)} style={[styles.input, { borderColor: border, backgroundColor: surface, justifyContent: 'center' }]}><Text style={{ color: foreground }}>{periodFilter === 'all' ? 'All periods' : label(periods.find((period) => String(period.id) === periodFilter) ?? {}, ['label'])}</Text></Pressable></View>
        <Text style={[styles.small, { color: muted }]}>Showing {filtered.length} of {assignments.length} assignments</Text>
        {!achievementsQuery.isError ? section('Current KPIs', current, assignments.length ? 'No KPIs are due in the current reporting period.' : 'Your manager has not assigned a KPI yet.') : null}
        {proposals.length ? <View style={styles.section}><Text style={[styles.sectionTitle, { color: foreground }]}>Your KPI proposals · {proposals.length}</Text>{proposals.map((proposal) => <View key={String(proposal.id)} style={[styles.card, { backgroundColor: surface, borderColor: border }]}><Text style={[styles.cardTitle, { color: foreground }]}>{label(row(proposal.definitionVersion), ['name'], 'KPI proposal')}</Text><Text style={[styles.small, { color: muted }]}>{label(row(proposal.period), ['label'])} · {niceStatus(proposal.status)}</Text>{proposal.rejectionReason ? <Text style={[styles.small, { color: COLORS.error }]}>{String(proposal.rejectionReason)}</Text> : null}<View style={styles.actions}>{proposal.status !== 'withdrawn' ? <FluentButton size="small" appearance="secondary" onPress={() => openProposal(proposal)}>{proposal.status === 'rejected' ? 'Revise and resubmit' : 'Edit'}</FluentButton> : null}{proposal.status === 'pending_approval' ? <FluentButton size="small" appearance="subtle" onPress={() => withdraw(proposal)}>Withdraw</FluentButton> : null}</View></View>)}</View> : null}
        {!achievementsQuery.isError && upcoming.length ? section('Upcoming KPIs', upcoming) : null}
        {!achievementsQuery.isError && previous.length ? section('Previous KPIs', previous) : null}
      </> : null}
    </ScrollView>
    <Modal visible={formOpen} animationType="slide" onRequestClose={() => setFormOpen(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: background }}><View style={[styles.modalHeader, { borderBottomColor: border }]}><Text style={[styles.sectionTitle, { color: foreground }]}>{editing?.status === 'rejected' ? 'Revise and resubmit KPI' : editing ? 'Edit KPI proposal' : 'Propose a KPI'}</Text><FluentButton appearance="subtle" onPress={() => setFormOpen(false)}>Close</FluentButton></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}><Text style={[styles.small, { color: muted }]}>Set your target. Your manager reviews it before the KPI becomes active.</Text>
          {formField('name', 'KPI name *')}{formField('code', 'Five-digit KPI code *')}{formField('category', 'Category *')}{formField('description', 'Description', true)}
          {choice('Measurement *', measurementOptions, form.measurementType, (value) => setForm((current) => ({ ...current, measurementType: value, measurementUnit: value === 'percentage' ? '%' : '', direction: ['binary', 'milestone', 'qualitative'].includes(value) ? 'not_applicable' : 'higher' })))}
          {form.measurementType !== 'binary' && form.measurementType !== 'percentage' ? formField('measurementUnit', 'Unit') : form.measurementType === 'percentage' ? <Text style={[styles.small, { color: muted }]}>Unit: %</Text> : null}
          {!['binary', 'milestone', 'qualitative'].includes(form.measurementType) ? choice('Performance direction *', directionOptions, form.direction, (value) => setForm((current) => ({ ...current, direction: value }))) : null}
          {choice('Reporting frequency *', frequencyOptions, form.frequency, (value) => setForm((current) => ({ ...current, frequency: value, periodId: '' })))}
          <View style={styles.field}><Text style={[styles.small, { color: foreground }]}>Reporting period *</Text><FluentInput accessibilityLabel="Search reporting periods" placeholder="Search reporting periods" placeholderTextColor={muted} value={periodSearch} onChangeText={setPeriodSearch} style={[styles.input, { color: foreground, borderColor: border }]} />{periodsQuery.isLoading ? <LoadingIndicator /> : periodsQuery.isError ? <FluentButton appearance="subtle" onPress={() => void periodsQuery.refetch()}>Retry periods</FluentButton> : <>{periods.filter((period) => period.frequency === form.frequency && label(period, ['label'], '').toLowerCase().includes(periodSearch.toLowerCase())).slice(0, 30).map((period) => <Pressable key={String(period.id)} accessibilityRole="button" accessibilityState={{ selected: form.periodId === String(period.id) }} onPress={() => setForm((current) => ({ ...current, periodId: String(period.id) }))} style={[styles.choice, { borderColor: form.periodId === String(period.id) ? accent : border }]}><Text style={{ color: foreground }}>{label(period, ['label'])}</Text></Pressable>)}{periods.filter((period) => period.frequency === form.frequency && label(period, ['label'], '').toLowerCase().includes(periodSearch.toLowerCase())).length > 30 ? <Text style={[styles.small, { color: muted }]}>Showing the first 30 periods. Search to narrow the list.</Text> : null}</>}</View>
          {form.measurementType === 'binary' ? choice('Your target *', ['true', 'false'], form.target, (value) => setForm((current) => ({ ...current, target: value }))) : formField('target', form.direction === 'range' ? 'Target range: minimum,maximum *' : 'Your target *')}
          <FluentButton onPress={() => void saveProposal()} loading={busy} disabled={periodsQuery.isError}>{editing?.status === 'rejected' ? 'Resubmit for approval' : editing ? 'Save proposal' : 'Send for manager approval'}</FluentButton>
        </ScrollView>
      </SafeAreaView>
    </Modal>
    <Modal visible={periodPickerOpen} animationType="slide" onRequestClose={() => setPeriodPickerOpen(false)}><SafeAreaView style={{ flex: 1, backgroundColor: background }}><View style={[styles.modalHeader, { borderBottomColor: border }]}><Text style={[styles.sectionTitle, { color: foreground }]}>Filter reporting period</Text><FluentButton appearance="subtle" onPress={() => setPeriodPickerOpen(false)}>Close</FluentButton></View><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"><FluentInput accessibilityLabel="Search reporting periods" placeholder="Search reporting periods" placeholderTextColor={muted} value={filterPeriodSearch} onChangeText={setFilterPeriodSearch} style={[styles.input, { color: foreground, borderColor: border }]} />{[{ id: 'all', label: 'All periods' }, ...periods.filter((period) => label(period, ['label'], '').toLowerCase().includes(filterPeriodSearch.toLowerCase())).slice(0, 40).map((period) => ({ id: String(period.id), label: label(period, ['label']) }))].map((period) => <Pressable key={period.id} accessibilityRole="button" accessibilityState={{ selected: periodFilter === period.id }} onPress={() => { setPeriodFilter(period.id); setPeriodPickerOpen(false); }} style={[styles.choice, { borderColor: periodFilter === period.id ? accent : border }]}><Text style={{ color: foreground }}>{period.label}</Text></Pressable>)}{periods.filter((period) => label(period, ['label'], '').toLowerCase().includes(filterPeriodSearch.toLowerCase())).length > 40 ? <Text style={[styles.small, { color: muted }]}>Showing 40 periods. Search to narrow the list.</Text> : null}</ScrollView></SafeAreaView></Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 23, fontWeight: '700' },
  section: { gap: 10 },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  card: { borderWidth: 1, padding: 14, gap: 10, borderRadius: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', flex: 1 },
  metrics: { flexDirection: 'row', gap: 28 },
  metric: { fontSize: 17, fontWeight: '700', marginTop: 3 },
  small: { fontSize: 12, lineHeight: 17 },
  input: { minHeight: 43, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 8, fontSize: 14 },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, minHeight: 36, justifyContent: 'center' },
  field: { gap: 6 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  modalHeader: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
});
