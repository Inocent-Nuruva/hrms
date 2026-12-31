import { API_BASE_URL } from './config';
import * as SecureStore from './secure-store'; // cross-platform wrapper (fixes web + native)
import NetInfo from '@react-native-community/netinfo';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import * as Device from 'expo-device';
import * as Network from 'expo-network';
import * as Application from 'expo-application';
import { Platform } from 'react-native';
import type { AccessHistoryEntry, AccessPreview, EmployeeAccountAccess, RoleAssignment } from './employee-account-access';
import type { CatalogHoliday, HolidayAutoLoad, HolidayCatalog, HolidayCountry } from './holiday-admin';

export interface ApiError extends Error {
  status?: number;
  payload?: unknown;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthUser {
  id: string | number;
  fullName: string;
  email: string;
  employeeId?: string;
  employeeNumber?: string;
  role?: string;
  companyId?: number;
  companyName?: string;
  permissions?: string[];
  requiresPasswordChange?: boolean;
}

let accessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
let companyContextVersion = 0;
let companySwitchPending = false;

export function getCompanyContextVersion() {
  return companyContextVersion;
}

function assertCompanyContext(version: number) {
  if (version === companyContextVersion) return;
  throw cancelledCompanyRequest();
}

function cancelledCompanyRequest() {
  const error = new Error('The active company changed.');
  error.name = 'AbortError';
  return error;
}

async function fetchCompanyResource(url: string, options?: RequestInit) {
  if (companySwitchPending) throw cancelledCompanyRequest();
  const version = companyContextVersion;
  const response = await fetch(url, { ...options, cache: 'no-store' });
  assertCompanyContext(version);
  return response;
}

export type CompanyChoice = { id: number; name: string; is_default: boolean };
export type AuthorizedOrganization = { id: number; name: string; canUseCentralHr: boolean; canViewWorkforceReport: boolean; canManageAppointments?: boolean };
export type OrganizationWorkforceSettings = { version: string; status: string; workforce_reporting_enabled: boolean };
export type OrganizationCompany = { id: number; name: string; slug: string; canEnter: boolean };
export type WorkforceTotals = { closingHeadcount: number; joiners: number; completedExits: number; attendanceDays: number; presentDays: number; approvedLeaveRequests: number };
export type WorkforceReport = { period: { from: string; to: string }; rows: ({ id: number; name: string } & WorkforceTotals)[]; totals: WorkforceTotals };
export type SignInBrand = { name: string; legalName: string; logoUrl: string | null; supportEmail: string | null };

function readManifestVersion(): string | undefined {
  const expoConfigVersion = Constants.expoConfig?.version?.trim();
  if (expoConfigVersion) {
    return expoConfigVersion;
  }

  const manifest2Version = Constants.manifest2?.extra?.expoClient?.version;
  if (typeof manifest2Version === 'string' && manifest2Version.trim()) {
    return manifest2Version.trim();
  }

  const legacyManifest = Constants.manifest as { version?: unknown } | null | undefined;
  return typeof legacyManifest?.version === 'string' && legacyManifest.version.trim()
    ? legacyManifest.version.trim()
    : undefined;
}

export async function loadTokensFromStorage(): Promise<AuthTokens | null> {
  const version = companyContextVersion;
  try {
    const [at, rt] = await Promise.all([
      SecureStore.getItemAsync('hrms.accessToken'),
      SecureStore.getItemAsync('hrms.refreshToken'),
    ]);
    if (at && rt && version === companyContextVersion) {
      accessToken = at;
      return { accessToken: at, refreshToken: rt };
    }
  } catch {}
  return null;
}

export async function saveTokens(tokens: AuthTokens) {
  accessToken = tokens.accessToken;
  await Promise.all([
    SecureStore.setItemAsync('hrms.accessToken', tokens.accessToken),
    SecureStore.setItemAsync('hrms.refreshToken', tokens.refreshToken),
  ]);
}

export async function clearTokens() {
  accessToken = null;
  await Promise.all([
    SecureStore.deleteItemAsync('hrms.accessToken').catch(() => {}),
    SecureStore.deleteItemAsync('hrms.refreshToken').catch(() => {}),
    SecureStore.deleteItemAsync('hrms.user').catch(() => {}),
    SecureStore.deleteItemAsync('hrms.employee').catch(() => {}),
  ]);
}

export function getAccessToken() {
  return accessToken;
}

function extractErrorMessage(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  const payload = value as Record<string, unknown>;
  if (Array.isArray(payload.message)) {
    return payload.message.join('. ').trim();
  }
  if (typeof payload.message === 'string') {
    return payload.message.trim();
  }
  return '';
}

export function formatAttendancePunchError(error: unknown, action: 'check-in' | 'check-out') {
  const actionLabel = action === 'check-in' ? 'check-in' : 'check-out';
  const baseFallback = `Attendance ${actionLabel} could not be completed right now. Please try again.`;

  if (!(error instanceof Error)) {
    return baseFallback;
  }

  const apiError = error as ApiError;
  const rawMessage = [error.message, extractErrorMessage(apiError.payload)]
    .filter((value) => typeof value === 'string' && value.trim())
    .join(' ')
    .trim();
  const normalized = rawMessage.toLowerCase();

  if (!normalized) {
    return baseFallback;
  }

  if (normalized.includes('location permission is required')) {
    return error.message;
  }

  if (normalized.includes('unauthorized')) {
    return `Your session expired. Please sign in again, then try the attendance ${actionLabel} once more.`;
  }

  if (
    normalized.includes('wifi') ||
    normalized.includes('wi-fi') ||
    normalized.includes('ssid') ||
    normalized.includes('bssid') ||
    normalized.includes('network')
  ) {
    return 'Connect to the approved office Wi-Fi and confirm the correct SSID, then try again.';
  }

  if (
    normalized.includes('geofence') ||
    normalized.includes('location') ||
    normalized.includes('outside') ||
    normalized.includes('range')
  ) {
    return 'Make sure you are inside the approved office location range, then try again.';
  }

  if (
    normalized.includes('already exists') ||
    normalized.includes('already checked in') ||
    normalized.includes('already checked out') ||
    normalized.includes('duplicate') ||
    apiError.status === 409
  ) {
    return 'A similar attendance punch already exists for you. Refresh and confirm your latest attendance status.';
  }

  if (
    normalized === 'attendance punch rejected.' ||
    normalized.includes('attendance punch rejected')
  ) {
    return 'Make sure you are on the approved office Wi-Fi or inside the allowed office location, then try again.';
  }

  return error.message;
}

function extractAuthTokens(payload: unknown): AuthTokens | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as Record<string, unknown>;
  const nested =
    (root.data as Record<string, unknown> | undefined) ||
    (root.result as Record<string, unknown> | undefined) ||
    root;
  const tokenContainer =
    (nested.tokens as Record<string, unknown> | undefined) ||
    (root.tokens as Record<string, unknown> | undefined) ||
    nested;

  const access =
    (tokenContainer.access_token as string | undefined) ||
    (tokenContainer.accessToken as string | undefined) ||
    (nested.access_token as string | undefined) ||
    (nested.accessToken as string | undefined) ||
    (nested.token as string | undefined);
  const refresh =
    (tokenContainer.refresh_token as string | undefined) ||
    (tokenContainer.refreshToken as string | undefined) ||
    (nested.refresh_token as string | undefined) ||
    (nested.refreshToken as string | undefined);

  return access && refresh ? { accessToken: access, refreshToken: refresh } : null;
}

async function getBearerToken(explicitToken?: string) {
  if (explicitToken?.trim()) {
    return explicitToken.trim();
  }
  if (accessToken?.trim()) {
    return accessToken.trim();
  }
  const stored = await loadTokensFromStorage();
  return stored?.accessToken?.trim() || null;
}

