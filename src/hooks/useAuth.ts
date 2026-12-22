import { useState, useSyncExternalStore } from "react";
import { ApiError } from "@/services/api";
import { authService } from "@/services/authService";
import { withAuthSessionLock } from "@/lib/auth-session-lock";
import {
  getSessionSnapshot,
  getServerSessionSnapshot,
  subscribeSession,
  persistAuthUser,
  AuthUserSchema,
} from "@/lib/auth-session-store";
import {
  clearStoredSession,
  persistSessionTokens,
  readJwtExpiry,
  readStoredSessionTokens,
} from "@/lib/session-client";
import {
  publishDashboardActorSnapshotFromSources,
  requestDashboardAccessRefresh,
} from "@/lib/dashboard-permissions";
import type {
  AuthSessionRecord,
  AuthScope,
  DashboardType,
  AuthTokens,
  AuthUser,
  AuthSwitchCompanyResponse,
  LoginRequest,
  LoginResponse,
  VerifyOtpResponse,
} from "@/types";

interface AuthState {
  user: AuthUser | null;
  tokens: AuthTokens | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
}

/**
 * Store the session returned by POST /users/me/change-password. The server
 * ends every other session and returns new tokens for this one, so the user
 * continues without signing in again.
 */
export function acceptPasswordChangeSession(payload: unknown): AuthTokens {
  const record =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)
      : {};
  const data =
    typeof record.data === "object" && record.data !== null
      ? (record.data as Record<string, unknown>)
      : record;
  const accessToken =
    typeof data.accessToken === "string"
      ? data.accessToken
      : typeof data.access_token === "string"
        ? data.access_token
        : "";
  const refreshToken =
    typeof data.refreshToken === "string"
      ? data.refreshToken
      : typeof data.refresh_token === "string"
        ? data.refresh_token
        : "";
  if (!accessToken || !refreshToken) {
    throw new Error(
      "Password changed, but the server did not return a refreshed session. Please sign in again.",
    );
  }
  const nextTokens = { accessToken, refreshToken };

  const userRecord =
    typeof data.user === "object" && data.user !== null
      ? AuthUserSchema.parse(data.user)
      : getSessionSnapshot().user;
  if (userRecord) {
    const nextUser = { ...userRecord, requiresPasswordChange: false };
    persistSessionTokens(accessToken, refreshToken, nextUser);
    publishDashboardActorSnapshotFromSources(
      nextUser,
      nextTokens,
      accessToken,
    );
  } else {
    persistSessionTokens(accessToken, refreshToken, null);
    publishDashboardActorSnapshotFromSources(nextTokens, accessToken);
  }
  requestDashboardAccessRefresh();
  return nextTokens;
}

