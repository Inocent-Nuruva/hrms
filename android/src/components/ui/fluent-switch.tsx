import React from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { useAppAccent } from '../../hooks/useAppAccent';
import { useThemePreference } from '../../hooks/useThemePreference';
import { COLORS } from '../../lib/config';

export function FluentSwitch({ checked, disabled, label, onChange }: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  const accent = useAppAccent();
  const { isDark } = useThemePreference();
  const [progress] = React.useState(() => new Animated.Value(checked ? 1 : 0));
  React.useEffect(() => {
    Animated.timing(progress, { toValue: checked ? 1 : 0, duration: 150, useNativeDriver: true }).start();
  }, [checked, progress]);
  return <Pressable
    accessibilityRole="switch"
    accessibilityLabel={label}
    accessibilityState={{ checked, disabled }}
    disabled={disabled}
    onPress={() => onChange(!checked)}
    style={[styles.track, {
      backgroundColor: checked ? accent : isDark ? COLORS.surfaceVariantDark : '#E5E5E5',
      borderColor: checked ? accent : isDark ? COLORS.outlineDark : '#E5E5E5',
      opacity: disabled ? 0.55 : 1,
    }]}
  >
    <Animated.View style={[styles.thumb, {
      backgroundColor: '#FFFFFF',
      transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 17] }) }],
    }]} />
  </Pressable>;
}

const styles = StyleSheet.create({
  track: { width: 44, height: 26, borderRadius: 13, borderWidth: 1, justifyContent: 'center', paddingHorizontal: 2 },
  thumb: { width: 21, height: 21, borderRadius: 11, shadowColor: '#000000', shadowOpacity: 0.13, shadowRadius: 2, elevation: 1 },
});
