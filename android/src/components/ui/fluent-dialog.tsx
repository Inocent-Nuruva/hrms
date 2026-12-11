import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { InfoRegular } from '../../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-5';
import { WarningRegular } from '../../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-11';
import { useAppAccent } from '../../hooks/useAppAccent';
import { useThemePreference } from '../../hooks/useThemePreference';
import { COLORS } from '../../lib/config';
import { Text } from './text';
import { FluentButton } from './fluent-button';

type DialogAction = {
  text: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
};

type DialogOptions = {
  cancelable?: boolean;
  onDismiss?: () => void;
};

type DialogRequest = {
  id: number;
  title: string;
  message: string;
  actions: DialogAction[];
  options?: DialogOptions;
};

const listeners = new Set<(dialog: DialogRequest) => void>();
const pending: DialogRequest[] = [];
let nextId = 0;

/** Presents an app-themed replacement for React Native's Alert.alert. */
export function showFluentDialog(
  title?: string,
  message?: string,
  actions?: DialogAction[],
  options?: DialogOptions,
) {
  const request: DialogRequest = {
    id: ++nextId,
    title: title ?? '',
    message: message ?? '',
    actions: actions?.length ? actions : [{ text: 'OK' }],
    options,
  };
  if (!listeners.size) pending.push(request);
  else listeners.forEach((listener) => listener(request));
}

export function FluentDialogProvider({ children }: { children: React.ReactNode }) {
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const [queue, setQueue] = React.useState<DialogRequest[]>([]);
  const closing = React.useRef(false);
  const active = queue[0];

  React.useEffect(() => {
    const receive = (dialog: DialogRequest) => setQueue((current) => [...current, dialog]);
    listeners.add(receive);
    if (pending.length) setQueue((current) => [...current, ...pending.splice(0)]);
    return () => { listeners.delete(receive); };
  }, []);
  React.useEffect(() => { closing.current = false; }, [active?.id]);

  const close = (action?: DialogAction, dismissed = false) => {
    if (!active || closing.current) return;
    closing.current = true;
    setQueue((current) => current.slice(1));
    Promise.resolve().then(() => {
      if (dismissed) active.options?.onDismiss?.();
      else action?.onPress?.();
    });
  };

  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const destructive = active?.actions.some((action) => action.style === 'destructive') ?? false;

  return <>
    {children}
    <Modal
      transparent
      statusBarTranslucent
      animationType="fade"
      visible={Boolean(active)}
      onRequestClose={() => { if (active?.options?.cancelable) close(undefined, true); }}
    >
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss dialog"
          onPress={() => { if (active?.options?.cancelable) close(undefined, true); }}
          style={StyleSheet.absoluteFill}
        />
        <View accessibilityRole="alert" accessibilityViewIsModal style={[styles.dialog, { backgroundColor: surface, borderColor: border }]}>
          <View style={styles.heading}>
            {destructive ? <WarningRegular width={22} height={22} primaryFill={COLORS.error} /> : <InfoRegular width={22} height={22} primaryFill={accent} />}
            <Text style={[styles.title, { color: foreground }]}>{active?.title}</Text>
          </View>
          {active?.message ? <ScrollView style={styles.messageScroll} contentContainerStyle={styles.messageContent}><Text style={[styles.message, { color: muted }]}>{active.message}</Text></ScrollView> : null}
          <View style={styles.actions}>
            {active?.actions.map((action, index) => action.style === 'destructive'
              ? <Pressable key={`${action.text}-${index}`} accessibilityRole="button" onPress={() => close(action)} style={({ pressed }) => [styles.dangerButton, { borderColor: COLORS.error, opacity: pressed ? 0.75 : 1 }]}><Text style={[styles.dangerText, { color: COLORS.error }]}>{action.text}</Text></Pressable>
              : <FluentButton key={`${action.text}-${index}`} size="small" appearance={action.style === 'cancel' ? 'secondary' : 'primary'} onPress={() => close(action)}>{action.text}</FluentButton>)}
          </View>
        </View>
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0, 0, 0, 0.52)' },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '75%', borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 20, gap: 14, elevation: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1, fontSize: 17, lineHeight: 23, fontWeight: '700' },
  messageScroll: { flexGrow: 0 },
  messageContent: { paddingBottom: 2 },
  message: { fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  dangerButton: { minHeight: 32, paddingHorizontal: 12, borderWidth: 1, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  dangerText: { fontSize: 13, fontWeight: '600' },
});