async function refreshAccessToken() {
  if (companySwitchPending) return null;
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const refreshToken = await SecureStore.getItemAsync('hrms.refreshToken');
      if (!refreshToken?.trim()) {
        return null;
      }

      const refreshUrl = `${API_BASE_URL}/api/auth/refresh`;
      const response = await fetch(refreshUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refresh_token: refreshToken.trim() }),
      });

      const text = await response.text();
      let payload: unknown = null;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = { message: text };
        }
      }

      if (!response.ok) {
        await clearTokens();
        return null;
      }

      const nextTokens = extractAuthTokens(payload);
      if (!nextTokens) {
        await clearTokens();
        return null;
      }

      await saveTokens(nextTokens);
      return nextTokens.accessToken;
    } catch {
      await clearTokens();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request<T>(path: string, options: {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string;
  headers?: Record<string, string>;
  retryOnUnauthorized?: boolean;
  anonymous?: boolean;
  changingCompany?: boolean;
} = {}): Promise<T> {
  const { method = 'GET', body, token, headers, retryOnUnauthorized = true, anonymous = false, changingCompany = false } = options;
  const version = companyContextVersion;
  if (companySwitchPending && !anonymous && !changingCompany) throw cancelledCompanyRequest();

  const url = path.startsWith('http') ? path : `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const bearerToken = anonymous ? null : await getBearerToken(token);
  if (!anonymous) assertCompanyContext(version);

  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
      ...(headers || {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });

  const text = await res.text();
  if (!anonymous) assertCompanyContext(version);
  let data: unknown = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = { message: text }; }
  }

  if (!res.ok) {
    const d = data as Record<string, unknown> | null;

    if (res.status === 401 && retryOnUnauthorized && !token && !anonymous) {
      const refreshedAccessToken = await refreshAccessToken();
      assertCompanyContext(version);
      if (refreshedAccessToken) {
        return request<T>(path, {
          ...options,
          token: refreshedAccessToken,
          retryOnUnauthorized: false,
        });
      }
    }

    const message =
      d && Array.isArray(d.message)
        ? d.message.join('. ')
        : d && typeof d.message === 'string'
          ? d.message
          : `Request failed (${res.status})`;
    const err = new Error(
      message
    ) as ApiError;
    err.status = res.status;
    err.payload = data;
    throw err;
  }

  return (data ?? undefined) as T;
}

export const api = {
  listCompanies: () => request<CompanyChoice[]>('/api/auth/companies'),
  listOrganizations: () => request<AuthorizedOrganization[]>('/api/organizations'),
  listOrganizationCompanies: (id: number) => request<OrganizationCompany[]>(`/api/organizations/${id}/companies`),
  organizationWorkforceSettings: (id: number) =>
    request<OrganizationWorkforceSettings>(`/api/organizations/${id}/profile`),
  updateOrganizationWorkforce: (id: number, body: { version: string; enabled: boolean; reason: string }) =>
    request<OrganizationWorkforceSettings>(`/api/organizations/${id}/workforce-settings`, { method: 'PATCH', body }),
  workforceReport: (id: number, from: string, to: string) => request<WorkforceReport>(
    `/api/organizations/${id}/workforce-report${buildQuery({ date_from: from, date_to: to })}`,
  ),
  signInBrand: (slug: string) => request<SignInBrand>(`/api/auth/sign-in-brand/${encodeURIComponent(slug)}`, { anonymous: true }),

  async switchCompany<T>(companyId: number, apply: (payload: unknown, tokens: AuthTokens) => Promise<T>): Promise<T> {
    if (companySwitchPending) throw new Error('A company switch is already in progress.');
    companySwitchPending = true;
    companyContextVersion += 1;
    try {
      await refreshPromise;
      const payload = await request<unknown>('/api/auth/switch-company', {
        method: 'POST', body: { company_id: companyId }, retryOnUnauthorized: false, changingCompany: true,
      });
      try {
        const tokens = extractAuthTokens(payload);
        if (!tokens) throw new Error('The company switch did not return a new session.');
        return await apply(payload, tokens);
      } catch (error) {
        await clearTokens();
        throw error;
      }
    } finally {
      companySwitchPending = false;
    }
  },
  startTwoFactorSetup() {
    return request<unknown>('/api/users/2fa/setup', { method: 'POST' });
  },
  verifyTwoFactorSetup(code: string) {
    return request<unknown>('/api/users/2fa/verify', { method: 'POST', body: { token: code } });
  },
  disableTwoFactor(code: string) {
    return request<unknown>('/api/users/2fa/disable', { method: 'POST', body: { token: code } });
  },
  changeMyPassword(oldPassword: string, newPassword: string) {
    return request<unknown>('/api/users/me/change-password', {
      method: 'POST',
      body: { old_password: oldPassword, new_password: newPassword },
    });
  },
  getMyNotificationPreferences() {
    return request<unknown>('/api/me/notifications/preferences');
  },
  setMyNotificationPreference(notificationType: string, channel: string, enabled: boolean) {
    return request<unknown>('/api/me/notifications/preferences', {
      method: 'POST',
      body: { notification_type: notificationType, channel, is_enabled: enabled },
    });
  },
  sessionDeadlines(activity = false) {
    return request<{server_time:number;idle_expires_at:number;absolute_expires_at:number;refresh_expires_at:number}>(
      activity ? '/api/auth/sessions/activity' : '/api/auth/session-policy',{method:activity?'POST':'GET'});
  },
  // --- AUTH (user specific) ---
  async login(email: string, password: string, companySlug?: string) {
    // Exact match for the LoginDto in the OpenAPI spec
    return request<unknown>('/api/auth/login', {
      method: 'POST',
      body: { email, password, ...(companySlug ? { company_slug: companySlug } : {}) },
      anonymous: true,
      retryOnUnauthorized: false,
    });
  },

  async forgotPassword(email: string, companySlug?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      throw new Error('Email is required.');
    }
    return request<void>('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: normalizedEmail, ...(companySlug ? { company_slug: companySlug } : {}) },
      anonymous: true,
      retryOnUnauthorized: false,
    });
  },

  async verifyOtp(tempToken: string, code: string) {
    // Matches the Complete2FALoginDto expected by the backend per OpenAPI
    return request<unknown>('/api/auth/2fa/complete-login', {
      method: 'POST',
      body: { temp_token: tempToken, code },
      anonymous: true,
      retryOnUnauthorized: false,
    });
  },

  async getCurrentUser() {
    return request<unknown>('/api/users/me');
  },

  async getMyDashboardCardStyle() {
    return request<unknown>('/api/users/me/dashboard-card-style');
  },

  async listMyNotifications(params: Record<string, unknown> = {}) {
    return request<unknown>(`/api/notifications${buildQuery(params)}`);
  },

  async registerMyPushDevice(input: {
    expo_push_token: string;
    platform: 'ios' | 'android';
    device_name?: string;
  }) {
    return request<unknown>('/api/notifications/push-devices', {
      method: 'POST',
      body: input,
    });
  },

  async unregisterMyPushDevice(expoPushToken: string) {
    return request<unknown>('/api/notifications/push-devices', {
      method: 'DELETE',
      body: { expo_push_token: expoPushToken },
    });
  },

  async markNotificationAsRead(id: string | number) {
    return request<unknown>(`/api/notifications/${id}/read`, { method: 'PATCH' });
  },

  async markAllNotificationsAsRead() {
    return request<unknown>('/api/notifications/read-all', { method: 'PATCH' });
  },

  async archiveNotification(id: string | number) {
    return request<unknown>(`/api/notifications/${id}`, { method: 'DELETE' });
  },

  async updateMyDashboardCardStyle(style: { palette: string; artwork: string }) {
    return request<unknown>('/api/users/me/dashboard-card-style', {
      method: 'PATCH',
      body: style,
    });
  },

  async getCurrentEmployee() {
    // Primary source for rich employee profile (user side)
    return request<unknown>('/api/employees/me');
  },

  /**
   * GET /api/me/profile/photo — profile picture URL for the signed-in user.
   * Returns null when no photo is set (404/204).
   */
  async getMyProfilePhotoUrl() {
    try {
      const payload = await request<unknown>('/api/me/profile/photo');
      const photoUrl = extractProfilePhotoUrl(payload);
      if (photoUrl) return photoUrl;
      return await getProfilePhotoFromCurrentUser();
    } catch (error) {
      const status = (error as ApiError)?.status;
      if (status === 404 || status === 204) {
        // Some backend versions only expose the photo URL through the user
        // record, so fall back to /api/users/me just like the web client.
        return await getProfilePhotoFromCurrentUser();
      }
      throw error;
    }
  },

  /**
   * Upload the signed-in user's profile picture.
   * POST /api/me/profile/photo (multipart/form-data, field: file) → 201
   */
  async uploadMyProfilePhoto(file: {
    uri: string;
    name?: string;
    type?: string;
  }) {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name?.trim() || 'profile-photo.jpg',
      type: file.type?.trim() || 'image/jpeg',
    } as unknown as Blob);

    const bearerToken = await getBearerToken();
    const url = `${API_BASE_URL}/api/me/profile/photo`;

    const res = await fetchCompanyResource(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
      },
      body: formData,
    });

    const text = await res.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { message: text };
      }
    }

    if (!res.ok) {
      const d = data as Record<string, unknown> | null;
      const message =
        d && Array.isArray(d.message)
          ? d.message.join('. ')
          : d && typeof d.message === 'string'
            ? d.message
            : `Request failed (${res.status})`;
      const err = new Error(message) as ApiError;
      err.status = res.status;
      err.payload = data;
      throw err;
    }

    return data;
  },

  /**
   * Select (or clear) a default profile avatar for the signed-in employee.
   * PATCH /api/me/profile/avatar — body: { default_avatar_id: number | null }
   */
  async selectMyProfileAvatar(defaultAvatarId: number | null) {
    return request<unknown>('/api/me/profile/avatar', {
      method: 'PATCH',
      body: { default_avatar_id: defaultAvatarId },
    });
  },

  async refreshToken(rt: string) {
    return request<unknown>('/api/auth/refresh', {
      method: 'POST',
      body: { refresh_token: rt },
    });
  },

  async logout(rt?: string) {
    if (!accessToken) return;
    try {
      await request<void>('/api/auth/logout', {
        method: 'POST',
        token: accessToken,   // per spec, logout requires the access token in Authorization header
        body: rt ? { refresh_token: rt } : undefined,
      });
    } catch {
      // ignore server logout errors
    }
  },

  // --- LEAVE (user specific /me endpoints preferred) ---
  async listMyLeaveBalances(params: Record<string, unknown> = {}) {
    const q = buildQuery(params);
    return request<unknown>(`/api/me/leave/balances${q}`);
  },

  async listMyApplicableLeavePolicies() {
    return request<unknown>('/api/me/leave/policies');
  },

  async listMyLeaveRequests(params: Record<string, unknown> = {}) {
    const q = buildQuery(params);
    return request<unknown>(`/api/me/leave/requests${q}`);
  },

  async getMyLeaveRequest(id: string | number) {
    const payload = await request<unknown>(`/api/me/leave/requests/${id}`);
    return normalizeSingle(payload);
  },

  async listMyActionItems(page = 1, limit = 100) {
    return request<unknown>(`/api/me/action-items?page=${page}&limit=${limit}`);
  },

  async getLeaveRequestForApproval(id: string | number) {
    return request<unknown>(`/api/leave/requests/${id}`);
  },

  async getLeaveReviewContext(id: string | number) {
    return request<unknown>(`/api/leave/requests/${id}/review-context`);
  },

  async decideLeaveRequest(id: string | number, data: {
    action: 'approve' | 'reject' | 'return_for_correction';
    comments?: string;
    signature: { kind: 'TYPED'; text: string };
  }) {
    return request<unknown>(`/api/leave/requests/${id}/approval-action`, { method: 'POST', body: data });
  },

  async downloadLeaveApprovalDocument(requestId: string | number, documentId: string | number) {
    const url = `${API_BASE_URL}/api/leave/requests/${encodeURIComponent(String(requestId))}/documents/${encodeURIComponent(String(documentId))}/download`;
    const fetchFile = async (token: string | null) => fetchCompanyResource(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    let response = await fetchFile(await getBearerToken());
    if (response.status === 401) {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) response = await fetchFile(refreshedToken);
    }
    if (!response.ok) throw new Error(`Supporting document could not be opened (${response.status}).`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    const disposition = response.headers.get('content-disposition') ?? '';
    return { base64: globalThis.btoa(binary), fileName: disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? `leave-document-${documentId}`, mimeType: response.headers.get('content-type') ?? 'application/octet-stream' };
  },

  async createMyLeaveRequest(data: Record<string, unknown>) {
    return request<unknown>('/api/me/leave/requests', {
      method: 'POST',
      body: data,
    });
  },

  async submitMyLeaveRequest(id: string | number) {
    return request<unknown>(`/api/me/leave/requests/${id}/submit`, {
      method: 'POST',
    });
  },

  async uploadMyLeaveRequestDocument(id: string | number, file: Record<string, unknown>) {
    return request<unknown>(`/api/me/leave/requests/${id}/documents`, {
      method: 'POST',
      body: { file },
    });
  },

  async cancelMyLeaveRequest(id: string | number, reason: string) {
    return request<unknown>(`/api/me/leave/requests/${id}/cancel`, {
      method: 'POST',
      body: { reason },
    });
  },

  async listLeaveTypes(params: Record<string, unknown> = {}) {
    const q = buildQuery(params);
    return request<unknown>(`/api/leave/types${q}`);
  },

  async listLeavePolicies(params: Record<string, unknown> = {}) {
    const q = buildQuery(params);
    return request<unknown>(`/api/leave/policies${q}`);
  },

  // --- ATTENDANCE (mobile punches + summaries for user)
  // Updated to pass richer context (lat/long + accuracyMeters + deviceIdentifier)
  // to match updated backend contract for /mobile-punches/check-in and check-out.
  async getMyAttendanceMobilePolicy() {
    return request<Record<string, unknown>>('/api/attendance/mobile-punches/my-policy');
  },
  async requestAttendanceDeviceEnrollment(data: Record<string, unknown>) {
    return request<Record<string, unknown>>('/api/attendance/mobile-punches/devices/request', {
      method: 'POST', body: data,
    });
  },
  async getMyPrimaryAttendanceDevice(deviceIdentifier: string) {
    return request<{ status: 'NONE' | 'CURRENT_PRIMARY' | 'OTHER_PRIMARY'; can_check_in: boolean; can_enroll?: boolean; device_unavailable_reason?: 'ASSIGNED_TO_OTHER_EMPLOYEE' | null }>(`/api/attendance/mobile-punches/devices/my?deviceIdentifier=${encodeURIComponent(deviceIdentifier)}`);
  },
  async setPrimaryAttendanceDevice(data: { deviceIdentifier: string; deviceInfo: Record<string, unknown> }) {
    return request<Record<string, unknown>>('/api/attendance/mobile-punches/devices/primary', { method: 'POST', body: data });
  },
  async checkIn(data: Record<string, unknown> = {}) {
    return request<unknown>('/api/attendance/mobile-punches/check-in', {
      method: 'POST',
      body: data,
    });
  },

  async checkOut(data: Record<string, unknown> = {}) {
    return request<unknown>('/api/attendance/mobile-punches/check-out', {
      method: 'POST',
      body: data,
    });
  },

  async listMyPunches(params: Record<string, unknown> = {}) {
    const q = buildQuery(params);
    return request<unknown>(`/api/me/attendance/punches${q}`);
  },

  async getMyAttendanceSchedule(params: Record<string, unknown> = {}) {
    return request<unknown>(`/api/me/attendance/schedule${buildQuery(params)}`);
  },

  async listMyScheduleChangeRequests() {
    return request<unknown>('/api/attendance/my-schedule-change-requests');
  },

  async listRequestableShifts() {
    return request<unknown>('/api/attendance/my-schedule-change-requests/shifts');
  },

  async createMyScheduleChangeRequest(data: Record<string, unknown>) {
    return request<unknown>('/api/attendance/my-schedule-change-requests', { method: 'POST', body: data });
  },

  async listMyAttendanceHistory(params: Record<string, unknown> = {}) {
    const q = buildQuery(params);
    return request<unknown>(`/api/me/attendance/history${q}`);
  },

  async getMyAttendanceToday() {
    return request<unknown>('/api/me/attendance/today');
  },

  async getMyLocationPrivacyNotice() {
    return request<unknown>('/api/location-privacy/current');
  },

  async acknowledgeMyLocationPrivacyNotice(noticeId: number) {
    return request<unknown>('/api/location-privacy/acknowledgements', {
      method: 'POST',
      body: { notice_id: noticeId },
    });
  },

  // Generic list helpers (used for holidays etc.)
  async listHolidays(params: Record<string, unknown> = {}) {
    const q = buildQuery(params);
    return request<unknown>(`/api/attendance/holidays${q}`);
  },
  getHolidayCatalog(country: HolidayCountry, year: number) {
    return request<HolidayCatalog>(`/api/leave/holidays/catalog${buildQuery({ country, year })}`);
  },
  getHolidayAutoLoad() {
    return request<HolidayAutoLoad>('/api/leave/holidays/auto-load');
  },
  updateHolidayAutoLoad(enabled: boolean, country: HolidayCountry) {
    return request<HolidayAutoLoad>('/api/leave/holidays/auto-load', { method: 'PUT', body: { enabled, country } });
  },
  importReviewedHolidays(country: HolidayCountry, year: number, approvalReference: string, holidays: CatalogHoliday[]) {
    return request<{ added: number; skipped: number }>('/api/leave/holidays/reviewed-import', {
      method: 'POST',
      body: {
        country,
        year,
        approval_reference: approvalReference,
        holidays: holidays.map(({ name, holiday_date, type, is_provisional }) => ({ name, holiday_date, type, is_provisional })),
      },
    });
  },

  // Update basic profile fields (re-uses users endpoint)
  async updateMyProfile(id: string | number, data: Record<string, unknown>) {
    return request<unknown>(`/api/users/${id}`, {
      method: 'PATCH',
      body: data,
    });
  },

  async listMyFieldVisits() {
    return normalizeList(await request<unknown>('/api/me/field-visits'));
  },

  async getMyFieldVisitCommercialPolicy() {
    return request<Record<string, unknown>>('/api/me/field-visits/commercial-policy');
  },

  async getMyFieldAttendancePolicy() {
    return request<Record<string, unknown>>('/api/me/field-visits/attendance-policy');
  },

  async retryMyFieldAttendance(id: string | number, type: 'CHECK_IN' | 'CHECK_OUT') {
    return request<Record<string, unknown>>(`/api/me/field-visits/${id}/attendance/${type}/retry`, { method: 'POST' });
  },

  async uploadMyFieldAttachment(id: string | number, data: Record<string, unknown>) {
    return request<unknown>(`/api/me/field-visits/${id}/attachments`, { method: 'POST', body: data });
  },

  async listManagerFieldVisits() {
    return normalizeList(await request<unknown>('/api/manager/field-visits'));
  },

  async getManagerFieldVisitCommercialPolicy() {
    return request<Record<string, unknown>>('/api/manager/field-visits/commercial-policy');
  },

  async saveManagerFieldVisitCommercialPolicy(data: Record<string, unknown>) {
    return request<unknown>('/api/manager/field-visits/commercial-policy', { method: 'POST', body: data });
  },

  async updateManagerFieldOpportunityCommercial(id: string | number, data: Record<string, unknown>) {
    return request<unknown>(`/api/manager/field-visits/opportunities/${encodeURIComponent(String(id))}/commercial`, { method: 'POST', body: data });
  },

  async checkInMyFieldVisit(id: string | number, data: Record<string, unknown>) {
    return request<unknown>(`/api/me/field-visits/${id}/check-in`, { method: 'POST', body: data });
  },

  async checkOutMyFieldVisit(id: string | number, data: Record<string, unknown>) {
    return request<unknown>(`/api/me/field-visits/${id}/check-out`, { method: 'POST', body: data });
  },

  async addMyFieldVisitOpportunity(id: string | number, data: Record<string, unknown>) {
    return request<unknown>(`/api/me/field-visits/${id}/opportunities`, { method: 'POST', body: data });
  },

  async syncMyFieldVisitAction(operation: string, payload: Record<string, unknown>, offlineQueued = false) {
    const syncRequestId = createClientRequestId();
    const clientRequestId = typeof payload.client_request_id === 'string' ? payload.client_request_id : createClientRequestId();
    const result = await request<Record<string, unknown>>('/api/me/field-visits/sync', { method: 'POST', body: { sync_request_id: syncRequestId, device_identifier: await getAttendanceInstallationIdentifier(), items: [{ client_request_id: clientRequestId, operation, payload: { ...payload, offline_queued: offlineQueued } }] } });
    const items = Array.isArray(result.items) ? result.items as Record<string, unknown>[] : [];
    if (!items.length || items[0].status !== 'COMPLETED') {
      const error = new Error(String(items[0]?.message ?? 'Field visit action was not accepted.')) as ApiError;
      error.status = 400;
      throw error;
    }
    return result;
  },

  async listMyFinanceApplications() {
    return normalizeList(await request<unknown>('/api/me/finance/applications'));
  },

  async listMyFinanceProducts() {
    return normalizeList(await request<unknown>('/api/me/finance/products'));
  },

  async listMyFinanceAccounts() {
    return normalizeList(await request<unknown>('/api/me/finance/accounts'));
  },

  async createMyFinanceApplication(data: Record<string, unknown>) {
    return request<Record<string, unknown>>('/api/me/finance/applications', {
      method: 'POST',
      body: data,
    });
  },

  async updateMyFinanceApplication(id: string | number, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/me/finance/applications/${encodeURIComponent(String(id))}`, {
      method: 'PATCH',
      body: data,
    });
  },

  async submitMyFinanceApplication(id: string | number) {
    return request<Record<string, unknown>>(`/api/me/finance/applications/${encodeURIComponent(String(id))}/submit`, {
      method: 'POST',
    });
  },

  async listMyFinanceApplicationDocuments(id: string | number) {
    return normalizeList(await request<unknown>(`/api/me/finance/applications/${encodeURIComponent(String(id))}/documents`));
  },

  async uploadMyFinanceApplicationDocument(id: string | number, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/me/finance/applications/${encodeURIComponent(String(id))}/documents/upload`, {
      method: 'POST',
      body: data,
    });
  },

  async listMyFinanceApplicationGuarantors(id: string | number) {
    return normalizeList(await request<unknown>(`/api/me/finance/applications/${encodeURIComponent(String(id))}/guarantors`));
  },

  async addMyFinanceApplicationGuarantor(id: string | number, employeeId: string | number) {
    return request<Record<string, unknown>>(`/api/me/finance/applications/${encodeURIComponent(String(id))}/guarantors`, {
      method: 'POST',
      body: { guarantor_employee_id: Number(employeeId) },
    });
  },

  async searchMyFinanceGuarantorCandidates(search: string) {
    const query = new URLSearchParams({ search }).toString();
    return normalizeList(await request<unknown>(`/api/me/finance/guarantor-candidates?${query}`));
  },

  async listMyFinanceGuarantorRequests() {
    return normalizeList(await request<unknown>('/api/me/finance/guarantor-requests'));
  },

  async decideMyFinanceGuarantorRequest(id: string | number, decision: 'APPROVED' | 'REJECTED') {
    return request<Record<string, unknown>>(`/api/me/finance/guarantor-requests/${encodeURIComponent(String(id))}/decide`, {
      method: 'POST',
      body: { decision },
    });
  },

  async acceptMyFinanceApplication(id: string | number) {
    return request<Record<string, unknown>>(`/api/me/finance/applications/${encodeURIComponent(String(id))}/accept`, { method: 'POST' });
  },

  async downloadMyFinanceSanctionLetter(id: string | number) {
    const url = `${API_BASE_URL}/api/me/finance/applications/${encodeURIComponent(String(id))}/sanction-letter/pdf`;
    const fetchFile = async (token: string | null) => fetchCompanyResource(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    let response = await fetchFile(await getBearerToken());
    if (response.status === 401) {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) response = await fetchFile(refreshedToken);
    }
    if (!response.ok) throw new Error((await response.text()) || `Sanction letter download failed (${response.status}).`);
    const contentDisposition = response.headers.get('content-disposition') ?? '';
    const filenameMatch = contentDisposition.match(/filename="?([^";]+)"?/i);
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    return { base64: globalThis.btoa(binary), filename: filenameMatch?.[1] ?? `sanction-letter-${id}.pdf` };
  },

  async downloadMyFinanceStatement(id: string | number, format: 'pdf' | 'xlsx') {
    const url = `${API_BASE_URL}/api/me/finance/accounts/${encodeURIComponent(String(id))}/statement/download?format=${format}`;
    const fetchFile = async (token: string | null) => fetchCompanyResource(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    let response = await fetchFile(await getBearerToken());
    if (response.status === 401) {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) response = await fetchFile(refreshedToken);
    }
    if (!response.ok) throw new Error((await response.text()) || `Statement download failed (${response.status}).`);
    const contentDisposition = response.headers.get('content-disposition') ?? '';
    const filenameMatch = contentDisposition.match(/filename="?([^";]+)"?/i);
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    return { base64: globalThis.btoa(binary), filename: filenameMatch?.[1] ?? `loan-statement-${id}.${format}` };
  },

  async getMyFinanceAccountStatement(id: string | number) {
    return request<Record<string, unknown>>(`/api/me/finance/accounts/${encodeURIComponent(String(id))}/statement`);
  },

  async requestMyFinanceDeferment(accountId: string | number, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/me/finance/accounts/${encodeURIComponent(String(accountId))}/deferments`, {
      method: 'POST',
      body: data,
    });
  },

  async listMyPayslips(page = 1, limit = 20, filters: {
    year?: number;
    month?: number;
    from?: string;
    to?: string;
    payment_status?: 'PAID' | 'PENDING' | 'FAILED';
    search?: string;
  } = {}) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== '') params.set(key, String(value));
    }
    return request<{ items: Record<string, unknown>[]; total: number; page: number; limit: number }>(
      `/api/me/finance/payslips?${params.toString()}`,
    );
  },

  async getMyFinanceOverview() {
    return request<Record<string, unknown>>('/api/me/finance/payroll/overview');
  },

  async getMyFinanceHistory(year = new Date().getFullYear()) {
    return request<Record<string, unknown>>(`/api/me/finance/payroll/history?year=${encodeURIComponent(String(year))}`);
  },

  async listCompanyBanks() {
    return normalizeList(await request<unknown>('/api/employees/bank-directory'));
  },

  async getOpeningBalanceWorkspace() {
    return request<Record<string, unknown>>('/api/opening-balances/batches');
  },
  async getOpeningBalanceBatch(id: number) {
    return request<Record<string, unknown>>(`/api/opening-balances/batches/${id}`);
  },
  async getOpeningBalanceEmployees(id: number, search = '', page = 1) {
    return request<Record<string, unknown>>(`/api/opening-balances/batches/${id}/employees${buildQuery({ search, page })}`);
  },
  async getOpeningBalanceEmployee(batchId: number, employeeId: number) {
    return request<Record<string, unknown>>(`/api/opening-balances/batches/${batchId}/employees/${employeeId}`);
  },
  async saveOpeningBalanceEmployee(batchId: number, employeeId: number, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/opening-balances/batches/${batchId}/employees/${employeeId}`, { method: 'PUT', body: data });
  },
  async validateOpeningBalanceEmployee(batchId: number, employeeId: number, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/opening-balances/batches/${batchId}/employees/${employeeId}/validate`, { method: 'POST', body: data });
  },
  async createOpeningBalanceBatch(data: Record<string, unknown>) {
    return request<Record<string, unknown>>('/api/opening-balances/batches', { method: 'POST', body: data });
  },
  async configureOpeningBalances(data: { periodId: number; enabled: boolean; tolerance: string; reason: string }) {
    return request<Record<string, unknown>>('/api/opening-balances/settings', { method: 'PUT', body: data });
  },
  async validateOpeningBalanceBatch(id: number) {
    return request<Record<string, unknown>>(`/api/opening-balances/batches/${id}/validate`, { method: 'POST' });
  },
  async transitionOpeningBalanceBatch(id: number, action: 'submit' | 'approve' | 'return', comment: string) {
    return request<Record<string, unknown>>(`/api/opening-balances/batches/${id}/${action}`, { method: 'POST', body: { comment, ...(action === 'approve' ? { confirm: true } : {}) } });
  },
  async getOpeningBalanceReconciliation(id: number) {
    return request<Record<string, unknown>>(`/api/opening-balances/batches/${id}/reconciliation`);
  },
  async saveOpeningBalanceReconciliation(id: number, field: string, filedAmount: string, evidence: string, reason: string) {
    return request<Record<string, unknown>>(`/api/opening-balances/batches/${id}/reconciliation`, { method: 'PUT', body: { rows: [{ field, filed_amount: filedAmount, evidence }], reason } });
  },
  async uploadOpeningBalanceWorkbook(batchId: number, file: { uri: string; name: string; mimeType?: string | null }) {
    const upload = async (token: string | null) => {
      const form = new FormData();
      form.append('batchId', String(batchId));
      form.append('file', { uri: file.uri, name: file.name, type: file.mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } as unknown as Blob);
      return fetchCompanyResource(`${API_BASE_URL}/api/opening-balances/import`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
    };
    let response = await upload(await getBearerToken());
    if (response.status === 401) response = await upload(await refreshAccessToken());
    const payload = await response.json() as Record<string, unknown>;
    if (!response.ok) throw new Error(typeof payload.message === 'string' ? payload.message : `Import failed (${response.status}).`);
    return payload;
  },
  async getOpeningBalanceImport(jobId: string) {
    return request<Record<string, unknown>>(`/api/opening-balances/import/${encodeURIComponent(jobId)}`);
  },
  async applyOpeningBalanceImport(jobId: string, mode: 'REPLACE' | 'ADD_NEW') {
    return request<Record<string, unknown>>(`/api/opening-balances/import/${encodeURIComponent(jobId)}/apply`, { method: 'POST', body: { mode } });
  },
  async getOpeningObligations() {
    return request<Record<string, unknown>>('/api/opening-balances/obligations');
  },
  async getOpeningObligationBatch(id: number) {
    return request<Record<string, unknown>>(`/api/opening-balances/obligations/batches/${id}`);
  },
  async decideOpeningObligationBatch(id: number, decision: 'POST' | 'REJECT', evidence: string) {
    return request<Record<string, unknown>>(`/api/opening-balances/obligations/batches/${id}/decision`, { method: 'POST', body: { decision, evidence } });
  },
  async getEmploymentClassificationSummary(asOf?: string) {
    return request<Record<string, unknown>>(`/api/employees/classification/summary${buildQuery({ as_of: asOf })}`);
  },
  async previewEmployeeImport(file: { uri: string; name: string; mimeType?: string | null }, options: { importMode: string; activationMode: string; processValidOnly: boolean; reason: string }) {
    const upload = async (token: string | null) => {
      const form = new FormData();
      form.append('file', { uri: file.uri, name: file.name, type: file.mimeType || (file.name.toLowerCase().endsWith('.csv') ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') } as unknown as Blob);
      form.append('import_mode', options.importMode);
      form.append('activation_mode', options.activationMode);
      form.append('process_valid_rows_only', String(options.processValidOnly));
      form.append('import_reason', options.reason);
      return fetchCompanyResource(`${API_BASE_URL}/api/employees/import/preview`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
    };
    let response = await upload(await getBearerToken());
    if (response.status === 401) response = await upload(await refreshAccessToken());
    const payload = await response.json() as Record<string, unknown>;
    if (!response.ok) throw new Error(typeof payload.message === 'string' ? payload.message : `Preview failed (${response.status}).`);
    return payload;
  },
  async confirmEmployeeImport(batchId: string, previewToken: string | null, rowIds: number[]) {
    return request<Record<string, unknown>>('/api/employees/import/confirm', { method: 'POST', body: { batch_id: batchId, ...(previewToken ? { preview_token: previewToken } : {}), ...(rowIds.length ? { row_ids: rowIds } : {}), skip_existing_records: true, exclude_invalid_records: true, process_valid_rows_only: true } });
  },
  listEmployeesForAccountAccess(search: string, page = 1) {
    return request<unknown>(`/api/employees${buildQuery({ search, page, limit: 20 })}`);
  },
  getEmployeeAccountAccess(employeeId: number) {
    return request<{ account: EmployeeAccountAccess | null }>(`/api/employees/${employeeId}/account-access`);
  },
  editEmployeeAccountRoles(employeeId: number, account: EmployeeAccountAccess, changes: { assignments: RoleAssignment[]; remove_role_ids: number[] }, preview: boolean, reason?: string) {
    return request<AccessPreview>(`/api/employees/${employeeId}/account-access/roles`, {
      method: 'PATCH',
      body: { membership_id: account.membership_id, revision: account.revision, ...changes, preview, ...(reason ? { reason } : {}) },
    });
  },
  editEmployeePermissionBlock(employeeId: number, account: EmployeeAccountAccess, permissionId: number, change: { blocked: boolean; reason: string; expires_at?: string }) {
    return request<{ blocked: boolean }>(`/api/employees/${employeeId}/account-access/permissions/${permissionId}/block`, {
      method: 'PATCH',
      body: { membership_id: account.membership_id, revision: account.revision, ...change },
    });
  },
  getEmployeeAccessHistory(employeeId: number, page = 1) {
    return request<{ data: AccessHistoryEntry[]; meta: { currentPage: number; totalPages: number; hasNextPage: boolean; hasPreviousPage: boolean } }>(`/api/employees/${employeeId}/account-access/history${buildQuery({ page, limit: 20 })}`);
  },
  async getAttendanceDailySummaries(date: string, page = 1) {
    return request<Record<string, unknown>>(`/api/attendance/daily-summaries${buildQuery({ from_date: date, to_date: date, page, limit: 25 })}`);
  },
  async getAttendanceDailyStatusCounts(date: string) {
    return request<Record<string, unknown>>(`/api/attendance/daily-summaries/status-counts${buildQuery({ from_date: date, to_date: date })}`);
  },
  async getHikvisionDevices() {
    return request<Record<string, unknown>>('/api/attendance/devices?limit=100');
  },
  async getHikvisionDeviceSyncStatus(deviceId: number) {
    return request<Record<string, unknown>>(`/api/attendance/devices/${deviceId}/sync-status`);
  },
  async startHikvisionDeviceImport(deviceId: number) {
    return request<Record<string, unknown>>(`/api/hikvision/devices/${deviceId}/manage`, { method: 'POST', body: { action: 'SYNC_ALL', background: true } });
  },
  async startHikvisionAttendancePull(deviceId: number, date: string) {
    return request<Record<string, unknown>>(`/api/hikvision/devices/${deviceId}/attendance/sync-date`, { method: 'POST', body: { date, timezone: 'Africa/Dar_es_Salaam' } });
  },
  async getHikvisionSyncJob(jobId: string, deviceId: number) {
    return request<Record<string, unknown>>(`/api/hikvision/sync-jobs/${encodeURIComponent(jobId)}${buildQuery({ device_id: deviceId })}`);
  },
  async getExternalWorkers() {
    return request<Record<string, unknown>>('/api/external-workers');
  },
  async createExternalWorker(data: Record<string, unknown>) {
    return request<Record<string, unknown>>('/api/external-workers', { method: 'POST', body: data });
  },
  async updateExternalWorker(id: number, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/external-workers/${id}`, { method: 'PATCH', body: data });
  },

  async listMyKpiAssignments() {
    return normalizeList(await request<unknown>('/api/hr/kpi/me/assignments'));
  },

  async listMyKpiAchievements() {
    return normalizeList(await request<unknown>('/api/hr/kpi/me/achievements'));
  },

  async listMyKpiPeriods() {
    return normalizeList(await request<unknown>('/api/hr/kpi/periods'));
  },

  async listMyScorecards() {
    return normalizeList(await request<unknown>('/api/hr/kpi/scorecards/me'));
  },

  async getMyScorecard(id: string | number) {
    return request<Record<string, unknown>>(`/api/hr/kpi/scorecards/${encodeURIComponent(String(id))}`);
  },

  async listMyEvaluations() {
    return normalizeList(await request<unknown>('/api/hr/kpi/evaluations/me'));
  },

  async getMyEvaluation(id: string | number) {
    return request<Record<string, unknown>>(`/api/hr/kpi/evaluations/${encodeURIComponent(String(id))}`);
  },

  async saveMyEvaluation(id: string | number, rowVersion: number, body: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/hr/kpi/evaluations/${encodeURIComponent(String(id))}/self`, {
      method: 'PATCH', body: { rowVersion, ...body },
    });
  },

  async submitMyEvaluation(id: string | number, rowVersion: number) {
    return request<Record<string, unknown>>(`/api/hr/kpi/evaluations/${encodeURIComponent(String(id))}/self/submit`, {
      method: 'POST', body: { rowVersion },
    });
  },

  async acknowledgeMyEvaluation(id: string | number, status: 'acknowledged' | 'disputed', comment?: string) {
    return request<Record<string, unknown>>(`/api/hr/kpi/evaluations/${encodeURIComponent(String(id))}/acknowledge`, {
      method: 'POST', body: { status, comment },
    });
  },

  async createMyKpiProposal(data: Record<string, unknown>) {
    return request<Record<string, unknown>>('/api/hr/kpi/me/proposals', { method: 'POST', body: data });
  },

  async reviseMyKpiProposal(id: string | number, data: Record<string, unknown>, resubmit: boolean) {
    return request<Record<string, unknown>>(`/api/hr/kpi/me/proposals/${encodeURIComponent(String(id))}${resubmit ? '/resubmit' : ''}`, {
      method: resubmit ? 'POST' : 'PATCH', body: data,
    });
  },

  async withdrawMyKpiProposal(id: string | number, expectedRevision: number) {
    return request<Record<string, unknown>>(`/api/hr/kpi/me/proposals/${encodeURIComponent(String(id))}/withdraw`, {
      method: 'POST', body: { expectedRevision },
    });
  },

  async createMyKpiAchievement(assignmentId: number, actual?: unknown, comments?: string) {
    return request<Record<string, unknown>>('/api/hr/kpi/achievements', { method: 'POST', body: { assignmentId, actual, comments } });
  },

  async updateMyKpiAchievement(id: number, rowVersion: number, actual: unknown, comments: string) {
    return request<Record<string, unknown>>(`/api/hr/kpi/achievements/${id}/draft`, { method: 'PATCH', body: { rowVersion, actual, comments } });
  },

  async submitMyKpiAchievement(id: number, rowVersion: number) {
    return request<Record<string, unknown>>(`/api/hr/kpi/achievements/${id}/submit`, { method: 'POST', body: { rowVersion } });
  },

  async addMyKpiActivity(id: number, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/hr/kpi/achievements/${id}/activities`, { method: 'POST', body: data });
  },

  async updateMyKpiActivity(id: number, activityId: number, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/hr/kpi/achievements/${id}/activities/${activityId}`, { method: 'PATCH', body: data });
  },

  async removeMyKpiActivity(id: number, activityId: number, rowVersion: number) {
    return request<Record<string, unknown>>(`/api/hr/kpi/achievements/${id}/activities/${activityId}`, { method: 'DELETE', body: { rowVersion } });
  },

  async listMyKpiLinkedDailyActivities(assignmentId: number) {
    return normalizeList(await request<unknown>(`/api/me/activities/kpi-assignments/${assignmentId}/entries`));
  },
  async getMyKpiActivityResultPreview(assignmentId: number) {
    return request<{ mode: 'manual' | 'sum' | 'ratio'; available: boolean; value: number | null; unit?: string | null; numerator?: number; denominator?: number; reason?: string | null; sources: Array<{ id: number; title: string; activityDate: string; measurement: Record<string, number> }>; excluded: Array<{ id: number; title: string; reason: string }> }>(`/api/hr/kpi/me/assignments/${assignmentId}/activity-result-preview`);
  },

  async uploadMyKpiActivityEvidence(achievementId: number, activityId: number, rowVersion: number, file: { fileName: string; fileSize: number; mimeType: string; fileString: string }) {
    return request<Record<string, unknown>>(`/api/hr/kpi/achievements/${achievementId}/activities/${activityId}/evidence`, {
      method: 'POST', body: { rowVersion, file },
    });
  },

  async uploadMyKpiAchievementEvidence(achievementId: number, rowVersion: number, file: { fileName: string; fileSize: number; mimeType: string; fileString: string }) {
    return request<Record<string, unknown>>(`/api/hr/kpi/achievements/${achievementId}/evidence`, {
      method: 'POST', body: { rowVersion, file },
    });
  },

  async downloadMyKpiEvidence(achievementId: number, evidenceId: number, activityId?: number) {
    const part = activityId ? `/activities/${activityId}` : '';
    const url = `${API_BASE_URL}/api/hr/kpi/achievements/${achievementId}${part}/evidence/${evidenceId}`;
    const fetchFile = async (token: string | null) => fetchCompanyResource(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    let response = await fetchFile(await getBearerToken());
    if (response.status === 401) {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) response = await fetchFile(refreshedToken);
    }
    if (!response.ok) throw new Error(`Evidence download failed (${response.status}).`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    return { base64: globalThis.btoa(binary) };
  },

  async getMyPayslip(id: string | number) {
    return request<Record<string, unknown>>(`/api/me/finance/payslips/${encodeURIComponent(String(id))}`);
  },

  async requestMyBankAccountChange(data: Record<string, string>, accountId?: string | number) {
    const path = accountId
      ? `/api/me/profile-records/bank_account/${encodeURIComponent(String(accountId))}`
      : '/api/me/profile-records/bank_account';
    return request<Record<string, unknown>>(path, {
      method: accountId ? 'PATCH' : 'POST',
      body: { data },
    });
  },

  async downloadMyPayslip(id: string | number) {
    const url = `${API_BASE_URL}/api/me/finance/payslips/${encodeURIComponent(String(id))}/download`;
    const fetchPdf = async (token: string | null) =>
      fetchCompanyResource(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    let response = await fetchPdf(await getBearerToken());
    if (response.status === 401) {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) response = await fetchPdf(refreshedToken);
    }
    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || `Payslip download failed (${response.status}).`);
    }
    const contentDisposition = response.headers.get('content-disposition') ?? '';
    const filenameMatch = contentDisposition.match(/filename="?([^";]+)"?/i);
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return {
      base64: globalThis.btoa(binary),
      filename: filenameMatch?.[1] ?? `payslip-${id}.pdf`,
    };
  },




  async listMyDocuments() {
    return normalizeList(await request<unknown>('/api/me/documents'));
  },

  async listMyActivities() {
    return normalizeList(await request<unknown>('/api/me/activities?page=1&limit=50'));
  },

  async listMyActivityReportsPage(page: number) {
    const payload = await request<{ data?: Record<string, unknown>[]; meta?: { page?: number; total?: number; total_pages?: number } }>(`/api/me/activities?page=${Math.max(1, page)}&limit=50`);
    return { rows: await normalizeList(payload), totalPages: Math.max(1, Number(payload.meta?.total_pages ?? 1)), total: Number(payload.meta?.total ?? 0) };
  },

  async listMyActivityTasks() {
    return normalizeList(await request<unknown>('/api/me/activities/tasks?page=1&limit=100'));
  },

  async listMyActivityCategories() {
    return normalizeList(await request<unknown>('/api/me/activities/categories'));
  },

  async getMyActivityToday() {
    return request<Record<string, unknown>>('/api/me/activities/today');
  },

  async listMyActivityKpiAssignments(activityDate: string) {
    return normalizeList(await request<unknown>(`/api/me/activities/kpi-assignments?activity_date=${encodeURIComponent(activityDate)}`));
  },

  async createMyActivityTask(data: Record<string, unknown>) {
    return request<Record<string, unknown>>('/api/me/activities/tasks', { method: 'POST', body: data });
  },

  async syncMyActivityTask(syncRequestId: string, clientRequestId: string, data: Record<string, unknown>) {
    const result = await request<Record<string, unknown>>('/api/me/activities/sync', {
      method: 'POST',
      body: {
        sync_request_id: syncRequestId,
        device_identifier: await getAttendanceInstallationIdentifier(),
        items: [{ client_request_id: clientRequestId, operation: 'UPSERT_SELF_TASK', payload: data }],
      },
    });
    const items = Array.isArray(result.items) ? result.items as Record<string, unknown>[] : [];
    if (!items.length || items[0].status !== 'COMPLETED') {
      const error = new Error(String(items[0]?.message ?? 'Activity task was not accepted.')) as ApiError;
      error.status = 400;
      throw error;
    }
    return result;
  },

  async createMyActivityReport(data: Record<string, unknown>) {
    return request<Record<string, unknown>>('/api/me/activities/reports', { method: 'POST', body: data });
  },

  async getMyActivityReport(id: number | string) {
    return request<Record<string, unknown>>(`/api/me/activities/reports/${id}`);
  },

  async addMyActivityEntry(reportId: number | string, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/me/activities/reports/${reportId}/entries`, { method: 'POST', body: data });
  },

  async addMyActivityEvidence(entryId: number | string, documentId: number | string) {
    return request<Record<string, unknown>>(`/api/me/activities/entries/${entryId}/evidence`, { method: 'POST', body: { document_id: Number(documentId) } });
  },

  async replaceMyActivityEvidence(entryId: number | string, evidenceId: number | string, documentId: number | string) {
    return request<Record<string, unknown>>(`/api/me/activities/entries/${entryId}/evidence/${evidenceId}`, { method: 'PATCH', body: { document_id: Number(documentId) } });
  },

  async removeMyActivityEvidence(entryId: number | string, evidenceId: number | string) {
    return request<Record<string, unknown>>(`/api/me/activities/entries/${entryId}/evidence/${evidenceId}`, { method: 'DELETE' });
  },

  async downloadMyActivityEvidenceDocument(documentId: number | string) {
    const url = `${API_BASE_URL}/api/me/documents/${encodeURIComponent(String(documentId))}/download`;
    const fetchFile = async (token: string | null) => fetchCompanyResource(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    let response = await fetchFile(await getBearerToken());
    if (response.status === 401) {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) response = await fetchFile(refreshedToken);
    }
    if (!response.ok) throw new Error(`Evidence could not be opened (${response.status}).`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    const disposition = response.headers.get('content-disposition') ?? '';
    return { base64: globalThis.btoa(binary), fileName: disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? `evidence-${documentId}`, mimeType: response.headers.get('content-type') ?? 'application/octet-stream' };
  },

  async uploadMyActivityEvidenceDocument(data: { title: string; file: { fileName: string; fileSize: number; mimeType: string; fileString: string } }) {
    return request<Record<string, unknown>>('/api/me/documents', { method: 'POST', body: data });
  },

  async updateMyActivityEntry(reportId: number | string, entryId: number | string, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/me/activities/reports/${reportId}/entries/${entryId}`, { method: 'PATCH', body: data });
  },

  async deleteMyActivityEntry(reportId: number | string, entryId: number | string) {
    return request<unknown>(`/api/me/activities/reports/${reportId}/entries/${entryId}`, { method: 'DELETE' });
  },

  async submitMyActivityReport(reportId: number | string, data: Record<string, unknown>) {
    return request<Record<string, unknown>>(`/api/me/activities/reports/${reportId}/submit`, { method: 'POST', body: data });
  },
};

