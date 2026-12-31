import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScaffold, authFieldStyle, useAuthColors } from '../components/auth/auth-scaffold';
import { FluentButton as Button } from '../components/ui/fluent-button';
import { FluentInput as Input } from '../components/ui/fluent-input';
import { FluentText as Text } from '../components/ui/fluent-text';
import { useAuth } from '../hooks/useAuth';
import { isStrongNewPassword, NEW_PASSWORD_REQUIREMENTS } from '../lib/password-rules';

export function RequiredPasswordChangeScreen() {
  const auth = useAuth();
  const colors = useAuthColors();
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    if (busy) return;
    if (!currentPassword) return setError('Enter your temporary password.');
    if (!isStrongNewPassword(newPassword)) return setError(NEW_PASSWORD_REQUIREMENTS);
    if (newPassword !== confirmPassword) return setError('The new passwords do not match.');
    if (newPassword === currentPassword) return setError('Choose a password different from your temporary password.');

    setBusy(true);
    setError('');
    try {
      await auth.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not change your password. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScaffold issuerName={auth.user?.companyName}>
      <Text style={[styles.title, { color: colors.text }]}>Set a new password</Text>
      <Text style={[styles.intro, { color: colors.muted }]}>
        Your account has a temporary password. Change it to continue to your workspace.
      </Text>
      <View style={styles.form}>
        <Text style={[styles.label, { color: colors.text }]}>Temporary password</Text>
        <Input accessibilityLabel="Temporary password" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" style={authFieldStyle(colors.field)} />
        <Text style={[styles.label, { color: colors.text }]}>New password</Text>
        <Input accessibilityLabel="New password" value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" style={authFieldStyle(colors.field)} />
        <Text style={[styles.hint, { color: colors.muted }]}>{NEW_PASSWORD_REQUIREMENTS}</Text>
        <Text style={[styles.label, { color: colors.text }]}>Confirm new password</Text>
        <Input accessibilityLabel="Confirm new password" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" style={authFieldStyle(colors.field)} />
        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{error}</Text> : null}
        <Button loading={busy} disabled={busy} onPress={() => void submit()} size="large" block style={styles.action}>Change password and continue</Button>
        <Button disabled={busy} onPress={() => void auth.logout(true)} appearance="subtle" block style={styles.signOut}>Use a different account</Button>
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 28, lineHeight: 36, fontWeight: '700' },
  intro: { marginTop: 8, fontSize: 15, lineHeight: 22 },
  form: { marginTop: 24, width: '100%' },
  label: { marginBottom: 6, marginTop: 14, fontSize: 13, fontWeight: '600' },
  hint: { marginTop: 8, fontSize: 12, lineHeight: 18 },
  error: { marginTop: 14, fontSize: 13, lineHeight: 19 },
  action: { marginTop: 24, minHeight: 52, borderRadius: 12 },
  signOut: { marginTop: 10 },
});
