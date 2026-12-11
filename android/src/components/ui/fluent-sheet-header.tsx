import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { DismissRegular } from '../../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-3';
import { useAppAccent } from '../../hooks/useAppAccent';
import { useThemePreference } from '../../hooks/useThemePreference';
import { COLORS } from '../../lib/config';
import { FluentText } from './fluent-text';

export function FluentSheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  return <View style={[styles.header, { borderBottomColor: border }]}>
    <View pointerEvents="none" style={[styles.handle, { backgroundColor: border }]} />
    <View style={styles.heading}>
      <FluentText style={[styles.title, { color: foreground }]} numberOfLines={2}>{title}</FluentText>
      <Pressable accessibilityRole="button" accessibilityLabel={`Close ${title}`} hitSlop={8} onPress={onClose} style={styles.close}>
        <DismissRegular width={20} height={20} primaryFill={accent} />
      </Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingBottom: 10, paddingTop: 8 },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 10 },
  heading: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  close: { width: 36, height: 32, alignItems: 'center', justifyContent: 'center' },
});
