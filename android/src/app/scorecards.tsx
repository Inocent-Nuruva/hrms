import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, CheckCircle2, ClipboardCheck, LayoutGrid, List } from 'lucide-react-native';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { ScorecardRing } from '../components/kpi/ScorecardRing';
import { FluentText as Text } from '../components/ui/fluent-text';
import { FluentButton } from '../components/ui/fluent-button';
import { LoadingIndicator } from '../components/ui/loading-indicator';
import { useAuth } from '../hooks/useAuth';
import { useThemePreference } from '../hooks/useThemePreference';
import { useAppAccent } from '../hooks/useAppAccent';
import { api } from '../lib/api';
import { COLORS } from '../lib/config';
import { displayScorecard, scoreNumber, visibleScorecards, type Scorecard } from '../lib/scorecard-mobile';

export default function MyScorecardsScreen() {
  const auth = useAuth();
  const router = useRouter();
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const tint = isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant;
  const query = useQuery({ queryKey: ['myScorecards'], queryFn: api.listMyScorecards, enabled: auth.isAuthenticated });
  const cards = (query.data ?? []) as Scorecard[];
  const [view, setView] = React.useState<'grid' | 'list'>('grid');
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const current = visibleScorecards(cards, today);
  const active = current.some((card) => card.period?.startDate && card.period?.endDate && card.period.startDate <= today && today <= card.period.endDate);
  const ids = new Set(current.map((card) => card.id));
  const history = cards.filter((card) => !ids.has(card.id)).sort((a, b) => (b.period?.endDate ?? '').localeCompare(a.period?.endDate ?? '') || b.id - a.id);
  const open = (card: Scorecard) => router.push({ pathname: '/scorecards/[id]', params: { id: String(card.id) } });
  const renderCard = (card: Scorecard) => {
    const item = displayScorecard(card);
    return <Pressable key={card.id} accessibilityRole="button" accessibilityLabel={`View ${item.name}`} onPress={() => open(card)} style={[styles.card, { backgroundColor: surface, borderColor: border }]}>
      <View style={styles.top}><ClipboardCheck color={accent} size={20} /><Text style={[styles.period, { color: muted }]} numberOfLines={2}>{item.period}</Text><Text style={[styles.status, { color: item.status === 'scored' ? COLORS.success : muted }]}>{item.status.replace(/_/g, ' ')}</Text></View>
      <Text style={[styles.name, { color: foreground }]}>{item.name}</Text>
      {!!item.secondary && <Text style={[styles.small, { color: muted }]}>{item.secondary}</Text>}
      <View style={[styles.scorePanel, { backgroundColor: tint }]}><View style={{ flex: 1 }}><Text style={[styles.small, { color: muted }]}>{card.currentVersion.mode === 'strategic' ? 'Overall score' : 'Live approved score'}</Text><Text style={[styles.score, { color: accent }]}>{item.score}</Text></View>{card.currentVersion.mode === 'weighted' && scoreNumber(card.overallScore) !== null && scoreNumber(card.overallScore)! >= 0 && scoreNumber(card.overallScore)! <= 100 ? <><ScorecardRing value={item.scoreValue} color={accent} track={border} /><View style={[styles.track, { backgroundColor: border }]}><View style={[styles.fill, { backgroundColor: accent, width: `${item.scoreValue}%` }]} /></View></> : null}{card.currentVersion.mode === 'weighted' && scoreNumber(card.overallScore) !== null && (scoreNumber(card.overallScore)! < 0 || scoreNumber(card.overallScore)! > 100) ? <Text style={[styles.small, { color: muted }]}>Score outside the progress range</Text> : null}</View>
      <View style={styles.metrics}><View style={[styles.metricCell, { borderRightColor: border, borderRightWidth: 1 }]}><Text style={[styles.small, { color: muted }]}>{card.currentVersion.mode === 'strategic' ? 'Approved results' : 'Data completeness'}</Text><View style={styles.metricValue}><Text style={[styles.metric, { color: foreground }]}>{item.completeness}</Text>{item.isComplete && <CheckCircle2 size={15} color={COLORS.success} />}</View><View style={[styles.track, { backgroundColor: border }]}><View style={[styles.fill, { backgroundColor: COLORS.success, width: `${item.completenessValue}%` }]} /></View></View><View style={styles.metricCell}><Text style={[styles.small, { color: muted }]}>KPIs included</Text><Text style={[styles.metric, { color: foreground }]}>{item.count}</Text><Text style={[styles.small, { color: muted }]}>Indicators</Text></View></View>
      <View style={[styles.footer, { borderTopColor: border }]}><Text style={[styles.small, { color: muted }]}>#{String(card.id).padStart(3, '0')} · V{card.currentVersion.version}</Text><View style={styles.link}><Text style={[styles.small, { color: accent }]}>View scorecard</Text><ArrowUpRight size={15} color={accent} /></View></View>
    </Pressable>;
  };
  const renderRow = (card: Scorecard) => {
    const item = displayScorecard(card);
    return <Pressable key={card.id} accessibilityRole="button" accessibilityLabel={`View ${item.name}`} onPress={() => open(card)} style={[styles.row, { borderBottomColor: border }]}><View style={{ flex: 1, minWidth: 0 }}><Text style={[styles.name, { color: foreground }]} numberOfLines={2}>{item.name}</Text><Text style={[styles.small, { color: muted }]}>{item.period} · #{String(card.id).padStart(3, '0')}</Text><Text style={[styles.small, { color: muted }]}>{item.status.replace(/_/g, ' ')} · {item.count} KPIs</Text></View><View style={{ alignItems: 'flex-end', gap: 4 }}><Text style={[styles.metric, { color: accent }]}>{item.score}</Text><Text style={[styles.small, { color: muted }]}>Complete: {item.completeness}</Text><ArrowUpRight size={16} color={accent} /></View></Pressable>;
  };
  const collection = (rows: Scorecard[]) => view === 'grid' ? <View style={styles.grid}>{rows.map(renderCard)}</View> : <View style={[styles.list, { backgroundColor: surface, borderColor: border }]}>{rows.map(renderRow)}</View>;
  return <SafeAreaView style={{ flex: 1, backgroundColor: background }}><MobileTopBar auth={auth} title="My Scorecards" showBackButton /><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={accent} />}>
    <Text style={[styles.title, { color: foreground }]}>My scorecards</Text><Text style={[styles.small, { color: muted }]}>Your published KPI scorecards, current and past.</Text>
    {query.isLoading && <LoadingIndicator />}
    {query.isError && <View style={styles.empty}><Text style={{ color: foreground }}>Could not load your scorecards.</Text><FluentButton appearance="secondary" onPress={() => void query.refetch()}>Retry</FluentButton></View>}
    {!query.isLoading && !query.isError && !cards.length && <View style={styles.empty}><ClipboardCheck size={28} color={accent} /><Text style={[styles.name, { color: foreground }]}>No scorecards yet</Text><Text style={[styles.small, { color: muted }]}>Your published scorecards will appear here when they are ready.</Text></View>}
    {!query.isLoading && !query.isError && cards.length > 0 && <><View style={styles.sectionHeader}><Text style={[styles.sectionTitle, { color: foreground }]}>{current.length ? active ? 'Current scorecards' : 'Latest scorecards' : 'My scorecards'} ({current.length || cards.length})</Text><View style={styles.switch}><Pressable accessibilityRole="button" accessibilityLabel="Grid view" accessibilityState={{ selected: view === 'grid' }} onPress={() => setView('grid')} style={[styles.switchButton, view === 'grid' && { backgroundColor: tint }]}><LayoutGrid size={18} color={view === 'grid' ? accent : muted} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="List view" accessibilityState={{ selected: view === 'list' }} onPress={() => setView('list')} style={[styles.switchButton, view === 'list' && { backgroundColor: tint }]}><List size={18} color={view === 'list' ? accent : muted} /></Pressable></View></View>{current.length ? collection(current) : null}{history.length ? <View style={{ gap: 12 }}><Text style={[styles.sectionTitle, { color: foreground }]}>History ({history.length})</Text>{collection(history)}</View> : null}</>}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({ content: { padding: 16, paddingBottom: 36, gap: 10 }, title: { fontSize: 22, fontWeight: '700' }, small: { fontSize: 12, lineHeight: 18 }, sectionHeader: { marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, sectionTitle: { fontSize: 16, fontWeight: '700', flexShrink: 1 }, switch: { flexDirection: 'row' }, switchButton: { padding: 9, minWidth: 40, alignItems: 'center' }, grid: { gap: 12 }, card: { borderWidth: 1, borderRadius: 14, padding: 15, gap: 7 }, top: { flexDirection: 'row', alignItems: 'center', gap: 8 }, period: { flex: 1, fontSize: 13 }, status: { fontSize: 12 }, name: { fontSize: 15, fontWeight: '700' }, scorePanel: { borderRadius: 12, minHeight: 112, padding: 13, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 5 }, score: { fontSize: 30, fontWeight: '700', marginTop: 4 }, track: { width: '100%', height: 5, borderRadius: 3, overflow: 'hidden' }, fill: { height: '100%', borderRadius: 3 }, metrics: { flexDirection: 'row', marginTop: 7 }, metricCell: { width: '50%', paddingRight: 14, gap: 5 }, metricValue: { flexDirection: 'row', alignItems: 'center', gap: 5 }, metric: { fontSize: 20, fontWeight: '700' }, footer: { borderTopWidth: 1, marginTop: 7, paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, link: { flexDirection: 'row', alignItems: 'center', gap: 4 }, list: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' }, row: { flexDirection: 'row', gap: 8, padding: 14, borderBottomWidth: StyleSheet.hairlineWidth }, empty: { paddingVertical: 30, alignItems: 'center', gap: 10 } });
