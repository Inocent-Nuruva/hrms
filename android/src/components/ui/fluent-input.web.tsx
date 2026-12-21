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
  return (
    <View style={[{ position: 'relative' }, wrapperStyle]}>
      <Input {...props} />
      {trailing ? <View style={{ position: 'absolute', right: 6, top: 34 }}>{trailing}</View> : null}
    </View>
  );
}