async function getProfilePhotoFromCurrentUser(): Promise<string | null> {
  try {
    return extractProfilePhotoUrl(await request<unknown>('/api/users/me'));
  } catch {
    return null;
  }
}

function extractProfilePhotoUrl(payload: unknown): string | null {
  if (typeof payload === 'string') return normalizeProfilePhotoUrl(payload);
  if (!payload || typeof payload !== 'object') return null;

  const root = payload as Record<string, unknown>;
  const candidates: Array<Record<string, unknown> | null> = [
    root,
    asRecord(root.data),
    asRecord(root.result),
    asRecord(root.item),
    asRecord(root.profile),
    asRecord(root.user),
    asRecord(root.employee),
    asRecord(asRecord(root.data)?.user),
    asRecord(asRecord(root.data)?.employee),
    asRecord(asRecord(root.result)?.user),
    asRecord(asRecord(root.result)?.employee),
    asRecord(asRecord(root.employee)?.company_user),
    asRecord(asRecord(asRecord(root.employee)?.company_user)?.user),
  ];
  const keys = [
    'profile_photo_url', 'photo_url', 'url', 'avatar_url', 'avatar',
    'image_url', 'imageUrl', 'signed_url', 'public_url',
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    for (const key of keys) {
      const value = candidate[key];
      if (typeof value === 'string' && value.trim()) {
        return normalizeProfilePhotoUrl(value);
      }
    }
  }
  return null;
}

