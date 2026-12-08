import React from 'react';
import { FluentInput } from '../../components/ui/fluent-input';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, ClipboardCheck } from 'lucide-react-native';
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
  const [comment, setComment] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (row) setSelf(selfAssessment(row.selfData)); }, [row]);
  const editable = !!row && ['self_draft', 'self_returned'].includes(row.status);
  const competencies = row?.templateVersion?.config.competencies ?? [];
  const scale = row?.templateVersion?.config.scale ?? [];
  const apply = async (task: () => Promise<Record<string, unknown>>, title: string) => {
    setBusy(true);
    try {
      const result = await task();
      queryClient.setQueryData(['myEvaluation', id], result);
      await queryClient.invalidateQueries({ queryKey: ['myEvaluations'] });
      Alert.alert(title);
    } catch (error) { Alert.alert('Action could not be completed', error instanceof Error ? error.message : 'Try again.'); }
    finally { setBusy(false); }
  };
  const confirmSubmit = () => {
    if (!row) return;
    Alert.alert('Submit self-assessment?', 'Your saved draft will be sent to your manager for review.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Submit', onPress: () => void apply(() => api.submitMyEvaluation(row.id, row.rowVersion), 'Self-assessment submitted') },
    ]);
  };
  const confirmAcknowledgement = (status: 'acknowledged' | 'disputed') => {
    if (!row) return;
    const disputed = status === 'disputed';
    Alert.alert(disputed ? 'Record your disagreement?' : 'Acknowledge receipt?', disputed ? 'Your concern will be recorded. The approved result will remain unchanged.' : 'This confirms receipt of the evaluation, not agreement with it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: disputed ? 'Record concern' : 'Acknowledge', onPress: () => void apply(() => api.acknowledgeMyEvaluation(row.id, status, comment.trim() || undefined), disputed ? 'Concern recorded' : 'Receipt acknowledged') },
    ]);
  };
  const info = (title: string, value: string) => <View style={styles.infoRow}><Text style={[styles.small, { color: muted }]}>{title}</Text><Text style={[styles.body, { color: foreground, flex: 1, textAlign: 'right' }]}>{value}</Text></View>;
  const section = (title: string, children: React.ReactNode) => <View style={[styles.section, { borderTopColor: border }]}><Text style={[styles.sectionTitle, { color: foreground }]}>{title}</Text>{children}</View>;
  return <SafeAreaView style={{ flex: 1, backgroundColor: background }}><MobileTopBar auth={auth} title="Performance review" showBackButton /><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={accent} />}>
    {query.isLoading && <LoadingIndicator />}
    {query.isError && <View style={styles.empty}><Text style={{ color: foreground }}>Could not load this performance review.</Text><FluentButton appearance="secondary" onPress={() => void query.refetch()}>Retry</FluentButton></View>}
    {row && <>
      <View style={styles.header}><ClipboardCheck size={22} color={accent} /><View style={{ flex: 1 }}><Text style={[styles.title, { color: foreground }]}>Performance evaluation #{row.id}</Text><Text style={[styles.small, { color: muted }]}>{row.cycle?.name ?? `Review period #${row.cycleId}`}</Text></View></View>
      <View style={[styles.identity, { borderColor: border, backgroundColor: surface }]}>{info('Stage', evaluationStatus(row.status))}{info('Employee response', evaluationResponse(row))}{row.deadlineInfo?.stage && info('Current action', `${evaluationStatus(row.deadlineInfo.stage)}${row.deadlineInfo.dueDate ? ` · due ${row.deadlineInfo.dueDate}` : ''}${row.deadlineInfo.overdue ? ' · Past due' : ''}`)}{info('Reviewer', `Employee #${row.managerEmployeeId}`)}{info('Self deadline', row.cycle?.selfDeadline ?? 'Not configured')}{info('Manager deadline', row.cycle?.managerDeadline ?? 'Not configured')}{info('HR deadline', row.cycle?.hrDeadline ?? 'Not configured')}{info('Acknowledgement deadline', row.cycle?.ackDeadline ?? 'Not configured')}</View>
      {section('Approved KPI performance', <><Text style={[styles.small, { color: muted }]}>Approved KPI results remain separate from the self-assessment and manager review.</Text><View style={styles.summary}><View><Text style={[styles.small, { color: muted }]}>Score</Text><Text style={[styles.summaryValue, { color: accent }]}>{row.scorecard?.overallScore == null ? 'Awaiting approved data' : percentText(row.scorecard.overallScore)}</Text></View><View><Text style={[styles.small, { color: muted }]}>Completeness</Text><Text style={[styles.summaryValue, { color: foreground }]}>{row.scorecard?.completenessPercent == null ? '—' : percentText(row.scorecard.completenessPercent)}</Text></View></View>{row.scorecard?.rating && <Text style={[styles.body, { color: foreground }]}>Rating: {row.scorecard.rating}</Text>}{row.scorecard?.entries.map((entry, index) => <View key={`${entry.kpiName}-${index}`} style={[styles.kpi, { borderColor: border, backgroundColor: surface }]}><View style={styles.kpiHeader}><Text style={[styles.bodyStrong, { color: foreground, flex: 1 }]}>{entry.kpiName}</Text><Text style={[styles.small, { color: accent }]}>{evaluationStatus(entry.status)}</Text></View>{info('Target', displayEvaluationValue(entry.target))}{info('Approved actual', displayEvaluationValue(entry.actual))}{info('Achievement', percentText(entry.achievement))}{info('Weighted score', numberText(entry.weightedScore, true))}</View>)}{row.status === 'finalized' && <Text style={[styles.small, { color: muted }]}>This is the finalized review. Later live scorecard corrections do not change its historical result.</Text>}</>)}
      {section('Your self-assessment', <><Text style={[styles.small, { color: muted }]}>{editable ? 'Describe your work, then save a draft before submitting it for manager review.' : 'Your submitted assessment is read only at this stage.'}</Text>{selfFields.map(([key, label]) => <View key={key} style={styles.field}><Text style={[styles.small, { color: foreground }]}>{label}</Text>{editable ? <FluentInput accessibilityLabel={label} value={self[key]} onChangeText={(value) => setSelf((current) => ({ ...current, [key]: value }))} multiline textAlignVertical="top" placeholder={`Enter ${label.toLowerCase()}`} placeholderTextColor={muted} style={[styles.textArea, { borderColor: border, color: foreground, backgroundColor: surface }]} /> : <Text style={[styles.body, { color: self[key] ? foreground : muted }]}>{self[key] || 'Not provided'}</Text>}</View>)}{competencies.length > 0 && <View style={{ gap: 12 }}><Text style={[styles.bodyStrong, { color: foreground }]}>Competency reflection</Text>{competencies.map((competency) => { const selected = self.competencyRatings[competency.code]; return <View key={competency.code} style={styles.field}><Text style={[styles.body, { color: foreground }]}>{competency.name}</Text>{competency.description && <Text style={[styles.small, { color: muted }]}>{competency.description}</Text>}{editable ? <View style={styles.choices}>{scale.map((option) => <Pressable key={option.value} accessibilityRole="button" accessibilityLabel={`${competency.name}: ${option.label}`} accessibilityState={{ selected: selected === option.value }} onPress={() => setSelf((current) => ({ ...current, competencyRatings: { ...current.competencyRatings, [competency.code]: option.value } }))} style={[styles.choice, { borderColor: selected === option.value ? accent : border, backgroundColor: selected === option.value ? accent + '18' : surface }]}><Text style={[styles.small, { color: selected === option.value ? accent : foreground }]}>{option.value} · {option.label}</Text></Pressable>)}</View> : <Text style={[styles.small, { color: selected === undefined ? muted : foreground }]}>{scale.find((point) => point.value === selected)?.label ?? 'No self rating'}</Text>}</View>; })}</View>}{editable && <View style={styles.actions}><FluentButton appearance="secondary" size="small" loading={busy} onPress={() => void apply(() => api.saveMyEvaluation(row.id, row.rowVersion, self), 'Self-assessment saved')}>Save draft</FluentButton><FluentButton size="small" loading={busy} disabled={!row.selfData} onPress={confirmSubmit}>Submit to manager</FluentButton></View>}{editable && !row.selfData && <Text style={[styles.small, { color: muted }]}>Save your draft to enable submission.</Text>}</>)}
      {section('Manager assessment', <>{row.managerData ? Object.entries(row.managerData).filter(([key]) => key !== 'competencyRatings').map(([key, value]) => <View key={key} style={styles.field}><Text style={[styles.small, { color: muted }]}>{evaluationStatus(key)}</Text><Text style={[styles.body, { color: foreground }]}>{displayEvaluationValue(value)}</Text></View>) : <Text style={[styles.small, { color: muted }]}>Manager review has not been recorded yet.</Text>}{typeof row.managerData?.competencyRatings === 'object' && row.managerData.competencyRatings !== null && <View style={{ gap: 7 }}><Text style={[styles.bodyStrong, { color: foreground }]}>Manager competency ratings</Text>{Object.entries(row.managerData.competencyRatings as Record<string, unknown>).map(([code, value]) => info(competencies.find((item) => item.code === code)?.name ?? code, scale.find((point) => point.value === Number(value))?.label ?? displayEvaluationValue(value)))}</View>}{row.hrComment && <Text style={[styles.body, { color: muted }]}>HR comment: {row.hrComment}</Text>}</>)}
      {row.status === 'finalized' && !row.ackStatus && section('Acknowledge receipt', <><Text style={[styles.small, { color: muted }]}>Acknowledgement confirms receipt, not agreement. Recording a concern preserves the approved result.</Text><FluentInput accessibilityLabel="Acknowledgement comment" value={comment} onChangeText={setComment} multiline textAlignVertical="top" placeholder="Comment (optional)" placeholderTextColor={muted} style={[styles.textArea, { borderColor: border, color: foreground, backgroundColor: surface }]} /><View style={styles.actions}><FluentButton appearance="secondary" size="small" loading={busy} onPress={() => confirmAcknowledgement('disputed')}>Record concern</FluentButton><FluentButton size="small" loading={busy} onPress={() => confirmAcknowledgement('acknowledged')}>Acknowledge receipt</FluentButton></View></>)}
      {row.ackStatus && section('Your response', <><View style={styles.inline}><CheckCircle2 size={17} color={accent} /><Text style={[styles.body, { color: foreground }]}>{evaluationResponse(row)}</Text></View>{row.ackComment && <Text style={[styles.body, { color: muted }]}>{row.ackComment}</Text>}</>)}
      {section('Evaluation history', row.history?.length ? row.history.map((event) => <View key={event.id} style={[styles.event, { borderBottomColor: border }]}><View style={styles.inline}><CalendarDays size={15} color={accent} /><Text style={[styles.small, { color: muted }]}>{new Date(event.createdAt).toLocaleString()}</Text></View><Text style={[styles.body, { color: foreground }]}>{evaluationStatus(event.action)}</Text>{event.details?.comment ? <Text style={[styles.small, { color: muted }]}>{String(event.details.comment)}</Text> : null}</View>) : <Text style={[styles.small, { color: muted }]}>No history yet.</Text>)}
    </>}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({ content: { padding: 16, paddingBottom: 38, gap: 15 }, header: { flexDirection: 'row', gap: 9, alignItems: 'flex-start' }, title: { fontSize: 20, fontWeight: '700', marginBottom: 4 }, small: { fontSize: 12, lineHeight: 18 }, body: { fontSize: 14, lineHeight: 21 }, bodyStrong: { fontSize: 14, lineHeight: 21, fontWeight: '700' }, identity: { borderWidth: 1, borderRadius: 12, padding: 13, gap: 9 }, infoRow: { flexDirection: 'row', gap: 10, justifyContent: 'space-between', alignItems: 'flex-start' }, section: { borderTopWidth: 1, paddingTop: 14, gap: 12 }, sectionTitle: { fontSize: 16, fontWeight: '700' }, summary: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 }, summaryValue: { fontSize: 19, fontWeight: '700', marginTop: 4 }, kpi: { borderWidth: 1, borderRadius: 11, padding: 12, gap: 8 }, kpiHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, field: { gap: 6 }, textArea: { minHeight: 78, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 9, fontSize: 14 }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, choice: { borderWidth: 1, paddingHorizontal: 9, paddingVertical: 7 }, actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }, inline: { flexDirection: 'row', alignItems: 'center', gap: 6 }, event: { borderBottomWidth: 1, paddingBottom: 9, gap: 3 }, empty: { alignItems: 'center', gap: 10, padding: 24 } });
