import React from 'react';
import Svg, { Line } from 'react-native-svg';
import { View } from 'react-native';
import { BarChart3 } from 'lucide-react-native';

export function ScorecardRing({ value, color, track }: { value: number; color: string; track: string }) {
  const segments = 40;
  const active = Math.round(Math.max(0, Math.min(100, value)) / 100 * segments);
  return <View style={{ width: 72, height: 72, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`${value.toFixed(2)} percent`}>
    <Svg width={72} height={72} viewBox="0 0 72 72" style={{ position: 'absolute' }}>
      {Array.from({ length: segments }, (_, index) => {
        const angle = (index / segments * Math.PI * 2) - Math.PI / 2;
        const inner = 25;
        const outer = 32;
        return <Line key={index} x1={36 + Math.cos(angle) * inner} y1={36 + Math.sin(angle) * inner} x2={36 + Math.cos(angle) * outer} y2={36 + Math.sin(angle) * outer} stroke={index < active ? color : track} strokeWidth={2.8} strokeLinecap="round" />;
      })}
    </Svg>
    <BarChart3 size={22} color={color} />
  </View>;
}
