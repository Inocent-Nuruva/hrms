import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

export function ScreenTransition({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={style}>{children}</View>;
}
