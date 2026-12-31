import { createContext, createElement, useState, useEffect, useCallback, useContext, useRef, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { api, saveTokens, clearTokens, getAccessToken, getCompanyContextVersion, loadTokensFromStorage, AuthTokens, AuthUser } from '../lib/api';
import * as SecureStore from '../lib/secure-store'; // use wrapper (fixes ExpoSecureStore.default.setValueWithKeyAsync on web)
import {
  authenticateWithBiometrics as promptBiometricAuth,
  getBiometricStatus,
  hasBiometricSession,
  loadBiometricSession,
  saveBiometricSession,
  clearBiometricSession,
  setBiometricEnabled as storeBiometricEnabled,
} from '../lib/biometrics';
import { normalizeSingle } from '../lib/api';
import { unregisterRemotePushDeviceAsync } from '../lib/notification-settings';
import { useQueryClient } from '@tanstack/react-query';

type AnyRecord = Record<string, unknown>;
type AuthEmployee = AnyRecord & {
  first_name?: string;
  last_name?: string;
  full_name?: string;
  email?: string;
};

interface AuthState {
  isLoading: boolean;
  isSubmitting: boolean;
  isAuthenticated: boolean;
  requiresPasswordChange: boolean;
  hasStoredSession: boolean;
  user: AuthUser | null;
  employee: AuthEmployee | null;
  error: string | null;
  requiresOtp: boolean;
  tempToken: string | null;
  biometricEnabled: boolean;
  biometricEnrolled: boolean;
  biometricLocked: boolean;
  biometricSupported: boolean;
  biometricTypeLabel: string;
  biometricAccountEmail: string | null;
  pendingLoginEmail: string | null;
}

function useProvideAuth() {
  const queryClient = useQueryClient();
  const switchingCompany = useRef(false);
  const [isSwitchingCompany, setIsSwitchingCompany] = useState(false);
  const [state, setState] = useState<AuthState>({
    isLoading: true,
    isSubmitting: false,
    isAuthenticated: false,
    requiresPasswordChange: false,
    hasStoredSession: false,
    user: null,
    employee: null,
    error: null,
    requiresOtp: false,
    tempToken: null,
    biometricEnabled: false,
    biometricEnrolled: false,
    biometricLocked: false,
    biometricSupported: false,
    biometricTypeLabel: 'Fingerprint',
    biometricAccountEmail: null,
    pendingLoginEmail: null,
  });

  const resetOtp = useCallback(() => {
    setState((s) => ({
      ...s,
      requiresOtp: false,
      tempToken: null,
      pendingLoginEmail: null,
      error: null,
      isLoading: false,
      isSubmitting: false,
    }));
  }, []);

  const clearError = useCallback(() => {
    setState((s) => ({ ...s, error: null }));
  }, []);

  const loadSession = useCallback(async ({ skipBiometricLock = false, quiet = false }: { skipBiometricLock?: boolean; quiet?: boolean } = {}) => {
    const companyContextVersion = getCompanyContextVersion();
    const isCurrentContext = () => companyContextVersion === getCompanyContextVersion();
    if (!quiet) setState((s) => ({ ...s, isLoading: true }));
    const [tokens, cachedUserJson] = await Promise.all([
      loadTokensFromStorage(),
      SecureStore.getItemAsync('hrms.user').catch(() => null),
    ]);
    let cachedUser: AuthUser | null = null;
    try { cachedUser = cachedUserJson ? extractUser(JSON.parse(cachedUserJson)) : null; } catch { /* Refresh from the server. */ }
    const biometricStatus = await getBiometricStatus(cachedUser?.email);
    const boundStatus = await getBiometricStatus();
    const savedBiometricSession = boundStatus.enabled && boundStatus.boundAccountEmail
      ? await hasBiometricSession(boundStatus.boundAccountEmail)
      : false;
    if (!isCurrentContext()) return;
    if (!tokens) {
      setState((s) => ({
        ...s,
        isLoading: false,
        isSubmitting: quiet ? s.isSubmitting : false,
        isAuthenticated: false,
        requiresPasswordChange: false,
        hasStoredSession: savedBiometricSession,
        user: null,
        employee: null,
        biometricEnabled: boundStatus.enabled,
        biometricEnrolled: biometricStatus.enrolled,
        biometricLocked: false,
        biometricSupported: biometricStatus.supported,
        biometricTypeLabel: biometricStatus.label,
        biometricAccountEmail: boundStatus.boundAccountEmail,
      }));
      return;
    }

    try {
      if (!quiet) {
        if (cachedUser) {
          setState((current) => ({
            ...current,
            isLoading: false,
            isAuthenticated: !biometricStatus.enabled || skipBiometricLock,
            requiresPasswordChange: cachedUser.requiresPasswordChange === true,
            hasStoredSession: true,
            biometricLocked: biometricStatus.enabled && !skipBiometricLock,
            user: cachedUser,
            biometricEnabled: biometricStatus.enabled,
            biometricEnrolled: biometricStatus.enrolled,
            biometricSupported: biometricStatus.supported,
            biometricTypeLabel: biometricStatus.label,
            biometricAccountEmail: boundStatus.boundAccountEmail,
          }));
        }
      }
      // Try to hydrate current user + employee
      const userPayload = await api.getCurrentUser().catch(() => null);
      const user = extractUser(userPayload);
      const requiresPasswordChange = user?.requiresPasswordChange === true || cachedUser?.requiresPasswordChange === true;
      const empPayload = requiresPasswordChange ? null : await api.getCurrentEmployee().catch(() => null);
      const liveTokens = await loadTokensFromStorage();
      if (!isCurrentContext()) return;
      if (!liveTokens) throw new Error('Session expired');

      const normalizedEmployee = await normalizeSingle(empPayload);
      const employee =
        normalizedEmployee && typeof normalizedEmployee === 'object'
          ? (normalizedEmployee as AuthEmployee)
          : null;

      // Fallbacks for name
      const empName = employee ? [employee.first_name, employee.last_name, employee.full_name].filter(Boolean).join(' ') : '';
      const finalUser: AuthUser = user || cachedUser || {
        id: 'me',
        fullName: empName || 'Employee',
        email: employee?.email || '',
      };
      const verifiedBiometricStatus = await getBiometricStatus(finalUser.email);
      if (!isCurrentContext()) return;
      if (user && verifiedBiometricStatus.enabled && !requiresPasswordChange) {
        await saveBiometricSession(finalUser.email, liveTokens).catch(() => {});
      }

      // Persist lightly
      if (user) void SecureStore.setItemAsync('hrms.user', JSON.stringify(user)).catch(() => {});
      if (employee) void SecureStore.setItemAsync('hrms.employee', JSON.stringify(employee)).catch(() => {});

      const biometricLocked = verifiedBiometricStatus.enabled && !skipBiometricLock;
      if (!isCurrentContext()) return;

      setState((s) => ({
        isLoading: false,
        isSubmitting: quiet ? s.isSubmitting : false,
        isAuthenticated: !biometricLocked,
        requiresPasswordChange,
        hasStoredSession: true,
        user: finalUser,
        employee,
        error: null,
        requiresOtp: false,
        tempToken: null,
        biometricEnabled: verifiedBiometricStatus.enabled,
        biometricEnrolled: verifiedBiometricStatus.enrolled,
        biometricLocked,
        biometricSupported: verifiedBiometricStatus.supported,
        biometricTypeLabel: verifiedBiometricStatus.label,
        biometricAccountEmail: boundStatus.boundAccountEmail,
        pendingLoginEmail: null,
      }));
    } catch {
      if (!isCurrentContext()) return;
      // Invalid token probably
      await clearTokens();
      setState((s) => ({
        isLoading: false,
        isSubmitting: quiet ? s.isSubmitting : false,
        isAuthenticated: false,
        requiresPasswordChange: false,
        hasStoredSession: savedBiometricSession,
        user: null,
        employee: null,
        error: null,
        requiresOtp: false,
        tempToken: null,
        biometricEnabled: biometricStatus.enabled,
        biometricEnrolled: biometricStatus.enrolled,
        biometricLocked: false,
        biometricSupported: biometricStatus.supported,
        biometricTypeLabel: biometricStatus.label,
        biometricAccountEmail: boundStatus.boundAccountEmail,
        pendingLoginEmail: null,
      }));
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const login = useCallback(async (email: string, password: string, companySlug?: string) => {
    setState((s) => ({ ...s, isSubmitting: true, error: null }));
    try {
      const res: AnyRecord = await api.login(email.trim(), password, companySlug) as AnyRecord;

      // Align strictly with the provided OpenAPI spec examples for /api/auth/login
      const userFromResponse = (res?.user as AnyRecord) || ((res?.data as AnyRecord)?.user as AnyRecord) || {};
      const requiresOtp = !!(
        res?.requires_2fa ||
        userFromResponse.requires_2fa ||
        res?.requiresOtp ||
        res?.requires_otp ||
        res?.temp_token ||
        res?.tempToken
      );
      const tempToken = (res?.temp_token as string) || (res?.tempToken as string) || null;

      if (requiresOtp && tempToken) {
        setState((s) => ({
          ...s,
          requiresOtp: true,
          tempToken: tempToken as string,
          pendingLoginEmail: email.trim().toLowerCase(),
          error: null,
        }));
        return { requiresOtp: true };
      }

      if (requiresOtp) {
        // 2FA required but temp token may be implicit or the client will ask for code in the next step
        setState((s) => ({
          ...s,
          requiresOtp: true,
          tempToken: tempToken as string | null,
          pendingLoginEmail: email.trim().toLowerCase(),
          error: null,
        }));
        return { requiresOtp: true };
      }

      const tokens = extractTokens(res);
      if (!tokens) throw new Error('Sign in did not return a session. Please try again.');
      queryClient.clear();
      await saveTokens(tokens);
      const responseUser = extractUser(res);
      const requiresPasswordChange = responseUser?.requiresPasswordChange === true || res.requiresPasswordChange === true;
      const immediateUser = responseUser || {
        id: 'me',
        fullName: email.trim(),
        email: email.trim(),
        requiresPasswordChange,
      };
      immediateUser.requiresPasswordChange = requiresPasswordChange;
      const biometricStatus = await getBiometricStatus(immediateUser.email);
      const boundStatus = await getBiometricStatus();
      await SecureStore.setItemAsync('hrms.user', JSON.stringify(immediateUser));
      setState((current) => ({
        ...current,
        isLoading: false,
        isAuthenticated: true,
        requiresPasswordChange,
        hasStoredSession: true,
        user: immediateUser,
        employee: null,
        biometricEnabled: biometricStatus.enabled,
        biometricEnrolled: biometricStatus.enrolled,
        biometricSupported: biometricStatus.supported,
        biometricTypeLabel: biometricStatus.label,
        biometricAccountEmail: boundStatus.boundAccountEmail,
        pendingLoginEmail: null,
        requiresOtp: false,
        tempToken: null,
      }));
      void loadSession({ skipBiometricLock: true, quiet: true });
      return { requiresOtp: false };
    } catch (e: unknown) {
      const msg = (e as Error)?.message || 'Login failed. Check your credentials.';
      setState((s) => ({ ...s, error: msg }));
      throw e;
    } finally {
      setState((s) => ({ ...s, isSubmitting: false }));
    }
  }, [loadSession, queryClient]);

  const verifyOtp = useCallback(async (code: string) => {
    if (!state.tempToken) throw new Error('No OTP session. Please login again.');
    setState((s) => ({ ...s, isSubmitting: true, error: null }));

    try {
      // Per spec: /api/auth/2fa/complete-login expects the temporary token + the code (TOTP or backup)
      const res: AnyRecord = await api.verifyOtp(state.tempToken, code.trim()) as AnyRecord;
      const tokens = extractTokens(res);
      if (!tokens) throw new Error('Verification did not return a session. Please try again.');
      queryClient.clear();
      await saveTokens(tokens);
      const responseUser = extractUser(res);
      const requiresPasswordChange = responseUser?.requiresPasswordChange === true || res.requiresPasswordChange === true;
      const immediateUser: AuthUser = responseUser || { id: 'me', fullName: 'Employee', email: state.pendingLoginEmail || '', requiresPasswordChange };
      immediateUser.requiresPasswordChange = requiresPasswordChange;
      const loginEmail = responseUser?.email || state.pendingLoginEmail;
      const biometricStatus = await getBiometricStatus(loginEmail);
      const boundStatus = await getBiometricStatus();
      await SecureStore.setItemAsync('hrms.user', JSON.stringify(immediateUser));
      setState((current) => ({
        ...current,
        isLoading: false,
        isAuthenticated: true,
        requiresPasswordChange,
        hasStoredSession: true,
        user: immediateUser,
        employee: null,
        biometricEnabled: biometricStatus.enabled,
        biometricEnrolled: biometricStatus.enrolled,
        biometricSupported: biometricStatus.supported,
        biometricTypeLabel: biometricStatus.label,
        biometricAccountEmail: boundStatus.boundAccountEmail,
        pendingLoginEmail: null,
        requiresOtp: false,
        tempToken: null,
      }));
      void loadSession({ skipBiometricLock: true, quiet: true });
    } catch (e: unknown) {
      const msg = (e as Error)?.message || 'Invalid code. Please try again.';
      setState((s) => ({ ...s, error: msg }));
      throw e;
    } finally {
      setState((s) => ({ ...s, isSubmitting: false }));
    }
  }, [state.tempToken, state.pendingLoginEmail, loadSession, queryClient]);

  const logout = useCallback(async (forceRevoke = false) => {
    if (switchingCompany.current) return;
    const tokens = await loadTokensFromStorage();
    const biometricStatus = await getBiometricStatus(state.user?.email);
    const boundStatus = await getBiometricStatus();
    const preserveBiometricSession = !forceRevoke && biometricStatus.enabled && Boolean(tokens && state.user?.email);
    await unregisterRemotePushDeviceAsync().catch(() => {});
    if (preserveBiometricSession && tokens && state.user?.email) {
      await saveBiometricSession(state.user.email, tokens);
    } else {
      await api.logout(tokens?.refreshToken);
      if (forceRevoke && biometricStatus.enabled) await clearBiometricSession();
    }
    await clearTokens();
    queryClient.clear();
    setState({
      isLoading: false,
      isSubmitting: false,
      isAuthenticated: false,
      requiresPasswordChange: false,
      hasStoredSession: preserveBiometricSession || Boolean(boundStatus.boundAccountEmail && await hasBiometricSession(boundStatus.boundAccountEmail)),
      user: null,
      employee: null,
      error: null,
      requiresOtp: false,
      tempToken: null,
      biometricEnabled: boundStatus.enabled,
      biometricEnrolled: biometricStatus.enrolled,
      biometricLocked: false,
      biometricSupported: biometricStatus.supported,
      biometricTypeLabel: biometricStatus.label,
      biometricAccountEmail: boundStatus.boundAccountEmail,
      pendingLoginEmail: null,
    });
  }, [queryClient, state.user]);

  const switchCompany = useCallback(async (companyId: number) => {
    if (!state.user || companyId === state.user.companyId || switchingCompany.current) return;
    switchingCompany.current = true;
    setIsSwitchingCompany(true);
    try {
      const switchedUser = await api.switchCompany(companyId, async (payload, tokens) => {
        const user = extractUser(payload);
        if (!user || user.companyId !== companyId || String(user.id) !== String(state.user?.id)) {
          throw new Error('The new company session could not be verified. Sign in again.');
        }

        await queryClient.cancelQueries();
        queryClient.clear();
        await SecureStore.deleteItemAsync('hrms.employee');
        await SecureStore.setItemAsync('hrms.user', JSON.stringify(user));
        await saveTokens(tokens);
        if (state.biometricEnabled) await saveBiometricSession(user.email, tokens).catch(() => clearBiometricSession());
        return user;
      });
      setState((current) => ({ ...current, user: switchedUser, employee: null, requiresPasswordChange: !!switchedUser.requiresPasswordChange, error: null }));
      void loadSession({ skipBiometricLock: true, quiet: true });
    } catch (error) {
      if (!getAccessToken()) {
        await clearBiometricSession().catch(() => {});
        queryClient.clear();
        setState((current) => ({ ...current, isAuthenticated: false, hasStoredSession: false, user: null, employee: null }));
      }
      throw error;
    } finally {
      switchingCompany.current = false;
      setIsSwitchingCompany(false);
    }
  }, [loadSession, queryClient, state.biometricEnabled, state.user]);

  const refreshProfile = useCallback(async () => {
    await loadSession({ skipBiometricLock: true });
  }, [loadSession]);

  const changePassword = useCallback(async (oldPassword: string, newPassword: string) => {
    const response = await api.changeMyPassword(oldPassword, newPassword);
    const tokens = extractTokens(response);
    if (!tokens) {
      await clearTokens();
      await loadSession({ quiet: true });
      throw new Error('Password changed, but the new session was not returned. Sign in again.');
    }
    await saveTokens(tokens);
    const user = state.user ? { ...state.user, requiresPasswordChange: false } : null;
    if (user) await SecureStore.setItemAsync('hrms.user', JSON.stringify(user));
    queryClient.clear();
    setState((current) => ({
      ...current,
      user,
      requiresPasswordChange: false,
      error: null,
    }));
    if (user?.email && state.biometricEnabled) {
      await saveBiometricSession(user.email, tokens).catch(() => {});
    }
    await loadSession({ skipBiometricLock: true, quiet: true });
  }, [loadSession, queryClient, state.biometricEnabled, state.user]);

  const enableBiometricLogin = useCallback(async () => {
    setState((s) => ({ ...s, isLoading: true, error: null }));

    try {
      const biometricStatus = await getBiometricStatus(state.user?.email);
      const boundStatus = await getBiometricStatus();
      if (boundStatus.boundAccountEmail && boundStatus.boundAccountEmail !== state.user?.email?.trim().toLowerCase()) {
        throw new Error('Biometric sign-in is already linked to another account on this device. The linked account must disable it first.');
      }
      if (!biometricStatus.supported || !biometricStatus.enrolled) {
        throw new Error(
          Platform.OS === 'web'
            ? 'Fingerprint login is only available in the Android or iPhone app, not the browser preview.'
            : 'Fingerprint login is not available on this device yet.'
        );
      }

      const confirmed = await promptBiometricAuth(
        biometricStatus.label,
        `Confirm your ${biometricStatus.label.toLowerCase()} to enable quick sign in`
      );

      if (!confirmed) {
        throw new Error(`${biometricStatus.label} confirmation was cancelled.`);
      }

      const tokens = await loadTokensFromStorage();
      if (!tokens || !state.user?.email) throw new Error('Sign in to your account before enabling biometrics.');
      await storeBiometricEnabled(true, state.user.email);
      await saveBiometricSession(state.user.email, tokens);
      setState((s) => ({
        ...s,
        isLoading: false,
        hasStoredSession: true,
        biometricEnabled: true,
        biometricEnrolled: biometricStatus.enrolled,
        biometricSupported: biometricStatus.supported,
        biometricTypeLabel: biometricStatus.label,
        biometricAccountEmail: state.user?.email?.trim().toLowerCase() ?? null,
      }));
      return true;
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Unable to enable fingerprint login.';
      setState((s) => ({ ...s, isLoading: false, error: message }));
      throw e;
    }
  }, [state.user]);

  const disableBiometricLogin = useCallback(async () => {
    const boundStatus = await getBiometricStatus();
    if (boundStatus.boundAccountEmail && boundStatus.boundAccountEmail !== state.user?.email?.trim().toLowerCase()) {
      throw new Error('Only the linked account can turn off biometric sign-in on this device.');
    }
    await storeBiometricEnabled(false);
    const biometricStatus = await getBiometricStatus(state.user?.email);
    setState((s) => ({
        ...s,
        biometricEnabled: false,
        biometricEnrolled: biometricStatus.enrolled,
        biometricLocked: false,
        biometricSupported: biometricStatus.supported,
        biometricTypeLabel: biometricStatus.label,
        biometricAccountEmail: null,
      }));
  }, [state.user]);

  const authenticateWithBiometricLogin = useCallback(async () => {
    if (!state.biometricEnabled || !state.hasStoredSession || !state.biometricAccountEmail) {
      return false;
    }

    setState((s) => ({ ...s, isSubmitting: true, error: null }));
    let invalidSession = false;
    let restoredSession = false;
    try {
      const account = state.biometricAccountEmail;
      const status = await getBiometricStatus(account);
      if (!status.enabled || !(await hasBiometricSession(account))) {
        throw new Error('This biometric sign-in is unavailable. Sign in with your password.');
      }
      const confirmed = await promptBiometricAuth(
        state.biometricTypeLabel,
        `Sign in to ${account} with ${state.biometricTypeLabel.toLowerCase()}`
      );

      if (confirmed) {
        const session = await loadBiometricSession(account);
        if (!session) throw new Error('This biometric session is unavailable. Sign in with your password.');
        queryClient.clear();
        await saveTokens(session);
        restoredSession = true;
        let currentUser: AuthUser | null = null;
        try {
          currentUser = extractUser(await api.getCurrentUser());
        } catch (error) {
          const status = (error as { status?: number })?.status;
          invalidSession = status === 401 || status === 403;
          throw new Error(invalidSession
            ? 'This biometric session has expired. Sign in with your password.'
            : 'Could not verify this account. Check your connection and try again.');
        }
        if (!currentUser || currentUser.email.trim().toLowerCase() !== account) {
          invalidSession = true;
          throw new Error('This session belongs to another account. Sign in with your password.');
        }
        await SecureStore.setItemAsync('hrms.user', JSON.stringify(currentUser));
        const refreshedTokens = await loadTokensFromStorage();
        if (refreshedTokens) await saveBiometricSession(account, refreshedTokens).catch(() => {});
        setState((s) => ({ ...s, user: currentUser, isAuthenticated: true, biometricLocked: false, hasStoredSession: true }));
        await loadSession({ skipBiometricLock: true, quiet: true });
      } else {
        setState((s) => ({
          ...s,
          isAuthenticated: false,
          biometricLocked: true,
        }));
      }

      return confirmed;
    } catch (e: unknown) {
      if (restoredSession) await clearTokens();
      if (invalidSession) {
        await clearBiometricSession();
      }
      const message = e instanceof Error ? e.message : 'Fingerprint authentication failed.';
      setState((s) => ({ ...s, isAuthenticated: false, biometricLocked: true, hasStoredSession: invalidSession ? false : s.hasStoredSession, error: message }));
      throw e;
    } finally {
      setState((s) => ({ ...s, isSubmitting: false }));
    }
  }, [state.biometricEnabled, state.biometricTypeLabel, state.hasStoredSession, state.biometricAccountEmail, loadSession, queryClient]);

  return {
    ...state,
    isSwitchingCompany,
    switchCompany,
    authenticateWithBiometricLogin,
    clearError,
    disableBiometricLogin,
    enableBiometricLogin,
    login,
    changePassword,
    verifyOtp,
    logout,
    refreshProfile,
    resetOtp,
  };
}

export type UseAuthReturn = ReturnType<typeof useProvideAuth>;

const AuthContext = createContext<UseAuthReturn | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useProvideAuth();
  return createElement(AuthContext.Provider, { value: auth }, children);
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return auth;
}

function extractTokens(payload: unknown): AuthTokens | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as AnyRecord;
  const root = (p.data as AnyRecord) || (p.result as AnyRecord) || p || {};
  const t = (root.tokens as AnyRecord) || (p.tokens as AnyRecord) || root;

  // Per OpenAPI spec examples: responses use access_token / refresh_token (snake_case)
  const access =
    (t?.access_token as string) ||
    (t?.accessToken as string) ||
    (root?.access_token as string) ||
    (root?.accessToken as string) ||
    (root?.token as string);
  const refresh =
    (t?.refresh_token as string) ||
    (t?.refreshToken as string) ||
    (root?.refresh_token as string) ||
    (root?.refreshToken as string);

  if (access && refresh) return { accessToken: access, refreshToken: refresh };
  return null;
}

function extractUser(payload: unknown): AuthUser | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as AnyRecord;
  const rootPayload = (p.data as AnyRecord) || (p.result as AnyRecord) || p;
  const root =
    (p.data as AnyRecord)?.user ||
    (p.result as AnyRecord)?.user ||
    (p.user as AnyRecord) ||
    (p.data as AnyRecord) ||
    (p.result as AnyRecord) ||
    p;
  if (!root) return null;

  const r = root as AnyRecord;
  const activeCompany = (r.active_company as AnyRecord) || (rootPayload.active_company as AnyRecord) || (rootPayload.company as AnyRecord);
  const companies = Array.isArray(p.companies)
    ? (p.companies as AnyRecord[])
    : Array.isArray(rootPayload.companies)
      ? (rootPayload.companies as AnyRecord[])
      : [];
  const contextCompanyId = r.companyId ?? r.company_id ?? activeCompany?.id ?? activeCompany?.company_id;
  const currentCompany = companies.find((entry) => (entry?.companyId ?? entry?.id) === contextCompanyId);
  const id = r.id || r.user_id || r.sub;
  const email = r.email as string | undefined;
  let fullName = (r.fullName as string) || (r.full_name as string) || (r.name as string);
  if (!fullName) {
    const fn = (r.first_name as string) || (r.firstName as string) || '';
    const ln = (r.last_name as string) || (r.lastName as string) || '';
    fullName = [fn, ln].filter(Boolean).join(' ').trim() || (email as string);
  }
  if (!id || !email) return null;

  const profile = (r.employee ?? rootPayload.employee) as AnyRecord | undefined;
  const employeeKey = profile?.id ?? r.employee_id ?? r.employeeId ?? rootPayload.employee_id;
  const employeeId = /^[1-9]\d*$/.test(String(employeeKey ?? '')) ? String(employeeKey) : undefined;
  const employeeNumber = profile?.employee_no ?? r.employee_no ?? r.employeeNumber;

  const role =
    (r.role as string) ||
    (r.user_type as string) ||
    (Array.isArray(r.roles) && typeof r.roles[0] === 'string' ? (r.roles[0] as string) : undefined) ||
    (Array.isArray(r.roles) && r.roles[0] && typeof r.roles[0] === 'object'
      ? ((r.roles[0] as AnyRecord).name as string | undefined)
      : undefined);

  const companyId = typeof contextCompanyId === 'number' ? contextCompanyId : undefined;

  const companyName =
    (r.companyName as string) ||
    (r.company_name as string) ||
    (activeCompany?.name as string) ||
    (activeCompany?.company_name as string) ||
    (currentCompany?.companyName as string) ||
    (currentCompany?.company_name as string) ||
    (currentCompany?.name as string);

  const rawPermissions = Array.isArray(r.permissions) ? r.permissions : Array.isArray(rootPayload.permissions) ? rootPayload.permissions : [];
  const permissions = rawPermissions.map((entry) => typeof entry === 'string' ? entry : entry && typeof entry === 'object' ? String((entry as AnyRecord).name ?? '') : '').filter(Boolean);
  const requiresPasswordChange = r.requiresPasswordChange === true || r.requires_password_change === true || rootPayload.requiresPasswordChange === true || rootPayload.requires_password_change === true;

  return {
    id: (id ?? 'me') as string | number,
    fullName: fullName || 'Employee',
    email,
    employeeId,
    employeeNumber: typeof employeeNumber === 'string' ? employeeNumber : undefined,
    role,
    companyId,
    companyName,
    permissions,
    requiresPasswordChange,
  };
}
