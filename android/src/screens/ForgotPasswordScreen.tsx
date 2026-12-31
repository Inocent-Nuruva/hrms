import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { FluentInput as Input } from '../components/ui/fluent-input';
import { FluentSystemIcon } from '../components/ui/fluent-system-icon';
import { FluentText as Text } from '../components/ui/fluent-text';
import { api, type ApiError } from '../lib/api';
import { AuthScaffold, useAuthColors } from '../components/auth/auth-scaffold';
import { useAppAccent } from '../hooks/useAppAccent';
import { useSignInBrand } from '../hooks/useSignInBrand';

const SUCCESS_MESSAGE =
  'If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.';

export function ForgotPasswordScreen() {
  const router = useRouter();
  const { slug, brand } = useSignInBrand();
  const params = useLocalSearchParams<{ email?: string | string[] }>();
  const colors = useAuthColors();
  const accent = useAppAccent();
  const initialEmail = Array.isArray(params.email) ? params.email[0] : params.email;
  const [email, setEmail] = React.useState(initialEmail || '');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [success, setSuccess] = React.useState('');

  const submit = async () => {
    if (!email.trim()) {
      setError('Enter your email address.');
      setSuccess('');
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await api.forgotPassword(email, slug);
      setSuccess(SUCCESS_MESSAGE);
    } catch (requestError: unknown) {
      const status = (requestError as ApiError)?.status;
      if (status === 404 || status === 200) {
        setSuccess(SUCCESS_MESSAGE);
      } else {
        setError(requestError instanceof Error ? requestError.message : 'Unable to send a reset link right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthScaffold variant="login">
      <View style={styles.mark}><FluentSystemIcon name={success ? 'check' : 'account-key'} size={46} /></View>
      <Text style={[styles.headline, { color: colors.text }]}>
        {success ? 'Check your inbox' : 'Reset your password'}
      </Text>
      <Text style={[styles.supportingCopy, { color: colors.muted }]}>
        {success ? SUCCESS_MESSAGE : brand ? `Request a reset link for your ${brand.name} account.` : 'We’ll email a link if this address is on an account.'}
      </Text>

      {success ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace({ pathname: '/login', params: slug ? { company: slug } : {} })}
          style={({ pressed }) => [styles.submitButton, styles.successAction, { borderColor: accent, backgroundColor: `${accent}${pressed ? '30' : '18'}` }]}
        >
          <Text style={[styles.submitText, { color: accent }]}>Back to sign in</Text>
        </Pressable>
      ) : (
        <View style={styles.form}>
          <View style={[styles.credentialPanel, { backgroundColor: colors.sheet }]}>
            <View style={styles.credentialRow}>
              <FluentSystemIcon name="mail" size={19} color={colors.link} />
              <Input
                accessibilityLabel="Email"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                onChangeText={setEmail}
                onSubmitEditing={() => { if (!loading) void submit(); }}
                placeholder="Email address"
                returnKeyType="done"
                style={styles.credentialInput}
                wrapperStyle={styles.credentialInputWrapper}
                chrome="none"
                value={email}
              />
            </View>
          </View>
          {error ? <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: loading }}
            disabled={loading}
            onPress={() => void submit()}
            style={({ pressed }) => [styles.submitButton, { borderColor: accent, backgroundColor: `${accent}${pressed ? '30' : '18'}`, opacity: loading ? 0.65 : 1 }]}
          >
            {loading ? <ActivityIndicator size="small" color={accent} /> : null}
            <Text style={[styles.submitText, { color: accent }]}>Send reset link</Text>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => router.replace({ pathname: '/login', params: slug ? { company: slug } : {} })} style={styles.backLinkButton}>
            <Text style={[styles.backLink, { color: colors.muted }]}>Back to sign in</Text>
          </Pressable>
        </View>
      )}
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  mark: { marginBottom: 20, alignItems: 'center' },
  headline: {
    fontSize: 31,
    lineHeight: 39,
    fontWeight: '700',
    textAlign: 'center',
  },
  supportingCopy: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 300,
  },
  form: {
    marginTop: 18,
    width: '100%',
    maxWidth: 440,
  },
  credentialPanel: { width: '100%', borderRadius: 11, overflow: 'hidden', marginTop: 14 },
  credentialRow: { minHeight: 49, flexDirection: 'row', alignItems: 'center', paddingLeft: 15, gap: 8 },
  credentialInput: { flex: 1, minHeight: 48, fontSize: 14, paddingLeft: 0 },
  credentialInputWrapper: { flex: 1, minWidth: 0 },
  errorText: {
    marginTop: 10,
    fontSize: 13,
    lineHeight: 18,
  },
  submitButton: {
    alignSelf: 'stretch',
    width: '100%',
    minHeight: 54,
    marginTop: 26,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  submitText: { fontSize: 16, fontWeight: '700' },
  successAction: { width: '100%', maxWidth: 440 },
  backLinkButton: {
    alignSelf: 'center',
    marginTop: 8,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  backLink: { fontSize: 14, fontWeight: '600' },
});
