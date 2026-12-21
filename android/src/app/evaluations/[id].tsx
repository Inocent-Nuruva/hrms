import { showFluentDialog } from '../../components/ui/fluent-dialog';
import React from 'react';
import { FluentInput } from '../../components/ui/fluent-input';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, ChevronDown, ChevronUp, ClipboardCheck, FileText, Flag, History, Lightbulb, MessageSquareText, Target, TriangleAlert, Trophy, UserRoundCheck } from 'lucide-react-native';
import { MobileTopBar } from '../../components/layout/MobileTopBar';
import { FluentText as Text } from '../../components/ui/fluent-text';
import { FluentButton } from '../../components/ui/fluent-button';
import { LoadingIndicator } from '../../components/ui/loading-indicator';
import { useAuth } from '../../hooks/useAuth';
import { useThemePreference } from '../../hooks/useThemePreference';
import { useAppAccent } from '../../hooks/useAppAccent';
import { api } from '../../lib/api';
import { COLORS } from '../../lib/config';
import { blankSelf, displayEvaluationValue, evaluationResponse, evaluationStatus, selfAssessment, selfFields, type Evaluation, type SelfAssessment } from '../../lib/evaluation-mobile';
import { numberText, percentText } from '../../lib/scorecard-mobile';

export default function EvaluationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const query = useQuery({ queryKey: ['myEvaluation', id], queryFn: () => api.getMyEvaluation(id), enabled: auth.isAuthenticated && !!id });
  const row = query.data as Evaluation | undefined;
  const [self, setSelf] = React.useState<SelfAssessment>(blankSelf);
  const [selfDirty, setSelfDirty] = React.useState(false);
  const [comment, setComment] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [deadlinesOpen, setDeadlinesOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  React.useEffect(() => { if (row && !selfDirty) setSelf(selfAssessment(row.selfData)); }, [row, selfDirty]);
  const editable = !!row && ['self_draft', 'self_returned'].includes(row.status);
  const competencies = row?.templateVersion?.config.competencies ?? [];
  const scale = row?.templateVersion?.config.scale ?? [];
  const apply = async (task: () => Promise<Record<string, unknown>>, title: string) => {
    setBusy(true);
    try {
      const result = await task();
      queryClient.setQueryData(['myEvaluation', id], result);
      setSelfDirty(false);
      await queryClient.invalidateQueries({ queryKey: ['myEvaluations'] });
      showFluentDialog(title);
    } catch (error) { showFluentDialog('Action could not be completed', error instanceof Error ? error.message : 'Try again.'); }
    finally { setBusy(false); }
  };
  const confirmSubmit = () => {
    if (!row) return;
    if (selfDirty) { showFluentDialog('Save your changes first', 'Save the latest self-assessment draft before submitting it to your manager.'); return; }
    showFluentDialog('Submit self-assessment?', 'Your saved draft will be sent to your manager for review.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Submit', onPress: () => void apply(() => api.submitMyEvaluation(row.id, row.rowVersion), 'Self-assessment submitted') },
    ]);
  };
  const confirmAcknowledgement = (status: 'acknowledged' | 'disputed') => {
    if (!row) return;
    const disputed = status === 'disputed';
    showFluentDialog(disputed ? 'Record your disagreement?' : 'Acknowledge receipt?', disputed ? 'Your concern will be recorded. The approved result will remain unchanged.' : 'This confirms receipt of the evaluation, not agreement with it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: disputed ? 'Record concern' : 'Acknowledge', onPress: () => void apply(() => api.acknowledgeMyEvaluation(row.id, status, comment.trim() || undefined), disputed ? 'Concern recorded' : 'Receipt acknowledged') },
    ]);
  };
  const info = (title: string, value: string) => <View style={styles.infoRow}><Text style={[styles.small, { color: muted }]}>{title}</Text><Text style={[styles.body, { color: foreground, flex: 1, textAlign: 'right' }]}>{value}</Text></View>;
  const section = (title: string, children: React.ReactNode, Icon?: typeof FileText) => <View style={[styles.section, { borderTopColor: border }]}><View style={styles.sectionHeading}>{Icon && <Icon size={19} color={accent} />}<Text style={[styles.sectionTitle, { color: foreground }]}>{title}</Text></View>{children}</View>;
  const selfIcons = { achievements: Trophy, challenges: TriangleAlert, observations: Lightbulb, developmentNeeds: Target, futureGoals: Flag, comments: MessageSquareText };
  const labelForKey = (key: string) => evaluationStatus(key.replace(/([a-z])([A-Z])/g, '$1_$2'));
  const selfSection = row ? section('Your self-assessment', <>
    <Text style={[styles.small, { color: muted }]}>{editable ? 'Describe your work, then save a draft before submitting it for manager review.' : 'Submitted to your manager · Read only'}</Text>
    <View style={styles.fieldList}>{selfFields.map(([key, label], index) => { const Icon = selfIcons[key]; return <View key={key} style={[styles.detailRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border }]}><Icon size={17} color={accent} style={styles.detailIcon} /><View style={{ flex: 1, gap: 4 }}><Text style={[styles.small, { color: muted }]}>{label}</Text>{editable ? <FluentInput accessibilityLabel={label} value={self[key]} onChangeText={(value) => { setSelfDirty(true); setSelf((current) => ({ ...current, [key]: value })); }} multiline textAlignVertical="top" placeholder={`Enter ${label.toLowerCase()}`} placeholderTextColor={muted} style={[styles.textArea, { borderColor: border, color: foreground, backgroundColor: surface }]} /> : <Text style={[styles.body, { color: self[key] ? foreground : muted }]}>{self[key] || 'Not provided'}</Text>}</View></View>; })}</View>
    {competencies.length > 0 && <View style={styles.subsection}><View style={styles.inline}><UserRoundCheck size={17} color={accent} /><Text style={[styles.bodyStrong, { color: foreground }]}>Competency reflection</Text></View><View style={styles.fieldList}>{competencies.map((competency, index) => { const selected = self.competencyRatings[competency.code]; const rating = scale.find((point) => point.value === selected)?.label ?? 'No self rating'; return <View key={competency.code} style={[styles.competencyRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border }]}><View style={{ flex: 1, gap: 3 }}><Text style={[styles.bodyStrong, { color: foreground }]}>{competency.name}</Text>{competency.description && <Text style={[styles.small, { color: muted }]}>{competency.description}</Text>}{!editable && <Text style={[styles.small, { color: selected === undefined ? muted : accent }]}>{rating}</Text>}</View>{editable && <View style={styles.choices}>{scale.map((option) => <Pressable key={option.value} accessibilityRole="button" accessibilityLabel={`${competency.name}: ${option.label}`} accessibilityState={{ selected: selected === option.value }} onPress={() => { setSelfDirty(true); setSelf((current) => ({ ...current, competencyRatings: { ...current.competencyRatings, [competency.code]: option.value } })); }} style={[styles.choice, { borderColor: selected === option.value ? accent : border, backgroundColor: selected === option.value ? accent + '18' : surface }]}><Text style={[styles.small, { color: selected === option.value ? accent : foreground }]}>{option.value} · {option.label}</Text></Pressable>)}</View>}</View>; })}</View></View>}
    {editable && <View style={styles.actions}><FluentButton appearance="secondary" size="small" loading={busy} onPress={() => void apply(() => api.saveMyEvaluation(row.id, row.rowVersion, self), 'Self-assessment saved')}>Save draft</FluentButton><FluentButton size="small" loading={busy} disabled={!row.selfData || selfDirty} onPress={confirmSubmit}>Submit to manager</FluentButton></View>}
    {editable && (!row.selfData || selfDirty) && <Text style={[styles.small, { color: muted }]}>Save your latest draft to enable submission.</Text>}
  </>, FileText) : null;
  const kpiSection = row ? section('Approved KPI performance', <><Text style={[styles.small, { color: muted }]}>Approved KPI results remain separate from the self-assessment and manager review.</Text><View style={styles.summary}><View><Text style={[styles.small, { color: muted }]}>Score</Text><Text style={[styles.summaryValue, { color: accent }]}>{row.scorecard?.overallScore == null ? 'Awaiting approved data' : percentText(row.scorecard.overallScore)}</Text></View><View><Text style={[styles.small, { color: muted }]}>Completeness</Text><Text style={[styles.summaryValue, { color: foreground }]}>{row.scorecard?.completenessPercent == null ? '—' : percentText(row.scorecard.completenessPercent)}</Text></View></View>{row.scorecard?.rating && <Text style={[styles.body, { color: foreground }]}>Rating: {row.scorecard.rating}</Text>}{row.scorecard?.entries.map((entry, index) => <View key={`${entry.kpiName}-${index}`} style={[styles.kpi, { borderColor: border, backgroundColor: surface }]}><View style={styles.kpiHeader}><Text style={[styles.bodyStrong, { color: foreground, flex: 1 }]}>{entry.kpiName}</Text><Text style={[styles.small, { color: accent }]}>{evaluationStatus(entry.status)}</Text></View>{info('Target', displayEvaluationValue(entry.target))}{info('Approved actual', displayEvaluationValue(entry.actual))}{info('Achievement', percentText(entry.achievement))}{info('Weighted score', numberText(entry.weightedScore, true))}</View>)}{row.status === 'finalized' && <Text style={[styles.small, { color: muted }]}>This is the finalized review. Later live scorecard corrections do not change its historical result.</Text>}</>) : null;
  const managerFields = row?.managerData ? Object.entries(row.managerData).filter(([key]) => key !== 'competencyRatings') : [];
  const managerRatings = row?.managerData?.competencyRatings && typeof row.managerData.competencyRatings === 'object' ? Object.entries(row.managerData.competencyRatings as Record<string, unknown>) : [];
  const managerSection = row ? section('Manager assessment', <>
    {managerFields.length ? <View style={styles.fieldList}>{managerFields.map(([key, value], index) => <View key={key} style={[styles.detailRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border }]}><MessageSquareText size={17} color={accent} style={styles.detailIcon} /><View style={{ flex: 1, gap: 4 }}><Text style={[styles.small, { color: muted }]}>{labelForKey(key)}</Text><Text style={[styles.body, { color: foreground }]}>{displayEvaluationValue(value)}</Text></View></View>)}</View> : <Text style={[styles.small, { color: muted }]}>Manager review has not been recorded yet.</Text>}
    {managerRatings.length > 0 && <View style={styles.subsection}><View style={styles.inline}><UserRoundCheck size={17} color={accent} /><Text style={[styles.bodyStrong, { color: foreground }]}>Manager competency ratings</Text></View><View style={styles.fieldList}>{managerRatings.map(([code, value], index) => <View key={code} style={[styles.ratingRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border }]}><Text style={[styles.small, { color: muted, flex: 1 }]}>{competencies.find((item) => item.code === code)?.name ?? code}</Text><Text style={[styles.small, { color: foreground, flex: 1, textAlign: 'right' }]}>{scale.find((point) => point.value === Number(value))?.label ?? displayEvaluationValue(value)}</Text></View>)}</View></View>}
    {row.hrComment && <View style={[styles.note, { borderLeftColor: accent, backgroundColor: surface }]}><Text style={[styles.small, { color: muted }]}>HR comment</Text><Text style={[styles.body, { color: foreground }]}>{row.hrComment}</Text></View>}
  </>, MessageSquareText) : null;
  const historyEvents = row?.history ?? [];
  const visibleHistory = historyOpen ? historyEvents : historyEvents.slice(-3);
  const historySection = row ? section('Evaluation history', <>
    {historyEvents.length > 3 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: historyOpen }} onPress={() => setHistoryOpen((open) => !open)} style={styles.historyToggle}><Text style={[styles.small, { color: accent, fontWeight: '700' }]}>{historyOpen ? 'Show recent events' : `Show all ${historyEvents.length} events`}</Text>{historyOpen ? <ChevronUp size={16} color={accent} /> : <ChevronDown size={16} color={accent} />}</Pressable>}
    {visibleHistory.length ? visibleHistory.map((event, index) => <View key={event.id} style={[styles.historyRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border }]}><View style={[styles.historyMarker, { backgroundColor: accent + '18' }]}><CalendarDays size={15} color={accent} /></View><View style={{ flex: 1, gap: 3 }}><Text style={[styles.bodyStrong, { color: foreground }]}>{evaluationStatus(event.action)}</Text><Text style={[styles.small, { color: muted }]}>{new Date(event.createdAt).toLocaleString()}</Text>{event.details?.comment ? <Text style={[styles.small, { color: muted }]}>{String(event.details.comment)}</Text> : null}</View></View>) : <Text style={[styles.small, { color: muted }]}>No history yet.</Text>}
  </>, History) : null;
  return <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={['bottom']}><MobileTopBar auth={auth} title="Performance review" showBackButton /><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={accent} />}>
    {query.isLoading && <LoadingIndicator screen />}
    {query.isError && <View style={styles.empty}><Text style={{ color: foreground }}>Could not load this performance review.</Text><FluentButton appearance="secondary" onPress={() => void query.refetch()}>Retry</FluentButton></View>}
    {row && <>
      <View style={styles.header}><ClipboardCheck size={22} color={accent} /><View style={{ flex: 1 }}><Text style={[styles.title, { color: foreground }]}>{row.cycle?.name ?? `Review period #${row.cycleId}`}</Text><Text style={[styles.small, { color: muted }]}>Review #{row.id}</Text></View></View>
      <View style={[styles.identity, { borderColor: border }]}>{info('Stage', evaluationStatus(row.status))}{row.status === 'finalized' && info('Your response', evaluationResponse(row))}{row.deadlineInfo?.stage && info('Current action', `${evaluationStatus(row.deadlineInfo.stage)}${row.deadlineInfo.dueDate ? ` · due ${row.deadlineInfo.dueDate}` : ''}${row.deadlineInfo.overdue ? ' · Past due' : ''}`)}{info('Reviewer', `Employee #${row.managerEmployeeId}`)}<Pressable accessibilityRole="button" accessibilityState={{ expanded: deadlinesOpen }} onPress={() => setDeadlinesOpen((open) => !open)} style={[styles.deadlineToggle, { borderTopColor: border }]}><Text style={[styles.small, { color: accent, fontWeight: '700' }]}>Review deadlines</Text>{deadlinesOpen ? <ChevronUp size={16} color={accent} /> : <ChevronDown size={16} color={accent} />}</Pressable>{deadlinesOpen && <View style={styles.deadlineList}>{info('Self', row.cycle?.selfDeadline ?? 'Not configured')}{info('Manager', row.cycle?.managerDeadline ?? 'Not configured')}{info('HR', row.cycle?.hrDeadline ?? 'Not configured')}{info('Acknowledgement', row.cycle?.ackDeadline ?? 'Not configured')}</View>}</View>
      {row.status === 'finalized' && !row.ackStatus && section('Acknowledge receipt', <><Text style={[styles.small, { color: muted }]}>Acknowledgement confirms receipt, not agreement. Recording a concern preserves the approved result.</Text><FluentInput accessibilityLabel="Acknowledgement comment" value={comment} onChangeText={setComment} multiline textAlignVertical="top" placeholder="Comment (optional)" placeholderTextColor={muted} style={[styles.textArea, { borderColor: border, color: foreground, backgroundColor: surface }]} /><View style={styles.actions}><FluentButton appearance="secondary" size="small" loading={busy} onPress={() => confirmAcknowledgement('disputed')}>Record concern</FluentButton><FluentButton size="small" loading={busy} onPress={() => confirmAcknowledgement('acknowledged')}>Acknowledge receipt</FluentButton></View></>)}
      {editable ? selfSection : kpiSection}
      {editable ? kpiSection : selfSection}
      {managerSection}
      {row.ackStatus && section('Your response', <><View style={styles.inline}><CheckCircle2 size={17} color={accent} /><Text style={[styles.body, { color: foreground }]}>{evaluationResponse(row)}</Text></View>{row.ackComment && <Text style={[styles.body, { color: muted }]}>{row.ackComment}</Text>}</>)}
      {historySection}
    </>}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 38, gap: 13 },
  header: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 4 },
  small: { fontSize: 12, lineHeight: 18 },
  body: { fontSize: 14, lineHeight: 21 },
  bodyStrong: { fontSize: 14, lineHeight: 21, fontWeight: '700' },
  identity: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10, gap: 7 },
  infoRow: { flexDirection: 'row', gap: 10, justifyContent: 'space-between', alignItems: 'flex-start' },
  deadlineToggle: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 9, marginTop: 3, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  deadlineList: { gap: 7, paddingBottom: 3 },
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 13, gap: 11 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  fieldList: { gap: 0 },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10 },
  detailIcon: { marginTop: 1 },
  subsection: { gap: 6, marginTop: 4 },
  competencyRow: { gap: 5, paddingVertical: 9 },
  ratingRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 9 },
  note: { borderLeftWidth: 2, padding: 10, gap: 4 },
  historyToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5 },
  historyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 9 },
  historyMarker: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  summary: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  summaryValue: { fontSize: 19, fontWeight: '700', marginTop: 4 },
  kpi: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 11, padding: 12, gap: 8 },
  kpiHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  field: { gap: 6 },
  textArea: { minHeight: 78, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 9, fontSize: 14 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  choice: { borderWidth: 1, paddingHorizontal: 9, paddingVertical: 7 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  event: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 9, gap: 3 },
  empty: { alignItems: 'center', gap: 10, padding: 24 },
});
