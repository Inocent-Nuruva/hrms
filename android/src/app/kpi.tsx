import { showFluentDialog } from '../components/ui/fluent-dialog';
import React from 'react';
import { FluentInput } from '../components/ui/fluent-input';
import { FluentDateField } from '../components/ui/fluent-date-field';
import { FluentSheetHeader } from '../components/ui/fluent-sheet-header';
import { Keyboard, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AddRegular, ArrowReplyRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-0';
import { CalendarRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-1';
import { CheckboxCheckedRegular, CheckmarkCircleRegular, CheckmarkRegular, ChevronDownRegular, ChevronRightRegular, CircleRegular, ClockRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-2';
import { DismissCircleRegular, DocumentEditRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-3';
import { FilterRegular, FlagRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-4';
import { MoneyRegular, NumberSymbolRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-6';
import { SearchRegular, SendRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-8';
import { TargetRegular, TextAlignLeftRegular, TextPercentRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-10';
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
const measurementIcons = {
  numeric: NumberSymbolRegular,
  percentage: TextPercentRegular,
  currency: MoneyRegular,
  duration: ClockRegular,
  binary: CheckboxCheckedRegular,
  milestone: FlagRegular,
  qualitative: TextAlignLeftRegular,
};
const proposalStatuses = ['pending_approval', 'rejected', 'withdrawn'];
const resultStatuses = ['all', 'not_submitted', 'draft', 'submitted', 'under_review', 'returned', 'approved', 'rejected'];
const resultStatusIcons = {
  all: FilterRegular,
  not_submitted: CircleRegular,
  draft: DocumentEditRegular,
  submitted: SendRegular,
  under_review: ClockRegular,
  returned: ArrowReplyRegular,
  approved: CheckmarkCircleRegular,
  rejected: DismissCircleRegular,
};

const periodDate = (value: unknown) => typeof value === 'string' ? value.slice(0, 10) : '';
const includesDate = (period: KpiRow, date: string) => {
  const start = periodDate(period.startDate);
  const end = periodDate(period.endDate);
  return Boolean(start && end && start <= date && date <= end);
};
const overlapsDateRange = (period: KpiRow, from: string, to: string) => {
  if (!from && !to) return true;
  const start = periodDate(period.startDate);
  const end = periodDate(period.endDate);
  return Boolean(start && end && (!from || end >= from) && (!to || start <= to));
};

type ProposalForm = {
  name: string; code: string; category: string; description: string; measurementType: string;
  measurementUnit: string; direction: string; frequency: string; periodId: string; target: string;
};
type ProposalSelectKey = 'measurementType' | 'direction' | 'frequency' | 'target';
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
  const [statusPickerOpen, setStatusPickerOpen] = React.useState(false);
  const [periodFilter, setPeriodFilter] = React.useState('all');
  const [periodPickerOpen, setPeriodPickerOpen] = React.useState(false);
  const [filterPeriodSearch, setFilterPeriodSearch] = React.useState('');
  const [filterPeriodFrom, setFilterPeriodFrom] = React.useState('');
  const [filterPeriodTo, setFilterPeriodTo] = React.useState('');
  const [formOpen, setFormOpen] = React.useState(false);
  const [proposalPicker, setProposalPicker] = React.useState<ProposalSelectKey | null>(null);
  const [proposalPeriodPickerOpen, setProposalPeriodPickerOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<KpiRow | null>(null);
  const [form, setForm] = React.useState<ProposalForm>(blankForm);
  const [periodSearch, setPeriodSearch] = React.useState('');
  const [proposalPeriodFrom, setProposalPeriodFrom] = React.useState('');
  const [proposalPeriodTo, setProposalPeriodTo] = React.useState('');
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
  const currentFirst = (items: KpiRow[]) => items.sort((a, b) => Number(includesDate(b, today)) - Number(includesDate(a, today)));
  const matchingFilterPeriods = currentFirst(periods.filter((period) => label(period, ['label'], '').toLowerCase().includes(filterPeriodSearch.trim().toLowerCase()) && overlapsDateRange(period, filterPeriodFrom, filterPeriodTo)));
  const matchingProposalPeriods = currentFirst(periods.filter((period) => period.frequency === form.frequency && label(period, ['label'], '').toLowerCase().includes(periodSearch.trim().toLowerCase()) && overlapsDateRange(period, proposalPeriodFrom, proposalPeriodTo)));
  const refreshing = assignmentsQuery.isRefetching || achievementsQuery.isRefetching || periodsQuery.isRefetching;
  const statusColor = (status: string) => status === 'approved' ? COLORS.success : status === 'rejected' ? COLORS.error : status === 'returned' ? COLORS.warning : status === 'not_submitted' ? muted : accent;
  const SelectedStatusIcon = resultStatusIcons[statusFilter as keyof typeof resultStatusIcons] ?? FilterRegular;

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
    setProposalPeriodFrom('');
    setProposalPeriodTo('');
    setProposalPicker(null);
    setProposalPeriodPickerOpen(false);
    setFormOpen(true);
  };
  const saveProposal = async () => {
    if (!form.name.trim() || form.name.length > 160 || !/^\d{5}$/.test(form.code) || !form.category.trim()) {
      showFluentDialog('Check the proposal', 'Enter a name, a five-digit code, and a category.');
      return;
    }
    if (!form.periodId) { showFluentDialog('Reporting period required', 'Choose a reporting period.'); return; }
    if (form.measurementType === 'currency' && !/^[A-Z]{3}$/.test(form.measurementUnit.trim())) {
      showFluentDialog('Currency required', 'Enter a three-letter currency code, such as TZS.'); return;
    }
    if (form.measurementType === 'percentage' && form.measurementUnit !== '%') {
      showFluentDialog('Percentage unit', 'Percentage KPIs use % as their unit.'); return;
    }
    if (form.measurementType === 'duration' && !['seconds', 'minutes', 'hours', 'days'].includes(form.measurementUnit)) {
      showFluentDialog('Duration unit required', 'Choose seconds, minutes, hours, or days.'); return;
    }
    let target: KpiRow;
    try { target = targetFor(form.measurementType, form.direction, form.target); }
    catch (error) { showFluentDialog('Check the target', error instanceof Error ? error.message : 'Enter a target.'); return; }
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
      showFluentDialog('Proposal sent', editing?.status === 'pending_approval' ? 'Your updated proposal was saved.' : 'Your manager will review this KPI before it becomes active.');
    } catch (error) { showFluentDialog('Could not save KPI proposal', error instanceof Error ? error.message : 'Try again.'); }
    finally { setBusy(false); }
  };
  const withdraw = (proposal: KpiRow) => showFluentDialog('Withdraw proposal?', 'Your manager will no longer review this proposal.', [
    { text: 'Keep proposal', style: 'cancel' },
    { text: 'Withdraw', style: 'destructive', onPress: async () => {
      try { await api.withdrawMyKpiProposal(Number(proposal.id), Number(proposal.proposalRevision)); await refresh(); }
      catch (error) { showFluentDialog('Could not withdraw', error instanceof Error ? error.message : 'Try again.'); }
    } },
  ]);
  const renderAssignment = (assignment: KpiRow) => {
    const version = row(assignment.definitionVersion);
    const period = row(assignment.period);
    const achievement = row(achievements.get(String(assignment.id)));
    const unit = label(version, ['measurementUnit'], '');
    const status = label(row(achievement.current), ['status'], assignment.status === 'active' ? 'not_submitted' : String(assignment.status));
    return <Pressable key={String(assignment.id)} accessibilityRole="button" accessibilityLabel={'Open ' + label(version, ['name'], 'assigned KPI')} onPress={() => router.push({ pathname: '/kpi/[id]', params: { id: String(assignment.id) } })} style={({ pressed }) => [styles.listRow, { borderTopColor: border, backgroundColor: pressed ? (isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant) : surface }]}>
      <View style={styles.rowIcon}><TargetRegular width={22} height={22} primaryFill={accent} /></View>
      <View style={styles.rowBody}>
        <View style={styles.rowHeading}><Text style={[styles.cardTitle, { color: foreground }]} numberOfLines={2}>{label(version, ['name'], 'Assigned KPI')}</Text><ChevronRightRegular width={18} height={18} primaryFill={muted} /></View>
        <Text style={[styles.small, { color: muted }]} numberOfLines={2}>{label(period, ['label'], 'Reporting period')} · {formatKpiDate(period.startDate)} – {formatKpiDate(period.endDate)}</Text>
        <View style={styles.rowFoot}><View style={styles.rowValues}><Text style={[styles.small, { color: muted }]}>Target <Text style={{ color: foreground, fontWeight: '600' }}>{kpiValue(row(assignment.currentTarget).target, unit) || '—'}</Text></Text><Text style={[styles.small, { color: muted }]}>Actual <Text style={{ color: foreground, fontWeight: '600' }}>{kpiValue(row(achievement.current).actual, unit) || '—'}</Text></Text></View><Text style={[styles.status, { color: statusColor(status) }]}>{niceStatus(status)}</Text></View>
      </View>
    </Pressable>;
  };
  const section = (title: string, items: KpiRow[], empty?: string) => <View style={styles.section}><View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: foreground }]}>{title}</Text><Text style={[styles.sectionCount, { color: muted }]}>{items.length}</Text></View>{items.length ? <View style={[styles.listGroup, { backgroundColor: surface, borderColor: border }]}>{items.map(renderAssignment)}</View> : empty ? <Text style={[styles.small, { color: muted }]}>{empty}</Text> : null}</View>;
  const formField = (key: keyof ProposalForm, title: string, multiline = false) => <View style={styles.field} key={key}><Text style={[styles.fieldLabel, { color: foreground }]}>{title}</Text><FluentInput accessibilityLabel={title} value={form[key]} onChangeText={(value) => setForm((current) => key === 'name' ? { ...current, name: value, code: !editing && (!current.code || current.code === numericCodeFromName(current.name)) ? numericCodeFromName(value) : current.code } : { ...current, [key]: value })} multiline={multiline} keyboardType={key === 'code' ? 'number-pad' : 'default'} maxLength={key === 'code' ? 5 : undefined} wrapperStyle={styles.compactInput} style={[styles.input, multiline ? styles.multiline : null, { color: foreground, backgroundColor: surface }]} /></View>;
  const selectLabel = (value: string) => value === 'true' ? 'Yes' : value === 'false' ? 'No' : niceStatus(value);
  const selectField = (key: ProposalSelectKey, title: string) => {
    const MeasurementIcon = key === 'measurementType' ? measurementIcons[form.measurementType as keyof typeof measurementIcons] : null;
    return <View style={styles.field}><Text style={[styles.fieldLabel, { color: proposalPicker === key ? accent : foreground }]}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel={`${title}: ${selectLabel(form[key])}`} accessibilityHint="Opens a list of options" onPress={() => { Keyboard.dismiss(); setProposalPicker(key); }} style={({ pressed }) => [styles.selectControl, { backgroundColor: surface, borderColor: accent, borderBottomColor: accent, borderBottomWidth: pressed || proposalPicker === key ? 2 : 1.5 }]}>{MeasurementIcon ? <MeasurementIcon width={18} height={18} primaryFill={accent} /> : null}<Text style={[styles.selectValue, { color: foreground }]}>{form[key] ? selectLabel(form[key]) : 'Select an option'}</Text><ChevronDownRegular width={18} height={18} primaryFill={accent} /></Pressable></View>;
  };
  const proposalPickerTitle = proposalPicker === 'measurementType' ? 'Measurement' : proposalPicker === 'direction' ? 'Performance direction' : proposalPicker === 'frequency' ? 'Reporting frequency' : 'Your target';
  const proposalPickerOptions = proposalPicker === 'measurementType' ? measurementOptions : proposalPicker === 'direction' ? directionOptions : proposalPicker === 'frequency' ? frequencyOptions : ['true', 'false'];
  const selectProposalOption = (value: string) => {
    if (proposalPicker === 'measurementType') setForm((current) => ({ ...current, measurementType: value, measurementUnit: value === 'percentage' ? '%' : '', direction: ['binary', 'milestone', 'qualitative'].includes(value) ? 'not_applicable' : 'higher' }));
    else if (proposalPicker === 'direction') setForm((current) => ({ ...current, direction: value }));
    else if (proposalPicker === 'frequency') { setForm((current) => ({ ...current, frequency: value, periodId: '' })); setPeriodSearch(''); }
    else if (proposalPicker === 'target') setForm((current) => ({ ...current, target: value }));
    setProposalPicker(null);
  };
  const dateFilters = (from: string, to: string, onFrom: (value: string) => void, onTo: (value: string) => void) => <View style={styles.periodDateFilters}>
    <Text style={[styles.fieldLabel, { color: foreground }]}>Periods overlapping these dates</Text>
    <View style={styles.periodDateFields}><View style={styles.periodDateField}><FluentDateField label="From" value={from} onChange={onFrom} maxDate={to || undefined} /></View><View style={styles.periodDateField}><FluentDateField label="To" value={to} onChange={onTo} minDate={from || undefined} /></View></View>
    <View style={styles.periodDateActions}><Pressable accessibilityRole="button" accessibilityState={{ selected: from === today && to === today }} onPress={() => { onFrom(today); onTo(today); }} style={[styles.periodDateAction, { borderColor: from === today && to === today ? accent : border, backgroundColor: from === today && to === today ? accent + '16' : surface }]}><CalendarRegular width={16} height={16} primaryFill={accent} /><Text style={[styles.periodDateActionText, { color: accent }]}>Current</Text></Pressable>{from || to ? <Pressable accessibilityRole="button" accessibilityLabel="Clear date filters" onPress={() => { onFrom(''); onTo(''); }} style={styles.periodDateAction}><Text style={[styles.periodDateActionText, { color: accent }]}>Clear dates</Text></Pressable> : null}</View>
  </View>;
  const periodOption = (period: KpiRow, selected: boolean, onPress: () => void) => {
    const activeToday = includesDate(period, today);
    return <Pressable key={String(period.id)} accessibilityRole="button" accessibilityLabel={`${label(period, ['label'])}, ${formatKpiDate(period.startDate)} to ${formatKpiDate(period.endDate)}${activeToday ? ', current period' : ''}`} accessibilityState={{ selected }} onPress={onPress} style={({ pressed }) => [styles.periodRow, { borderBottomColor: border, borderLeftWidth: activeToday ? 3 : 0, borderLeftColor: accent, backgroundColor: pressed ? (isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant) : activeToday ? accent + '14' : surface }]}><CalendarRegular width={18} height={18} primaryFill={activeToday ? accent : muted} /><View style={styles.periodRowBody}><Text style={[styles.periodName, { color: foreground }]} numberOfLines={2}>{label(period, ['label'])}</Text><Text style={[styles.small, { color: muted }]}>{formatKpiDate(period.startDate)} – {formatKpiDate(period.endDate)}</Text></View>{activeToday ? <Text style={[styles.todayTag, { color: accent }]}>Current</Text> : null}{selected ? <CheckmarkRegular width={18} height={18} primaryFill={accent} /> : null}</Pressable>;
  };

  return <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={['bottom']}>
    <MobileTopBar auth={auth} title="My KPIs" />
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={accent} />}>
      <View style={styles.heading}><View style={styles.toolbarSearch}><FluentInput accessibilityLabel="Search KPI or reporting period" placeholder="Search KPIs" value={search} onChangeText={setSearch} wrapperStyle={styles.compactInput} style={[styles.searchInput, { paddingLeft: 36 }]} /><View pointerEvents="none" style={styles.searchIcon}><SearchRegular width={18} height={18} primaryFill={muted} /></View></View><Pressable accessibilityRole="button" accessibilityLabel="Propose a KPI" onPress={() => openProposal()} style={({ pressed }) => [styles.proposeButton, { backgroundColor: accent, opacity: pressed ? 0.82 : 1 }]}><AddRegular width={16} height={16} primaryFill={COLORS.onPrimary} /><Text style={styles.proposeText}>Propose KPI</Text></Pressable></View>
      {assignmentsQuery.isLoading || achievementsQuery.isLoading ? <LoadingIndicator screen /> : null}
      {assignmentsQuery.isError || achievementsQuery.isError ? <View style={[styles.card, { borderColor: border }]}><Text style={{ color: foreground }}>Could not load your KPIs.</Text><FluentButton appearance="subtle" onPress={() => void refresh()}>Retry</FluentButton></View> : null}
      {!assignmentsQuery.isLoading && !assignmentsQuery.isError ? <>
        <View style={styles.filterRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={'Result status: ' + niceStatus(statusFilter)} onPress={() => setStatusPickerOpen(true)} style={({ pressed }) => [styles.filterButton, { backgroundColor: pressed ? (isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant) : surface, borderColor: border }]}><SelectedStatusIcon width={17} height={17} primaryFill={statusFilter === 'all' ? accent : statusColor(statusFilter)} /><Text style={[styles.filterText, { color: foreground }]} numberOfLines={1}>{statusFilter === 'all' ? 'All statuses' : niceStatus(statusFilter)}</Text><ChevronDownRegular width={16} height={16} primaryFill={muted} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={'Reporting period: ' + (periodFilter === 'all' ? 'All periods' : label(periods.find((period) => String(period.id) === periodFilter) ?? {}, ['label']))} onPress={() => setPeriodPickerOpen(true)} style={({ pressed }) => [styles.filterButton, { backgroundColor: pressed ? (isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant) : surface, borderColor: border }]}><CalendarRegular width={17} height={17} primaryFill={accent} /><Text style={[styles.filterText, { color: foreground }]} numberOfLines={1}>{periodFilter === 'all' ? 'All periods' : label(periods.find((period) => String(period.id) === periodFilter) ?? {}, ['label'])}</Text><ChevronDownRegular width={16} height={16} primaryFill={muted} /></Pressable>
        </View>
        <Text style={[styles.small, { color: muted }]}>{filtered.length} of {assignments.length} assignments</Text>
        {!achievementsQuery.isError ? section('Current KPIs', current, assignments.length ? 'No KPIs are due in the current reporting period.' : 'Your manager has not assigned a KPI yet.') : null}
        {proposals.length ? <View style={styles.section}><View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: foreground }]}>Your KPI proposals</Text><Text style={[styles.sectionCount, { color: muted }]}>{proposals.length}</Text></View><View style={[styles.listGroup, { backgroundColor: surface, borderColor: border }]}>{proposals.map((proposal) => <View key={String(proposal.id)} style={[styles.proposalRow, { borderTopColor: border }]}><Text style={[styles.cardTitle, { color: foreground }]}>{label(row(proposal.definitionVersion), ['name'], 'KPI proposal')}</Text><Text style={[styles.small, { color: muted }]}>{label(row(proposal.period), ['label'])} · <Text style={{ color: statusColor(String(proposal.status)) }}>{niceStatus(proposal.status)}</Text></Text>{proposal.rejectionReason ? <Text style={[styles.small, { color: COLORS.error }]}>{String(proposal.rejectionReason)}</Text> : null}<View style={styles.actions}>{proposal.status !== 'withdrawn' ? <FluentButton size="small" appearance="secondary" onPress={() => openProposal(proposal)}>{proposal.status === 'rejected' ? 'Revise and resubmit' : 'Edit'}</FluentButton> : null}{proposal.status === 'pending_approval' ? <FluentButton size="small" appearance="subtle" onPress={() => withdraw(proposal)}>Withdraw</FluentButton> : null}</View></View>)}</View></View> : null}
        {!achievementsQuery.isError && upcoming.length ? section('Upcoming KPIs', upcoming) : null}
        {!achievementsQuery.isError && previous.length ? section('Previous KPIs', previous) : null}
      </> : null}
    </ScrollView>
    <Modal visible={statusPickerOpen} transparent animationType="fade" onRequestClose={() => setStatusPickerOpen(false)}>
      <View style={styles.selectOverlay}><Pressable accessibilityRole="button" accessibilityLabel="Close status filter" onPress={() => setStatusPickerOpen(false)} style={styles.selectBackdrop} />
      <SafeAreaView edges={['bottom']} style={[styles.selectPanel, styles.statusPanel, { backgroundColor: surface }]}>
        <FluentSheetHeader title="Filter result status" onClose={() => setStatusPickerOpen(false)} />
        <ScrollView contentContainerStyle={styles.pickerContent}>
          <View style={[styles.listGroup, { backgroundColor: surface, borderColor: border }]}>
            {resultStatuses.map((status) => {
              const StatusIcon = resultStatusIcons[status as keyof typeof resultStatusIcons];
              return <Pressable key={status} accessibilityRole="button" accessibilityState={{ selected: statusFilter === status }} onPress={() => { setStatusFilter(status); setStatusPickerOpen(false); }} style={({ pressed }) => [styles.pickerRow, { borderBottomColor: border, backgroundColor: pressed ? (isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant) : surface }]}><StatusIcon width={20} height={20} primaryFill={status === 'all' ? accent : statusColor(status)} /><Text style={[styles.pickerLabel, { color: statusFilter === status ? accent : foreground, fontWeight: statusFilter === status ? '600' : '400' }]}>{status === 'all' ? 'All statuses' : niceStatus(status)}</Text>{statusFilter === status ? <CheckmarkRegular width={18} height={18} primaryFill={accent} /> : null}</Pressable>;
            })}
          </View>
        </ScrollView>
      </SafeAreaView></View>
    </Modal>
    <Modal visible={formOpen} animationType="slide" onRequestClose={() => setFormOpen(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: surface }}><View style={[styles.modalHeader, { borderBottomColor: border }]}><Text style={[styles.sectionTitle, { color: foreground }]}>{editing?.status === 'rejected' ? 'Revise and resubmit KPI' : editing ? 'Edit KPI proposal' : 'Propose a KPI'}</Text><FluentButton appearance="subtle" onPress={() => setFormOpen(false)}>Close</FluentButton></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.formContent}>
          <Text style={[styles.formIntro, { color: muted }]}>Set your target. Your manager reviews it before the KPI becomes active.</Text>
          <Text style={[styles.formSection, { color: foreground }]}>KPI details</Text>
          {formField('name', 'KPI name *')}{formField('code', 'Five-digit KPI code *')}{formField('category', 'Category *')}{formField('description', 'Description', true)}
          <Text style={[styles.formSection, { color: foreground, borderTopColor: border }]}>How it is measured</Text>
          {selectField('measurementType', 'Measurement *')}
          {form.measurementType !== 'binary' && form.measurementType !== 'percentage' ? formField('measurementUnit', 'Unit') : form.measurementType === 'percentage' ? <Text style={[styles.small, { color: muted }]}>Unit: %</Text> : null}
          {!['binary', 'milestone', 'qualitative'].includes(form.measurementType) ? selectField('direction', 'Performance direction *') : null}
          <Text style={[styles.formSection, { color: foreground, borderTopColor: border }]}>Reporting and target</Text>
          {selectField('frequency', 'Reporting frequency *')}
          <View style={styles.field}><Text style={[styles.fieldLabel, { color: proposalPeriodPickerOpen ? accent : foreground }]}>Reporting period *</Text><Pressable accessibilityRole="button" accessibilityLabel={'Reporting period: ' + (label(periods.find((period) => String(period.id) === form.periodId) ?? {}, ['label'], '') || 'Not selected')} accessibilityHint="Opens searchable reporting periods" onPress={() => { Keyboard.dismiss(); setPeriodSearch(''); setProposalPeriodPickerOpen(true); }} style={({ pressed }) => [styles.selectControl, { backgroundColor: surface, borderColor: form.periodId || pressed || proposalPeriodPickerOpen ? accent : border, borderBottomColor: form.periodId || pressed || proposalPeriodPickerOpen ? accent : border, borderBottomWidth: pressed || proposalPeriodPickerOpen ? 2 : 1.5 }]}><CalendarRegular width={18} height={18} primaryFill={accent} /><Text style={[styles.selectValue, { color: form.periodId ? foreground : muted }]} numberOfLines={1}>{label(periods.find((period) => String(period.id) === form.periodId) ?? {}, ['label'], '') || 'Select reporting period'}</Text><ChevronDownRegular width={18} height={18} primaryFill={accent} /></Pressable></View>
          {form.measurementType === 'binary' ? selectField('target', 'Your target *') : formField('target', form.direction === 'range' ? 'Target range: minimum,maximum *' : 'Your target *')}
          <View style={styles.formActions}><FluentButton onPress={() => void saveProposal()} loading={busy} disabled={periodsQuery.isError}>{editing?.status === 'rejected' ? 'Resubmit for approval' : editing ? 'Save proposal' : 'Send for manager approval'}</FluentButton></View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
    <Modal visible={proposalPicker !== null} transparent animationType="fade" onRequestClose={() => setProposalPicker(null)}>
      <View style={styles.selectOverlay}><Pressable accessibilityRole="button" accessibilityLabel="Close options" onPress={() => setProposalPicker(null)} style={styles.selectBackdrop} /><SafeAreaView edges={['bottom']} style={[styles.selectPanel, { backgroundColor: surface }]}><FluentSheetHeader title={proposalPickerTitle} onClose={() => setProposalPicker(null)} /><ScrollView>{proposalPickerOptions.map((option) => {
        const MeasurementIcon = proposalPicker === 'measurementType' ? measurementIcons[option as keyof typeof measurementIcons] : null;
        const selected = proposalPicker !== null && form[proposalPicker] === option;
        return <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => selectProposalOption(option)} style={({ pressed }) => [styles.selectOption, { borderBottomColor: border, backgroundColor: pressed ? (isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant) : surface }]}>{MeasurementIcon ? <MeasurementIcon width={20} height={20} primaryFill={selected ? accent : muted} /> : null}<Text style={[styles.selectOptionText, { color: selected ? accent : foreground, flex: 1 }]}>{selectLabel(option)}</Text>{selected ? <CheckmarkRegular width={18} height={18} primaryFill={accent} /> : null}</Pressable>;
      })}</ScrollView></SafeAreaView></View>
    </Modal>
    <Modal visible={proposalPeriodPickerOpen} transparent animationType="fade" onRequestClose={() => setProposalPeriodPickerOpen(false)}>
      <View style={styles.selectOverlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close reporting periods" onPress={() => setProposalPeriodPickerOpen(false)} style={styles.selectBackdrop} />
        <SafeAreaView edges={['bottom']} style={[styles.periodSelectPanel, { backgroundColor: surface }]}>
          <FluentSheetHeader title="Reporting period" onClose={() => setProposalPeriodPickerOpen(false)} />
          <View style={styles.periodSelectSearch}><FluentInput accessibilityLabel="Search reporting periods" placeholder="Search reporting periods" value={periodSearch} onChangeText={setPeriodSearch} wrapperStyle={styles.compactInput} style={[styles.searchInput, { paddingLeft: 40 }]} /><View pointerEvents="none" style={styles.periodSelectSearchIcon}><SearchRegular width={18} height={18} primaryFill={muted} /></View></View>
          {dateFilters(proposalPeriodFrom, proposalPeriodTo, setProposalPeriodFrom, setProposalPeriodTo)}
          {periodsQuery.isLoading ? <LoadingIndicator /> : periodsQuery.isError ? <View style={styles.periodState}><Text style={[styles.small, { color: COLORS.error }]}>Reporting periods could not be loaded.</Text><FluentButton size="small" appearance="secondary" onPress={() => void periodsQuery.refetch()}>Retry</FluentButton></View> : <>
            <Text style={[styles.periodMatchCount, { color: muted }]}>{matchingProposalPeriods.length} {matchingProposalPeriods.length === 1 ? 'period' : 'periods'} for {niceStatus(form.frequency)}</Text>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.periodSelectList}>
              {matchingProposalPeriods.slice(0, 40).map((period) => periodOption(period, form.periodId === String(period.id), () => { setForm((current) => ({ ...current, periodId: String(period.id) })); setProposalPeriodPickerOpen(false); }))}
              {matchingProposalPeriods.length > 40 ? <Text style={[styles.fieldHint, { color: muted }]}>Showing the first 40 periods. Refine your search to see more.</Text> : null}
              {!matchingProposalPeriods.length ? <Text style={[styles.fieldHint, { color: muted }]}>No periods match this frequency and search.</Text> : null}
            </ScrollView>
          </>}
        </SafeAreaView>
      </View>
    </Modal>
    <Modal visible={periodPickerOpen} transparent animationType="fade" onRequestClose={() => setPeriodPickerOpen(false)}>
      <View style={styles.selectOverlay}><Pressable accessibilityRole="button" accessibilityLabel="Close reporting period filter" onPress={() => setPeriodPickerOpen(false)} style={styles.selectBackdrop} />
      <SafeAreaView edges={['bottom']} style={[styles.periodSelectPanel, { backgroundColor: surface }]}>
        <FluentSheetHeader title="Filter reporting period" onClose={() => setPeriodPickerOpen(false)} />
        <ScrollView contentContainerStyle={styles.periodPickerContent} keyboardShouldPersistTaps="handled">
          <Text style={[styles.small, { color: muted }]}>Choose which reporting period to show in My KPIs.</Text>
          <View style={styles.periodField}>
            <Text style={[styles.periodFieldLabel, { color: foreground }]}>Reporting period</Text>
            <View style={styles.searchWrap}>
              <FluentInput accessibilityLabel="Search reporting periods" placeholder="Search by period name" value={filterPeriodSearch} onChangeText={setFilterPeriodSearch} style={[styles.searchInput, { paddingLeft: 40 }]} />
              <View pointerEvents="none" style={styles.searchIcon}><SearchRegular width={18} height={18} primaryFill={muted} /></View>
            </View>
            <Text style={[styles.fieldHint, { color: muted }]}>Select a period below, or show KPIs from all periods.</Text>
          </View>
          {dateFilters(filterPeriodFrom, filterPeriodTo, setFilterPeriodFrom, setFilterPeriodTo)}
          {periodsQuery.isLoading ? <LoadingIndicator /> : periodsQuery.isError ? <View style={styles.periodState}><Text style={[styles.small, { color: COLORS.error }]}>Reporting periods could not be loaded.</Text><FluentButton size="small" appearance="secondary" onPress={() => void periodsQuery.refetch()}>Retry</FluentButton></View> : <>
            <Text style={[styles.periodListLabel, { color: muted }]}>{matchingFilterPeriods.length} {matchingFilterPeriods.length === 1 ? 'period' : 'periods'} matching</Text>
            {(!filterPeriodSearch.trim() && !filterPeriodFrom && !filterPeriodTo || matchingFilterPeriods.length > 0) ? <View style={[styles.listGroup, { backgroundColor: surface, borderColor: border }]}>
              {!filterPeriodSearch.trim() && !filterPeriodFrom && !filterPeriodTo ? <Pressable accessibilityRole="button" accessibilityState={{ selected: periodFilter === 'all' }} onPress={() => { setPeriodFilter('all'); setPeriodPickerOpen(false); }} style={({ pressed }) => [styles.periodRow, { backgroundColor: pressed ? (isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant) : surface, borderBottomColor: border }]}><CalendarRegular width={20} height={20} primaryFill={accent} /><View style={styles.periodRowBody}><Text style={[styles.periodName, { color: foreground }]}>All periods</Text></View>{periodFilter === 'all' ? <CheckmarkRegular width={18} height={18} primaryFill={accent} /> : null}</Pressable> : null}
              {matchingFilterPeriods.slice(0, 40).map((period) => periodOption(period, periodFilter === String(period.id), () => { setPeriodFilter(String(period.id)); setPeriodPickerOpen(false); }))}
            </View> : null}
            {!matchingFilterPeriods.length && (filterPeriodSearch.trim() || filterPeriodFrom || filterPeriodTo) ? <Text style={[styles.small, { color: muted }]}>No periods match these filters.</Text> : null}
            {matchingFilterPeriods.length > 40 ? <Text style={[styles.small, { color: muted }]}>Showing the first 40 periods. Refine your search to see more.</Text> : null}
          </>}
        </ScrollView>
      </SafeAreaView></View>
    </Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  toolbarSearch: { flex: 1, minWidth: 0, position: 'relative' },
  proposeButton: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  proposeText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: '600' },
  searchWrap: { position: 'relative', marginBottom: -14 },
  searchInput: { minHeight: 44 },
  searchIcon: { position: 'absolute', top: 13, left: 12 },
  filterRow: { flexDirection: 'row', gap: 8 },
  filterButton: { flex: 1, minWidth: 0, minHeight: 40, paddingHorizontal: 10, borderWidth: 1, borderRadius: 4, flexDirection: 'row', alignItems: 'center', gap: 6 },
  filterText: { flex: 1, fontSize: 12 },
  section: { gap: 8 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  sectionCount: { fontSize: 12, fontWeight: '600' },
  listGroup: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  listRow: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 12, gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
  rowIcon: { width: 24, paddingTop: 2, alignItems: 'center' },
  rowBody: { flex: 1, gap: 5 },
  rowHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  rowFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  rowValues: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  status: { fontSize: 11, fontWeight: '600' },
  proposalRow: { padding: 12, gap: 6, borderTopWidth: StyleSheet.hairlineWidth },
  pickerContent: { padding: 16 },
  pickerRow: { minHeight: 48, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  pickerLabel: { flex: 1, fontSize: 13 },
  periodPickerContent: { padding: 16, paddingBottom: 40, gap: 14 },
  periodField: { gap: 6 },
  periodFieldLabel: { fontSize: 14, fontWeight: '600' },
  fieldHint: { fontSize: 11, lineHeight: 16 },
  periodListLabel: { fontSize: 12, fontWeight: '600' },
  periodRow: { minHeight: 52, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  periodRowBody: { flex: 1, gap: 3 },
  periodName: { fontSize: 13, fontWeight: '600' },
  selectedPeriod: { minHeight: 42, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  periodState: { alignItems: 'flex-start', gap: 10 },
  card: { borderWidth: 1, padding: 14, gap: 10, borderRadius: 14 },
  cardTitle: { fontSize: 15, fontWeight: '700', flex: 1 },
  small: { fontSize: 12, lineHeight: 17 },
  input: { minHeight: 42, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 8, fontSize: 14 },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  field: { gap: 5 },
  fieldLabel: { fontSize: 12, lineHeight: 17, fontWeight: '600' },
  selectControl: { minHeight: 44, borderWidth: 1, borderBottomWidth: 1.5, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectValue: { flex: 1, fontSize: 14 },
  selectOverlay: { flex: 1, justifyContent: 'flex-end' },
  selectBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#00000066' },
  selectPanel: { maxHeight: '70%', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  statusPanel: { maxHeight: '75%' },
  selectOption: { minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 12 },
  selectOptionText: { fontSize: 14 },
  periodSelectPanel: { maxHeight: '82%', minHeight: '42%', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  periodSelectSearch: { paddingHorizontal: 16, paddingTop: 12, position: 'relative' },
  periodSelectSearchIcon: { position: 'absolute', top: 25, left: 28 },
  periodMatchCount: { fontSize: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  periodSelectList: { paddingHorizontal: 8, paddingBottom: 16 },
  periodDateFilters: { paddingHorizontal: 16, paddingTop: 8, gap: 6 },
  periodDateFields: { flexDirection: 'row', gap: 8 },
  periodDateField: { flex: 1, minWidth: 0 },
  periodDateActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  periodDateAction: { minHeight: 32, borderWidth: 1, borderColor: 'transparent', paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 5 },
  periodDateActionText: { fontSize: 11, fontWeight: '600' },
  todayTag: { fontSize: 11, fontWeight: '700' },
  compactInput: { marginBottom: 0 },
  formContent: { padding: 16, paddingBottom: 32, gap: 12 },
  formIntro: { fontSize: 12, lineHeight: 17 },
  formSection: { fontSize: 14, fontWeight: '700', paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  formActions: { alignItems: 'flex-end', paddingTop: 8 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  modalHeader: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
});
