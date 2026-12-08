import React from 'react';
import { View, type TextInput, type TextInputProps } from 'react-native';
import { Input } from './input';

interface Props extends TextInputProps {
  inputRef?: React.Ref<TextInput>;
  label?: string;
  hint?: string;
  trailing?: React.ReactNode;
  fluentUnderline?: boolean;
  chrome?: 'default' | 'none';
}

export function FluentInput({ inputRef: _inputRef, trailing, fluentUnderline: _fluentUnderline, chrome: _chrome, ...props }: Props) {
  return (
    <View style={{ position: 'relative' }}>
      <Input {...props} />
      {trailing ? <View style={{ position: 'absolute', right: 6, top: 34 }}>{trailing}</View> : null}
    </View>
  );
}