function normalizeProfilePhotoUrl(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;
  if (/^(data|blob):/i.test(raw) || /^https?:\/\//i.test(raw)) return raw;
  const base = API_BASE_URL.replace(/\/api\/?$/i, '').replace(/\/$/, '');
  if (raw.startsWith('//')) return `http:${raw}`;
  return `${base}/${raw.replace(/^\/+/, '')}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function buildQuery(params: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export async function normalizeList(payload: unknown): Promise<Record<string, unknown>[]> {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  const r = (payload || {}) as Record<string, unknown>;
  const candidates = [r.data, r.result, r.items, r.rows, r.records, r.list];
  for (const c of candidates) if (Array.isArray(c)) return c as Record<string, unknown>[];
  // try nested
  if (r.data && typeof r.data === 'object') {
    const rd = r.data as Record<string, unknown>;
    for (const c of [rd.data, rd.items, rd.rows]) if (Array.isArray(c)) return c as Record<string, unknown>[];
  }
  return [];
}

export async function normalizeSingle(payload: unknown): Promise<Record<string, unknown> | null> {
  if (Array.isArray(payload)) {
    const first = payload[0];
    return first && typeof first === 'object' ? (first as Record<string, unknown>) : null;
  }

  const r = (payload || {}) as Record<string, unknown>;
  const candidates = [r.data, r.result, r.item, r.employee, r.user, r];
  for (const c of candidates) {
    if (c && typeof c === 'object') {
      const rec = c as Record<string, unknown>;
      if (rec.id || rec.employee_no || rec.email || rec.full_name) return rec;
    }
  }
  return null;
}

function readNumericCandidate(value: unknown): number | undefined {
  const numericCandidate =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : NaN;
  return Number.isFinite(numericCandidate) && numericCandidate > 0 ? numericCandidate : undefined;
}

async function resolveMobileEmployeeId(): Promise<number | undefined> {
  try {
    const storedEmployee = await SecureStore.getItemAsync('hrms.employee');
    if (storedEmployee) {
      const parsed = JSON.parse(storedEmployee) as Record<string, unknown>;
      const employeeId = readNumericCandidate(parsed.id ?? parsed.employee_id ?? parsed.employeeId);
      if (employeeId) {
        return employeeId;
      }
    }
  } catch {}

  try {
    const employeePayload = await api.getCurrentEmployee();
    const employee = await normalizeSingle(employeePayload);
    const employeeId = readNumericCandidate(employee?.id ?? employee?.employee_id ?? employee?.employeeId);
    if (employeeId && employee) {
      await SecureStore.setItemAsync('hrms.employee', JSON.stringify(employee)).catch(() => {});
      return employeeId;
    }
  } catch {}

  try {
    const userPayload = await api.getCurrentUser();
    const user = await normalizeSingle(userPayload);
    const employeeId = readNumericCandidate(user?.employee_id ?? user?.employeeId);
    if (employeeId && user) {
      await SecureStore.setItemAsync('hrms.user', JSON.stringify(user)).catch(() => {});
      return employeeId;
    }
  } catch {}

  return undefined;
}

export async function getFieldVisitOfflineScope(): Promise<{ companyId: number; userId: string } | null> {
  for (const key of ['hrms.user', 'hrms.employee']) {
    try {
      const raw = await SecureStore.getItemAsync(key);
      if (!raw) continue;
      const value = JSON.parse(raw) as Record<string, unknown>;
      const companyId = readNumericCandidate(value.companyId ?? value.company_id);
      const userId = value.id ?? value.userId ?? value.user_id;
      if (companyId && (typeof userId === 'string' || typeof userId === 'number')) return { companyId, userId: String(userId) };
    } catch { /* Try the other persisted identity record. */ }
  }
  return null;
}

async function getAttendanceInstallationIdentifier(): Promise<string> {
  const key = 'hrms.attendance.deviceIdentifier';
  const existing = await SecureStore.getItemAsync(key).catch(() => null);
  if (existing?.trim()) return existing.trim();
  let platformIdentifier: string | null = null;
  try {
    if (Platform.OS === 'android') {
      const androidId = Application.getAndroidId();
      platformIdentifier = androidId?.trim() ? `android:${androidId.trim()}` : null;
    } else if (Platform.OS === 'ios') {
      const vendorId = await Application.getIosIdForVendorAsync();
      platformIdentifier = vendorId?.trim() ? `ios:${vendorId.trim()}` : null;
    }
  } catch {
    // Fall back to an app-scoped random identifier if platform APIs are unavailable.
  }
  if (platformIdentifier) {
    await SecureStore.setItemAsync(key, platformIdentifier);
    return platformIdentifier;
  }
  const randomUuid = globalThis.crypto?.randomUUID?.();
  const identifier = randomUuid ?? `install-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  await SecureStore.setItemAsync(key, identifier);
  return identifier;
}

export async function getAttendanceDeviceDescriptor() {
  return {
    deviceIdentifier: await getAttendanceInstallationIdentifier(),
    deviceInfo: {
      platform: Platform.OS,
      deviceModel: Device.modelName ?? Device.deviceName ?? undefined,
      osVersion: Device.osVersion ?? undefined,
      appVersion: readManifestVersion(),
    },
  };
}

export async function readMobilePunchContext() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    throw new Error('Location permission is required before checking in or out.');
  }

  const [position, netInfoState, ipAddress] = await Promise.all([
    Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    }),
    NetInfo.fetch(),
    Network.getIpAddressAsync().catch(() => null),
  ]);

  const details =
    netInfoState.details && typeof netInfoState.details === 'object'
      ? (netInfoState.details as Record<string, unknown>)
      : null;

  const wifiSsid =
    typeof details?.ssid === 'string' && details.ssid.trim() ? details.ssid.trim() : undefined;
  const wifiBssid =
    typeof details?.bssid === 'string' && details.bssid.trim() ? details.bssid.trim() : undefined;
  const resolvedIpAddress =
    typeof ipAddress === 'string' && ipAddress.trim()
      ? ipAddress.trim()
      : typeof details?.ipAddress === 'string' && details.ipAddress.trim()
        ? details.ipAddress.trim()
        : undefined;
  const networkType =
    typeof netInfoState.type === 'string' && netInfoState.type.trim()
      ? netInfoState.type.toLowerCase()
      : undefined;

  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracyMeters: position.coords.accuracy ?? undefined,
    wifiSsid,
    wifiBssid,
    ipAddress: resolvedIpAddress,
    networkType,
  };
}

