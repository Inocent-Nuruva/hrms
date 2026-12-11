import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { format, isValid, parseISO } from 'date-fns';

import { AttendanceDatePicker } from '../attendance/AttendanceDatePicker';
import { useAppAccent } from '../../hooks/useAppAccent';
import { useThemePreference } from '../../hooks/useThemePreference';
import { COLORS } from '../../lib/config';
import { FluentSystemIcon } from './fluent-system-icon';
import { FluentText } from './fluent-text';

type TriggerProps = {
  label?: string;
  value: string;
  placeholder?: string;
  onPress: () => void;
  active?: boolean;
};

export function FluentDateTrigger({ label, value, placeholder = 'Select a date...', onPress, active = false }: TriggerProps) {
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : '#757575';
  const parsed = value ? parseISO(value) : null;
  const display = parsed && isValid(parsed) ? format(parsed, 'd MMM yyyy') : value || placeholder;

  return <View style={styles.field}>
    {label ? <FluentText style={[styles.label, { color: foreground }]}>{label}</FluentText> : null}
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label ?? 'Date'}: ${value || placeholder}`}
      onPress={onPress}
      style={[styles.trigger, {
        backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface,
        borderColor: active ? accent : isDark ? COLORS.outlineDark : '#D1D1D1',
        borderBottomColor: active ? accent : isDark ? COLORS.outlineDark : '#616161',
        borderBottomWidth: active ? 2 : 1,
      }]}
    >
      <FluentText style={[styles.value, { color: value ? foreground : muted }]} numberOfLines={1}>{display}</FluentText>
      <FluentSystemIcon name="leave" active={false} size={20} color={muted} />
    </Pressable>
  </View>;
}

export function FluentDateField({ label, value, onChange, placeholder, minDate, maxDate, clearable = false }: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minDate?: string;
  maxDate?: string;
  clearable?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const accent = useAppAccent();
  const today = format(new Date(), 'yyyy-MM-dd');
  return <>
    <FluentDateTrigger label={label} value={value} placeholder={placeholder} active={open} onPress={() => setOpen(true)} />
    {clearable && value ? <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label ?? 'date'}`} onPress={() => onChange('')} style={styles.clear}><FluentText style={{ color: accent }}>Clear date</FluentText></Pressable> : null}
    {open ? <AttendanceDatePicker key={value || today} value={value || today} today={today} minDate={minDate} maxDate={maxDate} onClose={() => setOpen(false)} onSelect={(next) => { onChange(next); setOpen(false); }} /> : null}
  </>;
}

const styles = StyleSheet.create({
  field: { gap: 5 },
  label: { fontSize: 14 },
  trigger: { minHeight: 48, borderWidth: 1, borderRadius: 4, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  value: { flex: 1, fontSize: 14 },
  clear: { alignSelf: 'flex-start', minHeight: 34, justifyContent: 'center' },
});
