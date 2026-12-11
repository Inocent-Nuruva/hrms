import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, ClipboardCheck, LayoutGrid, List } from 'lucide-react-native';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentText as Text } from '../components/ui/fluent-text';
import { FluentButton } from '../components/ui/fluent-button';
import { LoadingIndicator } from '../components/ui/loading-indicator';
import { useAuth } from '../hooks/useAuth';
import { useThemePreference } from '../hooks/useThemePreference';
import { useAppAccent } from '../hooks/useAppAccent';
import { api } from '../lib/api';
import { COLORS } from '../lib/config';
import { displayScorecard, visibleScorecards, type Scorecard } from '../lib/scorecard-mobile';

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
    return <Pressable key={card.id} accessibilityRole="button" accessibilityLabel={`View ${item.name}, ${item.score}`} onPress={() => open(card)} style={({ pressed }) => [styles.card, { backgroundColor: pressed ? tint : surface, borderColor: border }]}>
      <View style={styles.cardHead}><ClipboardCheck color={accent} size={19} /><Text style={[styles.name, { color: foreground }]} numberOfLines={2}>{item.name}</Text><ArrowUpRight size={17} color={muted} /></View>
      <Text style={[styles.period, { color: muted }]} numberOfLines={2}>{item.period}{item.secondary ? ` · ${item.secondary}` : ''}</Text>
      <View style={[styles.cardSummary, { borderTopColor: border }]}>
        <View style={styles.scoreBlock}><Text style={[styles.small, { color: muted }]}>{card.currentVersion.mode === 'strategic' ? 'Overall status' : 'Approved score'}</Text><Text style={[styles.score, { color: item.hasScore ? accent : foreground }]} numberOfLines={1}>{item.score}</Text></View>
        <View style={styles.detailBlock}><Text style={[styles.small, { color: muted }]}>{card.currentVersion.mode === 'strategic' ? 'Approved results' : 'Complete'}</Text><Text style={[styles.detailValue, { color: foreground }]}>{item.completeness}</Text></View>
        <View style={styles.detailBlock}><Text style={[styles.small, { color: muted }]}>KPIs</Text><Text style={[styles.detailValue, { color: foreground }]}>{item.count}</Text></View>
      </View>
      <View style={styles.cardFoot}><Text style={[styles.small, { color: muted }]}>#{String(card.id).padStart(3, '0')} · V{card.currentVersion.version}</Text><Text style={[styles.status, { color: item.status === 'scored' ? COLORS.success : muted }]}>{item.status.replace(/_/g, ' ')}</Text></View>
    </Pressable>;
  };
  const renderRow = (card: Scorecard) => {
    const item = displayScorecard(card);
    return <Pressable key={card.id} accessibilityRole="button" accessibilityLabel={`View ${item.name}, ${item.score}`} onPress={() => open(card)} style={({ pressed }) => [styles.row, { borderBottomColor: border, backgroundColor: pressed ? tint : surface }]}>
      <ClipboardCheck size={18} color={accent} style={styles.rowIcon} />
      <View style={styles.rowBody}><Text style={[styles.name, { color: foreground }]} numberOfLines={2}>{item.name}</Text><Text style={[styles.small, { color: muted }]} numberOfLines={2}>{item.period} · #{String(card.id).padStart(3, '0')} · V{card.currentVersion.version}</Text><Text style={[styles.small, { color: muted }]}>{item.status.replace(/_/g, ' ')} · {item.count} KPIs · {item.completeness} complete</Text></View>
      <View style={styles.rowScore}><Text style={[styles.rowScoreText, { color: item.hasScore ? accent : muted }]} numberOfLines={2}>{item.score}</Text><ArrowUpRight size={16} color={muted} /></View>
    </Pressable>;
  };
  const collection = (rows: Scorecard[]) => view === 'grid' ? <View style={styles.grid}>{rows.map(renderCard)}</View> : <View style={[styles.list, { backgroundColor: surface, borderColor: border }]}>{rows.map(renderRow)}</View>;
  return <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={['bottom']}><MobileTopBar auth={auth} title="My Scorecards" /><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={accent} />}>
    {query.isLoading && <LoadingIndicator screen />}
    {query.isError && <View style={styles.empty}><Text style={{ color: foreground }}>Could not load your scorecards.</Text><FluentButton appearance="secondary" onPress={() => void query.refetch()}>Retry</FluentButton></View>}
    {!query.isLoading && !query.isError && !cards.length && <View style={styles.empty}><ClipboardCheck size={28} color={accent} /><Text style={[styles.name, { color: foreground }]}>No scorecards yet</Text><Text style={[styles.small, { color: muted }]}>Your published scorecards will appear here when they are ready.</Text></View>}
    {!query.isLoading && !query.isError && cards.length > 0 && <><View style={styles.sectionHeader}><Text style={[styles.sectionTitle, { color: foreground }]}>{current.length ? active ? 'Current scorecards' : 'Latest scorecards' : 'My scorecards'} · {current.length || cards.length}</Text><View style={[styles.switch, { borderColor: border }]}><Pressable accessibilityRole="button" accessibilityLabel="Card view" accessibilityState={{ selected: view === 'grid' }} onPress={() => setView('grid')} style={[styles.switchButton, view === 'grid' && { backgroundColor: tint }]}><LayoutGrid size={18} color={view === 'grid' ? accent : muted} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="List view" accessibilityState={{ selected: view === 'list' }} onPress={() => setView('list')} style={[styles.switchButton, view === 'list' && { backgroundColor: tint }]}><List size={18} color={view === 'list' ? accent : muted} /></Pressable></View></View>{current.length ? collection(current) : null}{history.length ? <View style={{ gap: 10, marginTop: 10 }}><Text style={[styles.sectionTitle, { color: foreground }]}>History · {history.length}</Text>{collection(history)}</View> : null}</>}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 36, gap: 12 },
  small: { fontSize: 11, lineHeight: 16 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  switch: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth },
  switchButton: { width: 42, height: 38, alignItems: 'center', justifyContent: 'center' },
  grid: { gap: 10 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14, gap: 8 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  name: { fontSize: 15, fontWeight: '700', flex: 1 },
  period: { fontSize: 12, lineHeight: 18, marginLeft: 28 },
  cardSummary: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  scoreBlock: { flex: 1.4, minWidth: 0 },
  detailBlock: { flex: 1, minWidth: 0 },
  score: { fontSize: 20, fontWeight: '700', marginTop: 2 },
  detailValue: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  cardFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  status: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  list: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  rowIcon: { marginTop: 2 },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  rowScore: { alignItems: 'flex-end', maxWidth: 100, gap: 6 },
  rowScoreText: { fontSize: 15, fontWeight: '700', textAlign: 'right' },
  empty: { paddingVertical: 36, alignItems: 'center', gap: 10 },
});
