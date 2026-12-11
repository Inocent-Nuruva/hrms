export type ScorecardEntry = {
  assignmentId: number;
  weight: string;
  required: boolean;
  kpiName?: string;
  measurementType?: string;
  direction?: string;
  measurementUnit?: string | null;
  target?: Record<string, unknown> | null;
  actual?: unknown;
  achievement?: string | null;
  rawAchievement?: string | null;
  weightedScore?: string | null;
  status?: string;
  managerFeedback?: string | null;
};

export type Scorecard = {
  id: number;
  code: string;
  status: string;
  currentVersion: {
    id: number;
    version: number;
    name: string;
    description: string | null;
    mode: 'weighted' | 'strategic';
    policyVersionId: number | null;
    publishedAt: string | null;
  };
  versions?: Array<{ id: number; version: number; name: string; publishedAt: string | null; mode: string; policyVersionId: number | null; entries?: ScorecardEntry[] }>;
  entries: ScorecardEntry[];
  periodId: number;
  period?: { label: string; startDate: string; endDate: string };
  overallScore: string | null;
  rating?: string | null;
  completenessPercent?: string | null;
  performanceStatus: string;
  missingAssignmentIds?: number[];
};

export const scoreNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export const numberText = (value: unknown, fixed = false) => {
  const number = scoreNumber(value);
  return number === null ? '—' : new Intl.NumberFormat(undefined, { minimumFractionDigits: fixed ? 2 : 0, maximumFractionDigits: 2 }).format(number);
};

export const percentText = (value: unknown) => scoreNumber(value) === null ? '—' : `${numberText(value)}%`;
export const progress = (value: unknown) => Math.min(100, Math.max(0, scoreNumber(value) ?? 0));
export const statusText = (value: string | undefined) => value ? value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : '—';

export function displayScorecard(card: Scorecard) {
  const strategic = card.currentVersion?.mode === 'strategic';
  const hasScore = card.performanceStatus === 'scored' && scoreNumber(card.overallScore) !== null;
  const entries = card.entries ?? [];
  const approved = entries.filter((entry) => entry.status === 'scored').length;
  const completeness = scoreNumber(card.completenessPercent);
  const label = card.period?.label?.trim() || 'Reporting period unavailable';
  const split = label.split(/\s+[—–]\s+/);
  return {
    name: card.currentVersion?.name?.trim() || `Scorecard #${card.id}`,
    period: split.length > 1 ? split.slice(1).join(' — ') : label,
    secondary: split.length > 1 ? split[0] : '',
    score: strategic ? 'Status only' : hasScore ? percentText(card.overallScore) : 'Awaiting data',
    scoreValue: hasScore ? progress(card.overallScore) : 0,
    hasScore,
    completeness: strategic ? `${approved} of ${entries.length}` : percentText(completeness),
    completenessValue: strategic ? entries.length ? approved / entries.length * 100 : 0 : progress(completeness),
    isComplete: strategic ? entries.length > 0 && approved === entries.length : completeness !== null && completeness >= 100,
    count: entries.length,
    status: ['draft', 'archived'].includes(card.status) ? card.status : card.performanceStatus,
  };
}

export function visibleScorecards(cards: Scorecard[], today: string) {
  const published = cards.filter((card) => card.currentVersion?.publishedAt && card.status !== 'archived');
  const active = published.filter((card) => card.period?.startDate && card.period?.endDate && card.period.startDate <= today && today <= card.period.endDate);
  const latest = [...published].sort((a, b) => {
    const aRank = a.period?.startDate && a.period?.endDate && a.period.startDate <= today && today <= a.period.endDate ? 2 : a.period?.endDate && a.period.endDate < today ? 1 : 0;
    const bRank = b.period?.startDate && b.period?.endDate && b.period.startDate <= today && today <= b.period.endDate ? 2 : b.period?.endDate && b.period.endDate < today ? 1 : 0;
    return bRank - aRank || (aRank === 0 ? (a.period?.startDate ?? '').localeCompare(b.period?.startDate ?? '') : (b.period?.startDate ?? '').localeCompare(a.period?.startDate ?? '')) || b.id - a.id;
  })[0];
  const selected = active.length ? active : published.filter((card) => card.periodId === latest?.periodId);
  return selected.sort((a, b) => (b.currentVersion.publishedAt ?? '').localeCompare(a.currentVersion.publishedAt ?? '') || b.id - a.id);
}

function withUnit(value: unknown, unit?: string | null) {
  const text = numberText(value);
  return text === '—' ? text : unit === '%' ? `${text}%` : unit ? `${text} ${unit}` : text;
}

export function targetText(entry: ScorecardEntry) {
  const target = entry.target;
  if (!target) return '—';
  if (target.min !== undefined && target.max !== undefined) return `${withUnit(target.min, entry.measurementUnit)}–${withUnit(target.max, entry.measurementUnit)}`;
  if (typeof target.value === 'boolean') return target.value ? 'Yes' : 'No';
  if (typeof target.value === 'string' && scoreNumber(target.value) === null) return target.value;
  if (target.value !== undefined && target.value !== null) return withUnit(target.value, entry.measurementUnit);
  return typeof target.description === 'string' ? target.description : '—';
}

export function actualText(entry: ScorecardEntry) {
  const actual = entry.actual;
  if (actual === null || actual === undefined || actual === '') return '—';
  if (typeof actual === 'boolean') return actual ? 'Yes' : 'No';
  if (typeof actual === 'object') return 'completed' in actual && typeof actual.completed === 'boolean' ? actual.completed ? 'Yes' : 'No' : JSON.stringify(actual);
  return scoreNumber(actual) === null ? String(actual) : withUnit(actual, entry.measurementUnit);
}

export function comparison(entry: ScorecardEntry) {
  if (!['numeric', 'percentage', 'currency', 'duration'].includes(entry.measurementType ?? '') || !['higher', 'lower'].includes(entry.direction ?? '')) return null;
  const target = scoreNumber(entry.target?.value);
  const actual = scoreNumber(entry.actual);
  if (target === null || actual === null || target < 0 || actual < 0 || Math.max(target, actual) === 0) return null;
  const scale = Math.max(target, actual);
  return { target: target / scale * 100, actual: actual / scale * 100, direction: entry.direction === 'lower' ? 'Lower is better' : 'Higher is better' };
}
