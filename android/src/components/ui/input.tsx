import React, { useState } from 'react';
import { TextInput, StyleSheet, TextInputProps, View } from 'react-native';

import { COLORS } from '../../lib/config';
import { useThemePreference } from '../../hooks/useThemePreference';
import { useAppAccent } from '../../hooks/useAppAccent';
import { Text } from './text';

interface InputProps extends TextInputProps {
  label?: string;
  hint?: string;
}

export function Input({ label, hint, style, ...props }: InputProps) {
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrapper}>
      {label ? <Text style={[styles.label, { color: isDark ? '#d4d4d8' : '#3f3f46' }]}>{label}</Text> : null}
      <TextInput
        {...props}
        onFocus={(event) => { setFocused(true); props.onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); props.onBlur?.(event); }}
        style={[
          styles.input,
          style,
          {
            backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface,
            borderColor: isDark ? COLORS.outlineDark : '#D1D1D1',
            borderBottomColor: focused ? accent : isDark ? COLORS.outlineDark : '#616161',
            borderBottomWidth: focused ? 3 : 1,
            borderRadius: 4,
            color: isDark ? COLORS.onSurfaceDark : COLORS.onSurface,
          },
        ]}
        placeholderTextColor={isDark ? '#71717a' : '#9ca3af'}
      />
      {hint ? <Text style={[styles.hint, { color: isDark ? '#a1a1aa' : '#6b7280' }]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 14,
  },
  label: {
    fontSize: 14,
    fontWeight: '400',
    fontFamily: 'Comfortaa_400Regular',
    marginBottom: 5,
  },
  input: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: 'Comfortaa_400Regular',
    minHeight: 48,
  },
  hint: {
    marginTop: 6,
    fontSize: 12,
    fontFamily: 'Comfortaa_400Regular',
  },
});
