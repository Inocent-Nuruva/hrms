import { showFluentDialog } from '../../components/ui/fluent-dialog';
import React from 'react';
import { FluentInput } from '../../components/ui/fluent-input';
import { FluentDateField } from '../../components/ui/fluent-date-field';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ClipboardList, Target } from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { MobileTopBar } from '../../components/layout/MobileTopBar';
import { FluentText as Text } from '../../components/ui/fluent-text';
import { FluentButton } from '../../components/ui/fluent-button';
import { LoadingIndicator } from '../../components/ui/loading-indicator';
import { useAuth } from '../../hooks/useAuth';
import { useThemePreference } from '../../hooks/useThemePreference';
import { useAppAccent, useAppAccentForeground } from '../../hooks/useAppAccent';
import { api } from '../../lib/api';
import { COLORS } from '../../lib/config';
import { formatKpiDate, kpiValue, label, niceStatus, row, valueOf, type KpiRow } from '../../lib/kpi-mobile';

function parseActual(type: string, raw: string): unknown {
    if (!raw.trim()) throw new Error('Enter the final KPI result.');
  if (['numeric', 'percentage', 'currency', 'duration'].includes(type)) {
    const number = Number(raw);
    if (!Number.isFinite(number)) throw new Error('Enter a valid numeric result.');
    return number;
  }
  if (type === 'binary' || type === 'milestone') {
    if (!['true', 'false'].includes(raw.toLowerCase())) throw new Error('Choose Yes or No.');
    return type === 'milestone' ? { completed: raw.toLowerCase() === 'true' } : raw.toLowerCase() === 'true';
  }
  return raw.trim();
}

