import React, { useState } from 'react';
import {
  View,
  Image,
  StyleSheet,
  Pressable,
  Modal,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { TouchableScale } from '../components/ui/touchable-scale';
import { useRouter } from 'expo-router';

import { FluentInput as Input } from '../components/ui/fluent-input';
import { FluentAlertDialog } from '../components/ui/fluent-alert-dialog';
import { FluentSystemIcon } from '../components/ui/fluent-system-icon';
import { AppBrandName, UmojaMark } from '../components/ui/umoja-logo';
import type { UseAuthReturn } from '../hooks/useAuth';
import { FluentText as Text } from '../components/ui/fluent-text';
import { getRememberedEmails, rememberSuccessfulEmail } from '../lib/remembered-emails';
import { useAppAccent } from '../hooks/useAppAccent';
import { AuthScaffold, authFieldStyle, useAuthColors } from '../components/auth/auth-scaffold';
import { useSignInBrand } from '../hooks/useSignInBrand';

interface LoginScreenProps {
  auth: UseAuthReturn;
}

export function LoginScreen({ auth }: LoginScreenProps) {
  const router = useRouter();
  const { slug, brand, logoUri } = useSignInBrand();
  const colors = useAuthColors();
  const accent = useAppAccent();
  const passwordRef = React.useRef<TextInput>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberedEmails, setRememberedEmails] = useState<string[]>([]);
  const [showRememberedEmails, setShowRememberedEmails] = useState(false);
  const [useOtherAccount, setUseOtherAccount] = useState(false);
  const [authAlert, setAuthAlert] = useState<{ title: string; message: string; onRetry?: () => void } | null>(null);

  const fieldStyle = { ...authFieldStyle(colors.field), minHeight: 46 };
  const showOtp = auth.requiresOtp;
  const selectedEmailMatchesLinkedAccount = Boolean(
    auth.biometricAccountEmail && email.trim().toLowerCase() === auth.biometricAccountEmail.trim().toLowerCase(),
  );
  const linkedAccountMode = Boolean(auth.biometricAccountEmail && (!useOtherAccount || selectedEmailMatchesLinkedAccount));
  const signInEmail = linkedAccountMode ? auth.biometricAccountEmail! : email.trim();
  const showBiometricLogin = !slug && linkedAccountMode && auth.biometricEnabled && auth.hasStoredSession && !showOtp;

  React.useEffect(() => {
    if (auth.isAuthenticated) setUseOtherAccount(false);
  }, [auth.isAuthenticated]);

  React.useEffect(() => {
    let active = true;
    void getRememberedEmails().then((storedEmails) => {
      if (active) setRememberedEmails(storedEmails);
    });

    return () => {
      active = false;
    };
  }, []);

  const saveCurrentEmail = async () => {
    const updated = await rememberSuccessfulEmail(signInEmail);
    setRememberedEmails(updated);
  };

  const handleLogin = async () => {
    if (!signInEmail || !password.trim()) {
      setAuthAlert({
        title: 'Complete sign in',
        message: 'Enter your email and password to continue.',
      });
      return;
    }
    try {
      const result = await auth.login(signInEmail, password, slug);
      if (!result.requiresOtp) {
        void saveCurrentEmail();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Login failed. Please try again.';
      const invalidCredentials = /invalid credentials|invalid email or password|incorrect (email|password)|unauthorized|authentication failed|\b401\b/i.test(msg);
      setAuthAlert({
        title: invalidCredentials ? 'Check your sign-in details' : 'Could not sign in',
        message: invalidCredentials
          ? 'The email or password did not match. Check the details and try again. Your entries are still here.'
          : msg,
        onRetry: () => {
          void handleLogin();
        },
      });
    }
  };

  const handleVerify = async () => {
    if (otp.trim().length < 4) {
      setAuthAlert({
        title: 'Verification code required',
        message: 'Enter the verification code sent to your account.',
      });
      return;
    }
    try {
      await auth.verifyOtp(otp.trim());
      void saveCurrentEmail();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Invalid code. Please try again.';
      setAuthAlert({
        title: 'Could not verify your account',
        message: msg,
        onRetry: () => {
          void handleVerify();
        },
      });
    }
  };

  return (
    <AuthScaffold variant="login">
      <View style={styles.loginMark}>{logoUri && brand ?
        <Image source={{ uri: logoUri }} style={{ width: 152, height: 52 }} resizeMode="contain" accessibilityLabel={brand.name} /> :
        <UmojaMark size={76} isDark={colors.isDark} />}</View>
      <Text style={[styles.loginHeadline, { color: colors.text }]}>{showOtp ? 'Verify your account' : brand?.name ?? <AppBrandName />}</Text>
      {showOtp ? <Text style={[styles.loginHint, { color: colors.muted }]}>Enter the code from your authenticator</Text> :
        brand && brand.legalName !== brand.name ? <Text style={[styles.loginHint, { color: colors.muted }]}>{brand.legalName}</Text> : null}

      <View style={styles.authForm}>
        {!showOtp ? (
          <>
            <View style={[styles.credentialPanel, { backgroundColor: colors.sheet }]}>
              <View style={styles.credentialRow}>
                <FluentSystemIcon name="mail" size={19} color={colors.link} />
                {linkedAccountMode ? (
                  <Text accessibilityLabel={`Linked account ${signInEmail}`} numberOfLines={1} style={[styles.credentialEmail, { color: colors.text }]}>{signInEmail}</Text>
                ) : <Input
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              accessibilityLabel="Email"
              autoComplete="email"
              keyboardType="email-address"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordRef.current?.focus()}
              placeholder="Email address"
              style={styles.credentialInput}
              wrapperStyle={styles.credentialInputWrapper}
              chrome="none"
            />}
              </View>
              <View style={[styles.credentialRow, styles.passwordRow, { borderTopColor: colors.line }]}>
                <FluentSystemIcon name="account-key" size={19} color={colors.link} />
                <Input
                  inputRef={passwordRef}
                  value={password}
                  onChangeText={setPassword}
                  accessibilityLabel="Password"
                  secureTextEntry={!showPassword}
                  autoComplete="password"
                  returnKeyType="done"
                  onSubmitEditing={() => { if (!auth.isSubmitting) void handleLogin(); }}
                  placeholder="Password"
                  style={styles.credentialInput}
                  wrapperStyle={styles.credentialInputWrapper}
                  chrome="none"
                  trailing={(
                    <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} onPress={() => setShowPassword((current) => !current)} style={styles.eyeButton}>
                      <FluentSystemIcon name={showPassword ? 'eye-off' : 'eye'} size={18} color={colors.muted} />
                    </Pressable>
                  )}
                />
              </View>
            </View>
            {auth.biometricAccountEmail ? <Pressable accessibilityRole="button" onPress={() => { setUseOtherAccount((value) => !value); setEmail(''); setPassword(''); }} style={styles.storedEmailTrigger}>
              <Text style={[styles.storedEmailTriggerText, { color: colors.link }]}>{linkedAccountMode ? 'Log in to another account' : `Sign in as ${auth.biometricAccountEmail}`}</Text>
            </Pressable> : null}
            {!linkedAccountMode ? <Pressable
              accessibilityRole="button"
              accessibilityLabel="Select stored emails"
              onPress={() => setShowRememberedEmails(true)}
              style={styles.storedEmailTrigger}
            >
              <Text style={[styles.storedEmailTriggerText, { color: colors.muted }]}>Saved emails</Text>
              <FluentSystemIcon name="chevron-down" size={14} color={colors.muted} />
            </Pressable> : null}
            <View style={styles.forgotRow}><Pressable
                accessibilityRole="link"
                onPress={() => {
                  router.push({
                    pathname: '/forgot-password',
                    params: { email: signInEmail.toLowerCase(), ...(slug ? { company: slug } : {}) },
                  });
                }}
                hitSlop={8}
              >
                <Text style={[styles.forgotLinkText, { color: colors.text }]}>Forgot your password?</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Text style={[styles.fieldLabel, { color: colors.muted }]}>Verification code</Text>
            <Input
              value={otp}
              onChangeText={(value) => {
                setOtp(value.replace(/\D/g, '').slice(0, 6));
              }}
              keyboardType="number-pad"
              placeholder="6-digit code"
              style={fieldStyle}
            />
          </>
        )}

        <View style={styles.signInActions}>
          <View style={styles.signInButtonSpace}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: auth.isSubmitting }}
              onPress={showOtp ? handleVerify : handleLogin}
              disabled={auth.isSubmitting}
              style={({ pressed }) => [styles.submitButton, { borderColor: accent, backgroundColor: `${accent}${pressed ? '30' : '18'}`, opacity: auth.isSubmitting ? 0.65 : 1 }]}
            >
              {auth.isSubmitting ? <ActivityIndicator size="small" color={accent} /> : null}
              <Text style={[styles.submitText, { color: accent }]}>{showOtp ? 'Verify and continue' : 'Log In'}</Text>
            </Pressable>
          </View>
          {showBiometricLogin ? (
            <TouchableScale
              accessibilityRole="button"
              accessibilityLabel={`Sign in with ${auth.biometricTypeLabel || 'biometrics'}`}
              onPress={() => {
                if (auth.isSubmitting) return;
                void auth.authenticateWithBiometricLogin().catch((error: unknown) => {
                  setAuthAlert({
                    title: 'Biometric sign-in unavailable',
                    message: error instanceof Error ? error.message : 'Sign in with your password to continue.',
                  });
                });
              }}
              style={[styles.biometricAction, { opacity: auth.isSubmitting ? 0.6 : 1 }]}
            >
              <FluentSystemIcon name="fingerprint" size={29} color={accent} />
            </TouchableScale>
          ) : null}
        </View>

        {showOtp ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setOtp('');
              auth.resetOtp();
            }}
            hitSlop={12}
            style={styles.backLinkButton}
          >
            <Text style={[styles.backLink, { color: colors.muted }]}>Back to sign in</Text>
          </Pressable>
        ) : null}
      </View>

      <Modal
        animationType="fade"
        onRequestClose={() => setShowRememberedEmails(false)}
        transparent
        visible={showRememberedEmails}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            accessibilityLabel="Close stored emails"
            onPress={() => setShowRememberedEmails(false)}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.emailSheet, { backgroundColor: colors.canvas }]}>
            <View style={styles.emailSheetHeader}>
              <View style={styles.emailSheetHeading}>
                <Text style={[styles.emailSheetTitle, { color: colors.text }]}>Saved emails</Text>
                <Text style={[styles.emailSheetHelp, { color: colors.muted }]}>
                  Accounts that have signed in on this phone.
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Close stored emails"
                onPress={() => setShowRememberedEmails(false)}
                hitSlop={8}
                style={styles.sheetCloseButton}
              >
                <FluentSystemIcon name="close" size={18} color={colors.text} />
              </Pressable>
            </View>

            {rememberedEmails.length ? (
              rememberedEmails.map((storedEmail, index) => {
                const isSelected = storedEmail === email.trim().toLowerCase();
                const isBiometricAccount = storedEmail === auth.biometricAccountEmail?.trim().toLowerCase();
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={storedEmail}
                    onPress={() => {
                      setEmail(storedEmail);
                      setPassword('');
                      setUseOtherAccount(!isBiometricAccount);
                      setShowRememberedEmails(false);
                    }}
                    style={[
                      styles.emailOption,
                      index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
                      isSelected && { backgroundColor: colors.isDark ? '#242424' : '#F6F6F6' },
                    ]}
                  >
                    <Text numberOfLines={1} style={[styles.emailOptionText, { color: colors.text }]}>
                      {storedEmail}
                    </Text>
                    {isBiometricAccount && auth.biometricEnabled && auth.hasStoredSession ? <FluentSystemIcon name="fingerprint" size={19} color={accent} /> : null}
                    {isSelected ? <FluentSystemIcon name="check" size={16} color={colors.text} /> : null}
                  </Pressable>
                );
              })
            ) : (
              <Text style={[styles.emptyEmailText, { color: colors.muted }]}>
                An email appears here after a successful sign in.
              </Text>
            )}
          </View>
        </View>
      </Modal>

      <FluentAlertDialog
        visible={!!authAlert}
        title={authAlert?.title || ''}
        message={authAlert?.message || ''}
        onRetry={authAlert?.onRetry}
        onDismiss={() => setAuthAlert(null)}
      />
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  loginMark: { marginBottom: 20, alignItems: 'center' },
  loginHeadline: { color: '#FFFFFF', fontSize: 31, lineHeight: 39, fontWeight: '700', textAlign: 'center' },
  loginHint: { color: '#B9C0D1', fontSize: 13, textAlign: 'center', marginTop: 12 },
  credentialPanel: { width: '100%', backgroundColor: '#FFFFFF', borderRadius: 11, overflow: 'hidden', marginTop: 14 },
  credentialRow: { minHeight: 49, flexDirection: 'row', alignItems: 'center', paddingLeft: 15, gap: 8 },
  passwordRow: { borderTopWidth: 1, borderTopColor: '#EDF0F5' },
  credentialInput: { flex: 1, minHeight: 48, fontSize: 14, paddingLeft: 0 },
  credentialInputWrapper: { flex: 1, minWidth: 0 },
  credentialEmail: { flex: 1, minHeight: 48, textAlignVertical: 'center', fontSize: 14 },
  forgotRow: { alignItems: 'center', marginTop: 10 },
  headline: {
    fontSize: 31,
    lineHeight: 39,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  supportingCopy: {
    marginTop: 5,
    fontSize: 14,
    lineHeight: 20,
    maxWidth: 300,
  },
  authForm: {
    marginTop: 18,
    width: '100%',
    maxWidth: 440,
  },
  fieldLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  labelRowLabel: {
    marginBottom: 6,
  },
  storedEmailTrigger: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 28,
    marginTop: 2,
    marginBottom: 0,
  },
  storedEmailTriggerText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  forgotLinkText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: '#E5E9F4',
    textDecorationLine: 'underline',
  },
  eyeButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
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
  signInActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  signInButtonSpace: {
    flex: 1,
  },
  biometricAction: {
    marginTop: 12,
    width: 48,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backLinkButton: {
    alignSelf: 'center',
    marginTop: 8,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  backLink: {
    fontSize: 14,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  emailSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 28,
  },
  emailSheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
    marginBottom: 8,
  },
  emailSheetHeading: {
    flex: 1,
    minWidth: 0,
  },
  emailSheetTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
  },
  emailSheetHelp: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
  },
  sheetCloseButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emailOption: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 4,
  },
  emailOptionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  emptyEmailText: {
    paddingVertical: 20,
    fontSize: 14,
    lineHeight: 20,
  },
});
