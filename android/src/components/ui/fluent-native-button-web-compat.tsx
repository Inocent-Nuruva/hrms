import React from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { useAppAccent, useAppAccentForeground } from '../../hooks/useAppAccent';

type Props = {
  children?: React.ReactNode;
  appearance?: 'primary' | 'outline' | 'subtle' | 'secondary' | 'transparent';
  accessibilityLabel?: string;
  block?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  style?: StyleProp<ViewStyle>;
};

// The native Fluent button package uses Android PlatformColor during module
// initialization. Keep the same call sites usable in Expo Web without loading
// that native-only module into the browser bundle.
export function ButtonV1({ children, appearance = 'primary', accessibilityLabel, block, disabled, onClick, style }: Props) {
  const accent = useAppAccent();
  const accentForeground = useAppAccentForeground();
  const primary = appearance === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onClick}
      style={[styles.button, block && styles.block, {
        backgroundColor: primary ? accent : 'transparent',
        borderColor: appearance === 'outline' ? accent : 'transparent',
        opacity: disabled ? 0.55 : 1,
      }, style]}
    >
      <span style={{ color: primary ? accentForeground : accent, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        {children}
      </span>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 36, minWidth: 36, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  block: { width: '100%' },
});
