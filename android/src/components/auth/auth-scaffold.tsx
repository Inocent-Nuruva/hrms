import React from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { FluentSystemIcon } from '../ui/fluent-system-icon';
import { FluentText as Text } from '../ui/fluent-text';
import { useThemePreference } from '../../hooks/useThemePreference';
import { useAppAccent } from '../../hooks/useAppAccent';
import { COLORS } from '../../lib/config';
import allianceLogo from '../../../assets/images/alliance-logo-wide.png';

export function useAuthColors() {
  const { isDark, toggleTheme } = useThemePreference();
  return {
    isDark,
    toggleTheme,
    canvas: isDark ? '#0B1220' : '#F3F6FB',
    sheet: isDark ? '#141B26' : '#FFFFFF',
    text: isDark ? '#F4F7FB' : '#122033',
    muted: isDark ? '#A7B3C4' : '#5C6B7A',
    link: isDark ? '#8CCBFF' : COLORS.primary,
    field: isDark ? '#101820' : '#F4F7FB',
    line: isDark ? '#2A3646' : '#E4EAF1',
    error: isDark ? '#F2B8B5' : '#B42318',
  };
}

export function authFieldStyle(backgroundColor: string) {
  return {
    borderRadius: 12,
    backgroundColor,
    minHeight: 52,
    fontSize: 16,
  };
}

