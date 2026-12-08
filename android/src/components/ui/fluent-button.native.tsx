import React from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { ButtonV1 } from '@fluentui-react-native/button';
import { FluentActivityIndicator } from './fluent-activity-indicator';
import { useAppAccent } from '../../hooks/useAppAccent';
import { useAppAccentForeground } from '../../hooks/useAppAccent';
import { FluentText } from './fluent-text';

interface Props {
  children: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  loading?: boolean;
  block?: boolean;
  centered?: boolean;
  size?: 'small' | 'medium' | 'large';
  appearance?: 'primary' | 'secondary' | 'subtle' | 'transparent' | 'outline';
}

export function FluentButton({ children, onPress, style, disabled, loading, block, centered, size = 'medium', appearance = 'primary' }: Props) {
  const accent = useAppAccent();
  const accentForeground = useAppAccentForeground();
  if (appearance === 'primary') {
    const button = (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: Boolean(disabled || loading) }}
        onPress={onPress}
        disabled={disabled || loading}
        style={({ pressed }) => [
          {
            minHeight: size === 'large' ? 48 : size === 'small' ? 32 : 40,
            paddingHorizontal: size === 'small' ? 12 : 16,
            borderRadius: 4,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            alignSelf: block ? 'stretch' : 'flex-start',
            opacity: disabled ? 0.5 : pressed ? 0.84 : 1,
          },
          style,
          { backgroundColor: accent },
        ]}
      >
        {loading ? <FluentActivityIndicator size="small" color={accentForeground} /> : null}
        <FluentText style={{ color: accentForeground, fontWeight: '600', textAlign: 'center' }}>{children}</FluentText>
      </Pressable>
    );
    return centered ? <View style={{ alignSelf: 'center' }}>{button}</View> : button;
  }
  const button = (
    <ButtonV1
      appearance={appearance}
      size={size}
      block={block}
      onClick={onPress}
      disabled={disabled || loading}
      style={[
        appearance === 'secondary' || appearance === 'outline' ? { borderColor: accent } : undefined,
        centered ? { alignSelf: 'center' } : undefined,
        style,
      ]}
    >
      {loading ? <FluentActivityIndicator size="small" color={accent} /> : null}
      {appearance === 'secondary' || appearance === 'outline'
          ? <FluentText style={{ color: accent, fontWeight: '600' }}>{children}</FluentText>
          : children}
    </ButtonV1>
  );

  return centered ? <View style={{ alignSelf: 'center' }}>{button}</View> : button;
}
