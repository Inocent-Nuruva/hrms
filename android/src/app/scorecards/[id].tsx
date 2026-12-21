import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import Svg, { Circle } from 'react-native-svg';
import { CalendarDays, CheckCircle2, ChevronDown, ChevronUp, ClipboardCheck } from 'lucide-react-native';
import { MobileTopBar } from '../../components/layout/MobileTopBar';
import { FluentText as Text } from '../../components/ui/fluent-text';
import { FluentButton } from '../../components/ui/fluent-button';
import { LoadingIndicator } from '../../components/ui/loading-indicator';
import { useAuth } from '../../hooks/useAuth';
import { useThemePreference } from '../../hooks/useThemePreference';
import { useAppAccent } from '../../hooks/useAppAccent';
import { api } from '../../lib/api';
import { COLORS } from '../../lib/config';
import { actualText, comparison, displayScorecard, numberText, percentText, scoreNumber, statusText, targetText, type Scorecard } from '../../lib/scorecard-mobile';

function blendHex(base: string, other: string, otherShare: number) {
  const hex = (value: string) => /^#[\da-f]{6}$/i.test(value) ? value.slice(1) : null;
  const from = hex(base);
  const to = hex(other);
  if (!from || !to) return base;
  const channel = (offset: number) => Math.round(parseInt(from.slice(offset, offset + 2), 16) * (1 - otherShare) + parseInt(to.slice(offset, offset + 2), 16) * otherShare).toString(16).padStart(2, '0');
  return `#${channel(0)}${channel(2)}${channel(4)}`;
}

function ContributionRing({ values, colors, total, track, textColor }: { values: Array<number | null>; colors: string[]; total: number; track: string; textColor: string }) {
  const size = 94;
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const arcs = values.map((value, index) => {
    if (value === null || value <= 0) return null;
    const offset = values.slice(0, index).reduce<number>((sum, previous) => sum + (previous && previous > 0 ? previous / total * circumference : 0), 0);
    const length = value / total * circumference;
    const arc = <Circle key={index} cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={colors[index]} strokeWidth={9} strokeDasharray={`${length} ${circumference}`} strokeDashoffset={-offset} rotation={-90} origin={`${size / 2}, ${size / 2}`} />;
    return arc;
  });
  return <View accessibilityRole="image" accessibilityLabel={`${values.length} KPIs. Contribution segment sizes are proportional to approved weighted points.`} style={styles.donut}>
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}><Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={9} />{arcs}</Svg>
    <Text style={[styles.donutCount, { color: textColor }]}>{values.length}</Text><Text style={[styles.donutLabel, { color: textColor }]}>KPIs</Text>
  </View>;
}