export function AuthScaffold({
  onBack,
  children,
  variant,
}: {
  onBack?: () => void;
  children: React.ReactNode;
  variant?: 'login';
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const colors = useAuthColors();
  const accent = useAppAccent();
  const [loginOffset] = React.useState(() => new Animated.Value(0));
  const loginContentTop = React.useRef(0);
  const heroHeight = (windowHeight < 760 ? 188 : 216) + insets.top;

  React.useEffect(() => {
    if (variant !== 'login') return;
    const move = (height: number) => {
      const safeTravel = Math.max(0, loginContentTop.current - insets.top - 24);
      const target = height ? -Math.min(height * 0.45, safeTravel) : 0;
      Animated.timing(loginOffset, {
        toValue: target,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    };
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (event) => move(event.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => move(0));
    return () => { show.remove(); hide.remove(); loginOffset.stopAnimation(); };
  }, [variant, insets.top, loginOffset]);

  if (variant === 'login') {
    return (
      <View style={[styles.root, { backgroundColor: colors.isDark ? '#0E1020' : '#F5F7FC' }]}>
        <StatusBar style={colors.isDark ? 'light' : 'dark'} />
        <AmbientArtwork width={windowWidth} height={windowHeight} isDark={colors.isDark} accent={accent} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <ScrollView contentContainerStyle={[styles.loginScroll, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false}>
            <Animated.View onLayout={(event) => { loginContentTop.current = event.nativeEvent.layout.y; }} style={[styles.loginContent, { transform: [{ translateY: loginOffset }] }]}>{children}</Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.canvas }]}>
      <StatusBar style="light" />
      <View style={[styles.hero, { height: heroHeight, backgroundColor: colors.isDark ? '#0A3F78' : COLORS.primary }]}>
        <View pointerEvents="none" style={styles.heroArt}>
          <View style={styles.heroRingOuter} />
          <View style={styles.heroRingInner} />
          <View style={styles.heroSpark} />
        </View>
        {onBack ? (
          <Pressable
            accessibilityLabel="Back to sign in"
            hitSlop={8}
            onPress={onBack}
            style={[styles.heroButton, { top: insets.top + 8, left: 16 }]}
          >
            <FluentSystemIcon name="chevron-left" size={22} color="#FFFFFF" />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityLabel={colors.isDark ? 'Use light theme' : 'Use dark theme'}
          hitSlop={8}
          onPress={colors.toggleTheme}
          style={[styles.heroButton, { top: insets.top + 8, right: 16 }]}
        >
          <FluentSystemIcon name={colors.isDark ? 'sun' : 'moon'} size={20} color="#FFFFFF" />
        </Pressable>
        <View style={[styles.heroBody, { paddingTop: insets.top }]}>
          <View style={styles.logoPlate}>
            <Image
              accessibilityLabel="Alliance Insurance"
              alt="Alliance Insurance"
              resizeMode="contain"
              source={allianceLogo}
              style={styles.logo}
            />
          </View>
          <View style={styles.heroCaptionPill}>
            <FluentSystemIcon name="work" size={14} color="#FFFFFF" />
            <Text style={styles.heroCaption}>Employee workspace</Text>
          </View>
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.sheet,
                paddingBottom: Math.max(insets.bottom, 16) + 12,
              },
            ]}
          >
            {children}
            <Text style={[styles.footer, { color: colors.muted }]}>
              © {new Date().getFullYear()} Alliance Insurance Corporation Ltd
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

export function AmbientArtwork({ width, height, isDark, accent: selectedAccent }: { width: number; height: number; isDark: boolean; accent?: string }) {
  const accent = selectedAccent ?? (isDark ? '#546DE8' : '#6D8FEF');
  const line = accent;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Defs>
          <LinearGradient id="loginGlow" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={accent} stopOpacity={isDark ? 0.22 : 0.16} />
            <Stop offset="1" stopColor={accent} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Circle cx={width + 25} cy={65} r={210} fill="url(#loginGlow)" />
        <Circle cx={-55} cy={height - 55} r={230} fill="url(#loginGlow)" />
        {Array.from({ length: Math.ceil(width / 54) }, (_, i) => (
          <Path key={`v${i}`} d={`M ${i * 54 + 18} 0 V ${height}`} stroke={line} strokeOpacity={isDark ? 0.055 : 0.09} strokeWidth="1" />
        ))}
        {Array.from({ length: Math.ceil(height / 54) }, (_, i) => (
          <Path key={`h${i}`} d={`M 0 ${i * 54 + 16} H ${width}`} stroke={line} strokeOpacity={isDark ? 0.055 : 0.09} strokeWidth="1" />
        ))}
        <Circle cx={width - 22} cy={height - 94} r="142" stroke={accent} strokeOpacity="0.2" strokeWidth="1" fill="none" />
        <Circle cx={width - 22} cy={height - 94} r="97" stroke={accent} strokeOpacity="0.2" strokeWidth="1" fill="none" />
        <Circle cx={width - 22} cy={height - 94} r="51" stroke={accent} strokeOpacity="0.16" strokeWidth="1" fill="none" />
        <Path d={`M 0 ${height - 225} C ${width * 0.3} ${height - 310}, ${width * 0.5} ${height - 120}, ${width} ${height - 215}`} stroke={accent} strokeOpacity="0.22" strokeWidth="1.5" fill="none" />
        {[[0.12, 0.09], [0.77, 0.15], [0.9, 0.3], [0.2, 0.66], [0.7, 0.78], [0.37, 0.91]].map(([x, y], i) => (
          <Circle key={`dot${i}`} cx={width * x} cy={height * y} r={i % 2 ? 2 : 1.4} fill={accent} fillOpacity={isDark ? 0.46 : 0.4} />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loginScroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  loginContent: { width: '100%', alignItems: 'center' },
  hero: {
    overflow: 'hidden',
  },
  heroArt: { ...StyleSheet.absoluteFill },
  heroRingOuter: { position: 'absolute', width: 300, height: 300, borderRadius: 150, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', right: -90, top: 6 },
  heroRingInner: { position: 'absolute', width: 210, height: 210, borderRadius: 105, borderWidth: 1, borderColor: 'rgba(255,255,255,0.24)', right: -40, top: 50 },
  heroSpark: { position: 'absolute', width: 14, height: 14, borderRadius: 7, backgroundColor: '#8BD7FF', left: 35, top: 85, opacity: 0.75 },
  heroBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 28,
  },
  heroButton: {
    position: 'absolute',
    zIndex: 2,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  logoPlate: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  logo: {
    width: 180,
    height: 66,
  },
  heroCaption: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },
  heroCaptionPill: { flexDirection: 'row', gap: 7, alignItems: 'center', marginTop: 12, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: 'rgba(255,255,255,0.16)' },
  flex: {
    flex: 1,
    marginTop: -32,
  },
  scrollContent: {
    flexGrow: 1,
    width: '100%',
  },
  sheet: {
    flexGrow: 1,
    alignSelf: 'stretch',
    width: '100%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 20,
    shadowColor: '#0A3F78',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 0,
  },
  footer: {
    marginTop: 16,
    textAlign: 'center',
    fontSize: 11,
    lineHeight: 16,
  },
});
