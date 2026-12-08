import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ButtonV1 } from '@fluentui-react-native/button';
import { addDays, addMonths, format, getDay, parseISO, startOfMonth } from 'date-fns';
import { useAppAccent, useAppAccentForeground } from '../../hooks/useAppAccent';
import { useThemePreference } from '../../hooks/useThemePreference';
import { COLORS } from '../../lib/config';
import { FluentSystemIcon } from '../ui/fluent-system-icon';
import { FluentText } from '../ui/fluent-text';

const weekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
type Step = 'year' | 'month' | 'day';

export function AttendanceDatePicker({ value, today, onSelect, onClose, minDate, maxDate }: {
  value: string; today: string; onSelect: (value: string) => void; onClose: () => void;
  minDate?: string; maxDate?: string;
}) {
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const accentForeground = useAppAccentForeground();
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const currentYear = parseISO(today).getFullYear();
  const [step, setStep] = React.useState<Step>('year');
  const [year, setYear] = React.useState(currentYear);
  const [yearPageStart, setYearPageStart] = React.useState(currentYear - 5);
  const [month, setMonth] = React.useState(() => startOfMonth(parseISO(value || today)));
  const calendarStart = addDays(startOfMonth(month), -getDay(startOfMonth(month)));

  const previous = () => {
    if (step === 'year') setYearPageStart((start) => start - 12);
    else if (step === 'month') setYear((selected) => selected - 1);
    else setMonth((selected) => addMonths(selected, -1));
  };
  const next = () => {
    if (step === 'year') setYearPageStart((start) => start + 12);
    else if (step === 'month') setYear((selected) => selected + 1);
    else setMonth((selected) => addMonths(selected, 1));
  };
  const goBack = () => setStep(step === 'day' ? 'month' : 'year');
  const heading = step === 'year' ? 'Select a year' : step === 'month' ? 'Select a month' : 'Select a date';
  const pageLabel = step === 'year' ? `${yearPageStart}–${yearPageStart + 11}` : step === 'month' ? String(year) : format(month, 'MMMM yyyy');
  const disabledToday = Boolean((minDate && today < minDate) || (maxDate && today > maxDate));

  return <Modal transparent visible animationType="fade" onRequestClose={onClose}>
    <View style={styles.overlay}>
      <View accessibilityViewIsModal style={[styles.surface, { backgroundColor: surface, borderColor: border }]}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topline}>
            {step !== 'year' ? <ButtonV1 appearance="subtle" accessibilityLabel={step === 'day' ? 'Back to months' : 'Back to years'} onClick={goBack} style={styles.iconButton}><FluentSystemIcon name="chevron-left" color={muted} size={18} /></ButtonV1> : null}
            <FluentText accessibilityRole="header" style={[styles.title, { color: foreground }]}>{heading}</FluentText>
            <ButtonV1 appearance="subtle" accessibilityLabel="Close date picker" onClick={onClose} style={styles.iconButton}><FluentSystemIcon name="close" color={muted} size={18} /></ButtonV1>
          </View>
          <View style={styles.pageHeader}>
            <FluentText style={[styles.pageTitle, { color: foreground }]}>{pageLabel}</FluentText>
            <ButtonV1 appearance="subtle" accessibilityLabel={step === 'year' ? 'Earlier years' : step === 'month' ? 'Previous year' : 'Previous month'} onClick={previous} style={styles.iconButton}><FluentSystemIcon name="chevron-left" color={muted} size={18} /></ButtonV1>
            <ButtonV1 appearance="subtle" accessibilityLabel={step === 'year' ? 'Later years' : step === 'month' ? 'Next year' : 'Next month'} onClick={next} style={styles.iconButton}><FluentSystemIcon name="chevron-right" color={muted} size={18} /></ButtonV1>
          </View>
          {step === 'year' ? <View style={styles.choiceGrid}>
            {Array.from({ length: 12 }, (_, index) => {
              const candidate = yearPageStart + index;
              const selected = candidate === currentYear;
              const disabled = Boolean((minDate && `${candidate}-12-31` < minDate) || (maxDate && `${candidate}-01-01` > maxDate));
              return <Pressable key={candidate} accessibilityRole="button" accessibilityLabel={`Year ${candidate}`} accessibilityState={{ selected, disabled }} disabled={disabled} onPress={() => { setYear(candidate); setStep('month'); }}
                style={[styles.choice, { backgroundColor: selected ? accent : 'transparent', opacity: disabled ? 0.38 : 1 }]}>
                <FluentText style={{ color: selected ? accentForeground : foreground, fontSize: 15, fontWeight: selected ? '700' : '400' }}>{candidate}</FluentText>
              </Pressable>;
            })}
          </View> : null}
          {step === 'month' ? <View style={styles.choiceGrid}>
            {Array.from({ length: 12 }, (_, index) => {
              const candidate = new Date(year, index, 1);
              const first = format(candidate, 'yyyy-MM-dd');
              const last = format(addDays(addMonths(candidate, 1), -1), 'yyyy-MM-dd');
              const disabled = Boolean((minDate && last < minDate) || (maxDate && first > maxDate));
              const selected = year === currentYear && index === parseISO(today).getMonth();
              return <Pressable key={index} accessibilityRole="button" accessibilityLabel={format(candidate, 'MMMM yyyy')} accessibilityState={{ selected, disabled }} disabled={disabled} onPress={() => { setMonth(candidate); setStep('day'); }}
                style={[styles.choice, { backgroundColor: selected ? accent : 'transparent', opacity: disabled ? 0.38 : 1 }]}>
                <FluentText style={{ color: selected ? accentForeground : foreground, fontSize: 15, fontWeight: selected ? '700' : '400' }}>{format(candidate, 'MMM')}</FluentText>
              </Pressable>;
            })}
          </View> : null}
          {step === 'day' ? <View style={styles.dayGrid}>
            {weekdays.map((label, index) => <FluentText key={index} style={[styles.daySlot, styles.weekday, { color: muted }]}>{label}</FluentText>)}
            {Array.from({ length: 42 }, (_, index) => {
              const day = addDays(calendarStart, index);
              const iso = format(day, 'yyyy-MM-dd');
              const selected = iso === value;
              const outside = day.getMonth() !== month.getMonth();
              const disabled = Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate));
              return <Pressable key={iso} accessibilityRole="button" accessibilityLabel={format(day, 'EEEE, d MMMM yyyy')} accessibilityState={{ selected, disabled }} disabled={disabled} onPress={() => onSelect(iso)}
                style={[styles.daySlot, styles.dayButton, { backgroundColor: selected ? accent : 'transparent', opacity: disabled ? 0.38 : 1 }]}>
                <FluentText style={{ color: selected ? accentForeground : outside ? muted : foreground, fontSize: 14 }}>{day.getDate()}</FluentText>
              </Pressable>;
            })}
          </View> : null}
          <View style={[styles.footer, { borderTopColor: border }]}>
            <ButtonV1 appearance="subtle" onClick={onClose}>Cancel</ButtonV1>
            <ButtonV1 appearance="subtle" disabled={disabledToday} onClick={() => onSelect(today)}>Go to today</ButtonV1>
          </View>
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 12, backgroundColor: 'rgba(0,0,0,0.42)' },
  surface: { width: '100%', maxWidth: 390, maxHeight: '92%', borderWidth: 1, borderRadius: 8 },
  content: { padding: 16 },
  topline: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  title: { flex: 1, fontSize: 17, fontWeight: '600' },
  pageHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginBottom: 8 },
  pageTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  iconButton: { minWidth: 36, minHeight: 40, paddingHorizontal: 2 },
  choiceGrid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 },
  choice: { width: '25%', minHeight: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 4 },
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 },
  daySlot: { width: '14.285%', alignItems: 'center', justifyContent: 'center' },
  weekday: { textAlign: 'center', fontSize: 13, paddingVertical: 8 },
  dayButton: { minHeight: 40, borderRadius: 4 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingTop: 8 },
});