/**
 * Builds the payload for mobile check-in / check-out.
 * Passes through richer context fields supported by the backend
 * (accuracy, device info, etc) in addition to lat/long.
 * Matches the expectations seen in updated attendance mobile-punches endpoints.
 */
export async function buildMobilePunchPayload(options: {
  overrideReason?: string;
} = {}): Promise<Record<string, unknown>> {
  const networkContext = await readMobilePunchContext();

  const deviceIdentifier = await getAttendanceInstallationIdentifier();

  const employeeId = await resolveMobileEmployeeId();
  const appVersion = readManifestVersion();

  const deviceInfo = {
    platform: Platform.OS,
    deviceModel: Device.modelName ?? Device.deviceName ?? undefined,
    osVersion: Device.osVersion ?? undefined,
    appVersion,
    networkType: networkContext.networkType,
  };

  const payload = {
    clientRequestId: createClientRequestId(),
    clientCapturedAt: new Date().toISOString(),
    employeeId,
    latitude: networkContext.latitude,
    longitude: networkContext.longitude,
    accuracyMeters: networkContext.accuracyMeters,
    wifiSsid: networkContext.wifiSsid,
    wifiBssid: networkContext.wifiBssid,
    ipAddress: networkContext.ipAddress,
    deviceIdentifier,
    deviceInfo,
    overrideReason: options.overrideReason?.trim() || undefined,
  };

  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined)
  );
}

function createClientRequestId(): string {
  const runtimeCrypto = globalThis.crypto as
    | {
        randomUUID?: () => string;
        getRandomValues?: (array: Uint8Array) => Uint8Array;
      }
    | undefined;

  if (typeof runtimeCrypto?.randomUUID === 'function') {
    return runtimeCrypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (typeof runtimeCrypto?.getRandomValues === 'function') {
    runtimeCrypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}
