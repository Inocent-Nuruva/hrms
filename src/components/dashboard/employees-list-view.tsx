"use client";

import * as React from "react";
import { classificationLabel, EMPLOYEE_CATEGORIES, WORKING_ARRANGEMENTS } from "@/lib/employment-classification";
import { useRouter } from "next/navigation";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Avatar as FluentAvatar,
  Button as FluentButton,
  Field,
  Switch as FluentSwitch,
  TableCellLayout,
} from "@fluentui/react-components";
import { FluentSearchBox } from "@/components/common/fluent-search-box";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ResizableTable, type Column } from "@/components/ui/resizable-table";
import { ProfileRecordViewToggle, type ProfileRecordView } from "@/components/dashboard/employee-profile/profile-record-views";
import { readStorage, subscribeStorage, writeStorageBatch } from "@/lib/local-storage-store";
import {
  EmployeeAccessRemovalDialog,
  type EmployeeAccessRemovalTarget,
} from "@/components/dashboard/employee-access-removal-dialog";
import {
  archiveEmployeeProfile,
  deleteEmployeePermanently,
  buildUserTwoFactorMap,
  disableUserTwoFactor,
  enableUserTwoFactor,
  listAllEmployees,
  listBranches,
  listDepartments,
  listEmployees,
  listPositions,
  readTwoFactorEnabled,
  resetUserPassword,
  resolveBackendMediaUrl,
  withNormalizedTwoFactorFields,
  type AdminRecord,
  type EmployeesQueryParams,
  getDirectoryAvailability,
  type DirectoryAvailability,
} from "@/lib/admin-api";
import {
  employeeBelongsToDirectory,
  filterEmployeesByDirectorySearch,
  mergeEmployeeDirectoryRows,
  type EmployeeDirectoryMode,
} from "@/lib/employee-directory-search";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useRenderDiagnostics } from "@/hooks/use-render-diagnostics";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import {
  canAccessDashboardRoute,
  canPerformPermission,
} from "@/lib/dashboard-permissions";
import { AUTH_STORAGE_KEYS } from "@/utils/constants";
import { env } from "@/lib/env";
import {
  Add16Regular,
  Eye20Regular,
  EyeOff20Regular,
  ArrowClockwise16Regular,
  PersonDelete16Regular,
  Dismiss12Regular,
  Filter16Regular,
} from "@fluentui/react-icons";
import {
  KeyRound,
  Trash2,
} from "lucide-react";
import {
  PERMANENT_DELETE_CONFIRMATION,
  canDeletePermanently,
  isPermanentDeleteConfirmed,
  permanentDeleteSummary,
} from "@/lib/employee-permanent-delete";
import { toast } from "@/components/ui/fluent-toast-store";
import { PageShell, PageShellHeader } from "@/components/dashboard/page-shell";
import { cn } from "@/lib/utils";
import { FormField } from "@/components/ui/form-field";
import { AppDrawer } from "@/components/ui/app-drawer";

const TOKEN_STORAGE_KEY = "hrms.admin.accessToken";
const EMPLOYEE_STATUS_REFRESH_KEY = "hrms.employees.status.updatedAt";
const EMPLOYEE_STATUS_REFRESH_EVENT = "hrms:employee-status-updated";
const EMPLOYEE_LIST_CACHE_PREFIX = "hrms.employees.list";
const EMPLOYEE_LIST_CACHE_TTL_MS = env.NEXT_PUBLIC_LIST_CACHE_TTL_LONG_MS;
const ALL_STATUSES_VALUE = "__all_statuses__";
const DEFAULT_QUERY: Required<
  Omit<EmployeesQueryParams, "employment_status">
> & {
  employment_status:
    "" | NonNullable<EmployeesQueryParams["employment_status"]>;
  employee_category: string;
  working_arrangement: string;
} = {
  page: 1,
  limit: 20,
  sortBy: "created_at",
  sortOrder: "DESC",
  search: "",
  employment_status: "",
  employee_category: "",
  working_arrangement: "",
  branch_id: 0,
  department_id: 0,
  position_id: 0,
};

type EmployeeListSnapshot = {
  rows: AdminRecord[];
  totalPages: number | null;
  total: number | null;
  cachedAt: number;
};

const employeeListSnapshotCache = new Map<string, EmployeeListSnapshot>();

function readStoredToken() {
  if (typeof window === "undefined") {
    return "";
  }

  // Prefer session tokens bag (same order as branches/departments) so restricted
  // company users don't hit a stale legacy access-token key.
  const authTokensRaw = window.localStorage.getItem(AUTH_STORAGE_KEYS.tokens);
  if (authTokensRaw) {
    try {
      const parsed = JSON.parse(authTokensRaw) as {
        accessToken?: string;
        access_token?: string;
      };
      const accessToken = (
        parsed.accessToken ??
        parsed.access_token ??
        ""
      ).trim();
      if (accessToken) {
        return accessToken;
      }
    } catch {
      // Fall through to legacy key.
    }
  }

  return window.localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() ?? "";
}

function readString(row: AdminRecord, keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return "-";
}

function employeeUserId(row: AdminRecord): string | number | null {
  const value =
    row.user_id ??
    row.userId ??
    row.account_id ??
    row.accountId ??
    // Nested user objects from employee payloads
    (typeof row.user === "object" && row.user !== null
      ? ((row.user as AdminRecord).id ??
        (row.user as AdminRecord).user_id ??
        (row.user as AdminRecord).userId)
      : null);
  return typeof value === "string" && value.trim()
    ? value
    : typeof value === "number" && Number.isFinite(value)
      ? value
      : null;
}

function employeeTwoFactorEnabled(row: AdminRecord): boolean {
  return readTwoFactorEnabled(row);
}

function asRecord(value: unknown): AdminRecord | null {
  return typeof value === "object" && value !== null
    ? (value as AdminRecord)
    : null;
}

function readNestedName(value: unknown) {
  const record = asRecord(value);
  if (!record) {
    return "—";
  }
  return readString(record, [
    "name",
    "department_name",
    "departmentName",
    "position_name",
    "positionName",
  ]);
}