export default function KpiDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const assignmentId = Number(id);
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const accentForeground = useAppAccentForeground();
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const assignmentsQuery = useQuery({ queryKey: ['myKpiAssignments'], queryFn: api.listMyKpiAssignments, enabled: auth.isAuthenticated });
  const achievementsQuery = useQuery({ queryKey: ['myKpiAchievements'], queryFn: api.listMyKpiAchievements, enabled: auth.isAuthenticated });
  const linkedQuery = useQuery({ queryKey: ['myKpiLinkedDailyWork', assignmentId], queryFn: () => api.listMyKpiLinkedDailyActivities(assignmentId), enabled: auth.isAuthenticated && Number.isFinite(assignmentId) });
  const assignment = row((assignmentsQuery.data ?? []).find((item) => Number(row(item).id) === assignmentId));
  const achievement = row((achievementsQuery.data ?? []).find((item) => Number(valueOf(row(item), 'assignmentId', 'assignment_id')) === assignmentId));
  const current = row(achievement.current);
  const version = row(assignment.definitionVersion);
  const period = row(assignment.period);
  const unit = label(version, ['measurementUnit'], '');
  const measurementType = label(version, ['measurementType'], 'numeric');
  const target = row(row(assignment.currentTarget).target);
  const activities = Array.isArray(current.activities) ? current.activities.map(row) : [];
  const linkedActivities = (linkedQuery.data ?? []).map(row);
  const canEditDraft = assignment.status === 'active' && Boolean(assignment.currentTarget) && (!achievement.id || current.status === 'draft');
  const [activityOpen, setActivityOpen] = React.useState(false);
  const [resultOpen, setResultOpen] = React.useState(false);
  const previewQuery = useQuery({ queryKey: ['myKpiActivityResultPreview', assignmentId], queryFn: () => api.getMyKpiActivityResultPreview(assignmentId), enabled: auth.isAuthenticated && resultOpen && Number.isFinite(assignmentId) && ['sum', 'ratio'].includes(String(version.activityAggregation)) });
  const [busy, setBusy] = React.useState(false);
  const [evidenceBusy, setEvidenceBusy] = React.useState(false);
  const [actual, setActual] = React.useState('');
  const [comments, setComments] = React.useState('');
  const [activity, setActivity] = React.useState({ activityDate: '', title: '', details: '', measurableResult: '', comments: '' });
  const [editingActivity, setEditingActivity] = React.useState<KpiRow | null>(null);
  const [notice, setNotice] = React.useState('');

  const refresh = async () => {
    await Promise.all([assignmentsQuery.refetch(), achievementsQuery.refetch(), linkedQuery.refetch()]);
  };
  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['myKpiAchievements'] });
    await queryClient.invalidateQueries({ queryKey: ['myKpiAssignments'] });
  };
  const openActivity = () => {
    setEditingActivity(null);
    const today = new Date();
    const localDate = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
    const start = String(period.startDate ?? '').slice(0, 10);
    const end = String(period.endDate ?? '').slice(0, 10);
    const activityDate = start && localDate < start ? start : end && localDate > end ? end : localDate;
    setActivity({ activityDate, title: '', details: '', measurableResult: '', comments: '' });
    setActivityOpen(true);
  };
  const editActivity = (item: KpiRow) => {
    setEditingActivity(item);
    setActivity({
      activityDate: label(item, ['activityDate'], ''), title: label(item, ['title'], ''),
      details: label(item, ['details'], ''), measurableResult: item.measurableResult == null ? '' : typeof item.measurableResult === 'object' && row(item.measurableResult).completed !== undefined ? String(row(item.measurableResult).completed) + '/' + String(row(item.measurableResult).eligible) : String(item.measurableResult),
      comments: label(item, ['comments'], ''),
    });
    setActivityOpen(true);
  };
  const removeActivity = (item: KpiRow) => showFluentDialog('Remove activity?', 'This removes the activity from the current draft.', [
    { text: 'Keep', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      setBusy(true);
      try { await api.removeMyKpiActivity(Number(achievement.id), Number(item.id), Number(item.rowVersion)); await invalidate(); setNotice('Activity removed.'); }
      catch (error) { showFluentDialog('Could not remove activity', error instanceof Error ? error.message : 'Try again.'); }
      finally { setBusy(false); }
    } },
  ]);
  const saveActivity = async () => {
    if (!activity.title.trim() || !activity.details.trim()) {
      showFluentDialog('Activity details required', 'Enter a title and description.'); return;
    }
    const start = String(period.startDate ?? '').slice(0, 10);
    const end = String(period.endDate ?? '').slice(0, 10);
    if (!activity.activityDate || (start && activity.activityDate < start) || (end && activity.activityDate > end)) {
      showFluentDialog('Date outside reporting period', 'Choose a date within this KPI reporting period.'); return;
    }
    let measurableResult: unknown;
    if (activity.measurableResult.trim()) {
      const raw = activity.measurableResult.trim();
      if (measurementType === 'percentage' && raw.includes('/')) {
        const values = raw.split('/').map((part) => Number(part.trim()));
        if (values.length !== 2 || !Number.isFinite(values[0]) || !Number.isFinite(values[1]) || values[1] <= 0 || values[0] < 0 || values[0] > values[1]) {
          showFluentDialog('Check measured result', 'Enter completed/eligible quantities, for example 18/20.'); return;
        }
        measurableResult = { completed: values[0], eligible: values[1] };
      } else {
        const numeric = Number(raw);
        measurableResult = Number.isFinite(numeric) ? numeric : raw;
      }
    }
    setBusy(true);
    try {
      let record = achievement;
      if (!record.id) record = row(await api.createMyKpiAchievement(assignmentId));
      const payload = {
        activityDate: activity.activityDate,
        title: activity.title.trim(), details: activity.details.trim(), measurableResult,
        comments: activity.comments.trim(),
      };
      if (editingActivity) await api.updateMyKpiActivity(Number(record.id), Number(editingActivity.id), { ...payload, rowVersion: Number(editingActivity.rowVersion) });
      else await api.addMyKpiActivity(Number(record.id), payload);
      await invalidate();
      setActivityOpen(false);
      setNotice(editingActivity ? 'Activity updated.' : 'Activity recorded. Your final KPI result remains separate.');
    } catch (error) { showFluentDialog('Could not save activity', error instanceof Error ? error.message : 'Try again.'); }
    finally { setBusy(false); }
  };
  const openResult = () => {
    const value = current.actual;
    setActual(value === null || value === undefined ? '' : typeof value === 'object' && row(value).completed !== undefined ? String(row(value).completed) : String(value));
    setComments(label(current, ['comments'], ''));
    setResultOpen(true);
  };
  const saveResult = async (submit: boolean) => {
    let result: unknown;
    if (submit && !actual.trim()) { showFluentDialog('Final result required', 'Enter the final result before submitting to your manager.'); return; }
    try { result = actual.trim() ? parseActual(measurementType, actual) : undefined; }
    catch (error) { showFluentDialog('Check final result', error instanceof Error ? error.message : 'Enter a result.'); return; }
    setBusy(true);
    try {
      const draft = achievement.id
        ? await api.updateMyKpiAchievement(Number(achievement.id), Number(current.rowVersion), result, comments)
        : await api.createMyKpiAchievement(assignmentId, result, comments);
      if (submit) await api.submitMyKpiAchievement(Number(draft.id), Number(row(draft.current).rowVersion));
      await invalidate();
      setResultOpen(false);
      setNotice(submit ? 'KPI result submitted to your manager.' : 'KPI draft saved.');
    } catch (error) { showFluentDialog('Could not save KPI result', error instanceof Error ? error.message : 'Try again.'); }
    finally { setBusy(false); }
  };
  const startCorrection = () => showFluentDialog('Start a correction?', 'A new draft will be created for this KPI result. Your manager will review it after you submit it.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Create draft', onPress: async () => {
      setBusy(true);
      try { await api.createMyKpiAchievement(assignmentId); await invalidate(); setNotice('Correction draft created. Update and submit it when ready.'); }
      catch (error) { showFluentDialog('Could not create draft', error instanceof Error ? error.message : 'Try again.'); }
      finally { setBusy(false); }
    } },
  ]);
  const attachEvidence = async (activityItem?: KpiRow) => {
    if (!achievement.id || !canEditDraft) return;
    const picked = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    const info = await FileSystem.getInfoAsync(asset.uri);
    const size = asset.size ?? (info.exists ? info.size : 0);
    if (size > 10 * 1024 * 1024) { showFluentDialog('File too large', 'Evidence must be 10 MB or smaller.'); return; }
    setEvidenceBusy(true);
    try {
      const file = { fileName: asset.name, fileSize: size, mimeType: asset.mimeType ?? 'application/octet-stream', fileString: await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 }) };
      if (activityItem) await api.uploadMyKpiActivityEvidence(Number(achievement.id), Number(activityItem.id), Number(activityItem.rowVersion), file);
      else await api.uploadMyKpiAchievementEvidence(Number(achievement.id), Number(current.rowVersion), file);
      await invalidate();
      setNotice('Evidence attached.');
    } catch (error) { showFluentDialog('Could not attach evidence', error instanceof Error ? error.message : 'Try again.'); }
    finally { setEvidenceBusy(false); }
  };
  const openEvidence = async (file: KpiRow, activityItem?: KpiRow) => {
    if (!achievement.id || !FileSystem.cacheDirectory) return;
    setEvidenceBusy(true);
    try {
      const result = await api.downloadMyKpiEvidence(Number(achievement.id), Number(file.id), activityItem ? Number(activityItem.id) : undefined);
      const filename = label(file, ['fileName', 'file_name'], 'evidence').replace(/[^a-zA-Z0-9._-]/g, '_');
      const destination = FileSystem.cacheDirectory + filename;
      await FileSystem.writeAsStringAsync(destination, result.base64, { encoding: FileSystem.EncodingType.Base64 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(destination, { mimeType: label(file, ['mimeType', 'mime_type'], 'application/octet-stream') });
      else showFluentDialog('Evidence saved', 'Saved to temporary app storage.');
    } catch (error) { showFluentDialog('Could not open evidence', error instanceof Error ? error.message : 'Try again.'); }
    finally { setEvidenceBusy(false); }
  };
  const status = label(current, ['status'], assignment.status === 'active' ? 'not_submitted' : String(assignment.status ?? 'inactive'));

  return <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={['bottom']}>
    <MobileTopBar auth={auth} title="My KPI" showBackButton onBackPress={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={assignmentsQuery.isRefetching || achievementsQuery.isRefetching} onRefresh={() => void refresh()} tintColor={accent} />}>
      {assignmentsQuery.isLoading || achievementsQuery.isLoading ? <LoadingIndicator screen /> : null}
      {assignmentsQuery.isError || achievementsQuery.isError ? <View style={[styles.panel, { borderColor: border }]}><Text style={{ color: foreground }}>KPI details could not be loaded.</Text><FluentButton appearance="subtle" onPress={() => void refresh()}>Retry</FluentButton></View> : null}
      {!assignmentsQuery.isLoading && !assignmentsQuery.isError && !assignment.id ? <Text style={{ color: muted }}>This KPI is unavailable or is not assigned to you.</Text> : null}
      {assignment.id ? <>
        <View style={styles.heading}><Text style={[styles.title, { color: foreground }]}>{label(version, ['name'], 'Assigned KPI')}</Text><Text style={[styles.body, { color: muted }]}>{label(version, ['description'], 'No description provided.')}</Text><Text style={[styles.small, { color: accent }]}>{niceStatus(assignment.status)}</Text></View>
        <View style={styles.summary}><View style={[styles.targetPanel, { backgroundColor: accent }]}><View style={styles.labelRow}><Text style={[styles.small, { color: accentForeground }]}>Assigned target</Text><Target size={19} color={accentForeground} /></View><Text style={[styles.large, { color: accentForeground }]}>{kpiValue(target, unit)}</Text><View style={[styles.divider, { backgroundColor: accentForeground + '55' }]} /><View style={styles.labelRow}><CalendarDays size={17} color={accentForeground} /><Text style={[styles.small, { color: accentForeground, flex: 1 }]}>Reporting period · {formatKpiDate(period.startDate)} – {formatKpiDate(period.endDate)}</Text></View></View>
          <View style={styles.sidePanels}><View style={[styles.panel, { borderColor: border, backgroundColor: surface }]}><Text style={[styles.small, { color: muted }]}>Final result</Text><Text style={[styles.metric, { color: foreground }]}>{kpiValue(current.actual, unit)}</Text><Text style={[styles.small, { color: muted }]}>{niceStatus(status)}</Text></View><View style={[styles.panel, { borderColor: border, backgroundColor: surface }]}><Text style={[styles.small, { color: muted }]}>Activities recorded</Text><Text style={[styles.metric, { color: foreground }]}>{activities.length}</Text><Text style={[styles.small, { color: muted }]}>This reporting period</Text></View></View></View>
        {notice ? <Text style={[styles.small, { color: accent }]}>{notice}</Text> : null}
        {canEditDraft ? <View style={styles.actions}><FluentButton appearance="secondary" size="small" onPress={openActivity}>Add activity</FluentButton><FluentButton size="small" onPress={openResult}>Submit KPI</FluentButton></View> : ['returned', 'rejected'].includes(status) ? <View style={styles.actions}><FluentButton size="small" onPress={startCorrection} loading={busy}>Start a correction</FluentButton></View> : null}
        {assignment.status !== 'active' ? <Text style={[styles.small, { color: muted }]}>This assignment is inactive.</Text> : !assignment.currentTarget ? <Text style={[styles.small, { color: muted }]}>A manager must configure the target before you can submit a result.</Text> : null}
        <View style={[styles.divider, { backgroundColor: border }]} />
        <View style={styles.labelRow}><View style={{ flex: 1 }}><Text style={[styles.sectionTitle, { color: foreground }]}>Activity journal</Text><Text style={[styles.small, { color: muted }]}>Work recorded during this period · {activities.length} {activities.length === 1 ? 'entry' : 'entries'}</Text></View><ClipboardList size={19} color={accent} /></View>
        {activities.length ? activities.map((item) => <View key={String(item.id)} style={[styles.panel, { borderColor: border, backgroundColor: surface }]}><View style={styles.labelRow}><Text style={[styles.body, { color: foreground, flex: 1, fontWeight: '700' }]}>{label(item, ['title'], 'Activity')}</Text><Text style={[styles.small, { color: muted }]}>{formatKpiDate(item.activityDate)}</Text></View><Text style={[styles.small, { color: muted }]}>{label(item, ['details'], '')}</Text><Text style={[styles.small, { color: foreground }]}>Measured result: {kpiValue(item.measurableResult, unit)}</Text>{item.comments ? <Text style={[styles.small, { color: muted }]}>{String(item.comments)}</Text> : null}<Text style={[styles.small, { color: accent }]}>{niceStatus(item.status)}</Text>{Array.isArray(item.evidence) ? item.evidence.map((evidence) => <FluentButton key={String(row(evidence).id)} size="small" appearance="subtle" onPress={() => void openEvidence(row(evidence), item)}>{label(row(evidence), ['fileName'], 'Open evidence')}</FluentButton>) : null}{canEditDraft ? <View style={styles.actions}><FluentButton size="small" appearance="subtle" onPress={() => void attachEvidence(item)} disabled={evidenceBusy}>Attach evidence</FluentButton><FluentButton size="small" appearance="subtle" onPress={() => editActivity(item)}>Edit</FluentButton><FluentButton size="small" appearance="subtle" onPress={() => removeActivity(item)} disabled={busy}>Remove</FluentButton></View> : null}</View>) : <View style={[styles.panel, { borderColor: border, backgroundColor: surface, alignItems: 'center' }]}><ClipboardList size={26} color={accent} /><Text style={[styles.sectionTitle, { color: foreground }]}>Start your activity journal</Text><Text style={[styles.small, { color: muted, textAlign: 'center' }]}>Keep a record of your work throughout the reporting period.</Text>{canEditDraft ? <FluentButton size="small" appearance="secondary" centered onPress={openActivity}>Add your first activity</FluentButton> : null}</View>}
        <Text style={[styles.small, { color: muted }]}>Supporting activities do not automatically set your final KPI result.</Text>
        {achievement.id ? <View style={styles.field}><Text style={[styles.sectionTitle, { color: foreground }]}>KPI result evidence</Text>{Array.isArray(current.evidence) && current.evidence.length ? current.evidence.map((evidence) => <FluentButton key={String(row(evidence).id)} size="small" appearance="subtle" onPress={() => void openEvidence(row(evidence))}>{label(row(evidence), ['fileName'], 'Open evidence')}</FluentButton>) : <Text style={[styles.small, { color: muted }]}>No attachments</Text>}{canEditDraft ? <FluentButton size="small" appearance="secondary" onPress={() => void attachEvidence()} disabled={evidenceBusy}>Attach result evidence</FluentButton> : null}</View> : null}
        <View style={[styles.divider, { backgroundColor: border }]} />
        <View style={styles.labelRow}><Text style={[styles.sectionTitle, { color: foreground, flex: 1 }]}>Linked daily work · {linkedActivities.length}</Text><FluentButton size="small" appearance="subtle" onPress={() => router.push('/activities')}>Open daily work</FluentButton></View>
        {linkedQuery.isLoading ? <LoadingIndicator /> : linkedQuery.isError ? <Text style={[styles.small, { color: COLORS.error }]}>Linked daily work could not be loaded.</Text> : linkedActivities.length ? linkedActivities.map((item) => <View key={String(item.id)} style={[styles.panel, { borderColor: border, backgroundColor: surface }]}><Text style={[styles.body, { color: foreground }]}>{label(item, ['title'], 'Daily activity')}</Text><Text style={[styles.small, { color: muted }]}>{formatKpiDate(item.activityDate)} · {niceStatus(item.reportStatus)}</Text><Text style={[styles.small, { color: muted }]}>{label(item, ['description'], '')}</Text></View>) : <Text style={[styles.small, { color: muted }]}>No daily report activities are linked to this KPI yet.</Text>}
        <Text style={[styles.small, { color: muted }]}>Linked daily work supports your KPI. It does not determine the submitted result or score.</Text>
      </> : null}
    </ScrollView>
    <Modal visible={activityOpen} animationType="slide" onRequestClose={() => setActivityOpen(false)}><SafeAreaView style={{ flex: 1, backgroundColor: background }}><View style={[styles.modalHeader, { borderColor: border }]}><Text style={[styles.sectionTitle, { color: foreground }]}>{editingActivity ? 'Edit activity' : 'Add activity'}</Text><FluentButton appearance="subtle" onPress={() => setActivityOpen(false)}>Close</FluentButton></View><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{([['activityDate', 'Date (YYYY-MM-DD)'], ['title', 'Activity title'], ['details', 'Description'], ['measurableResult', 'Measured result (optional)'], ['comments', 'Comments (optional)']] as const).map(([key, title]) => key === 'activityDate' ? <FluentDateField key={key} label="Activity date" value={activity.activityDate} onChange={(value) => setActivity((current) => ({ ...current, activityDate: value }))} /> : <View key={key} style={styles.field}><Text style={[styles.small, { color: foreground }]}>{title}</Text><FluentInput value={activity[key]} accessibilityLabel={title} onChangeText={(value) => setActivity((current) => ({ ...current, [key]: value }))} multiline={key === 'details' || key === 'comments'} style={[styles.input, { borderColor: border, color: foreground, backgroundColor: surface }]} /></View>)}<FluentButton onPress={() => void saveActivity()} loading={busy}>{editingActivity ? 'Save changes' : 'Save activity'}</FluentButton></ScrollView></SafeAreaView></Modal>
    <Modal visible={resultOpen} animationType="slide" onRequestClose={() => setResultOpen(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: background }}>
        <View style={[styles.modalHeader, { borderColor: border }]}>
          <Text style={[styles.sectionTitle, { color: foreground }]}>Submit KPI result</Text>
          <FluentButton appearance="subtle" onPress={() => setResultOpen(false)}>Close</FluentButton>
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={[styles.small, { color: muted }]}>This is your official result for manager review. Your manager must approve it.</Text>
          <Text style={[styles.body, { color: foreground }]}>Target: {kpiValue(target, unit)}</Text>
          {['sum', 'ratio'].includes(String(version.activityAggregation)) ? <View style={[styles.panel, { borderColor: border, backgroundColor: surface }]}>
            <Text style={[styles.sectionTitle, { color: foreground }]}>Approved daily activity suggestion</Text>
            {previewQuery.isLoading ? <LoadingIndicator /> : previewQuery.isError ? <View><Text style={[styles.small, { color: COLORS.error }]}>Could not load approved daily activities.</Text><FluentButton appearance="subtle" size="small" onPress={() => void previewQuery.refetch()}>Retry</FluentButton></View> : previewQuery.data ? <>
              {previewQuery.data.available && previewQuery.data.value !== null ? <>
                <Text style={[styles.metric, { color: foreground }]}>{kpiValue(previewQuery.data.value, previewQuery.data.mode === 'ratio' ? '%' : unit)}</Text>
                {previewQuery.data.mode === 'ratio' ? <Text style={[styles.small, { color: muted }]}>{previewQuery.data.numerator} completed of {previewQuery.data.denominator} eligible</Text> : null}
                <Text style={[styles.small, { color: muted }]}>{previewQuery.data.sources.length} approved {previewQuery.data.sources.length === 1 ? 'activity' : 'activities'} included</Text>
                {previewQuery.data.sources.map((source) => <Text key={source.id} style={[styles.small, { color: foreground }]}>• {formatKpiDate(source.activityDate)} · {source.title} · {previewQuery.data?.mode === 'sum' ? source.measurement.value : `${source.measurement.numerator}/${source.measurement.denominator}`}</Text>)}
                <FluentButton size="small" appearance="secondary" onPress={() => setActual(String(previewQuery.data?.value))}>Use suggested result</FluentButton>
              </> : <Text style={[styles.small, { color: muted }]}>{previewQuery.data.reason}</Text>}
              {previewQuery.data.excluded.length ? <Text style={[styles.small, { color: muted }]}>{previewQuery.data.excluded.length} linked activities excluded: {previewQuery.data.excluded.map((item) => `${item.title} (${item.reason})`).join('; ')}</Text> : null}
            </> : null}
            <Text style={[styles.small, { color: muted }]}>Using the suggestion copies the number. If evidence is required, save a draft and attach it under KPI result evidence before submitting.</Text>
          </View> : null}
          <View style={styles.field}>
            <Text style={[styles.small, { color: foreground }]}>Final actual result *</Text>
            {['binary', 'milestone'].includes(measurementType) ? <View style={styles.actions}>{[['true', 'Yes'], ['false', 'No']].map(([value, title]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: actual === value }} onPress={() => setActual(value)} style={[styles.choice, { borderColor: actual === value ? accent : border }]}><Text style={{ color: actual === value ? accent : foreground }}>{title}</Text></Pressable>)}</View> : <FluentInput value={actual} accessibilityLabel="Final actual result" onChangeText={setActual} keyboardType={['numeric', 'percentage', 'currency', 'duration'].includes(measurementType) ? 'decimal-pad' : 'default'} style={[styles.input, { borderColor: border, color: foreground, backgroundColor: surface }]} />}
          </View>
          <View style={styles.field}><Text style={[styles.small, { color: foreground }]}>Comments</Text><FluentInput value={comments} accessibilityLabel="Comments" onChangeText={setComments} multiline style={[styles.input, { borderColor: border, color: foreground, backgroundColor: surface }]} /></View>
          <View style={styles.actions}><FluentButton appearance="secondary" size="small" onPress={() => void saveResult(false)} loading={busy}>Save draft</FluentButton><FluentButton size="small" onPress={() => void saveResult(true)} loading={busy}>Submit to manager</FluentButton></View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 15 },
  heading: { gap: 6 },
  title: { fontSize: 23, fontWeight: '700' },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 12, lineHeight: 18 },
  large: { fontSize: 34, fontWeight: '800' },
  metric: { fontSize: 22, fontWeight: '700' },
  summary: { gap: 10 },
  targetPanel: { padding: 16, borderRadius: 14, gap: 10 },
  sidePanels: { flexDirection: 'row', gap: 10 },
  panel: { borderWidth: 1, borderRadius: 13, padding: 13, gap: 6, flex: 1 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  divider: { height: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' },
  field: { gap: 5 },
  input: { borderWidth: 1, minHeight: 44, paddingHorizontal: 11, paddingVertical: 9, fontSize: 14, textAlignVertical: 'top' },
  choice: { borderWidth: 1, paddingHorizontal: 16, paddingVertical: 10 },
  modalHeader: { padding: 12, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
