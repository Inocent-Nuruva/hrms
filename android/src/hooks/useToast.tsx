import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckmarkCircle20Regular, Dismiss20Regular, ErrorCircle20Regular, Info20Regular } from '@fluentui/react-native-icons';

import { useThemePreference } from './useThemePreference';
import { useAppAccent } from './useAppAccent';
import { COLORS } from '../lib/config';
import { FluentText } from '../components/ui/fluent-text';
import { ButtonV1 as FluentButtonV1 } from '@fluentui-react-native/button';

export type ToastType = 'error' | 'success' | 'info';

export interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastOptions {
  message: string;
  type?: ToastType;
  duration?: number;
  action?: ToastAction;
}

interface ToastContextValue {
  show: (options: ToastOptions | string) => void;
  error: (message: string, options?: Partial<Omit<ToastOptions, 'message' | 'type'>>) => void;
  success: (message: string, options?: Partial<Omit<ToastOptions, 'message' | 'type'>>) => void;
  info: (message: string, options?: Partial<Omit<ToastOptions, 'message' | 'type'>>) => void;
  hide: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

interface CurrentToast extends ToastOptions {
  id: number;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<CurrentToast | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [translateY] = useState(() => new Animated.Value(-80));
  const [opacity] = useState(() => new Animated.Value(0));
  const idCounter = useRef(0);

  const hide = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -80,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setCurrent(null);
      translateY.setValue(-80);
      opacity.setValue(0);
    });
  }, [translateY, opacity]);

  const show = useCallback(
    (options: ToastOptions | string) => {
      const toastOptions: ToastOptions =
        typeof options === 'string' ? { message: options } : options;

      // Clear any existing
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }

      const newToast: CurrentToast = {
        ...toastOptions,
        type: toastOptions.type ?? 'info',
        duration: toastOptions.duration ?? (toastOptions.type === 'error' ? 7000 : 4500),
        id: ++idCounter.current,
      };

      setCurrent(newToast);

      // Animate in
      translateY.setValue(-80);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          speed: 20,
          bounciness: 4,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 160,
          useNativeDriver: true,
        }),
      ]).start();

      // Auto dismiss (longer if has action)
      const baseDuration = newToast.duration ?? 4500;
      const dismissAfter = newToast.action ? Math.max(baseDuration, 8000) : baseDuration;

      timeoutRef.current = setTimeout(() => {
        hide();
      }, dismissAfter);
    },
    [hide, translateY, opacity]
  );

  const error = useCallback(
    (message: string, options?: Partial<Omit<ToastOptions, 'message' | 'type'>>) => {
      show({ message, type: 'error', ...options });
    },
    [show]
  );

  const success = useCallback(
    (message: string, options?: Partial<Omit<ToastOptions, 'message' | 'type'>>) => {
      show({ message, type: 'success', ...options });
    },
    [show]
  );

  const info = useCallback(
    (message: string, options?: Partial<Omit<ToastOptions, 'message' | 'type'>>) => {
      show({ message, type: 'info', ...options });
    },
    [show]
  );

  // Cleanup
  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const value = React.useMemo(
    () => ({ show, error, success, info, hide }),
    [show, error, success, info, hide]
  );

  return (
    <ToastContext.Provider value={value}>
      <View style={styles.providerRoot}>
        {children}
        {current ? (
          <ToastRenderer
            toast={current}
            onHide={hide}
            translateY={translateY}
            opacity={opacity}
          />
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

function ToastRenderer({
  toast,
  onHide,
  translateY,
  opacity,
}: {
  toast: CurrentToast;
  onHide: () => void;
  translateY: Animated.Value;
  opacity: Animated.Value;
}) {
  const insets = useSafeAreaInsets();
  const { isDark } = useThemePreference();
  const appAccent = useAppAccent();

  const type = toast.type ?? 'info';

  const backgroundColor = isDark ? COLORS.surfaceDark : COLORS.surface;
  const textColor = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const borderColor = isDark ? COLORS.outlineDark : COLORS.outline;
  const accentColor = type === 'error' ? COLORS.error : type === 'success' ? COLORS.success : appAccent;
  const title = type === 'error' ? 'Unable to continue' : type === 'success' ? 'Done' : 'Notice';
  const Icon = type === 'error' ? ErrorCircle20Regular : type === 'success' ? CheckmarkCircle20Regular : Info20Regular;

  const handleActionPress = () => {
    if (toast.action) {
      toast.action.onPress();
      // Close after action unless the action itself shows another toast
      onHide();
    }
  };

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Animated.View
        accessibilityRole="alert"
        accessibilityLiveRegion={type === 'error' ? 'assertive' : 'polite'}
        style={[styles.container, { top: insets.top + 8, opacity, transform: [{ translateY }], backgroundColor, borderColor }]}
      >
        <Icon primaryFill={accentColor} width={20} height={20} style={styles.icon} />
        <View style={styles.content}>
          <FluentText style={[styles.title, { color: textColor }]}>{title}</FluentText>
          <FluentText style={[styles.message, { color: textColor }]}>{toast.message}</FluentText>
          {toast.action ? (
            <FluentButtonV1 appearance="subtle" onClick={handleActionPress} style={styles.actionButton}>
              <FluentText style={[styles.actionText, { color: accentColor }]}>{toast.action.label}</FluentText>
            </FluentButtonV1>
          ) : null}
        </View>
        <Pressable onPress={onHide} hitSlop={10} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Dismiss notification">
          <Dismiss20Regular primaryFill={textColor} width={20} height={20} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 100,
    elevation: 100,
  },
  providerRoot: { flex: 1 },
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    maxWidth: 430,
    alignSelf: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 16,
    paddingRight: 12,
    paddingLeft: 16,
    elevation: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  icon: { marginTop: 2, marginRight: 12 },
  content: {
    flex: 1,
    gap: 3,
  },
  title: { fontSize: 16, fontWeight: '700' },
  message: {
    fontSize: 14,
    lineHeight: 20,
  },
  actionButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 0,
  },
  actionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  closeButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
