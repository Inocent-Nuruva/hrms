import React from 'react';
import { View, type StyleProp, type TextInput, type TextInputProps, type ViewStyle } from 'react-native';
import { Input } from './input';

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

export function FluentInput({ inputRef: _inputRef, trailing, wrapperStyle, clearable: _clearable, fluentUnderline: _fluentUnderline, chrome: _chrome, ...props }: Props) {
  // Native-only presentation props are accepted so callers share one API.
  void _inputRef;
  void _clearable;
  void _fluentUnderline;
  void _chrome;
  return (
    <View style={[{ position: 'relative', minWidth: 0 }, wrapperStyle]}>
      <Input {...props} style={[props.style, trailing ? { paddingRight: 42 } : undefined]} />
      {trailing ? <View style={{ position: 'absolute', right: 6, top: 0, bottom: 14, justifyContent: 'center' }}>{trailing}</View> : null}
    </View>
  );
}
