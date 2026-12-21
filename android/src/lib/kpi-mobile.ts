export type KpiRow = Record<string, unknown>;

export function row(value: unknown): KpiRow {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as KpiRow : {};
}

export function valueOf(record: KpiRow, ...keys: string[]): unknown {
  for (const key of keys) if (record[key] !== undefined && record[key] !== null) return record[key];
  return undefined;
}

export function label(record: KpiRow, keys: string[], fallback = '—'): string {
  const value = valueOf(record, ...keys);
  return typeof value === 'string' && value.trim() ? value.trim() : typeof value === 'number' ? String(value) : fallback;
}

export function kpiValue(value: unknown, unit = ''): string {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object' && !Array.isArray(value)) {
    const item = row(value);
    if (item.value !== undefined) return kpiValue(item.value, unit);
    if (item.min !== undefined && item.max !== undefined) return String(item.min) + '–' + String(item.max) + (unit ? ' ' + unit : '');
    if (item.description !== undefined) return String(item.description);
    if (item.completed !== undefined && item.eligible !== undefined) return String(item.completed) + '/' + String(item.eligible);
    return Object.entries(item).map(([key, part]) => key + ': ' + String(part)).join(' · ');
  }
  return String(value) + (unit ? ' ' + unit : '');
}

export function formatKpiDate(value: unknown): string {
  if (typeof value !== 'string' || !value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function niceStatus(value: unknown): string {
  if (typeof value !== 'string' || !value) return 'Not submitted';
  return value.replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase());
}

export function numericCodeFromName(name: string): string {
  const normalized = name.normalize('NFKD').trim().toLowerCase();
  if (!normalized) return '';
  let hash = 2166136261;
  for (const character of normalized) hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
  return String(10000 + ((hash >>> 0) % 90000));
}

export function targetFor(type: string, direction: string, raw: string): KpiRow {
  if (direction === 'range') {
    const parts = raw.split(',').map((part) => part.trim());
    if (parts.length !== 2 || parts.some((part) => !part)) throw new Error('Enter minimum,maximum for the target range.');
    const [min, max] = parts.map(Number);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) throw new Error('Enter a valid target range.');
    return { min, max };
  }
  if (['numeric', 'percentage', 'currency', 'duration'].includes(type)) {
    if (!raw.trim() || !Number.isFinite(Number(raw))) throw new Error('Enter a numeric target.');
    return { value: Number(raw) };
  }
  if (type === 'binary') {
    if (!['true', 'false'].includes(raw)) throw new Error('Choose Yes or No for the target.');
    return { value: raw === 'true' };
  }
  if (!raw.trim()) throw new Error('Enter a target description.');
  return { description: raw.trim() };
}
