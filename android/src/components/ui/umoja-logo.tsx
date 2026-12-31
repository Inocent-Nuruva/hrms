import React from 'react';
import { Text as NativeText, type StyleProp, type TextStyle } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { APP_BRAND } from '../../lib/config';
import { Text } from './text';

/** The Umoja HRMS symbol, drawn from branding/source/umoja-hrms-symbol-indigo.svg. */
export function UmojaMark({ size, isDark }: { size: number; isDark: boolean }) {
  const outer = isDark ? '#FFFFFF' : '#4546A5';
  const centre = isDark ? '#B9BAF0' : '#8889DB';
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" accessible={false}>
      <G fill={outer}>
        <Circle cx={20} cy={23} r={10} />
        <Circle cx={100} cy={23} r={10} />
        <Path d="M10 42H30V62a30 30 0 0 0 60 0V42H110V62a50 50 0 0 1-100 0Z" />
      </G>
      <G fill={centre}>
        <Circle cx={60} cy={20} r={13} />
        <Path d="M40 42H80V62a20 20 0 0 1-40 0Z" />
      </G>
    </Svg>
  );
}

/**
 * The product name: first word extra bold, second in normal weight.
 * Use systemFont before the app's own fonts have loaded.
 */
export function AppBrandName({ style, systemFont = false }: { style?: StyleProp<TextStyle>; systemFont?: boolean }) {
  const Word = systemFont ? NativeText : Text;
  return (
    <NativeText style={style}>
      <Word style={{ fontWeight: '800' }}>{APP_BRAND.primary}</Word>{' '}
      <Word style={{ fontWeight: '400' }}>{APP_BRAND.secondary}</Word>
    </NativeText>
  );
}