export function useAuth() {
  const session = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getServerSessionSnapshot,
  );
  const storedTokens = session.tokens;
  const storedUser = session.user;
  const setStoredUser = persistAuthUser;
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearSession = () => {
    clearStoredSession();
  };

  const saveSession = (
    tokens: AuthTokens,
    user?: AuthUser,
    dashboardType?: DashboardType,
    scope?: AuthScope,
  ) => {
    const sessionUser =
      user && (dashboardType || scope)
        ? { ...user, dashboardType, scope }
        : user;
    persistSessionTokens(
      tokens.accessToken,
      tokens.refreshToken,
      sessionUser ?? null,
    );
    publishDashboardActorSnapshotFromSources(
      ...(dashboardType ? [{ dashboard_type: dashboardType }] : []),
      ...(scope ? [{ scope }] : []),
      sessionUser ?? null,
      ...(sessionUser?.accessContextResolved
        ? []
        : [tokens, tokens.accessToken]),
    );
    setError(null);
  };

  const login = async (payload: LoginRequest): Promise<LoginResponse> => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await authService.login(payload);

      if (!response.requiresOtp && response.tokens) {
        saveSession(
          response.tokens,
          response.user,
          response.dashboardType,
          response.scope,
        );
      }

      return response;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Login failed.";
      setError(message);
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const completeOtpLogin = async (
    tempToken: string,
    code: string,
  ): Promise<VerifyOtpResponse> => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await authService.verifyOtp({ tempToken, code });
      saveSession(
        response.tokens,
        response.user,
        response.user.dashboardType,
        response.user.scope,
      );
      return response;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "OTP verification failed.";
      setError(message);
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const accessToken = storedTokens?.accessToken;

  const refreshCurrentUser = async () => {
    if (!accessToken) {
      return null;
    }

    setIsLoading(true);

    try {
      const user = await authService.getCurrentUser(accessToken);
      if (readStoredSessionTokens().accessToken !== accessToken) return null;
      const previousUser = getSessionSnapshot().user;
      setStoredUser({
        ...user,
        employeeLinked: user.employeeLinked ?? previousUser?.employeeLinked,
      });
      publishDashboardActorSnapshotFromSources(
        user,
        ...(user.accessContextResolved ? [] : [storedTokens, accessToken]),
      );
      return user;
    } catch (error) {
      if (readStoredSessionTokens().accessToken !== accessToken) return null;
      if (error instanceof ApiError && error.statusCode === 401) clearSession();
      else
        setError(
          error instanceof Error
            ? error.message
            : "Could not refresh your profile.",
        );
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const refreshSession = async () => withAuthSessionLock(async () => {
    const session = readStoredSessionTokens();
    const previous = getSessionSnapshot();
    const refreshToken = session.refreshToken;
    if (!refreshToken) {
      throw new Error(
        "Your session cannot be refreshed. Please sign in again.",
      );
    }
    const response = await authService.refresh(refreshToken);
    const latest = getSessionSnapshot();
    if (latest.tokens?.accessToken !== previous.tokens?.accessToken || latest.tokens?.refreshToken !== previous.tokens?.refreshToken)
      throw new DOMException("Session changed during refresh.", "AbortError");
    saveSession(
      response.tokens,
      response.user ?? latest.user ?? undefined,
      response.user?.dashboardType ?? latest.user?.dashboardType,
      response.user?.scope ?? latest.user?.scope,
    );
    requestDashboardAccessRefresh();
    return response;
  });

  const acceptPasswordChangeTokens = acceptPasswordChangeSession;

  const logout = async () => withAuthSessionLock(async () => {
    try {
      let session = readStoredSessionTokens();
      if (session.accessToken.startsWith("web.") && session.refreshToken &&
          (readJwtExpiry(session.accessToken) ?? 0) <= Date.now() + 5_000) {
        // Renew only to authorize server-side revocation. If renewal fails,
        // logout still asks the API to expire the bound browser cookies.
        const renewed = await authService.refresh(session.refreshToken).catch(() => null);
        if (renewed) session = renewed.tokens;
      }
      await import("@/lib/browser-push")
        .then(({ disableBrowserPush }) => disableBrowserPush(session.accessToken))
        .catch(() => {});
      await authService.logout(session);
    } finally {
      clearSession();
    }
  });

  const logoutAll = async () => {
    if (!accessToken) {
      clearSession();
      return;
    }
    await import("@/lib/browser-push")
      .then(({ disableBrowserPush }) => disableBrowserPush(accessToken))
      .catch(() => {});
    await authService.logoutAll(accessToken);
    clearSession();
  };

  const listSessions = async (): Promise<AuthSessionRecord[]> => {
    if (!accessToken) {
      return [];
    }
    return authService.listSessions(accessToken);
  };

  const revokeSession = async (sessionId: string) => {
    if (!accessToken) {
      throw new Error("Authentication required. Please sign in again.");
    }
    await authService.revokeSession(accessToken, sessionId);
  };

  const switchCompany = async (
    companyId: number,
  ): Promise<AuthSwitchCompanyResponse> => withAuthSessionLock(async () => {
    const current = getSessionSnapshot();
    const currentAccessToken = current.tokens?.accessToken;
    if (!currentAccessToken || !current.tokens) {
      throw new Error("Authentication required. Please sign in again.");
    }
    const previous = getSessionSnapshot();
    const response = await authService.switchCompany(currentAccessToken, companyId);
    const latest = getSessionSnapshot();
    if (latest.tokens?.accessToken !== previous.tokens?.accessToken || latest.tokens?.refreshToken !== previous.tokens?.refreshToken)
      throw new DOMException(
        "Session changed during company switch.",
        "AbortError",
      );
    let nextUser = response.user;
    if (!nextUser && latest.user) {
      const selectedCompany = latest.user.availableCompanies?.find(company => company.id === companyId);
      nextUser = {
        ...latest.user,
        companyId: response.companyId ?? companyId,
        companyName: response.companyName ?? selectedCompany?.name,
        employeeId: undefined,
        employeeLinked: undefined,
        role: undefined,
        roles: undefined,
        permissions: undefined,
        dashboardType: response.dashboardType,
        scope: response.scope,
        accessContextResolved: false,
      };
    }
    saveSession(
      {
        accessToken: response.accessToken,
        refreshToken: response.refreshToken ?? current.tokens.refreshToken,
      },
      nextUser,
      response.dashboardType,
      response.scope,
    );
    requestDashboardAccessRefresh();
    return response;
  });

  const state: AuthState = {
    user: storedUser,
    tokens: storedTokens,
    isAuthenticated: Boolean(accessToken),
    isLoading,
    error,
  };

  return {
    ...state,
    saveSession,
    login,
    completeOtpLogin,
    refreshCurrentUser,
    refreshSession,
    acceptPasswordChangeTokens,
    logout,
    logoutAll,
    listSessions,
    revokeSession,
    switchCompany,
    clearSession,
  };
}