export default function ScorecardReportScreen() {
  const auth = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const tint = isDark ? COLORS.surfaceVariantDark : COLORS.surfaceVariant;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const query = useQuery({ queryKey: ['myScorecard', id], queryFn: () => api.getMyScorecard(id), enabled: auth.isAuthenticated && !!id });
  const card = query.data as Scorecard | undefined;
  const [configurationOpen, setConfigurationOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const item = card ? displayScorecard(card) : null;
  const rawScore = scoreNumber(card?.overallScore);
  const scoreInProgressRange = rawScore !== null && rawScore >= 0 && rawScore <= 100;
  const entries = card?.entries ?? [];
  const isWeighted = card?.currentVersion.mode === 'weighted';
  const contributions = entries.map((entry) => scoreNumber(entry.weightedScore));
  const hasNegative = contributions.some((value) => value !== null && value < 0);
  const total = contributions.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const canVisualize = isWeighted && !hasNegative && total > 0;
  const weightTotal = entries.reduce((sum, entry) => sum + (scoreNumber(entry.weight) ?? 0), 0);
  const seriesColors = entries.map((_, index) => blendHex(accent, index % 2 ? foreground : surface, [0, 0.3, 0.22, 0.48, 0.4][index % 5]));
  const metric = (title: string, value: string, icon?: React.ReactNode) => <View style={[styles.metric, { borderRightColor: border }]}><View style={styles.metricLabel}><Text style={[styles.small, { color: muted }]}>{title}</Text>{icon}</View><Text style={[styles.metricValue, { color: foreground }]}>{value}</Text></View>;
  return <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={['bottom']}><MobileTopBar auth={auth} title="Scorecard report" showBackButton /><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={accent} />}>
    {query.isLoading && <LoadingIndicator screen />}
    {query.isError && <View style={styles.empty}><Text style={{ color: foreground }}>Could not load this scorecard.</Text><FluentButton appearance="secondary" onPress={() => void query.refetch()}>Retry</FluentButton></View>}
    {card && item && <>
      <View style={styles.heading}><View style={{ flex: 1 }}><Text style={[styles.title, { color: foreground }]}>{item.name}</Text><Text style={[styles.small, { color: muted }]}>#{String(card.id).padStart(3, '0')} · {card.code} · V{card.currentVersion.version}</Text></View><Text style={[styles.status, { color: accent }]}>{statusText(card.status)}</Text></View>
      {!!card.currentVersion.description && <Text style={[styles.body, { color: muted }]}>{card.currentVersion.description}</Text>}
      <View style={styles.inline}><CalendarDays color={accent} size={17} /><Text style={[styles.small, { color: muted }]}>{card.period?.label || 'Reporting period unavailable'}</Text></View>
      {!!card.missingAssignmentIds?.length && <View style={[styles.warning, { borderColor: COLORS.warning }]}><Text style={[styles.small, { color: COLORS.warning }]}>{card.missingAssignmentIds.length} active {card.missingAssignmentIds.length === 1 ? 'KPI is' : 'KPIs are'} missing from this published configuration. A revision is needed before the score includes {card.missingAssignmentIds.length === 1 ? 'it' : 'them'}.</Text></View>}
      <View style={[styles.overview, { backgroundColor: tint }]}><View style={{ flex: 1 }}><Text style={[styles.small, { color: muted }]}>{isWeighted ? 'Live approved score' : 'Overall status'}</Text><Text style={[styles.score, { color: accent }]}>{item.score}</Text><Text style={[styles.body, { color: foreground }]}>{isWeighted ? card.rating || 'Rating unavailable' : statusText(card.performanceStatus)}</Text></View>{isWeighted && scoreInProgressRange && <View style={[styles.track, { backgroundColor: border }]}><View style={{ height: '100%', width: `${item.scoreValue}%`, backgroundColor: accent }} /></View>}{isWeighted && rawScore !== null && !scoreInProgressRange && <Text style={[styles.small, { color: muted }]}>Score outside the 0–100 display range; the progress indicator is omitted.</Text>}</View>
      <View style={[styles.metricGrid, { borderColor: border }]}>{metric(card.currentVersion.mode === 'strategic' ? 'Approved results' : 'Data completeness', item.completeness, item.isComplete ? <CheckCircle2 color={COLORS.success} size={15} /> : undefined)}{metric('KPIs included', String(entries.length), <ClipboardCheck color={accent} size={15} />)}{metric('Total weight', isWeighted ? percentText(weightTotal) : 'Not used')}{metric('Performance status', statusText(card.performanceStatus))}</View>
      <View style={[styles.section, { borderTopColor: border }]}>
        <Text style={[styles.sectionTitle, { color: foreground }]}>{isWeighted ? 'Weighted score contribution' : 'KPI result status'}</Text>
        {!isWeighted ? <Text style={[styles.small, { color: muted }]}>This scorecard tracks approved KPI results without combining them into a weighted score.</Text> : canVisualize ? <>
          <View style={styles.contributionTop}><ContributionRing values={contributions} colors={seriesColors} total={total} track={border} textColor={foreground} /><View style={{ flex: 1, gap: 5 }}><Text style={[styles.contributionValue, { color: foreground }]}>{numberText(total, true)} points</Text><Text style={[styles.small, { color: muted }]}>Approved KPI contributions. Segment sizes show each KPI’s share of these points.</Text></View></View>
          <View accessibilityRole="image" accessibilityLabel={`Weighted contributions: ${entries.map((entry) => `${entry.kpiName || 'KPI'} ${numberText(entry.weightedScore, true)} points`).join(', ')}`} style={[styles.stack, { backgroundColor: border }]}>{entries.map((entry, index) => contributions[index] !== null && contributions[index]! > 0 ? <View key={`${entry.assignmentId}-${index}`} style={{ width: `${contributions[index]! / total * 100}%`, height: '100%', backgroundColor: seriesColors[index] }} /> : null)}</View>
        </> : <Text style={[styles.small, { color: muted }]}>{hasNegative ? 'Negative contributions are listed below; a proportional chart would misrepresent them.' : 'A contribution chart will appear when approved weighted results are available.'}</Text>}
        {isWeighted && entries.map((entry, index) => <View key={`${entry.assignmentId}-${index}`} style={styles.legend}><View style={[styles.legendDot, { backgroundColor: contributions[index] === null ? border : seriesColors[index] }]} /><Text style={[styles.small, { color: foreground, flex: 1 }]} numberOfLines={2}>{entry.kpiName || `KPI #${entry.assignmentId}`}</Text><Text style={[styles.small, { color: muted }]}>{contributions[index] === null ? 'Unavailable' : numberText(entry.weightedScore, true)}</Text></View>)}
        {isWeighted && canVisualize && <Text style={[styles.small, { color: muted }]}>The overall approved score above is the official API result. Missing weighted results are shown as unavailable.</Text>}
      </View>
      <View style={[styles.section, { borderTopColor: border }]}><Text style={[styles.sectionTitle, { color: foreground }]}>Target versus actual · {entries.length}</Text>{entries.map((entry, index) => { const pair = comparison(entry); return <View key={`${entry.assignmentId}-${index}`} style={[styles.kpi, { borderColor: border, backgroundColor: surface }]}><View style={styles.kpiHeading}><Text style={[styles.kpiName, { color: foreground }]}>{entry.kpiName || `KPI #${entry.assignmentId}`}</Text><Text style={[styles.small, { color: accent }]}>{statusText(entry.status)}</Text></View>{isWeighted && <Text style={[styles.small, { color: muted }]}>Weight {percentText(entry.weight)}</Text>}<View style={styles.valuePair}><View style={{ flex: 1 }}><Text style={[styles.small, { color: muted }]}>Target</Text><Text style={[styles.value, { color: foreground }]}>{targetText(entry)}</Text></View><View style={{ flex: 1 }}><Text style={[styles.small, { color: muted }]}>Approved actual</Text><Text style={[styles.value, { color: foreground }]}>{actualText(entry)}</Text></View></View>{pair && <View accessibilityRole="image" accessibilityLabel={`${entry.kpiName || `KPI ${index + 1}`}: target ${targetText(entry)}, approved actual ${actualText(entry)}. ${pair.direction}. Bars compare values, not achievement scores.`} style={{ gap: 6 }}><Text style={[styles.small, { color: muted }]}>{pair.direction} · values on the same scale</Text><View style={styles.barRow}><Text style={[styles.barLabel, { color: muted }]}>Target</Text><View style={[styles.track, { backgroundColor: border, flex: 1 }]}><View style={{ height: '100%', width: `${pair.target}%`, backgroundColor: muted }} /></View></View><View style={styles.barRow}><Text style={[styles.barLabel, { color: muted }]}>Actual</Text><View style={[styles.track, { backgroundColor: border, flex: 1 }]}><View style={{ height: '100%', width: `${pair.actual}%`, backgroundColor: accent }} /></View></View></View>}<View style={styles.valuePair}><View style={{ flex: 1 }}><Text style={[styles.small, { color: muted }]}>Achievement</Text><Text style={[styles.value, { color: foreground }]}>{percentText(entry.achievement)}</Text></View>{isWeighted && <View style={{ flex: 1 }}><Text style={[styles.small, { color: muted }]}>Weighted score</Text><Text style={[styles.value, { color: foreground }]}>{numberText(entry.weightedScore, true)}</Text></View>}</View>{entry.rawAchievement && entry.rawAchievement !== entry.achievement && <Text style={[styles.small, { color: muted }]}>Raw achievement: {percentText(entry.rawAchievement)}</Text>}{entry.managerFeedback && <Text style={[styles.small, { color: muted }]}>Manager feedback: {entry.managerFeedback}</Text>}</View>; })}</View>
      <View style={[styles.section, { borderTopColor: border }]}><Pressable accessibilityRole="button" accessibilityState={{ expanded: configurationOpen }} onPress={() => setConfigurationOpen(!configurationOpen)} style={styles.expand}><Text style={[styles.sectionTitle, { color: foreground }]}>Configuration</Text>{configurationOpen ? <ChevronUp color={muted} size={18} /> : <ChevronDown color={muted} size={18} />}</Pressable>{configurationOpen && <View style={{ gap: 6 }}><Text style={[styles.small, { color: muted }]}>Code: {card.code}</Text><Text style={[styles.small, { color: muted }]}>Version: {card.currentVersion.version}</Text><Text style={[styles.small, { color: muted }]}>Status: {statusText(card.status)}</Text><Text style={[styles.small, { color: muted }]}>Scoring method: {isWeighted ? 'Weighted' : 'Strategic status only'}</Text><Text style={[styles.small, { color: muted }]}>Scoring policy version: {card.currentVersion.policyVersionId ?? '—'}</Text><Text style={[styles.small, { color: muted }]}>Total weight: {isWeighted ? percentText(weightTotal) : 'Not used'}</Text></View>}</View>
      {!!card.versions?.length && <View style={[styles.section, { borderTopColor: border }]}><Pressable accessibilityRole="button" accessibilityState={{ expanded: historyOpen }} onPress={() => setHistoryOpen(!historyOpen)} style={styles.expand}><Text style={[styles.sectionTitle, { color: foreground }]}>Configuration history ({card.versions.length})</Text>{historyOpen ? <ChevronUp color={muted} size={18} /> : <ChevronDown color={muted} size={18} />}</Pressable>{historyOpen && card.versions.map((version) => <View key={version.id} style={[styles.version, { borderColor: border }]}><Text style={[styles.body, { color: foreground }]}>Version {version.version} · {version.name}</Text><Text style={[styles.small, { color: muted }]}>Published: {version.publishedAt ? new Date(version.publishedAt).toLocaleString() : 'Not published'} · {version.entries?.length ?? '—'} KPIs · Policy version {version.policyVersionId ?? '—'}</Text></View>)}</View>}
    </>}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 36, gap: 12 },
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 4 },
  status: { fontSize: 12, fontWeight: '700' },
  small: { fontSize: 12, lineHeight: 18 },
  body: { fontSize: 14, lineHeight: 20 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  warning: { borderWidth: StyleSheet.hairlineWidth, padding: 12 },
  overview: { padding: 15, borderRadius: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  score: { fontSize: 32, fontWeight: '700', marginTop: 2 },
  track: { height: 6, width: '100%', borderRadius: 3, overflow: 'hidden' },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', borderBottomWidth: StyleSheet.hairlineWidth, borderTopWidth: StyleSheet.hairlineWidth },
  metric: { width: '50%', paddingVertical: 10, paddingHorizontal: 10, gap: 3, borderRightWidth: StyleSheet.hairlineWidth },
  metricLabel: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 5 },
  metricValue: { fontSize: 17, fontWeight: '700' },
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 13, gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  contributionTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  contributionValue: { fontSize: 18, fontWeight: '700' },
  donut: { width: 94, height: 94, alignItems: 'center', justifyContent: 'center' },
  donutCount: { fontSize: 21, fontWeight: '700', lineHeight: 24 },
  donutLabel: { fontSize: 11, lineHeight: 14 },
  stack: { height: 8, width: '100%', flexDirection: 'row', borderRadius: 4, overflow: 'hidden' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  kpi: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 13, gap: 9 },
  kpiHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  kpiName: { fontSize: 15, fontWeight: '700', flex: 1 },
  valuePair: { flexDirection: 'row', gap: 14 },
  value: { fontSize: 17, fontWeight: '700', marginTop: 2 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { width: 43, fontSize: 11 },
  expand: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 32 },
  version: { borderWidth: StyleSheet.hairlineWidth, padding: 10, gap: 4 },
  empty: { alignItems: 'center', padding: 24, gap: 10 },
});
