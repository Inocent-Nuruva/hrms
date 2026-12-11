import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { DismissRegular } from '../../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-3';
import { useThemePreference } from '../../hooks/useThemePreference';
import { useAppAccent } from '../../hooks/useAppAccent';
import { COLORS } from '../../lib/config';
import { FluentText } from './fluent-text';

interface Props extends TextInputProps {
  inputRef?: React.Ref<TextInput>;
  label?: string;
  hint?: string;
  trailing?: React.ReactNode;
  wrapperStyle?: StyleProp<ViewStyle>;
  clearable?: boolean;
  fluentUnderline?: boolean;
  chrome?: 'default' | 'none';
}

export function FluentInput({ inputRef, label, hint, trailing, wrapperStyle, clearable = true, fluentUnderline = true, chrome = 'default', style, ...props }: Props) {
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const [focused, setFocused] = useState(false);
  const color = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const showClear = clearable && !trailing && props.editable !== false && !props.secureTextEntry && typeof props.value === 'string' && props.value.length > 0 && !!props.onChangeText;

  return (
    <View style={[styles.wrapper, chrome === 'none' ? { flex: 1, marginBottom: 0 } : null, wrapperStyle]}>
      {label ? <FluentText style={[styles.label, { color }]}>{label}</FluentText> : null}
      <View style={[styles.inputWrap, chrome === 'none' ? { flex: 1 } : null]}>
        <TextInput
          ref={inputRef}
          {...props}
          underlineColorAndroid="transparent"
          selectionColor={props.selectionColor ?? accent}
          cursorColor={props.cursorColor ?? accent}
          onFocus={(event) => {
            setFocused(true);
            props.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            props.onBlur?.(event);
          }}
          style={[
            styles.input,
            style,
            {
              backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface,
              color,
              borderRadius: 4,
              borderColor: focused ? accent : isDark ? COLORS.outlineDark : '#D1D1D1',
              borderWidth: 1,
              borderBottomColor: focused ? accent : isDark ? COLORS.outlineDark : '#616161',
              borderBottomWidth: focused && fluentUnderline ? 2 : 1,
            },
            chrome === 'none' ? { backgroundColor: 'transparent', borderWidth: 0, borderBottomWidth: 0, borderColor: 'transparent', borderBottomColor: 'transparent' } : null,
          ]}
          placeholderTextColor={muted}
          accessibilityLabel={props.accessibilityLabel || label}
        />
        {trailing ? <View style={styles.trailing}>{trailing}</View> : showClear ? <View style={styles.trailing}><Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label || props.accessibilityLabel || props.placeholder || 'field'}`} hitSlop={8} onPress={() => props.onChangeText?.('')} style={styles.clearButton}><DismissRegular width={18} height={18} primaryFill={muted} /></Pressable></View> : null}
      </View>
      {hint ? <FluentText style={[styles.hint, { color: muted }]}>{hint}</FluentText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: 14 },
  label: { fontSize: 14, fontWeight: '400', marginBottom: 5 },
  inputWrap: { position: 'relative', justifyContent: 'center' },
  input: {
    minHeight: 48,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    paddingRight: 48,
  },
  trailing: { position: 'absolute', right: 6, top: 6, bottom: 6, justifyContent: 'center' },
  clearButton: { width: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  hint: { marginTop: 6, fontSize: 11, lineHeight: 16 },
});
