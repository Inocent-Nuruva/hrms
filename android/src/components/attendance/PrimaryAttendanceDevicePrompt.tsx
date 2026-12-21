import React from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import { useAuth } from '../../hooks/useAuth';
import { api, getAttendanceDeviceDescriptor } from '../../lib/api';
import * as SecureStore from '../../lib/secure-store';
import { primaryAttendanceChoiceKey } from '../../lib/attendance-storage-keys';
import { useToast } from '../../hooks/useToast';
import { FluentButton } from '../ui/fluent-button';
import { Text } from '../ui/text';

export function PrimaryAttendanceDevicePrompt() {
  const auth = useAuth();
  const toast = useToast();
  const [visible, setVisible] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const account = auth.user?.email?.trim().toLowerCase();
  const key = primaryAttendanceChoiceKey(account);

  React.useEffect(() => {
    if (Platform.OS === 'web' || !auth.isAuthenticated || !account || !key || !auth.employee) {
      setVisible(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const choice = await SecureStore.getItemAsync(key).catch(() => null);
      if (choice || cancelled) return;
      try {
        const descriptor = await getAttendanceDeviceDescriptor();
        const status = await api.getMyPrimaryAttendanceDevice(descriptor.deviceIdentifier);
        if (status.status === 'NONE' && !cancelled) setVisible(true);
        if (status.status === 'CURRENT_PRIMARY' && !cancelled) await SecureStore.setItemAsync(key, 'primary');
      } catch {
        // The attendance screen can retry when the connection is available.
      }
    })();
    return () => { cancelled = true; };
  }, [auth.isAuthenticated, auth.employee, account, key]);

  const choose = async (primary: boolean) => {
    if (!key) return;
    setBusy(true);
    try {
      if (primary) {
        await api.setPrimaryAttendanceDevice(await getAttendanceDeviceDescriptor());
        await SecureStore.setItemAsync(key, 'primary');
        toast.success('This phone is now your primary attendance device.');
      } else {
        await SecureStore.setItemAsync(key, 'declined');
        toast.info('Attendance check-in is unavailable until you set a primary phone.');
      }
      setVisible(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not set your primary attendance phone.');
    } finally {
      setBusy(false);
    }
  };

  return <Modal visible={visible} transparent animationType="fade" onRequestClose={() => void choose(false)}>
    <View style={styles.scrim}>
      <View style={styles.panel}>
        <Text style={styles.title}>Use this phone for attendance?</Text>
        <Text style={styles.body}>Set this as the primary attendance phone for {account}. Only this phone can check in or out until an administrator releases it.</Text>
        <FluentButton block loading={busy} onPress={() => void choose(true)}>Set as primary</FluentButton>
        <FluentButton block appearance="secondary" disabled={busy} onPress={() => void choose(false)}>Not now</FluentButton>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  panel: { backgroundColor: '#FFFFFF', borderRadius: 8, padding: 24, gap: 16 },
  title: { fontSize: 21, fontWeight: '700', color: '#181818' },
  body: { fontSize: 14, lineHeight: 22, color: '#424242' },
});
