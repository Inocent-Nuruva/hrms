import React from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { COLORS } from '../../lib/config';
import { useThemePreference } from '../../hooks/useThemePreference';
import { TouchableScale } from './touchable-scale';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  variant?: 'default' | 'elevated';
  transparent?: boolean;
}

export function Card({ children, style, onPress, accessibilityLabel, variant = 'default', transparent = false }: CardProps) {
  const { isDark } = useThemePreference();
  const elevated = variant === 'elevated';

  const cardStyle = [
    styles.card,
    elevated && styles.elevatedCard,
    {
      backgroundColor: transparent ? 'transparent' : (isDark ? COLORS.surfaceDark : COLORS.surface),
      borderColor: isDark ? COLORS.outlineDark : COLORS.outline,
      shadowColor: '#000000',
      shadowOpacity: elevated ? (isDark ? 0.28 : 0.10) : 0,
      shadowOffset: { width: 0, height: elevated ? 3 : 1 },
      shadowRadius: elevated ? 12 : 0,
      elevation: elevated ? 3 : 0,
    },
    style,
  ];

  if (onPress) {
    return (
      <TouchableScale
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={cardStyle}
      >
        {children}
      </TouchableScale>
    );
  }

  return <View style={cardStyle}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  elevatedCard: { borderRadius: 8 },
});
