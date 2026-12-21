import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';

import * as SecureStore from './secure-store';

const BIOMETRIC_ENABLED_KEY = 'hrms.biometricEnabled';
const BIOMETRIC_ACCOUNT_KEY = 'hrms.biometricAccount';
const BIOMETRIC_SESSION_KEY = 'hrms.biometricSession';

export interface BiometricSession {
  accessToken: string;
  refreshToken: string;
}

export interface BiometricStatus {
  enabled: boolean;
  enrolled: boolean;
  label: string;
  supported: boolean;
  boundAccountEmail: string | null;
}

export async function getBiometricStatus(accountEmail?: string | null): Promise<BiometricStatus> {
  if (Platform.OS === 'web') {
    return {
      enabled: false,
      enrolled: false,
      label: 'Fingerprint',
      supported: false,
      boundAccountEmail: null,
    };
  }

  const [preference, storedAccount] = await Promise.all([
    SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY).catch(() => null),
    SecureStore.getItemAsync(BIOMETRIC_ACCOUNT_KEY).catch(() => null),
  ]);
  // A legacy device-wide preference has no account owner, so fail closed.
  const boundAccountEmail = preference === 'true' && storedAccount ? storedAccount : null;
  const storedPreference = Boolean(boundAccountEmail) &&
    (accountEmail === undefined || (Boolean(accountEmail) && boundAccountEmail === accountEmail?.trim().toLowerCase()));
  const supported = await LocalAuthentication.hasHardwareAsync().catch(() => false);
  const enrolled = supported ? await LocalAuthentication.isEnrolledAsync().catch(() => false) : false;
  const authenticationTypes = supported
    ? await LocalAuthentication.supportedAuthenticationTypesAsync().catch(() => [])
    : [];

  return {
    enabled: storedPreference && supported && enrolled,
    enrolled,
    label: getBiometricLabel(authenticationTypes),
    supported,
    boundAccountEmail,
  };
}

export async function hasBiometricSession(accountEmail: string): Promise<boolean> {
  const stored = await SecureStore.getItemAsync(BIOMETRIC_SESSION_KEY).catch(() => null);
  if (!stored) return false;
  try {
    const session = JSON.parse(stored) as BiometricSession & { accountEmail?: string };
    return session.accountEmail === accountEmail.trim().toLowerCase() &&
      Boolean(session.accessToken && session.refreshToken);
  } catch { return false; }
}

export async function loadBiometricSession(accountEmail: string): Promise<BiometricSession | null> {
  const status = await getBiometricStatus(accountEmail);
  if (!status.enabled) return null;
  const stored = await SecureStore.getItemAsync(BIOMETRIC_SESSION_KEY).catch(() => null);
  if (!stored) return null;
  try {
    const session = JSON.parse(stored) as BiometricSession & { accountEmail?: string };
    return session.accountEmail === accountEmail.trim().toLowerCase() &&
      session.accessToken && session.refreshToken
      ? { accessToken: session.accessToken, refreshToken: session.refreshToken }
      : null;
  } catch { return null; }
}

export async function saveBiometricSession(accountEmail: string, session: BiometricSession) {
  const status = await getBiometricStatus(accountEmail);
  if (!status.enabled) throw new Error('Biometric sign-in is linked to another account.');
  await SecureStore.setItemAsync(BIOMETRIC_SESSION_KEY, JSON.stringify({
    accountEmail: accountEmail.trim().toLowerCase(),
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
  }));
}

export async function clearBiometricSession() {
  await SecureStore.deleteItemAsync(BIOMETRIC_SESSION_KEY).catch(() => {});
}

export async function setBiometricEnabled(enabled: boolean, accountEmail?: string) {
  if (!enabled) {
    await SecureStore.deleteItemAsync(BIOMETRIC_ENABLED_KEY).catch(() => {});
    await SecureStore.deleteItemAsync(BIOMETRIC_ACCOUNT_KEY).catch(() => {});
    await SecureStore.deleteItemAsync(BIOMETRIC_SESSION_KEY).catch(() => {});
    return;
  }

  if (!accountEmail?.trim()) throw new Error('Sign in to your account before enabling biometrics.');
  const existingAccount = await SecureStore.getItemAsync(BIOMETRIC_ACCOUNT_KEY).catch(() => null);
  if (existingAccount && existingAccount !== accountEmail.trim().toLowerCase()) {
    throw new Error('Biometric sign-in is already linked to another account on this device.');
  }
  await SecureStore.setItemAsync(BIOMETRIC_ACCOUNT_KEY, accountEmail.trim().toLowerCase());
  await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, 'true');
}

export async function authenticateWithBiometrics(label = 'Biometric', promptMessage?: string) {
  if (Platform.OS === 'web') return false;

  const result = await LocalAuthentication.authenticateAsync({
    cancelLabel: 'Cancel',
    promptMessage: promptMessage || `Use ${label.toLowerCase()} to continue`,
  });

  return result.success;
}

export async function authenticateAttendancePunch(): Promise<'verified' | 'unavailable' | 'cancelled'> {
  if (Platform.OS === 'web') return 'unavailable';
  const supported = await LocalAuthentication.hasHardwareAsync().catch(() => false);
  const enrolled = supported && await LocalAuthentication.isEnrolledAsync().catch(() => false);
  if (!enrolled) return 'unavailable';

  const result = await LocalAuthentication.authenticateAsync({
    cancelLabel: 'Cancel',
    promptMessage: 'Verify your attendance punch',
    disableDeviceFallback: true,
    biometricsSecurityLevel: 'strong',
  });
  return result.success ? 'verified' : 'cancelled';
}

function getBiometricLabel(types: LocalAuthentication.AuthenticationType[]) {
  if (!Array.isArray(types) || types.length === 0) {
    return 'Fingerprint';
  }

  if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
    return 'Fingerprint';
  }

  if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
    return 'Face ID';
  }

  if (types.includes(LocalAuthentication.AuthenticationType.IRIS)) {
    return 'Iris';
  }

  return 'Fingerprint';
}