function formatEmployeeDate(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

function employeeDisplayName(row: AdminRecord) {
  const named = readString(row, ["full_name", "fullName", "name"]);
  if (named !== "-") {
    return named;
  }
  const first = readString(row, ["first_name", "firstName"]);
  const middle = readString(row, ["middle_name", "middleName"]);
  const last = readString(row, ["last_name", "lastName"]);
  return (
    [first, middle, last]
      .filter((part) => part !== "-")
      .join(" ")
      .trim() || "-"
  );
}

function employeeInitials(row: AdminRecord) {
  return employeeDisplayName(row)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "E";
}

function employeePhotoUrl(row: AdminRecord) {
  const user = asRecord(row.user) ?? asRecord(row.company_user);
  const nestedUser = asRecord(user?.user);
  const candidates = [
    readString(row, [
      "profile_photo_url",
      "profilePhotoUrl",
      "avatar_url",
      "avatarUrl",
      "photo_url",
    ]),
    (user
      ? readString(user, [
          "profile_photo_url",
          "profilePhotoUrl",
          "avatar_url",
          "avatarUrl",
          "photo_url",
        ])
      : ""),
    (nestedUser
      ? readString(nestedUser, [
          "profile_photo_url",
          "profilePhotoUrl",
          "avatar_url",
          "avatarUrl",
          "photo_url",
        ])
      : ""),
  ];
  const value = candidates.find((candidate) => candidate && candidate !== "-") ?? "";

  return value ? resolveBackendMediaUrl(value) : null;
}

function employeeNumber(row: AdminRecord) {
  return readString(row, [
    "employee_no",
    "employeeNo",
    "user_no",
    "employee_number",
    "employeeNumber",
  ]);
}

function employeeDepartment(row: AdminRecord) {
  const direct = readString(row, ["department_name", "departmentName"]);
  if (direct !== "-") return direct;
  const primary = readNestedName(row.primary_department);
  return primary !== "—" ? primary : readNestedName(row.department);
}

function employeePosition(row: AdminRecord) {
  const direct = readString(row, ["position_name", "positionName"]);
  if (direct !== "-") return direct;
  const primary = readNestedName(row.primary_position);
  return primary !== "—" ? primary : readNestedName(row.position);
}

function employeeBranch(row: AdminRecord) {
  const direct = readString(row, ["branch_name", "branchName"]);
  if (direct !== "-") return direct;
  const primary = readNestedName(row.primary_branch);
  return primary !== "—" ? primary : readNestedName(row.branch);
}

function employeeRecordId(row: AdminRecord): number | null {
  const idRaw = row.id ?? row.employee_id ?? row.employeeId;
  if (typeof idRaw === "number" && Number.isFinite(idRaw)) {
    return idRaw;
  }
  if (typeof idRaw === "string" && idRaw.trim()) {
    const parsed = Number(idRaw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function employeeEmploymentStatus(row: AdminRecord) {
  return readString(row, [
    "employment_status",
    "employmentStatus",
    "status",
  ])
    .toLowerCase()
    .trim();
}

type EmployeesListViewProps = {
  directoryMode?: EmployeeDirectoryMode;
};


function employeeProfileHref(employeeNo: string, missingItemKey?: string) {
  const params = new URLSearchParams();
  if (missingItemKey) {
    params.set("missing", missingItemKey);
  }
  const query = params.toString();
  const basePath = `/dashboard/employees/profile/${encodeURIComponent(employeeNo)}`;
  return query ? `${basePath}?${query}` : basePath;
}

type FilterOption = { id: number; name: string };

function toFilterOptions(rows: AdminRecord[]): FilterOption[] {
  return rows
    .map((row) => ({
      id: Number(row.id),
      name: String(row.name ?? row.title ?? "").trim(),
    }))
    .filter((option) => Number.isInteger(option.id) && option.id > 0 && option.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

const ALL_OPTIONS_VALUE = "__all__";

function FilterSelect({
  label,
  value,
  options,
  onChange,
  allLabel,
}: {
  label: string;
  value: number;
  options: FilterOption[];
  onChange: (value: number) => void;
  allLabel: string;
}) {
  const selected = value > 0 ? options.find((option) => option.id === value) : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <Select
        value={value > 0 ? String(value) : ALL_OPTIONS_VALUE}
        onValueChange={(next) =>
          onChange(!next || next === ALL_OPTIONS_VALUE ? 0 : Number(next))
        }
      >
        <SelectTrigger
          size="sm"
          className="w-full bg-background"
          aria-label={"Filter " + label.toLowerCase()}
        >
          <SelectValue placeholder={allLabel}>{selected?.name ?? allLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value={ALL_OPTIONS_VALUE}>{allLabel}</SelectItem>
            {options.map((option) => (
              <SelectItem key={option.id} value={String(option.id)}>
                {option.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}

function readSnapshot(cacheKey: string) {
  const inMemory = employeeListSnapshotCache.get(cacheKey);
  if (inMemory && Date.now() - inMemory.cachedAt < EMPLOYEE_LIST_CACHE_TTL_MS) {
    return inMemory;
  }

  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.sessionStorage.getItem(
      `${EMPLOYEE_LIST_CACHE_PREFIX}:${cacheKey}`,
    );
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as EmployeeListSnapshot;
    if (Date.now() - parsed.cachedAt > EMPLOYEE_LIST_CACHE_TTL_MS) {
      window.sessionStorage.removeItem(
        `${EMPLOYEE_LIST_CACHE_PREFIX}:${cacheKey}`,
      );
      return null;
    }
    employeeListSnapshotCache.set(cacheKey, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeSnapshot(cacheKey: string, snapshot: EmployeeListSnapshot) {
  employeeListSnapshotCache.set(cacheKey, snapshot);

  if (typeof window === "undefined") {
    return;
  }

  try {
    window.sessionStorage.setItem(
      `${EMPLOYEE_LIST_CACHE_PREFIX}:${cacheKey}`,
      JSON.stringify(snapshot),
    );
  } catch {}
}

const DIRECTORY_VIEW_STORAGE_KEY = "hrms.employees.directoryView";

/** Card/List choice for the employee directory, remembered per browser. */
function useDirectoryView(): [ProfileRecordView, (view: ProfileRecordView) => void] {
  const view = React.useSyncExternalStore(
    subscribeStorage,
    () => (readStorage(DIRECTORY_VIEW_STORAGE_KEY) === "cards" ? "cards" : "list"),
    () => "list" as const,
  );
  const setView = React.useCallback((next: ProfileRecordView) => {
    try {
      writeStorageBatch({ [DIRECTORY_VIEW_STORAGE_KEY]: next });
    } catch {
      // Storage blocked: the choice simply isn't remembered.
    }
  }, []);
  return [view, setView];
}

export function EmployeesListView({
  directoryMode = "current",
}: EmployeesListViewProps = {}) {
  const router = useRouter();
  const [directoryView, setDirectoryView] = useDirectoryView();
  const actor = useDashboardActor();
  const [query, setQuery] = React.useState(DEFAULT_QUERY);
  const [rows, setRows] = React.useState<AdminRecord[]>([]);
  // Who is on leave today and who acts for them (no reasons / medical detail).
  const [availability, setAvailability] = React.useState<
    Record<string, DirectoryAvailability>
  >({});
  React.useEffect(() => {
    const token = readStoredToken();
    const ids = rows
      .map((row) => Number(row.id))
      .filter((id) => Number.isInteger(id) && id > 0);
    if (!token || !ids.length) return;
    let alive = true;
    getDirectoryAvailability(token, ids)
      .then((map) => alive && setAvailability(map))
      .catch(() => alive && setAvailability({}));
    return () => {
      alive = false;
    };
  }, [rows]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [page, setPage] = React.useState(1);
  const [filterOptions, setFilterOptions] = React.useState<{
    branches: FilterOption[];
    departments: FilterOption[];
    positions: FilterOption[];
  }>({ branches: [], departments: [], positions: [] });

  React.useEffect(() => {
    const token = readStoredToken();
    if (!token) return;
    let cancelled = false;
    const params = { page: 1, limit: 200 };
    void Promise.all([
      listBranches(token, params).catch(() => null),
      listDepartments(token, params).catch(() => null),
      listPositions(token, params).catch(() => null),
    ]).then(([branches, departments, positions]) => {
      if (cancelled) return;
      setFilterOptions({
        branches: toFilterOptions(branches?.rows ?? []),
        departments: toFilterOptions(departments?.rows ?? []),
        positions: toFilterOptions(positions?.rows ?? []),
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateFilter = React.useCallback(
    (patch: Partial<typeof DEFAULT_QUERY>) => {
      setPage(1);
      setQuery((previous) => ({ ...previous, ...patch }));
    },
    [],
  );
  const [totalPages, setTotalPages] = React.useState<number | null>(null);
  const [total, setTotal] = React.useState<number | null>(null);
  const [missingDialog, setMissingDialog] = React.useState<{
    employeeNo: string;
    missing: Array<{ key: string; label: string }>;
  } | null>(null);
  const [removalOpen, setRemovalOpen] = React.useState(false);
  const [removalTarget, setRemovalTarget] =
    React.useState<EmployeeAccessRemovalTarget | null>(null);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = React.useState<string[]>([]);
  const [bulkArchiveOpen, setBulkArchiveOpen] = React.useState(false);
  const [bulkArchiveBusy, setBulkArchiveBusy] = React.useState(false);
  const [bulkArchiveResults, setBulkArchiveResults] = React.useState<
    Array<{ id: number; name: string; success: boolean; message?: string }>
  >([]);
  const [twoFactorTarget, setTwoFactorTarget] = React.useState<{
    userId: string | number;
    employeeName: string;
    enabled: boolean;
  } | null>(null);
  const [twoFactorBusy, setTwoFactorBusy] = React.useState(false);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = React.useState<{
    id: number;
    name: string;
  } | null>(null);
  const [permanentDeleteConfirmation, setPermanentDeleteConfirmation] =
    React.useState("");
  const [permanentDeleteBusy, setPermanentDeleteBusy] = React.useState(false);
  const [permanentDeleteError, setPermanentDeleteError] = React.useState("");
  const [passwordResetTarget, setPasswordResetTarget] = React.useState<{
    userId: string | number;
    employeeName: string;
  } | null>(null);
  const [temporaryPassword, setTemporaryPassword] = React.useState("");
  const [showTemporaryPassword, setShowTemporaryPassword] = React.useState(false);
  const [passwordResetBusy, setPasswordResetBusy] = React.useState(false);
  const debouncedSearch = useDebouncedValue(query.search, 350);
  const lastFetchAtRef = React.useRef(0);
  const requestSequenceRef = React.useRef(0);
  const canManageTwoFactor = canPerformPermission(
    actor.permissionLabels,
    "users:update",
  );
  const canRemoveEmployee =
    directoryMode === "current" &&
    canPerformPermission(actor.permissionLabels, {
      permissions: ["employees:update", "employees:delete"],
      mode: "any",
    });
  const canArchiveEmployees =
    directoryMode === "current" &&
    canPerformPermission(actor.permissionLabels, "employees:delete");
  const canDeleteEmployeesPermanently = canArchiveEmployees;
  const canAddEmployee =
    directoryMode === "current" &&
    actor.ready &&
    canAccessDashboardRoute(
      "/dashboard/employees/registration",
      actor.permissionLabels,
      actor.accessMode,
    );
  const directoryStats = React.useMemo(() => {
    let active = 0;
    let onboarding = 0;
    let inactive = 0;

    rows.forEach((row) => {
      const status = employeeEmploymentStatus(row);
      if (status === "active") active += 1;
      else if (status === "onboarding") onboarding += 1;
      else if (["inactive", "terminated", "offboarding"].includes(status)) {
        inactive += 1;
      }
    });

    return { active, onboarding, inactive };
  }, [rows]);

  // Defense in depth: never render the company directory for employee shell users.
  React.useEffect(() => {
    if (!actor.ready) return;
    if (
      !canAccessDashboardRoute(
        "/dashboard/employees/all",
        actor.permissionLabels,
        actor.accessMode,
      )
    ) {
      router.replace(
        actor.accessMode === "employee" ? "/dashboard" : "/dashboard",
      );
    }
  }, [actor.accessMode, actor.permissionLabels, actor.ready, router]);

  useRenderDiagnostics("EmployeesListView", {
    page,
    search: query.search,
    rows: rows.length,
    loading,
  });

  const normalizedQuery = React.useMemo(
    () => ({
      ...query,
      search: debouncedSearch,
      employee_category: query.employee_category || undefined,
      working_arrangement: query.working_arrangement || undefined,
      employment_status:
        directoryMode === "inactive"
          ? undefined
          : query.employment_status || undefined,
      branch_id: query.branch_id > 0 ? query.branch_id : undefined,
      department_id: query.department_id > 0 ? query.department_id : undefined,
      position_id: query.position_id > 0 ? query.position_id : undefined,
    }),
    [debouncedSearch, directoryMode, query],
  );
  const queryCacheKey = React.useMemo(
    () => JSON.stringify({ directoryMode, ...normalizedQuery, page }),
    [directoryMode, normalizedQuery, page],
  );

  React.useEffect(() => {
    setSelectedEmployeeIds([]);
  }, [queryCacheKey]);

  React.useLayoutEffect(() => {
    const snapshot = readSnapshot(queryCacheKey);
    if (!snapshot) {
      return;
    }

    setRows(snapshot.rows);
    setTotalPages(snapshot.totalPages);
    setTotal(snapshot.total);
  }, [queryCacheKey]);

  const fetchEmployees = React.useCallback(
    async (signal?: AbortSignal) => {
      const requestSequence = ++requestSequenceRef.current;
      const token = readStoredToken();
      if (!token) {
        setError("Authentication required. Please log in again.");
        setRows([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      const requestController = new AbortController();
      let timedOut = false;
      const forwardAbort = () => requestController.abort();
      if (signal?.aborted) {
        requestController.abort();
      } else {
        signal?.addEventListener("abort", forwardAbort, { once: true });
      }
      const timeoutId = globalThis.setTimeout(() => {
        timedOut = true;
        requestController.abort();
      }, 15_000);
      try {
        const search = normalizedQuery.search.trim();
        const requestOptions = {
          signal: requestController.signal,
          cacheTtlMs: env.NEXT_PUBLIC_LIST_CACHE_TTL_SHORT_MS,
        };
        const needsFullDirectory =
          Boolean(search) || !normalizedQuery.employment_status;
        const result = needsFullDirectory
          ? await Promise.all([
              listAllEmployees(token, normalizedQuery, requestOptions),
              search
                ? listEmployees(
                    token,
                    {
                      ...normalizedQuery,
                      page: 1,
                      limit: Math.min(
                        100,
                        env.NEXT_PUBLIC_MAX_PAGE_SIZE || 100,
                      ),
                      search,
                    },
                    requestOptions,
                  ).catch(() => ({ rows: [] as AdminRecord[] }))
                : Promise.resolve({ rows: [] as AdminRecord[] }),
            ]).then(([directoryRows, backendSearch]) => {
              const combinedRows = search
                ? mergeEmployeeDirectoryRows([
                    ...backendSearch.rows,
                    ...filterEmployeesByDirectorySearch(
                      directoryRows,
                      search,
                    ),
                  ])
                : directoryRows;
              const matchingRows = combinedRows.filter((row) => {
                const status = employeeEmploymentStatus(row);
                return employeeBelongsToDirectory(status, directoryMode);
              });
              const start = (page - 1) * normalizedQuery.limit;
              return {
                rows: matchingRows.slice(
                  start,
                  start + normalizedQuery.limit,
                ),
                page,
                limit: normalizedQuery.limit,
                total: matchingRows.length,
                totalPages: Math.max(
                  1,
                  Math.ceil(matchingRows.length / normalizedQuery.limit),
                ),
              };
            })
          : await listEmployees(
              token,
              {
                ...normalizedQuery,
                page,
              },
              requestOptions,
            );
        if (requestSequenceRef.current !== requestSequence || signal?.aborted) {
          return;
        }

        const baseRows = result.rows.map((row) =>
          withNormalizedTwoFactorFields(row),
        );
        lastFetchAtRef.current = Date.now();
        writeSnapshot(queryCacheKey, {
          rows: baseRows,
          totalPages: result.totalPages,
          total: result.total,
          cachedAt: Date.now(),
        });
        setRows(baseRows);
        setTotalPages(result.totalPages);
        setTotal(result.total);

        // 2FA lives on company users. Enrich it independently so a slow users
        // endpoint never blocks the employee directory from rendering.
        const neededUserIds = result.rows
          .map((row) => employeeUserId(row))
          .filter((id): id is string | number => id != null);
        void buildUserTwoFactorMap(token, neededUserIds, {
          signal,
          cacheTtlMs: env.NEXT_PUBLIC_LIST_CACHE_TTL_SHORT_MS,
        })
          .then((twoFactorByUserId) => {
            if (
              requestSequenceRef.current !== requestSequence ||
              signal?.aborted
            ) {
              return;
            }
            const rowsWithTwoFactor = result.rows.map((row) => {
              const userId = employeeUserId(row);
              const fromUser =
                userId != null
                  ? twoFactorByUserId.get(String(userId))
                  : undefined;
              const enabled =
                typeof fromUser === "boolean"
                  ? fromUser
                  : readTwoFactorEnabled(row);
              return withNormalizedTwoFactorFields({
                ...row,
                two_factor_enabled: enabled,
                is_two_factor_enabled: enabled,
                twoFactorEnabled: enabled,
              });
            });
            writeSnapshot(queryCacheKey, {
              rows: rowsWithTwoFactor,
              totalPages: result.totalPages,
              total: result.total,
              cachedAt: Date.now(),
            });
            setRows(rowsWithTwoFactor);
          })
          .catch(() => {
            // Employee rows are already available; retain their own 2FA flags.
          });
      } catch (errorObject) {
        if (signal?.aborted || requestSequenceRef.current !== requestSequence) {
          return;
        }
        setError(
          timedOut
            ? "Employee search took too long. Please try again."
            : errorObject instanceof Error
              ? errorObject.message
              : "Failed to load employees.",
        );
      } finally {
        globalThis.clearTimeout(timeoutId);
        signal?.removeEventListener("abort", forwardAbort);
        if (
          !signal?.aborted &&
          requestSequenceRef.current === requestSequence
        ) {
          setLoading(false);
        }
      }
    },
    [directoryMode, normalizedQuery, page, queryCacheKey],
  );

  React.useEffect(() => {
    const controller = new AbortController();
    void fetchEmployees(controller.signal);
    return () => controller.abort();
  }, [fetchEmployees]);

  React.useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const onFocus = () => {
      if (Date.now() - lastFetchAtRef.current < 15_000) {
        return;
      }
      void fetchEmployees();
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key === EMPLOYEE_STATUS_REFRESH_KEY) {
        void fetchEmployees();
      }
    };

    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onStorage);
    window.addEventListener(EMPLOYEE_STATUS_REFRESH_EVENT, onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(EMPLOYEE_STATUS_REFRESH_EVENT, onFocus);
    };
  }, [fetchEmployees]);

  const openEmployeeDetails = (row: AdminRecord, missingItemKey?: string) => {
    const employeeNo = readString(row, [
      "employee_no",
      "employeeNo",
      "user_no",
      "employee_number",
      "employeeNumber",
    ]);
    if (employeeNo === "-") {
      return;
    }
    router.push(employeeProfileHref(employeeNo, missingItemKey));
  };
  const openEmployeeDetailsRef = React.useRef(openEmployeeDetails);
  React.useEffect(() => {
    openEmployeeDetailsRef.current = openEmployeeDetails;
  });

  const openRemovalDialog = React.useCallback((row: AdminRecord) => {
    const employeeId = employeeRecordId(row);
    if (employeeId === null) {
      return;
    }
    setRemovalTarget({
      employeeId,
      employeeName: employeeDisplayName(row),
      employeeNo: readString(row, [
        "employee_no",
        "employeeNo",
        "user_no",
        "employee_number",
        "employeeNumber",
      ]),
    });
    setRemovalOpen(true);
  }, []);

  const openPermanentDelete = React.useCallback((row: AdminRecord) => {
    const id = employeeRecordId(row);
    if (id === null) return;
    setPermanentDeleteConfirmation("");
    setPermanentDeleteError("");
    setPermanentDeleteTarget({ id: Number(id), name: employeeDisplayName(row) });
  }, []);

  const confirmPermanentDelete = React.useCallback(async () => {
    if (!permanentDeleteTarget) return;
    const token = readStoredToken();
    if (!token) {
      toast.error("Authentication required. Please log in again.");
      return;
    }
    setPermanentDeleteBusy(true);
    setPermanentDeleteError("");
    try {
      const result = await deleteEmployeePermanently(
        token,
        permanentDeleteTarget.id,
      );
      toast.success(permanentDeleteSummary(result ?? {}));
      setSelectedEmployeeIds((current) =>
        current.filter((id) => id !== String(permanentDeleteTarget.id)),
      );
      setPermanentDeleteTarget(null);
      employeeListSnapshotCache.clear();
      await fetchEmployees();
    } catch (errorObject) {
      // Keep the dialog open so HR can read why the backend refused.
      setPermanentDeleteError(
        errorObject instanceof Error && errorObject.message.trim()
          ? errorObject.message
          : "Could not delete this employee.",
      );
    } finally {
      setPermanentDeleteBusy(false);
    }
  }, [fetchEmployees, permanentDeleteTarget]);

  const selectedEmployees = React.useMemo(
    () =>
      rows.flatMap((row) => {
        const id = employeeRecordId(row);
        if (id === null || !selectedEmployeeIds.includes(String(id))) {
          return [];
        }
        return [{ id, name: employeeDisplayName(row) }];
      }),
    [rows, selectedEmployeeIds],
  );

  const confirmBulkArchive = React.useCallback(async () => {
    const token = readStoredToken();
    if (!token) {
      toast.error("Authentication required. Please log in again.");
      return;
    }
    if (selectedEmployees.length === 0) {
      toast.error("Select at least one employee.");
      return;
    }

    setBulkArchiveBusy(true);
    setBulkArchiveResults([]);
    const results = await Promise.all(
      selectedEmployees.map(async (employee) => {
        try {
          await archiveEmployeeProfile(token, employee.id);
          return { ...employee, success: true };
        } catch (errorObject) {
          return {
            ...employee,
            success: false,
            message:
              errorObject instanceof Error
                ? errorObject.message
                : "Could not archive this employee.",
          };
        }
      }),
    );

    const succeededIds = new Set(
      results.filter((result) => result.success).map((result) => String(result.id)),
    );
    setBulkArchiveResults(results);
    setSelectedEmployeeIds((current) =>
      current.filter((id) => !succeededIds.has(id)),
    );
    employeeListSnapshotCache.clear();
    await fetchEmployees();
    setBulkArchiveBusy(false);

    const successCount = results.filter((result) => result.success).length;
    const failureCount = results.length - successCount;
    if (failureCount === 0) {
      toast.success(`${successCount} employee${successCount === 1 ? "" : "s"} archived.`);
    } else if (successCount > 0) {
      toast.warning(`${successCount} archived; ${failureCount} failed.`);
    } else {
      toast.error("No employees were archived.");
    }
  }, [fetchEmployees, selectedEmployees]);

  const requestTwoFactorChange = React.useCallback(
    (row: AdminRecord) => {
      if (!canManageTwoFactor) {
        toast.error("You do not have permission to manage user 2FA.");
        return;
      }
      const userId = employeeUserId(row);
      if (userId == null) {
        toast.error("This employee does not have a linked user account.");
        return;
      }
      setTwoFactorTarget({
        userId,
        employeeName: employeeDisplayName(row),
        enabled: employeeTwoFactorEnabled(row),
      });
    },
    [canManageTwoFactor],
  );

  const confirmTwoFactorChange = React.useCallback(async () => {
    if (!twoFactorTarget) return;
    const token = readStoredToken();
    if (!token) {
      toast.error("Authentication required. Please log in again.");
      return;
    }
    setTwoFactorBusy(true);
    try {
      if (twoFactorTarget.enabled) {
        await disableUserTwoFactor(token, twoFactorTarget.userId);
        toast.success("2FA has been disabled for this user.");
      } else {
        await enableUserTwoFactor(token, twoFactorTarget.userId);
        toast.success(
          "2FA enabled. The user must complete setup during their next login.",
        );
      }
      setTwoFactorTarget(null);
      void fetchEmployees();
    } catch (errorObject) {
      toast.error(
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to update 2FA.",
      );
    } finally {
      setTwoFactorBusy(false);
    }
  }, [fetchEmployees, twoFactorTarget]);

  const requestPasswordReset = React.useCallback(
    (row: AdminRecord) => {
      if (!canManageTwoFactor) {
        toast.error("You do not have permission to reset user passwords.");
        return;
      }
      const userId = employeeUserId(row);
      if (userId == null) {
        toast.error("This employee does not have a linked user account.");
        return;
      }
      setTemporaryPassword("");
      setShowTemporaryPassword(false);
      setPasswordResetTarget({
        userId,
        employeeName: employeeDisplayName(row),
      });
    },
    [canManageTwoFactor],
  );

  const confirmPasswordReset = React.useCallback(async () => {
    if (!passwordResetTarget || !temporaryPassword.trim()) {
      toast.error("Enter a temporary password.");
      return;
    }
    const token = readStoredToken();
    if (!token) {
      toast.error("Authentication required. Please log in again.");
      return;
    }
    setPasswordResetBusy(true);
    try {
      await resetUserPassword(
        token,
        passwordResetTarget.userId,
        temporaryPassword,
      );
      toast.success(
        "Password reset. The employee must change it after logging in.",
      );
      setPasswordResetTarget(null);
      setTemporaryPassword("");
      setShowTemporaryPassword(false);
    } catch (errorObject) {
      toast.error(
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to reset password.",
      );
    } finally {
      setPasswordResetBusy(false);
    }
  }, [passwordResetTarget, temporaryPassword]);

  const employeeColumns = React.useMemo<Column<AdminRecord>[]>(
    () => [
      {
        key: "employee",
        label: "Employee details",
        defaultWidth: 240,
        sortable: true,
        sortValue: (row: AdminRecord) => employeeDisplayName(row),
        render: (row: AdminRecord) => {
          const name = employeeDisplayName(row);
          const position = employeePosition(row);
          const number = employeeNumber(row);
          const photoUrl = employeePhotoUrl(row);
          const description = `${position !== "—" && position !== "-" ? position : "Position not assigned"}${number !== "-" ? ` · ${number}` : ""}`;
          return (
            <TableCellLayout
              appearance="primary"
              className="min-w-0 py-1"
              description={description}
              media={
                <FluentAvatar
                  color="brand"
                  image={photoUrl ? { src: photoUrl } : undefined}
                  initials={employeeInitials(row)}
                  name={name}
                  size={32}
                />
              }
            >
              <span className="truncate">{name}</span>
            </TableCellLayout>
          );
        },
      },
      {
        key: "department",
        label: "Department",
        defaultWidth: 145,
        sortable: true,
        sortValue: employeeDepartment,
        render: (row: AdminRecord) => (
          <span className="truncate text-xs font-medium text-foreground/85">
            {employeeDepartment(row)}
          </span>
        ),
      },
      {
        key: "branch",
        label: "Location",
        defaultWidth: 125,
        sortable: true,
        sortValue: employeeBranch,
        render: (row: AdminRecord) => (
          <span className="truncate text-xs text-muted-foreground">
            {employeeBranch(row)}
          </span>
        ),
      },
      {
        key: "employeeCategory",
        label: "Employee category",
        defaultWidth: 155,
        render: (row: AdminRecord) => classificationLabel(EMPLOYEE_CATEGORIES, row.employeeCategory ?? row.employee_category),
      },
      {
        key: "hireDate",
        label: "Hired",
        defaultWidth: 105,
        sortable: true,
        render: (row: AdminRecord) => {
          const raw = readString(row, [
            "hire_date",
            "hireDate",
            "hired_at",
            "joined_at",
            "join_date",
            "created_at",
          ]);
          return raw && /^\d{4}-\d{2}-\d{2}/.test(raw)
            ? formatEmployeeDate(raw)
            : "—";
        },
      },
      {
        key: "status",
        label: "Status",
        defaultWidth: 105,
        sortable: true,
        render: (row: AdminRecord) => {
          const s = (
            readString(row, [
              "employment_status",
              "employmentStatus",
              "status",
            ]) || "active"
          )
            .toLowerCase()
            .trim();
          const display = s
            ? s.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
            : "Unknown";
          const tone =
            s === "active" || s === "onboarding"
              ? "text-emerald-600"
              : s === "pending"
                ? "text-amber-600"
                : s === "inactive" || s === "terminated" || s === "offboarding"
                  ? "text-rose-600"
                  : "text-slate-600";
          const dot =
            s === "active" || s === "onboarding"
              ? "bg-emerald-500"
              : s === "pending"
                ? "bg-amber-500"
                : s === "inactive" || s === "terminated" || s === "offboarding"
                  ? "bg-rose-500"
                  : "bg-slate-400";
          const badge = (
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${tone}`}
              title={display}
            >
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />
              {display}
            </span>
          );
          const away = availability[String(row.id)];
          if (!away) return badge;
          const back = new Date(`${away.leave_end_date}T00:00:00Z`).toLocaleDateString(
            "en-GB",
            { day: "2-digit", month: "short", timeZone: "UTC" },
          );
          return (
            <div className="space-y-0.5" title={`${away.status_label} until ${back}`}>
              {badge}
              <span className="block text-[11px] font-medium text-amber-700 dark:text-amber-300">
                {away.status_label} · to {back}
              </span>
              {away.acting_employee ? (
                <span className="block truncate text-[11px] text-muted-foreground">
                  Acting: {away.acting_employee.name}
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        key: "twoFactor",
        label: "2FA",
        defaultWidth: 82,
        sortable: false,
        render: (row: AdminRecord) => (
          <div
            className="flex items-center"
            onClick={(event) => event.stopPropagation()}
          >
            <FluentSwitch
              size="small"
              checked={employeeTwoFactorEnabled(row)}
              disabled={!canManageTwoFactor || employeeUserId(row) == null}
              aria-label={`Toggle 2FA for ${employeeDisplayName(row)}`}
              title={
                !canManageTwoFactor
                  ? "You do not have permission to manage user 2FA"
                  : employeeUserId(row) == null
                    ? "No linked user account"
                    : employeeTwoFactorEnabled(row)
                      ? "2FA is enabled — click to disable"
                      : "2FA is off — click to require setup on next login"
              }
              onChange={() => requestTwoFactorChange(row)}
              onClick={(event) => event.stopPropagation()}
            />
          </div>
        ),
      },
      {
        key: "actions",
        label: "Actions",
        defaultWidth: 150,
        sortable: false,
        render: (row: AdminRecord) => {
          const name = employeeDisplayName(row);
          const accountReason = !canManageTwoFactor
            ? "You do not have permission to reset user passwords"
            : employeeUserId(row) == null
              ? "No linked user account"
              : undefined;
          const iconButton =
            "inline-flex size-8 items-center justify-center rounded-md border border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40";
          return (
            <div
              className="flex items-center gap-0.5"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className={cn(iconButton, "text-muted-foreground hover:border-border hover:bg-muted hover:text-foreground")}
                title="View profile"
                aria-label={`View ${name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  openEmployeeDetailsRef.current(row);
                }}
              >
                <Eye20Regular className="size-4" />
              </button>
              <button
                type="button"
                className={cn(iconButton, "text-muted-foreground hover:border-primary/20 hover:bg-primary/10 hover:text-primary")}
                disabled={Boolean(accountReason)}
                title={accountReason ?? "Reset password"}
                aria-label={`Reset password for ${name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  requestPasswordReset(row);
                }}
              >
                <KeyRound className="size-4" />
              </button>
              {canRemoveEmployee ? (
                <button
                  type="button"
                  className={cn(iconButton, "text-rose-600 hover:border-rose-200 hover:bg-rose-50 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/30")}
                  title="Remove or disable access"
                  aria-label={`Remove or disable access for ${name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    openRemovalDialog(row);
                  }}
                >
                  <Trash2 className="size-4" />
                </button>
              ) : null}
              {canDeleteEmployeesPermanently && canDeletePermanently(row) ? (
                <button
                  type="button"
                  className={cn(iconButton, "text-rose-700 hover:border-rose-200 hover:bg-rose-50 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/30")}
                  title="Delete employee permanently"
                  aria-label={`Permanently delete ${name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    openPermanentDelete(row);
                  }}
                >
                  <PersonDelete16Regular className="size-4" />
                </button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [
      availability,
      canDeleteEmployeesPermanently,
      canManageTwoFactor,
      canRemoveEmployee,
      openPermanentDelete,
      openRemovalDialog,
      requestPasswordReset,
      requestTwoFactorChange,
    ],
  );

  return (
    <PageShell className="overflow-hidden">
      <PageShellHeader
        title={directoryMode === "inactive" ? "Inactive employees" : "All employees"}
        description={
          directoryMode === "inactive"
            ? "Review former employees and retained employment records"
            : "Search, filter and open employee records."
        }
        stats={
          directoryMode === "current"
            ? [
                { label: "People", value: total ?? rows.length },
                { label: "Active", value: directoryStats.active, tone: "success" },
                { label: "Onboarding", value: directoryStats.onboarding, tone: "info" },
              ]
            : [
                { label: "People", value: total ?? rows.length },
                { label: "Inactive", value: directoryStats.inactive, tone: "danger" },
              ]
        }
      />
      <p className="sr-only">{rows.length} shown</p>

      {error ? (
        <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 sm:px-6 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/25 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      {(() => {
        const nameOf = (options: FilterOption[], id: number) =>
          options.find((option) => option.id === id)?.name ?? `#${id}`;
        const statusLabels: Record<string, string> = {
          onboarding: "Onboarding",
          active: "Active",
          suspended: "Suspended",
        };
        const resultCount = total ?? rows.length;
        const chips: { key: string; label: string; clear: () => void }[] = [];
        if (query.search.trim()) {
          chips.push({
            key: "search",
            label: `Search: ${query.search.trim()}`,
            clear: () => updateFilter({ search: "" }),
          });
        }
        if (directoryMode === "current" && query.employment_status) {
          chips.push({
            key: "status",
            label: `Status: ${statusLabels[query.employment_status] ?? query.employment_status}`,
            clear: () => updateFilter({ employment_status: "" }),
          });
        }
        if (query.branch_id > 0) {
          chips.push({
            key: "branch",
            label: `Location: ${nameOf(filterOptions.branches, query.branch_id)}`,
            clear: () => updateFilter({ branch_id: 0 }),
          });
        }
        if (query.department_id > 0) {
          chips.push({
            key: "department",
            label: `Department: ${nameOf(filterOptions.departments, query.department_id)}`,
            clear: () => updateFilter({ department_id: 0 }),
          });
        }
        if (query.position_id > 0) {
          chips.push({
            key: "position",
            label: `Position: ${nameOf(filterOptions.positions, query.position_id)}`,
            clear: () => updateFilter({ position_id: 0 }),
          });
        }
        if (query.employee_category) chips.push({
          key: "category", label: classificationLabel(EMPLOYEE_CATEGORIES, query.employee_category),
          clear: () => updateFilter({ employee_category: "" }),
        });
        if (query.working_arrangement) chips.push({
          key: "arrangement", label: classificationLabel(WORKING_ARRANGEMENTS, query.working_arrangement),
          clear: () => updateFilter({ working_arrangement: "" }),
        });
        return (
          <div className="border-b border-border bg-muted/[0.12] px-4 py-3 sm:px-6">
            <div className="rounded-md border border-border bg-background p-3 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Filter16Regular className="text-muted-foreground" />
                  Filter employees
                  {chips.length > 0 ? (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      {chips.length} active
                    </span>
                  ) : null}
                </div>
                <span className="text-xs text-muted-foreground">
                  {loading
                    ? "Loading…"
                    : `${resultCount} result${resultCount === 1 ? "" : "s"}`}
                </span>
              </div>
              <div
                className={cn(
                  "grid grid-cols-1 gap-3 sm:grid-cols-2",
                  directoryMode === "current" ? "lg:grid-cols-5" : "lg:grid-cols-4",
                )}
              >
                <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2 lg:col-span-1">
                  <span className="text-xs font-medium text-muted-foreground">Search</span>
                  <FluentSearchBox
                    size="small"
                    aria-label="Search employees"
                    className="w-full !max-w-none"
                    placeholder="Name, employee number…"
                    value={query.search}
                    onChange={(_event, data) => updateFilter({ search: data.value })}
                  />
                </div>
                {directoryMode === "current" ? (
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="text-xs font-medium text-muted-foreground">
                      Employment status
                    </span>
                    <Select
                      value={query.employment_status || ALL_STATUSES_VALUE}
                      onValueChange={(value) =>
                        updateFilter({
                          employment_status:
                            !value || value === ALL_STATUSES_VALUE
                              ? ""
                              : (value as typeof query.employment_status),
                        })
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        className="w-full bg-background"
                        aria-label="Filter employment status"
                      >
                        <SelectValue placeholder="All statuses">
                          {query.employment_status
                            ? statusLabels[query.employment_status]
                            : "All statuses"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value={ALL_STATUSES_VALUE}>All statuses</SelectItem>
                          <SelectItem value="onboarding">Onboarding</SelectItem>
                          <SelectItem value="active">Active</SelectItem>
                          <SelectItem value="suspended">Suspended</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
                <FilterSelect
                  label="Location"
                  allLabel="All locations"
                  value={query.branch_id}
                  options={filterOptions.branches}
                  onChange={(id) => updateFilter({ branch_id: id })}
                />
                <FilterSelect
                  label="Department"
                  allLabel="All departments"
                  value={query.department_id}
                  options={filterOptions.departments}
                  onChange={(id) => updateFilter({ department_id: id })}
                />
                <FilterSelect
                  label="Position"
                  allLabel="All positions"
                  value={query.position_id}
                  options={filterOptions.positions}
                  onChange={(id) => updateFilter({ position_id: id })}
                />
                {([
                  ["employee_category", "Employee category", EMPLOYEE_CATEGORIES],
                  ["working_arrangement", "Working arrangement", WORKING_ARRANGEMENTS],
                ] as const).map(([key, label, options]) => (
                  <label className="grid gap-1 text-xs font-medium" key={key}>{label}
                    <select className="h-8 w-full rounded-md border border-border bg-background px-2" value={query[key]} onChange={(event) => updateFilter({ [key]: event.target.value })}>
                      <option value="">All</option>
                      {Object.entries(options).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              {chips.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
                  {chips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={chip.clear}
                      aria-label={`Remove filter ${chip.label}`}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-xs text-foreground hover:bg-muted"
                    >
                      {chip.label}
                      <Dismiss12Regular className="text-muted-foreground" />
                    </button>
                  ))}
                  <button
                    type="button"
                    className="ml-1 text-xs font-medium text-primary hover:underline"
                    onClick={() =>
                      updateFilter({
                        search: "",
                        employment_status: "",
                        employee_category: "",
                        working_arrangement: "",
                        branch_id: 0,
                        department_id: 0,
                        position_id: 0,
                      })
                    }
                  >
                    Clear all
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        );
      })()}

      <ResizableTable
        title="Employee"
        data={rows}
        columns={employeeColumns}
        onRowSelect={(id, row) => {
          if (row) openEmployeeDetails(row as AdminRecord);
        }}
        getRowId={(row, index) => String(employeeRecordId(row) ?? index)}
        showCheckboxes={canArchiveEmployees}
        selectedRowIds={selectedEmployeeIds}
        onSelectedRowIdsChange={setSelectedEmployeeIds}
        loading={loading}
        storageKey="employees"
        layout={directoryView === "cards" ? "cards" : "auto"}
        enableAnimations
        enableColumnVisibility
        compact
        modern
        itemsPerPage={query.limit}
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
        className="[&>div:last-child]:mb-2"
        toolbarClassName="mb-0 border-b border-border bg-muted/[0.12] px-4 py-2 sm:px-6"
        frameClassName="rounded-none border-0 shadow-none"
        fluent
        toolbarActions={
          <>
            {canArchiveEmployees && selectedEmployees.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
                onClick={() => {
                  setBulkArchiveResults([]);
                  setBulkArchiveOpen(true);
                }}
              >
                <Trash2 data-icon="inline-start" />
                Archive ({selectedEmployees.length})
              </Button>
            ) : null}
            <ProfileRecordViewToggle view={directoryView} onChange={setDirectoryView} label="Employees" />
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="!w-[47px] !min-w-[47px] !px-1 !py-0.5"
              disabled={loading}
              aria-label="Refresh employees"
              title="Refresh employees"
              onClick={() => void fetchEmployees()}
            >
              <ArrowClockwise16Regular className={loading ? "animate-spin" : undefined} />
            </Button>
            {canAddEmployee ? (
              <Button
                type="button"
                size="sm"
                className="!py-1.5"
                onClick={() => router.push("/dashboard/employees/registration")}
              >
                <Add16Regular data-icon="inline-start" />
                Add employee
              </Button>
            ) : null}
          </>
        }
      />

      <AppDrawer
        open={bulkArchiveOpen}
        onOpenChange={(open) => {
          if (bulkArchiveBusy) return;
          setBulkArchiveOpen(open);
          if (!open) setBulkArchiveResults([]);
        }}
        size="sm"
        busy={bulkArchiveBusy}
        title={bulkArchiveResults.length > 0 ? "Bulk archive finished" : "Archive selected employees?"}
        description={
          bulkArchiveResults.length > 0
            ? "Review the result for each selected employee."
            : `${selectedEmployees.length} employee${selectedEmployees.length === 1 ? "" : "s"} will be archived. Historical records remain available to the backend.`
        }
        footer={
          bulkArchiveResults.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setBulkArchiveOpen(false);
                setBulkArchiveResults([]);
              }}
            >
              Done
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={bulkArchiveBusy}
                onClick={() => setBulkArchiveOpen(false)}
              >
                Cancel
              </Button>
              <button
                type="button"
                className="rounded-md bg-rose-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
                disabled={bulkArchiveBusy || selectedEmployees.length === 0}
                onClick={() => void confirmBulkArchive()}
              >
                {bulkArchiveBusy ? "Archiving…" : "Archive employees"}
              </button>
            </>
          )
        }
      >
        {bulkArchiveResults.length > 0 ? (
          <ul className="space-y-1.5 text-sm">
            {bulkArchiveResults.map((result) => (
              <li
                key={result.id}
                className={result.success ? "text-emerald-700" : "text-rose-700"}
              >
                {result.success ? "✓" : "✗"} {result.name}
                {!result.success && result.message ? `: ${result.message}` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <ul className="space-y-1 text-sm text-foreground">
            {selectedEmployees.map((employee) => (
              <li key={employee.id}>{employee.name}</li>
            ))}
          </ul>
        )}
      </AppDrawer>

      <AlertDialog
        open={Boolean(permanentDeleteTarget)}
        onOpenChange={(open) => {
          if (!open && !permanentDeleteBusy) setPermanentDeleteTarget(null);
        }}
      >
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently delete employee?</AlertDialogTitle>
            <AlertDialogDescription>
              {permanentDeleteTarget?.name} and all employee-owned records—including
              onboarding, employment, attendance, and payroll data,
              documents, and uploaded files—will be removed. Their company access
              will be removed, and their login will also be deleted unless another
              company uses it. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <FormField
            htmlFor="permanent-delete-confirmation"
            label={
              <>
                Type <strong>{PERMANENT_DELETE_CONFIRMATION}</strong> to confirm
              </>
            }
          >
            <Input
              id="permanent-delete-confirmation"
              value={permanentDeleteConfirmation}
              onChange={(event) =>
                setPermanentDeleteConfirmation(event.target.value)
              }
              disabled={permanentDeleteBusy}
              autoComplete="off"
            />
          </FormField>

          {permanentDeleteError ? (
            <p
              role="alert"
              className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
            >
              {permanentDeleteError}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={permanentDeleteBusy}>
              Cancel
            </AlertDialogCancel>
            <button
              type="button"
              className="rounded-md bg-rose-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
              disabled={
                permanentDeleteBusy ||
                !isPermanentDeleteConfirmed(permanentDeleteConfirmation)
              }
              onClick={() => void confirmPermanentDelete()}
            >
              {permanentDeleteBusy ? "Deleting…" : "Delete permanently"}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <EmployeeAccessRemovalDialog
        open={removalOpen}
        target={removalTarget}
        onOpenChange={(open) => {
          setRemovalOpen(open);
          if (!open) setRemovalTarget(null);
        }}
        onCompleted={() => {
          void fetchEmployees();
        }}
      />

      <AlertDialog
        open={Boolean(twoFactorTarget)}
        onOpenChange={(open) => {
          if (!open && !twoFactorBusy) setTwoFactorTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {twoFactorTarget?.enabled ? "Disable 2FA" : "Enable 2FA"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {twoFactorTarget?.enabled
                ? `Disable two-factor authentication for ${twoFactorTarget.employeeName}? This revokes recovery data and may invalidate active sessions.`
                : `Enable two-factor authentication for ${twoFactorTarget?.employeeName}? They will complete setup on their next login.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={twoFactorBusy}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void confirmTwoFactorChange();
              }}
              disabled={twoFactorBusy}
            >
              {twoFactorBusy
                ? "Updating…"
                : twoFactorTarget?.enabled
                  ? "Disable 2FA"
                  : "Enable 2FA"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AppDrawer
        open={Boolean(passwordResetTarget)}
        onOpenChange={(open) => {
          if (!open && !passwordResetBusy) {
            setPasswordResetTarget(null);
            setTemporaryPassword("");
            setShowTemporaryPassword(false);
          }
        }}
        size="sm"
        busy={passwordResetBusy}
        dirty={Boolean(temporaryPassword.trim())}
        title="Reset Password"
        description={
          <>
            Set a temporary password for{" "}
            {passwordResetTarget?.employeeName ?? "this employee"}. This signs
            them out on every device, and they must change it after their next
            login.
          </>
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={passwordResetBusy}
              onClick={() => {
                setPasswordResetTarget(null);
                setTemporaryPassword("");
                setShowTemporaryPassword(false);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={passwordResetBusy || !temporaryPassword.trim()}
              onClick={() => void confirmPasswordReset()}
            >
              {passwordResetBusy ? "Updating..." : "Update"}
            </Button>
          </>
        }
      >
        <Field label="Temporary password">
          <Input
            type={showTemporaryPassword ? "text" : "password"}
            contentAfter={
              <FluentButton
                appearance="transparent"
                size="small"
                type="button"
                icon={showTemporaryPassword ? <EyeOff20Regular /> : <Eye20Regular />}
                aria-label={showTemporaryPassword ? "Hide temporary password" : "Show temporary password"}
                title={showTemporaryPassword ? "Hide temporary password" : "Show temporary password"}
                onClick={() => setShowTemporaryPassword((visible) => !visible)}
              />
            }
            appearance="outline"
            value={temporaryPassword}
            onChange={(_event, data) => setTemporaryPassword(data.value)}
            minLength={8}
            autoComplete="new-password"
            placeholder="Enter a temporary password"
            className="password-reveal-managed w-full"
          />
        </Field>
      </AppDrawer>

      <AppDrawer
        open={Boolean(missingDialog)}
        onOpenChange={(open) => {
          if (!open) {
            setMissingDialog(null);
          }
        }}
        size="sm"
        title="Incomplete Profile Items"
        description={
          missingDialog
            ? `${missingDialog.employeeNo} has ${missingDialog.missing.length} incomplete item(s).`
            : "Incomplete profile details."
        }
        footer={
          <Button type="button" variant="outline" onClick={() => setMissingDialog(null)}>
            Close
          </Button>
        }
      >
        {missingDialog && missingDialog.missing.length > 0 ? (
          <div className="space-y-2">
            {missingDialog.missing.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between rounded-md border border-slate-200 p-2"
              >
                <span className="text-sm text-slate-800">{item.label}</span>
                <button
                  type="button"
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                  onClick={() => {
                    router.push(
                      employeeProfileHref(missingDialog.employeeNo, item.key),
                    );
                  }}
                >
                  Open profile
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-emerald-700">
            All required items are completed.
          </p>
        )}
      </AppDrawer>
    </PageShell>
  );
}
