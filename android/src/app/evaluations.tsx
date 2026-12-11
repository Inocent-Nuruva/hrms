import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, ClipboardCheck, UserRoundCheck } from 'lucide-react-native';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentText as Text } from '../components/ui/fluent-text';
import { FluentButton } from '../components/ui/fluent-button';
import { LoadingIndicator } from '../components/ui/loading-indicator';
import { useAuth } from '../hooks/useAuth';
import { useThemePreference } from '../hooks/useThemePreference';
import { useAppAccent } from '../hooks/useAppAccent';
import { api } from '../lib/api';
import { COLORS } from '../lib/config';
import { evaluationResponse, evaluationStatus, type Evaluation } from '../lib/evaluation-mobile';

export default function MyEvaluationsScreen() {
  const auth = useAuth();
  const router = useRouter();
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const query = useQuery({ queryKey: ['myEvaluations'], queryFn: api.listMyEvaluations, enabled: auth.isAuthenticated });
  const rows = (query.data ?? []) as Evaluation[];
  const needsAction = (row: Evaluation) => ['self_draft', 'self_returned'].includes(row.status) || (row.status === 'finalized' && !row.ackStatus);
  const waiting = rows.filter(needsAction);
  const other = rows.filter((row) => !needsAction(row));
  const finished = rows.filter((row) => row.status === 'finalized');
  const metrics = [
    ['Reviews', rows.length], ['Your action', waiting.length], ['Finished', finished.length],
  ] as const;
  const renderReview = (row: Evaluation) => {
    const action = needsAction(row);
    const statusColor = row.status === 'self_returned' || row.deadlineInfo?.overdue ? COLORS.warning : row.status === 'finalized' && row.ackStatus ? COLORS.success : action ? accent : muted;
    return <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`Open ${row.cycle?.name ?? `review period ${row.cycleId}`}, ${evaluationStatus(row.status)}`} onPress={() => router.push({ pathname: '/evaluations/[id]', params: { id: String(row.id) } })} style={({ pressed }) => [styles.row, { borderBottomColor: border, backgroundColor: pressed ? (isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant) : surface }]}>
      <ClipboardCheck size={19} color={accent} style={styles.rowIcon} />
      <View style={styles.rowBody}><Text style={[styles.name, { color: foreground }]} numberOfLines={2}>{row.cycle?.name ?? `Review period #${row.cycleId}`}</Text><Text style={[styles.small, { color: muted }]}>Review #{row.id}</Text><View style={styles.rowMeta}><Text style={[styles.status, { color: statusColor }]}>{row.status === 'finalized' && !row.ackStatus ? 'Acknowledge receipt' : evaluationStatus(row.status)}</Text>{row.status === 'finalized' && row.ackStatus ? <Text style={[styles.small, { color: muted }]}>· {evaluationResponse(row)}</Text> : null}</View>{row.deadlineInfo?.dueDate && action ? <Text style={[styles.small, { color: row.deadlineInfo.overdue ? COLORS.warning : muted }]}>Due {row.deadlineInfo.dueDate}{row.deadlineInfo.overdue ? ' · Past due' : ''}</Text> : null}</View>
      <ArrowUpRight size={17} color={muted} style={styles.rowArrow} />
    </Pressable>;
  };
  const section = (title: string, items: Evaluation[]) => items.length ? <View style={styles.section}><Text style={[styles.sectionTitle, { color: foreground }]}>{title} · {items.length}</Text><View style={[styles.list, { borderColor: border, backgroundColor: surface }]}>{items.map(renderReview)}</View></View> : null;
  return <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={['bottom']}><MobileTopBar auth={auth} title="My Evaluations" /><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={accent} />}>
    {query.isLoading && <LoadingIndicator screen />}
    {query.isError && <View style={styles.empty}><Text style={{ color: foreground }}>Could not load your performance reviews.</Text><FluentButton appearance="secondary" onPress={() => void query.refetch()}>Retry</FluentButton></View>}
    {!query.isLoading && !query.isError && !rows.length && <View style={[styles.empty, { borderColor: border, backgroundColor: surface }]}><UserRoundCheck size={27} color={accent} /><Text style={[styles.name, { color: foreground }]}>No performance reviews yet</Text><Text style={[styles.small, { color: muted, textAlign: 'center' }]}>Your reviews will appear here when you are added to a review period.</Text></View>}
    {!query.isLoading && !query.isError && rows.length > 0 && <>
      <View style={[styles.metrics, { borderColor: border }]}>{metrics.map(([title, value]) => <View key={title} style={styles.metric}><Text style={[styles.small, { color: muted }]}>{title}</Text><Text style={[styles.metricValue, { color: title === 'Your action' && value ? accent : foreground }]}>{value}</Text></View>)}</View>
      {waiting.some((row) => row.deadlineInfo?.overdue) && <Text style={[styles.small, { color: COLORS.warning }]}>{waiting.filter((row) => row.deadlineInfo?.overdue).length} step(s) waiting for you are past due</Text>}
      {section('Your action', waiting)}
      {section(waiting.length ? 'Other reviews' : 'Reviews', other)}
    </>}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 36, gap: 12 },
  small: { fontSize: 12, lineHeight: 18 },
  section: { gap: 9 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  name: { fontSize: 15, fontWeight: '700' },
  metrics: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  metric: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, gap: 3 },
  metricValue: { fontSize: 19, fontWeight: '700' },
  list: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  rowIcon: { marginTop: 2 },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  rowMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  rowArrow: { marginTop: 2 },
  status: { fontSize: 12, fontWeight: '700' },
  empty: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 25, alignItems: 'center', gap: 8 },
});
