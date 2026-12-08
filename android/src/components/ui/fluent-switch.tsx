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
      backgroundColor: checked ? accent : isDark ? COLORS.surfaceDark : '#FFFFFF',
      borderColor: checked ? accent : isDark ? '#A6A6A6' : '#616161',
      opacity: disabled ? 0.55 : 1,
    }]}
  >
    <Animated.View style={[styles.thumb, {
      backgroundColor: checked ? '#FFFFFF' : isDark ? '#C8C8C8' : '#616161',
      transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 16] }) }],
    }]} />
  </Pressable>;
}

const styles = StyleSheet.create({
  track: { width: 42, height: 24, borderRadius: 12, borderWidth: 1, justifyContent: 'center', paddingHorizontal: 3 },
  thumb: { width: 16, height: 16, borderRadius: 8 },
});
