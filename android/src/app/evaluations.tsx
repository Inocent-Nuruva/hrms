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
  const waiting = rows.filter((row) => ['self_draft', 'self_returned'].includes(row.status));
  const finished = rows.filter((row) => row.status === 'finalized');
  const metrics = [
    ['Reviews', rows.length], ['Your action', waiting.length], ['Finished', finished.length],
  ] as const;
  return <SafeAreaView style={{ flex: 1, backgroundColor: background }}><MobileTopBar auth={auth} title="My Evaluations" showBackButton /><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={accent} />}>
    <Text style={[styles.title, { color: foreground }]}>My performance reviews</Text>
    <Text style={[styles.small, { color: muted }]}>See your review progress and complete any step waiting for you.</Text>
    {query.isLoading && <LoadingIndicator />}
    {query.isError && <View style={styles.empty}><Text style={{ color: foreground }}>Could not load your performance reviews.</Text><FluentButton appearance="secondary" onPress={() => void query.refetch()}>Retry</FluentButton></View>}
    {!query.isLoading && !query.isError && !rows.length && <View style={[styles.empty, { borderColor: border, backgroundColor: surface }]}><UserRoundCheck size={27} color={accent} /><Text style={[styles.name, { color: foreground }]}>No performance reviews yet</Text><Text style={[styles.small, { color: muted, textAlign: 'center' }]}>Your reviews will appear here when you are added to a review period.</Text></View>}
    {!query.isLoading && !query.isError && rows.length > 0 && <>
      <View style={styles.metrics}>{metrics.map(([title, value]) => <View key={title} style={[styles.metric, { borderColor: border, backgroundColor: surface }]}><Text style={[styles.small, { color: muted }]}>{title}</Text><Text style={[styles.metricValue, { color: foreground }]}>{value}</Text></View>)}</View>
      {rows.some((row) => row.deadlineInfo?.overdue) && <Text style={[styles.small, { color: COLORS.warning }]}>{rows.filter((row) => row.deadlineInfo?.overdue).length} review step(s) past due</Text>}
      <Text style={[styles.sectionTitle, { color: foreground }]}>Reviews ({rows.length})</Text>
      {[...rows].sort((a, b) => Number(['self_draft', 'self_returned'].includes(b.status)) - Number(['self_draft', 'self_returned'].includes(a.status)) || b.id - a.id).map((row) => <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`Open review ${row.id}`} onPress={() => router.push({ pathname: '/evaluations/[id]', params: { id: String(row.id) } })} style={[styles.card, { borderColor: border, backgroundColor: surface }]}><View style={styles.cardTop}><ClipboardCheck size={20} color={accent} /><Text style={[styles.name, { color: foreground, flex: 1 }]}>{row.cycle?.name ?? `Review period #${row.cycleId}`}</Text><ArrowUpRight size={17} color={accent} /></View><Text style={[styles.small, { color: muted }]}>Review #{row.id}</Text><View style={styles.cardBottom}><Text style={[styles.small, { color: ['self_draft', 'self_returned'].includes(row.status) ? accent : muted }]}>{evaluationStatus(row.status)}</Text><Text style={[styles.small, { color: muted }]}>{evaluationResponse(row)}</Text></View>{row.deadlineInfo?.dueDate && <Text style={[styles.small, { color: row.deadlineInfo.overdue ? COLORS.warning : muted }]}>Current step due {row.deadlineInfo.dueDate}</Text>}</Pressable>)}
    </>}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({ content: { padding: 16, paddingBottom: 36, gap: 12 }, title: { fontSize: 22, fontWeight: '700' }, small: { fontSize: 12, lineHeight: 18 }, sectionTitle: { fontSize: 16, fontWeight: '700', marginTop: 7 }, name: { fontSize: 15, fontWeight: '700' }, metrics: { flexDirection: 'row', gap: 8, marginTop: 8 }, metric: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 10, gap: 5 }, metricValue: { fontSize: 21, fontWeight: '700' }, card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 7 }, cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 }, cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, empty: { borderWidth: 1, borderRadius: 12, padding: 25, alignItems: 'center', gap: 8 } });
