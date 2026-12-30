"use client"

import { UmojaLoader } from "@/components/ui/umoja-loader";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ResizableTable, type Column } from "@/components/ui/resizable-table";
import { FluentSearchBox } from "@/components/common/fluent-search-box";
import { ProfileLoadingState, ProfileNotice, RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit";
import { DeviceHelpTip, DeviceStatusTag, deviceStatusTone } from "./device-record-table";
import { ArrowClockwise16Regular } from "@fluentui/react-icons";
import { fluentConfirm, fluentForm, fluentPrompt } from "@/components/ui/fluent-dialog-service";

import * as React from "react";
import { Switch } from "@/components/ui/switch";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DeviceConfigurationDrawer } from "./attendance-management-view";
import { AccessControlActivityView } from "./access-control-activity-view";
import { EmployeeDeviceCards } from "./device-credentials";
import { DeviceAccessSettings } from "./device-access-settings";
import { ManageEmployeeAccessButton, useCanManageEmployeeAccess } from "./manage-employee-access";
import { DeviceActivity, DeviceAttendanceRecords, DeviceReconciliationOperations } from "./device-activity";
import {
  ArrowLeftIcon,
  CreditCardIcon,
  Fingerprint as FingerprintIcon,
  HistoryIcon,
  KeyRoundIcon,
  PencilIcon,
  PlusIcon,
  QrCodeIcon,
  RefreshCwIcon,
  ScanFaceIcon,
  ShieldCheckIcon,
  Trash2Icon,
} from "lucide-react";

import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/components/animate-ui/components/base/dialog";
import { AppDrawer } from "@/components/ui/app-drawer";
import {
  PageShell,
  PageShellBody,
  PageShellField,
  PageShellHeader,
  PageShellTabs,
} from "@/components/dashboard/page-shell";
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { FluentSelect } from "@/components/ui/fluent-select";
import { useFluentToastState } from "@/components/ui/use-fluent-toast-state";
import { DEFAULT_READER_VERIFY_MODE, READER_VERIFY_MODES } from "@/lib/reader-access-options";
import {
  captureEmployeeDeviceFingerprint,
  createEmployeeDeviceCard,
  createEmployeeDevicePassword,
  deleteEmployeeDeviceFingerprint,
  disableEmployeeDeviceFingerprint,
  enableEmployeeDeviceFingerprint,
  getHikvisionAttendanceSyncStatus,
  deleteAttendanceResourceById,
  getAttendanceDeviceSyncStatus,
  reviewAttendanceDeviceIdentities,
  correctAttendanceDeviceUserName,
  unlinkAttendanceDeviceUser,
  type AttendanceDeviceIdentityReview,
  getAttendanceResourceById,
  getHikvisionSyncJob,
  listAccessControlResources,
  listAttendanceDeviceAssignmentMatches,
  listAttendanceDeviceEmployees,
  listEmployeeDeviceFingerprints,
  listAccessEmployeeAuditLogs,
  listEmployees,
  manageHikvisionDevice,
  previewDeviceSetup,
  type DeviceSetupPreview,
  registerEmployeeDeviceUser,
  resyncEmployeeDeviceFingerprint,
  resyncEmployeeDeviceUser,
  removeEmployeeDeviceAssignment,
  syncAccessControlDeviceDoors,
  syncAccessControlDeviceTemplates,
  syncAccessControlDeviceWeekPlans,
  syncHikvisionAttendanceByDate,
  syncHikvisionAttendance,
  syncHikvisionDeviceFingerprints,
  syncHikvisionDeviceUsers,
  syncEmployeeDeviceFingerprint,
  syncAttendanceDevice,
  testAttendanceDeviceConnection,
  updateEmployeeDeviceUser,
  updateEmployeeDevicePassword,
  type AdminRecord,
} from "@/lib/admin-api";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import { canSeeDashboardPage } from "@/lib/forbidden-routes";
import { usePublishedCompanyModules } from "@/hooks/use-company-modules";
import { canPerformPermission } from "@/lib/dashboard-permissions";
import { DeviceReconciliationSettings } from "./device-reconciliation-settings";
import { cn } from "@/lib/utils";
import { showErrorAlert } from "@/lib/error-alert";
import { showSuccessAlert } from "@/lib/success-alert";
import { AUTH_STORAGE_KEYS } from "@/utils/constants";
import { env } from "@/lib/env";
import { formatDeviceSyncFailure, formatDeviceSyncJob } from "@/lib/device-sync-feedback";
import { deviceAssignmentEmployeeId } from "@/lib/device-employee-link";
import { getDeviceUserFingerprints, type DeviceUserFingerprints } from "@/lib/device-user-fingerprints-api";
import { getSessionSnapshot } from "@/lib/auth-session-store";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { canCaptureFingerprint } from "@/lib/fingerprint-capture-form";

const TOKEN_STORAGE_KEY = "hrms.admin.accessToken";

type DeviceTabKey = "details" | "settings" | "access" | "employees" | "attendance" | "sync" | "logs";

function readJobId(payload: unknown) {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const nested =
    record.data && typeof record.data === "object"
      ? (record.data as Record<string, unknown>)
      : {};
  const value = record.jobId ?? record.job_id ?? nested.jobId ?? nested.job_id;
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}
type DeviceSyncStepKey =
  "core" | "doors" | "templates" | "week-plans" | "users" | "fingerprints" | "cards" | "all";
type DeviceSyncStepState = "idle" | "running" | "queued" | "success" | "error";
type CredentialTypeValue =
  "CARD" | "FINGERPRINT" | "FACE" | "PASSWORD" | "QR" | "PIN";
type DeviceSyncStatus = Record<
  DeviceSyncStepKey,
  {
    state: DeviceSyncStepState;
    message?: string;
    jobId?: string;
  }
>;

type CredentialTypeChoice = {
  value: CredentialTypeValue;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  enabled: boolean;
};

type FingerprintOption = {
  id: string;
  label: string;
  shortLabel: string;
  hand: "left" | "right";
};

type FingerprintSlotSummary = {
  id: string;
  label: string;
  recordId: string;
  slotNo: number | null;
  enabled: boolean;
  status: string;
};

type FingerprintCaptureDialogState = {
  employeeName: string;
  fingerprintLabel: string;
};

type CredentialAlertState = {
  title: string;
  message: string;
};

type DeviceUserMatchOption = {
  employeeNo: string;
  label: string;
  detail: string | null;
};

type DeviceUserLookup =
  | { status: "idle" | "loading" }
  | { status: "failed"; message: string }
  | { status: "ready"; matches: DeviceUserMatchOption[] };

type DeviceUserChoice = { kind: "new" } | { kind: "existing"; employeeNo: string };

const FINGERPRINT_OPTIONS: FingerprintOption[] = [
  { id: "1", label: "Left Thumb", shortLabel: "Thumb", hand: "left" },
  { id: "2", label: "Left Index", shortLabel: "Index", hand: "left" },
  { id: "3", label: "Left Middle", shortLabel: "Middle", hand: "left" },
  { id: "4", label: "Left Ring", shortLabel: "Ring", hand: "left" },
  { id: "5", label: "Left Little", shortLabel: "Little", hand: "left" },
  { id: "6", label: "Right Thumb", shortLabel: "Thumb", hand: "right" },
  { id: "7", label: "Right Index", shortLabel: "Index", hand: "right" },
  { id: "8", label: "Right Middle", shortLabel: "Middle", hand: "right" },
  { id: "9", label: "Right Ring", shortLabel: "Ring", hand: "right" },
  { id: "10", label: "Right Little", shortLabel: "Little", hand: "right" },
];

const USER_VERIFY_MODE_OPTIONS = READER_VERIFY_MODES;

const USER_VERIFY_MODE_CREDENTIAL_MAP: Record<string, CredentialTypeValue[]> = {
  fpOrCard: ["FINGERPRINT", "CARD"],
  card: ["CARD"],
  fp: ["FINGERPRINT"],
  cardAndPw: ["CARD", "PASSWORD", "PIN"],
  fpAndCard: ["FINGERPRINT", "CARD"],
  fpAndPw: ["FINGERPRINT", "PASSWORD", "PIN"],
  fpAndCardAndPw: ["FINGERPRINT", "CARD", "PASSWORD", "PIN"],
  cardOrFpOrPw: ["CARD", "FINGERPRINT", "PASSWORD", "PIN"],
};

const CREDENTIAL_TYPE_CHOICES: CredentialTypeChoice[] = [
  {
    value: "CARD",
    label: "Card",
    icon: CreditCardIcon,
    description: "Use a physical access card.",
    enabled: true,
  },
  {
    value: "FINGERPRINT",
    label: "Fingerprint",
    icon: FingerprintIcon,
    description: "Capture a finger from the device.",
    enabled: true,
  },
  {
    value: "FACE",
    label: "Face",
    icon: ScanFaceIcon,
    description: "Use face credentials.",
    enabled: false,
  },
  {
    value: "PASSWORD",
    label: "Password",
    icon: KeyRoundIcon,
    description: "Set a device password.",
    enabled: true,
  },
  {
    value: "PIN",
    label: "PIN",
    icon: KeyRoundIcon,
    description: "Set a device PIN.",
    enabled: true,
  },
  {
    value: "QR",
    label: "QR",
    icon: QrCodeIcon,
    description: "Use a QR credential.",
    enabled: false,
  },
];

const SUPPORTED_CREDENTIAL_TYPES = new Set<CredentialTypeValue>(
  CREDENTIAL_TYPE_CHOICES.filter((choice) => choice.enabled).map(
    (choice) => choice.value,
  ),
);

function buildInitialDeviceSyncStatus(): DeviceSyncStatus {
  return {
    core: { state: "idle", message: "Not started." },
    doors: { state: "idle", message: "Not started." },
    templates: { state: "idle", message: "Not started." },
    "week-plans": { state: "idle", message: "Not started." },
    users: { state: "idle", message: "Not started." },
    fingerprints: { state: "idle", message: "Not started." },
    cards: { state: "idle", message: "Not started." },
    all: { state: "idle" },
  };
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
) {
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeoutHandle = setTimeout(
          () => reject(new Error(timeoutMessage)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }
  }
}

function readStoredToken() {
  if (typeof window === "undefined") {
    return "";
  }

  const direct = window.localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() ?? "";
  if (direct) {
    return direct;
  }

  const authTokensRaw = window.localStorage.getItem(AUTH_STORAGE_KEYS.tokens);
  if (!authTokensRaw) {
    return "";
  }

  try {
    const parsed = JSON.parse(authTokensRaw) as {
      accessToken?: string;
      access_token?: string;
    };
    return (parsed.accessToken ?? parsed.access_token ?? "").trim();
  } catch {
    return "";
  }
}

function asRecord(value: unknown): AdminRecord | null {
  return typeof value === "object" && value !== null
    ? (value as AdminRecord)
    : null;
}

function readNumberFromRecord(row: AdminRecord, keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function readStringFromRecord(row: AdminRecord, keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return null;
}

/** Display helper for device summary cards — strings, numbers, nested labels. */
function readDisplayField(
  row: AdminRecord | null | undefined,
  keys: string[],
  nestedNameKeys: string[] = ["name", "title", "label"],
) {
  if (!row) return null;
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
    if (typeof value === "boolean") {
      return value ? "Yes" : "No";
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const nested = value as AdminRecord;
      for (const nestedKey of nestedNameKeys) {
        const nestedValue = nested[nestedKey];
        if (typeof nestedValue === "string" && nestedValue.trim()) {
          return nestedValue.trim();
        }
      }
    }
  }
  return null;
}

function formatStatusLabel(value: string | null | undefined) {
  const raw = String(value ?? "").trim();
  if (!raw || raw === "-" || raw === "—" || raw.toLowerCase() === "null") {
    return "—";
  }
  return raw
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function isEmptyDisplay(value: string | null | undefined) {
  const raw = String(value ?? "").trim();
  return (
    !raw ||
    raw === "-" ||
    raw === "—" ||
    raw.toLowerCase() === "unknown" ||
    raw.toLowerCase() === "null"
  );
}

function readBooleanFromRecord(row: AdminRecord, keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "boolean") {
      return value;
    }
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      if (normalized === "true") return true;
      if (normalized === "false") return false;
    }
  }
  return null;
}

function formatDateTime(value: string) {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    return value;
  }

  return new Intl.DateTimeFormat("en-TZ", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(parsed));
}

function stringifyValue(value: unknown) {
  if (value === null || value === undefined) return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return "-";
    if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
      return formatDateTime(trimmed);
    }
    return trimmed;
  }
  if (Array.isArray(value))
    return value.length ? `${value.length} item(s)` : "-";
  if (typeof value === "object") return "Available";
  return "-";
}

function employeeDisplayName(employee: AdminRecord) {
  return (
    [
      readStringFromRecord(employee, ["first_name", "firstName"]),
      readStringFromRecord(employee, ["middle_name", "middleName"]),
      readStringFromRecord(employee, ["last_name", "lastName"]),
    ]
      .filter(Boolean)
      .join(" ") ||
    readStringFromRecord(employee, [
      "full_name",
      "fullName",
      "display_name",
      "name",
      "employee_name",
      "device_user_name",
      "deviceUserName",
    ]) ||
    "Unknown employee"
  );
}

function readEmployeeNumber(employee: AdminRecord) {
  return readStringFromRecord(employee, [
    "employee_no",
    "employeeNo",
    "employee_number",
    "employeeNumber",
    "user_no",
  ]);
}

function readDeviceEmployeeNumber(employee: AdminRecord) {
  return readStringFromRecord(employee, ["device_employee_no", "deviceEmployeeNo"]) ?? readEmployeeNumber(employee);
}

function readerVerificationLabel(verification: AdminRecord | null) {
  switch (verification?.status) {
    case "VERIFIED": return "Verified on reader";
    case "MISMATCH": return "Reader settings differ";
    case "UNAVAILABLE": return "Reader check unavailable";
    default: return "Reader settings unverified";
  }
}

function deviceUserLabel(record: AdminRecord) {
  return (
    readStringFromRecord(record, [
      "device_user_name",
      "deviceUserName",
      "matched_name",
      "matchedName",
      "employee_name",
      "name",
      "full_name",
      "display_name",
    ]) ?? "Unnamed device user"
  );
}

function normalizeDeviceUserMatchOptions(rows: AdminRecord[]) {
  const options = new Map<string, DeviceUserMatchOption>();

  for (const row of rows) {
    const employeeNo =
      readStringFromRecord(row, [
        "employee_no",
        "device_employee_no",
        "deviceEmployeeNo",
        "matched_employee_no",
        "matchedEmployeeNo",
        "user_no",
      ]) ?? "";

    if (!employeeNo) {
      continue;
    }

    const score =
      readNumberFromRecord(row, [
        "match_score",
        "score",
        "confidence_score",
        "confidenceScore",
      ]) ?? null;
    const label = deviceUserLabel(row);
    const detailParts = [
      score !== null ? `Match ${Math.round(score)}` : null,
      readStringFromRecord(row, ["reason", "match_reason", "matchReason"]),
    ].filter((part): part is string => Boolean(part));

    options.set(employeeNo, {
      employeeNo,
      label,
      detail: detailParts.length ? detailParts.join(" · ") : null,
    });
  }

  return Array.from(options.values()).sort((left, right) =>
    left.label.localeCompare(right.label),
  );
}

function formatDeviceEmployeesError(errorObject: unknown) {
  const message =
    errorObject instanceof Error && errorObject.message
      ? errorObject.message
      : "Failed to load device employees.";

  const status =
    typeof errorObject === "object" &&
    errorObject !== null &&
    "status" in errorObject &&
    typeof (errorObject as { status?: unknown }).status === "number"
      ? (errorObject as { status: number }).status
      : null;

  if (status === 500 && message.toLowerCase() === "internal server error") {
    return "Unable to load employees for this device right now. The server returned an internal error (500).";
  }

  return message;
}

function buildInitialCredentialForm(userVerifyMode: string = DEFAULT_READER_VERIFY_MODE) {
  return {
    credential_type: "FINGERPRINT" as CredentialTypeValue,
    card_no: "",
    pin_password: "",
    user_verify_mode: userVerifyMode,
    fingerprint_id: "",
    sync_to_device: true,
  };
}

function getAllowedCredentialTypes(userVerifyMode: string) {
  const supportedTypes = USER_VERIFY_MODE_CREDENTIAL_MAP[userVerifyMode] ?? [];
  return new Set<CredentialTypeValue>(
    supportedTypes.filter((type): type is CredentialTypeValue =>
      SUPPORTED_CREDENTIAL_TYPES.has(type),
    ),
  );
}

function findFingerprintOptionById(id: string) {
  return FINGERPRINT_OPTIONS.find((option) => option.id === id) ?? null;
}

function normalizeFingerprintSlots(rows: AdminRecord[]) {
  const slots = new Map<string, FingerprintSlotSummary>();

  for (const row of rows) {
    const status =
      readStringFromRecord(row, [
        "credential_status",
        "status",
        "sync_status",
        "fingerprint_status",
      ]) ?? "Saved";
    const normalizedStatus = status.trim().toLowerCase();
    if (normalizedStatus === "deleted" || normalizedStatus === "removed") {
      continue;
    }

    const recordId =
      readStringFromRecord(row, ["fingerprint_id", "fingerprintId", "id"]) ??
      readStringFromRecord(row, ["uuid", "record_id", "recordId"]);
    const fingerNo = readNumberFromRecord(row, ["finger_no", "fingerNo"]);
    const slotKey = fingerNo !== null ? String(fingerNo) : recordId;
    if (!slotKey) {
      continue;
    }

    const option =
      fingerNo !== null ? findFingerprintOptionById(String(fingerNo)) : null;
    slots.set(slotKey, {
      id: slotKey,
      recordId: recordId ?? slotKey,
      slotNo: fingerNo,
      label: option ? option.label : `Fingerprint Slot ${slotKey}`,
      enabled:
        !readBooleanFromRecord(row, ["disabled"]) &&
        (readBooleanFromRecord(row, [
          "is_enabled",
          "enabled",
          "is_active",
          "active",
        ]) ??
          true),
      status,
    });
  }

  return Array.from(slots.values()).sort((left, right) => {
    const leftOrder = left.slotNo ?? Number.POSITIVE_INFINITY;
    const rightOrder = right.slotNo ?? Number.POSITIVE_INFINITY;
    if (leftOrder !== rightOrder) {
      return leftOrder - rightOrder;
    }
    return left.label.localeCompare(right.label);
  });
}

function HandFingerprintSelector({
  value,
  onChange,
  occupiedSlots = [],
}: {
  value: string;
  onChange: (value: string) => void;
  occupiedSlots?: FingerprintSlotSummary[];
}) {
  const selectedOption =
    FINGERPRINT_OPTIONS.find((option) => option.id === value) ?? null;
  const occupiedSlotIds = new Set(
    occupiedSlots
      .map((slot) => (slot.slotNo !== null ? String(slot.slotNo) : slot.id))
      .filter((slotId) => slotId.length > 0),
  );

  const renderHand = (hand: "left" | "right") => {
    const options = FINGERPRINT_OPTIONS.filter(
      (option) => option.hand === hand,
    );
    // Visual order: little → ring → middle → index across top, thumb lower
    const ordered =
      hand === "left"
        ? [options[4], options[3], options[2], options[1], options[0]] // little..thumb
        : [options[0], options[1], options[2], options[3], options[4]]; // thumb..little

    return (
      <div className="min-w-0">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-foreground">
            {hand === "left" ? "Left hand" : "Right hand"}
          </p>
          <span className="text-[11px] text-muted-foreground">
            {options.filter((o) => occupiedSlotIds.has(o.id)).length} enrolled
          </span>
        </div>

        {/* Soft finger row — friendly pills, not a medical hand diagram */}
        <div className="flex items-end justify-center gap-1.5 sm:gap-2">
          {ordered.map((option, index) => {
            if (!option) return null;
            const isSelected = option.id === value;
            const isOccupied = occupiedSlotIds.has(option.id);
            const isThumb = option.shortLabel === "Thumb";
            return (
              <button
                key={option.id}
                type="button"
                aria-label={option.label}
                aria-pressed={isSelected}
                disabled={isOccupied}
                onClick={() => onChange(option.id)}
                title={isOccupied ? `${option.label} is already saved` : option.label}
                className={cn(
                  "flex flex-col items-center justify-end rounded-2xl border px-1.5 pb-2 pt-3 transition-all sm:px-2",
                  isThumb
                    ? "min-h-[5.25rem] w-[3.1rem] sm:w-[3.4rem]"
                    : "min-h-[6.5rem] w-[2.85rem] sm:w-[3.15rem]",
                  // slight fan: taller middle fingers
                  !isThumb && index === 2 ? "min-h-[7rem]" : null,
                  !isThumb && (index === 1 || index === 3)
                    ? "min-h-[6.75rem]"
                    : null,
                  isSelected
                    ? "border-primary bg-primary !text-white shadow-md shadow-[0_8px_18px_rgb(var(--primary-rgb)/0.22)]"
                    : isOccupied
                      ? "border-amber-200 bg-amber-50 text-amber-900 hover:border-amber-300"
                      : "border-border bg-background text-foreground hover:border-[color:rgb(var(--primary-rgb)/0.28)] hover:bg-[color:rgb(var(--primary-rgb)/0.06)]",
                )}
              >
                <FingerprintIcon
                  className={cn(
                    "mb-1.5 h-4 w-4",
                    isSelected
                      ? "text-white/90"
                      : isOccupied
                        ? "text-amber-500"
                        : "text-primary",
                  )}
                />
                <span className="text-[11px] font-semibold leading-tight">
                  {option.shortLabel}
                </span>
                <span
                  className={cn(
                    "mt-0.5 text-[10px]",
                    isSelected ? "text-white/80" : "text-muted-foreground",
                  )}
                >
                  {isOccupied ? "Saved" : `#${option.id}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {selectedOption ? (
            <>
              <span className="font-medium text-foreground">
                Selected finger:
              </span>{" "}
              {selectedOption.label}
            </>
          ) : (
            "Choose which finger to scan on the device."
          )}
        </p>
        {selectedOption ? (
          <span className="text-[11px] font-medium text-primary">
            Slot {selectedOption.id}
          </span>
        ) : null}
      </div>

      {occupiedSlots.length > 0 ? (
        <p className="text-xs text-amber-800 dark:text-amber-300">
          Already on device:{" "}
          {occupiedSlots.map((slot) => slot.label).join(", ")}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {renderHand("left")}
        {renderHand("right")}
      </div>
    </div>
  );
}

function CredentialTypePicker({
  value,
  onChange,
  allowedTypes,
  requireVerifyMode,
}: {
  value: CredentialTypeValue;
  onChange: (value: CredentialTypeValue) => void;
  allowedTypes?: Set<CredentialTypeValue>;
  requireVerifyMode?: boolean;
}) {
  const visibleChoices = React.useMemo(
    () => CREDENTIAL_TYPE_CHOICES.filter((choice) => choice.enabled),
    [],
  );

  if (requireVerifyMode && allowedTypes && allowedTypes.size === 0) {
    return (
      <ProfileNotice>
        The selected verify mode does not expose any credential types this
        screen can manage. Select a verify mode supported by the reader.
      </ProfileNotice>
    );
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {visibleChoices.map((choice) => {
        const Icon = choice.icon;
        const isSelected = value === choice.value;
        const enabledByVerifyMode = allowedTypes
          ? allowedTypes.has(choice.value)
          : !requireVerifyMode;
        const isEnabled = enabledByVerifyMode;
        const disabledLabel =
          requireVerifyMode && !allowedTypes
            ? "Set verify mode first"
            : "Not in this mode";

        return (
          <button
            key={choice.value}
            type="button"
            disabled={!isEnabled}
            onClick={() => isEnabled && onChange(choice.value)}
            className={cn(
              "flex items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition",
              isSelected
                ? "border-primary bg-[color:rgb(var(--primary-rgb)/0.08)] ring-1 ring-[color:rgb(var(--primary-rgb)/0.22)]"
                : isEnabled
                  ? "border-border bg-background hover:border-[color:rgb(var(--primary-rgb)/0.28)] hover:bg-muted/40"
                  : "cursor-not-allowed border-border bg-muted/30 opacity-60",
            )}
          >
            <span
              className={cn(
                "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                isSelected
                  ? "bg-primary !text-white"
                  : isEnabled
                    ? "bg-primary/10 text-primary"
                    : "bg-muted text-muted-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "text-sm font-semibold",
                    isSelected ? "text-primary" : "text-foreground",
                  )}
                >
                  {choice.label}
                </span>
                {!isEnabled ? (
                  <span className="text-[10px] font-medium text-muted-foreground">
                    {disabledLabel}
                  </span>
                ) : isSelected ? (
                  <span className="text-[10px] font-medium text-primary">
                    Selected
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {choice.description}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

type DeviceField = { label: string; value: string; status?: boolean };

/** Label above value, in the employee profile's record field layout. */
function DeviceFieldList({ title, fields, actions }: { title: string; fields: DeviceField[]; actions?: React.ReactNode }) {
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {actions}
      </div>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
        {fields.map((field) => {
          const missing = isEmptyDisplay(field.value);
          return (
            <div key={field.label} className="min-w-0">
              <dt className="text-[11px] font-medium text-muted-foreground">{field.label}</dt>
              <dd className={cn("mt-0.5 break-words text-sm", missing ? "text-muted-foreground" : "text-foreground")}>
                {field.status && !missing ? <DeviceStatusTag value={field.value} /> : field.value || "—"}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

/** Permission check only: the page-level button has no employee chosen yet. */
const DEVICE_ACCESS_ENTRY = {};

export function AttendanceDeviceDetailView({
  deviceId,
  showBiometricAccess = false,
}: {
  deviceId: string;
  showBiometricAccess?: boolean;
}) {
  const actor = useDashboardActor();
  const companyModules = usePublishedCompanyModules();
  const router = useRouter();
  const allows = (permission: string) => actor.ready && canPerformPermission(actor.permissionLabels, permission);
  const [editingDevice, setEditingDevice] = React.useState(false);
  const [deletingDevice, setDeletingDevice] = React.useState(false);
  const [attendanceSyncing, setAttendanceSyncing] = React.useState(false);
  const [restartSupported, setRestartSupported] = React.useState<boolean | null>(null);
  const [restartBusy, setRestartBusy] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<DeviceTabKey>(showBiometricAccess ? "employees" : "details");
  const [device, setDevice] = React.useState<AdminRecord | null>(null);
  const [identityReview, setIdentityReview] = React.useState<AttendanceDeviceIdentityReview | null>(null);
  const [identityReviewLoading, setIdentityReviewLoading] = React.useState(false);
  const [identityReviewError, setIdentityReviewError] = React.useState<string | null>(null);
  const correctDeviceName = async (row: AttendanceDeviceIdentityReview["rows"][number]) => {
    if (!row.employee_id || !row.employee_name || !row.device_name) return;
    const confirmed = await fluentConfirm(`Device user ${row.device_employee_no} is currently named “${row.device_name}”. Change it to “${row.employee_name}”? Confirm that both records belong to the same person. This does not change past attendance.`, { title: "Correct device name", confirmLabel: "Continue" });
    if (!confirmed) return;
    const reason = await fluentPrompt("Why is this device name being corrected?", "", { title: "Reason for correction", confirmLabel: "Update device" });
    if (!reason?.trim()) return;
    const token = readStoredToken();
    if (!token) { setIdentityReviewError("Please sign in again."); return; }
    setIdentityReviewLoading(true); setIdentityReviewError(null);
    try {
      await correctAttendanceDeviceUserName(token, deviceId, { employee_no: row.device_employee_no, expected_employee_id: row.employee_id, expected_device_name: row.device_name, expected_hrms_name: row.employee_name, reason: reason.trim() });
      setMessage("Device name updated and verified.");
      setIdentityReview(null);
      try { setIdentityReview(await reviewAttendanceDeviceIdentities(token, deviceId)); }
      catch { setIdentityReviewError("The device name was updated and verified, but the review list could not be refreshed. Run the check again."); }
    } catch (errorObject) { setIdentityReviewError(errorObject instanceof Error ? errorObject.message : "Unable to update device name."); }
    finally { setIdentityReviewLoading(false); }
  };
  const unlinkDeviceUser = async (row: AttendanceDeviceIdentityReview["rows"][number]) => {
    if (!row.employee_id) return;
    const confirmed = await fluentConfirm(`Unlink device user ${row.device_employee_no} (${row.device_name || "name unavailable"}) from ${row.employee_name || "the linked employee"}? The device user and its access remain on the device. This action does not modify existing attendance.`, { title: "Unlink from HRMS", confirmLabel: "Continue" });
    if (!confirmed) return;
    const reason = await fluentPrompt("Why is this device user being unlinked?", "", { title: "Reason for unlinking", confirmLabel: "Unlink" });
    if (!reason?.trim()) return;
    const token = readStoredToken();
    if (!token) { setIdentityReviewError("Please sign in again."); return; }
    setIdentityReviewLoading(true); setIdentityReviewError(null);
    try {
      await unlinkAttendanceDeviceUser(token, deviceId, { employee_no: row.device_employee_no, expected_employee_id: row.employee_id, reason: reason.trim() });
      setMessage("Device user unlinked from HRMS.");
      setIdentityReview(null);
      try { setIdentityReview(await reviewAttendanceDeviceIdentities(token, deviceId)); }
      catch { setIdentityReviewError("The user was unlinked, but the review list could not be refreshed. Run the check again."); }
    } catch (errorObject) { setIdentityReviewError(errorObject instanceof Error ? errorObject.message : "Unable to unlink device user."); }
    finally { setIdentityReviewLoading(false); }
  };
  const [assignedEmployees, setAssignedEmployees] = React.useState<
    AdminRecord[]
  >([]);
  const [allEmployees, setAllEmployees] = React.useState<AdminRecord[]>([]);
  const [accessGroups, setAccessGroups] = React.useState<AdminRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [employeesError, setEmployeesError] = React.useState<string | null>(
    null,
  );
  const [message, setMessage] = React.useState<string | null>(null);

  useFluentToastState(message, setMessage, "success");
  const [employeeSearch, setEmployeeSearch] = React.useState("");
  const [employeeLinkFilter, setEmployeeLinkFilter] = React.useState<"all" | "linked" | "unlinked">("all");
  const [deviceFingerprintsOpen, setDeviceFingerprintsOpen] = React.useState(false);
  const [deviceFingerprintsLoading, setDeviceFingerprintsLoading] = React.useState(false);
  const [deviceFingerprintsError, setDeviceFingerprintsError] = React.useState<string | null>(null);
  const [deviceFingerprints, setDeviceFingerprints] = React.useState<DeviceUserFingerprints | null>(null);
  const [deviceFingerprintsLabel, setDeviceFingerprintsLabel] = React.useState("");
  const deviceFingerprintRequest = React.useRef(0);

  const [assignEmployeeOpen, setAssignEmployeeOpen] = React.useState(false);
  const [assignEmployeePickerOpen, setAssignEmployeePickerOpen] =
    React.useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = React.useState("");
  const [selectedAccessGroupId, setSelectedAccessGroupId] = React.useState("");
  const [assignEmployeeSearch, setAssignEmployeeSearch] = React.useState("");
  const employeePickerQuery = useDebouncedValue(assignEmployeeSearch.trim(), 250);
  const canReadEmployees = allows("employees:read");
  const canReadGroups = allows("access_groups:read");
  const [assignEmployeeError, setAssignEmployeeError] = React.useState<
    string | null
  >(null);
  const [deviceUserLookup, setDeviceUserLookup] = React.useState<DeviceUserLookup>({ status: "idle" });
  const [deviceUserNumberInput, setDeviceUserNumberInput] = React.useState("");
  const [deviceUserNumberQuery, setDeviceUserNumberQuery] = React.useState("");
  const [deviceUserLookupAttempt, setDeviceUserLookupAttempt] = React.useState(0);
  const [deviceUserChoice, setDeviceUserChoice] = React.useState<DeviceUserChoice | null>(null);
  const [assignedReaderResult, setAssignedReaderResult] = React.useState<AdminRecord | null>(null);
  const [
    assignedEmployeeForCredentialStep,
    setAssignedEmployeeForCredentialStep,
  ] = React.useState<AdminRecord | null>(null);
  const [assignedEmployeeDetailsSnapshot, setAssignedEmployeeDetailsSnapshot] =
    React.useState<{
      accessGroupId: string;
      userVerifyMode: string;
    } | null>(null);
  const [includeCredentialsOnAssign, setIncludeCredentialsOnAssign] =
    React.useState(false);
  const [credentialForm, setCredentialForm] = React.useState(
    buildInitialCredentialForm,
  );
  const [assignFingerprintSlots, setAssignFingerprintSlots] = React.useState<
    FingerprintSlotSummary[]
  >([]);
  const [assigningEmployee, setAssigningEmployee] = React.useState(false);
  const [editingAssignedEmployeeDetails, setEditingAssignedEmployeeDetails] =
    React.useState(false);
  const [savingAssignedEmployeeDetails, setSavingAssignedEmployeeDetails] =
    React.useState(false);
  const [credentialEmployee, setCredentialEmployee] =
    React.useState<AdminRecord | null>(null);
  const [manageCredentialsOpen, setManageCredentialsOpen] =
    React.useState(false);
  const [manageCredentialsError, setManageCredentialsError] = React.useState<
    string | null
  >(null);
  const [manageFingerprintSlots, setManageFingerprintSlots] = React.useState<
    FingerprintSlotSummary[]
  >([]);
  const [manageFingerprintActionKey, setManageFingerprintActionKey] =
    React.useState("");
  const [savingCredentials, setSavingCredentials] = React.useState(false);
  const [fingerprintCaptureDialogState, setFingerprintCaptureDialogState] =
    React.useState<FingerprintCaptureDialogState | null>(null);
  const [credentialAlertState, setCredentialAlertState] =
    React.useState<CredentialAlertState | null>(null);
  const [removingEmployeeId, setRemovingEmployeeId] = React.useState<number | null>(null);
  const [resyncingEmployeeId, setResyncingEmployeeId] = React.useState<number | null>(null);
  const [showCredentialInventory, setShowCredentialInventory] = React.useState(showBiometricAccess);

  const [syncingId, setSyncingId] = React.useState("");
  const [syncingResourceKey, setSyncingResourceKey] = React.useState("");
  const [readyForResourceSync, setReadyForResourceSync] = React.useState(false);
  const [deviceSyncStatus, setDeviceSyncStatus] =
    React.useState<DeviceSyncStatus>(buildInitialDeviceSyncStatus());
  const canOpenAccessControlDevices =
    actor.ready &&
    canSeeDashboardPage(
      "/dashboard/access-control/devices",
      actor.permissionLabels,
      actor.accessMode,
    );
  const [testingConnection, setTestingConnection] = React.useState(false);
  const [setupPreview, setSetupPreview] = React.useState<DeviceSetupPreview | null>(null);
  const [setupPreviewError, setSetupPreviewError] = React.useState<string | null>(null);
  const [setupPreviewLoading, setSetupPreviewLoading] = React.useState(false);
  const canPreviewSetup = actor.ready && ["attendance_devices:read", "access_groups:read", "data_scope:company"].every((permission) => canPerformPermission(actor.permissionLabels, permission));
  const canViewDeviceFingerprints = actor.ready && ["employee_device_assignments:read", "data_scope:company"].every((permission) => canPerformPermission(actor.permissionLabels, permission));
  const canManageDeviceCredentials = actor.ready && canPerformPermission(actor.permissionLabels, "employee_device_assignments:update");
  const canSync = allows("access_control_sync:execute");
  const canUpdateDevice = allows("attendance_devices:update");
  const isHikvision = String(device?.integration_type ?? "").toLowerCase() === "hikvision"
    || String(device?.vendor_name ?? "").toLowerCase().includes("hikvision");
  const isActive = String(device?.status ?? "").toUpperCase() === "ACTIVE";
  const supportsLiveOperations = isHikvision && isActive;
  const canViewAttendance = isHikvision && canSync;
  const doorInventoryEnabled = companyModules.features?.["access-control.access-doors"] !== false;
  const canReadDoors = doorInventoryEnabled && allows("access_doors:read");
  const canViewAccess = canReadDoors || ["access_groups:read", "access_organizations:read", "access_schedule_templates:read", "access_week_plans:read"].some(allows);
  const canReadReconciliation = allows("access_groups:read") && allows("data_scope:company");
  const canConfigureReconciliation = ["access_control_sync:execute", "access_groups:update", "employee_device_assignments:update", "data_scope:company"].every(allows);
  const canAssignEmployees = supportsLiveOperations && canReadEmployees && allows("employee_device_assignments:create");
  const canRemoveEmployee = supportsLiveOperations && allows("employee_device_assignments:delete");
  const fetchVersion = React.useRef(0);
  const [employeeLogsOpen, setEmployeeLogsOpen] = React.useState(false);
  const [employeeLogs, setEmployeeLogs] = React.useState<AdminRecord[]>([]);
  const [employeeLogsLabel, setEmployeeLogsLabel] = React.useState("");
  const [employeeLogsLoading, setEmployeeLogsLoading] = React.useState(false);
  const [attendanceSyncSnapshot, setAttendanceSyncSnapshot] =
    React.useState<AdminRecord | null>(null);
  const [attendanceJob, setAttendanceJob] =
    React.useState<AdminRecord | null>(null);

  const fetchDeviceData = React.useCallback(async () => {
    const version = ++fetchVersion.current;
    const token = readStoredToken();
    if (!token) {
      setError("Authentication required. Please log in again.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setEmployeesError(null);

    try {
      const deviceRecord = await getAttendanceResourceById(
        token,
        "devices",
        deviceId,
      );
      if (version !== fetchVersion.current) return;
      setDevice(deviceRecord);
      if (!deviceRecord) throw new Error("Device not found.");

      const [
        assignedEmployeesResult,
        accessGroupsResult,
        attendanceSyncResult,
        attendanceJobResult,
      ] = await Promise.allSettled([
        listAttendanceDeviceEmployees(token, deviceId, {
          page: 1,
          limit: 100,
          sortBy: "created_at",
          sortOrder: "DESC",
        }),
        canReadGroups ? listAccessControlResources(token, "groups", {
          page: 1,
          limit: 100,
          sortBy: "created_at",
          sortOrder: "DESC",
          device_id: Number(deviceId),
        }) : Promise.resolve({ rows: [] }),
        getAttendanceDeviceSyncStatus(token, deviceId),
        canSync && (String(deviceRecord.integration_type ?? "").toLowerCase() === "hikvision" ||
          String(deviceRecord.vendor_name ?? "").toLowerCase().includes("hikvision"))
          ? getHikvisionAttendanceSyncStatus(token, deviceId) : Promise.resolve(null),
      ]);

      if (version !== fetchVersion.current) return;
      if (assignedEmployeesResult.status === "fulfilled") {
        setAssignedEmployees(
          assignedEmployeesResult.value.rows.map((employee) => ({
            ...employee,
            employee_name:
              readStringFromRecord(employee, [
                "employee_name",
                "device_user_name",
                "deviceUserName",
                "name",
                "full_name",
                "display_name",
              ]) ?? employeeDisplayName(employee),
            resolved_employee_id: deviceAssignmentEmployeeId(employee),
          })),
        );
      } else {
        setAssignedEmployees([]);
        setEmployeesError(
          formatDeviceEmployeesError(assignedEmployeesResult.reason),
        );
      }

      if (accessGroupsResult.status === "fulfilled") {
        setAccessGroups(accessGroupsResult.value.rows);
      } else {
        setAccessGroups([]);
      }

      setAttendanceSyncSnapshot(
        attendanceSyncResult.status === "fulfilled"
          ? asRecord(attendanceSyncResult.value)
          : null,
      );
      setAttendanceJob(
        attendanceJobResult.status === "fulfilled"
          ? asRecord(attendanceJobResult.value)
          : null,
      );
    } catch (errorObject) {
      if (version !== fetchVersion.current) return;
      setDevice(null);
      setError(
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to load device details.",
      );
    } finally {
      if (version === fetchVersion.current) setLoading(false);
    }
  }, [canReadGroups, canSync, deviceId]);

  React.useEffect(() => {
    void fetchDeviceData();
  }, [fetchDeviceData]);

  React.useEffect(() => {
    if (!assignEmployeeOpen || !assignEmployeePickerOpen || !canReadEmployees) return;
    const token = readStoredToken();
    if (!token) return;
    let current = true;
    void listEmployees(token, {
      page: 1,
      limit: 100,
      employment_status: "active",
      search: employeePickerQuery || undefined,
    })
      .then((result) => {
        if (!current) return;
        setAllEmployees((previous) => {
          const selected = previous.find((row) => String(row.id) === selectedEmployeeId);
          return selected && !result.rows.some((row) => row.id === selected.id) ? [selected, ...result.rows] : result.rows;
        });
      })
      .catch((cause: unknown) => {
        if (current) setAssignEmployeeError(cause instanceof Error ? cause.message : "Could not load employees.");
      });
    return () => { current = false; };
  }, [assignEmployeeOpen, assignEmployeePickerOpen, canReadEmployees, employeePickerQuery, selectedEmployeeId]);

  const [manageAccessOpen, setManageAccessOpen] = React.useState(false);
  const canManageEmployeeAccess = useCanManageEmployeeAccess(DEVICE_ACCESS_ENTRY);
  const deviceName = React.useMemo(
    () =>
      readDisplayField(device, [
        "device_name",
        "deviceName",
        "name",
        "title",
        "device_code",
        "deviceCode",
        "device_model",
        "deviceModel",
      ]) ?? `Device ${deviceId}`,
    [device, deviceId],
  );

  const assignedEmployeeIds = React.useMemo(
    () =>
      new Set(
        assignedEmployees
          .map(deviceAssignmentEmployeeId)
          .filter((employeeId): employeeId is number => employeeId !== null),
      ),
    [assignedEmployees],
  );

  const assignableEmployees = React.useMemo(
    () =>
      allEmployees.filter((employee) => {
        const employeeId = readNumberFromRecord(employee, [
          "id",
          "employee_id",
          "employeeId",
        ]);
        return employeeId !== null && !assignedEmployeeIds.has(employeeId);
      }),
    [allEmployees, assignedEmployeeIds],
  );

  const filteredAssignableEmployees = React.useMemo(() => {
    const normalizedSearch = assignEmployeeSearch.trim().toLowerCase();
    if (!normalizedSearch) {
      return assignableEmployees;
    }

    return assignableEmployees.filter((employee) => {
      const employeeNo = readEmployeeNumber(employee) ?? "";
      const name = employeeDisplayName(employee);
      return [employeeNo, name].some((value) =>
        value.toLowerCase().includes(normalizedSearch),
      );
    });
  }, [assignEmployeeSearch, assignableEmployees]);

  const selectedAssignableEmployeeLabel = React.useMemo(() => {
    if (!selectedEmployeeId) {
      return "Select employee";
    }

    const selectedEmployee =
      assignableEmployees.find(
        (employee) =>
          readNumberFromRecord(employee, [
            "id",
            "employee_id",
            "employeeId",
          ]) === Number(selectedEmployeeId),
      ) ?? null;

    if (!selectedEmployee) {
      return "Select employee";
    }

    const employeeNo = readEmployeeNumber(selectedEmployee) ?? "-";

    return `${employeeDisplayName(selectedEmployee)} (${employeeNo})`;
  }, [assignableEmployees, selectedEmployeeId]);

  const getEmployeeRecordById = React.useCallback(
    (employeeId: string) => {
      const parsedEmployeeId = Number(employeeId);
      if (!Number.isFinite(parsedEmployeeId)) {
        return null;
      }

      return (
        allEmployees.find(
          (employee) =>
            readNumberFromRecord(employee, [
              "id",
              "employee_id",
              "employeeId",
            ]) === parsedEmployeeId,
        ) ?? null
      );
    },
    [allEmployees],
  );

  const accessGroupOptions = React.useMemo(
    () =>
      accessGroups
        .map((group) => {
          const id = readNumberFromRecord(group, ["id", "group_id", "groupId"]);
          const label =
            readStringFromRecord(group, [
              "group_name",
              "display_name",
              "name",
              "groupName",
            ]) ?? (id !== null ? `Group ${id}` : "Unnamed group");

          return id === null ? null : { id: String(id), label };
        })
        .filter(
          (option): option is { id: string; label: string } => option !== null,
        ),
    [accessGroups],
  );

  const isPasswordCredential =
    credentialForm.credential_type === "PASSWORD" ||
    credentialForm.credential_type === "PIN";
  const isFingerprintCredential =
    credentialForm.credential_type === "FINGERPRINT";
  const assignAllowedCredentialTypes = React.useMemo(
    () =>
      credentialForm.user_verify_mode
        ? getAllowedCredentialTypes(credentialForm.user_verify_mode)
        : undefined,
    [credentialForm.user_verify_mode],
  );
  const assignCredentialModeReady =
    (assignAllowedCredentialTypes?.has(credentialForm.credential_type) ??
      false) &&
    Boolean(assignAllowedCredentialTypes?.size);
  const assignedSummaryAccessGroupLabel = React.useMemo(
    () =>
      accessGroupOptions.find(
        (group) =>
          group.id ===
          (assignedEmployeeDetailsSnapshot?.accessGroupId ??
            selectedAccessGroupId),
      )?.label ?? "-",
    [
      accessGroupOptions,
      assignedEmployeeDetailsSnapshot,
      selectedAccessGroupId,
    ],
  );
  const assignedSummaryVerifyModeLabel = React.useMemo(() => {
    const value =
      assignedEmployeeDetailsSnapshot?.userVerifyMode ??
      credentialForm.user_verify_mode;
    return (
      (USER_VERIFY_MODE_OPTIONS.find((option) => option.value === value)
        ?.label ??
        value) ||
      "-"
    );
  }, [assignedEmployeeDetailsSnapshot, credentialForm.user_verify_mode]);

  const loadFingerprintSlots = React.useCallback(
    async (token: string, employeeId: string | number) => {
      try {
        const rows = await listEmployeeDeviceFingerprints(
          token,
          employeeId,
          deviceId,
        );
        return normalizeFingerprintSlots(rows);
      } catch (errorObject) {
        const status =
          typeof errorObject === "object" &&
          errorObject !== null &&
          "status" in errorObject &&
          typeof (errorObject as { status?: unknown }).status === "number"
            ? (errorObject as { status: number }).status
            : null;

        // The list can be unavailable before the assignment exists yet.
        if (status === 404) {
          return [];
        }

        throw errorObject;
      }
    },
    [deviceId],
  );

  React.useEffect(() => {
    if (selectedAccessGroupId) {
      return;
    }
    if (accessGroupOptions.length === 1) {
      setSelectedAccessGroupId(accessGroupOptions[0].id);
    }
  }, [accessGroupOptions, selectedAccessGroupId]);

  React.useEffect(() => {
    if (!includeCredentialsOnAssign || !assignAllowedCredentialTypes?.size) {
      return;
    }

    if (assignAllowedCredentialTypes.has(credentialForm.credential_type)) {
      return;
    }

    const [nextCredentialType] = Array.from(assignAllowedCredentialTypes);
    if (!nextCredentialType) {
      return;
    }

    setCredentialForm((current) => ({
      ...buildInitialCredentialForm(),
      credential_type: nextCredentialType,
      user_verify_mode: current.user_verify_mode,
    }));
  }, [
    assignAllowedCredentialTypes,
    credentialForm.credential_type,
    includeCredentialsOnAssign,
  ]);

  React.useEffect(() => {
    if (
      !assignEmployeeOpen ||
      !assignedEmployeeForCredentialStep ||
      !includeCredentialsOnAssign ||
      !isFingerprintCredential ||
      !selectedEmployeeId
    ) {
      setAssignFingerprintSlots([]);
      return;
    }

    const token = readStoredToken();
    if (!token) {
      setAssignFingerprintSlots([]);
      return;
    }

    let cancelled = false;
    void loadFingerprintSlots(token, selectedEmployeeId)
      .then((slots) => {
        if (!cancelled) {
          setAssignFingerprintSlots(slots);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAssignFingerprintSlots([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    assignedEmployeeForCredentialStep,
    assignEmployeeOpen,
    includeCredentialsOnAssign,
    isFingerprintCredential,
    loadFingerprintSlots,
    selectedEmployeeId,
  ]);

  React.useEffect(() => {
    if (
      !assignEmployeeOpen ||
      !!assignedEmployeeForCredentialStep ||
      !selectedEmployeeId
    ) {
      return;
    }

    const token = readStoredToken();
    if (!token) {
      setDeviceUserLookup({ status: "failed", message: "Sign in again to look up device users." });
      return;
    }

    let cancelled = false;
    setDeviceUserLookup({ status: "loading" });

    void listAttendanceDeviceAssignmentMatches(
      token,
      deviceId,
      selectedEmployeeId,
      deviceUserNumberQuery || undefined,
    )
      .then((rows) => {
        if (cancelled) {
          return;
        }

        setDeviceUserLookup({ status: "ready", matches: normalizeDeviceUserMatchOptions(rows) });
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setDeviceUserLookup({ status: "failed", message: cause instanceof Error ? cause.message : "Try again." });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    assignEmployeeOpen,
    assignedEmployeeForCredentialStep,
    deviceId,
    deviceUserLookupAttempt,
    deviceUserNumberQuery,
    selectedEmployeeId,
  ]);

  const lookUpDeviceUsers = (employeeNo: string) => {
    setAssignEmployeeError(null);
    setDeviceUserChoice(null);
    setDeviceUserLookup({ status: "loading" });
    setDeviceUserNumberQuery(employeeNo);
    setDeviceUserLookupAttempt((attempt) => attempt + 1);
  };

  const resetAssignEmployeeDialog = React.useCallback(() => {
    setAssignEmployeeError(null);
    setAssignEmployeePickerOpen(false);
    setSelectedEmployeeId("");
    setSelectedAccessGroupId(
      accessGroupOptions.length === 1 ? accessGroupOptions[0].id : "",
    );
    setAssignEmployeeSearch("");
    setDeviceUserLookup({ status: "idle" });
    setDeviceUserNumberInput("");
    setDeviceUserNumberQuery("");
    setDeviceUserChoice(null);
    setAssignedReaderResult(null);
    setAssignedEmployeeForCredentialStep(null);
    setAssignedEmployeeDetailsSnapshot(null);
    setIncludeCredentialsOnAssign(false);
    setAssignFingerprintSlots([]);
    setEditingAssignedEmployeeDetails(false);
    setSavingAssignedEmployeeDetails(false);
    setCredentialForm(buildInitialCredentialForm());
  }, [accessGroupOptions, setCredentialForm]);

  const filteredAssignedEmployees = React.useMemo(() => {
    const normalizedSearch = employeeSearch.trim().toLowerCase();
    return assignedEmployees.filter((employee) => {
      const linked = deviceAssignmentEmployeeId(employee) !== null;
      if (employeeLinkFilter === "linked" && !linked) return false;
      if (employeeLinkFilter === "unlinked" && linked) return false;
      if (!normalizedSearch) return true;
      return [
        readDeviceEmployeeNumber(employee),
        readStringFromRecord(employee, ["hrms_employee_no", "hrmsEmployeeNo"]),
        readStringFromRecord(employee, ["employee_name"]),
        employeeDisplayName(employee),
        readStringFromRecord(employee, [
          "status",
          "employment_status",
          "assignment_status",
        ]),
      ]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(normalizedSearch));
    });
  }, [assignedEmployees, employeeSearch, employeeLinkFilter]);

  const linkedEmployeeCount = React.useMemo(
    () => assignedEmployees.filter((employee) => deviceAssignmentEmployeeId(employee) !== null).length,
    [assignedEmployees],
  );

  const jobStorageKey = React.useMemo(() => {
    if (!canSync) return null;
    const user = getSessionSnapshot().user;
    return user?.id && user.companyId ? `hrms.device-sync.${user.companyId}.${user.id}.${deviceId}` : null;
  }, [canSync, deviceId]);

  React.useEffect(() => {
    if (!jobStorageKey) return;
    try {
      const stored = JSON.parse(sessionStorage.getItem(jobStorageKey) ?? "{}") as Partial<Record<DeviceSyncStepKey, string>>;
      for (const step of ["users", "fingerprints", "all"] as const) {
        const jobId = stored[step];
        if (typeof jobId === "string" && /^\d+$/.test(jobId)) {
          setDeviceSyncStatus((current) => ({ ...current, [step]: { state: "queued", jobId, message: `Check the status of import job ${jobId}.` } }));
        }
      }
    } catch { /* Job tracking is optional when session storage is unavailable. */ }
  }, [jobStorageKey]);

  const rememberSyncJob = (step: DeviceSyncStepKey, jobId: string) => {
    if (!jobStorageKey) return;
    try {
      const stored = JSON.parse(sessionStorage.getItem(jobStorageKey) ?? "{}") as Record<string, unknown>;
      sessionStorage.setItem(jobStorageKey, JSON.stringify({ ...stored, [step]: jobId }));
    } catch { /* The current page can still check job status. */ }
  };

  const setSyncStepStatus = React.useCallback(
    (
      step: DeviceSyncStepKey,
      state: DeviceSyncStepState,
      nextMessage?: string,
      jobId?: string,
    ) => {
      setDeviceSyncStatus((prev) => ({
        ...prev,
        [step]: { state, ...(nextMessage ? { message: nextMessage } : {}), ...(jobId ? { jobId } : {}) },
      }));
    },
    [],
  );

  const runSyncStep = React.useCallback(
    async (
      step: DeviceSyncStepKey,
      action: () => Promise<unknown>,
      options: {
        pendingMessage: string;
        successMessage: string;
        timeoutMs?: number;
      },
    ) => {
      setSyncStepStatus(step, "running", options.pendingMessage);
      try {
        const response = await withTimeout(
          action(),
          options.timeoutMs ?? env.NEXT_PUBLIC_DEVICE_ACTION_TIMEOUT_MS,
          `${options.pendingMessage} timed out.`,
        );
        const result = asRecord(response);
        const status = String(result?.status ?? "").toUpperCase();
        if (result?.ok === false || status === "FAILED" || status === "PARTIAL" || Number(result?.failed ?? 0) > 0) {
          throw new Error(formatDeviceSyncFailure(response, options.pendingMessage));
        }
        setSyncStepStatus(step, "success", options.successMessage);
      } catch (errorObject) {
        const nextMessage =
          errorObject instanceof Error
            ? errorObject.message
            : `${options.pendingMessage} failed.`;
        setSyncStepStatus(step, "error", nextMessage);
        throw errorObject;
      }
    },
    [setSyncStepStatus],
  );

  const onSyncDevice = async () => {
    const token = readStoredToken();
    if (!token) {
      setError("Authentication required. Please log in again.");
      return;
    }

    setSyncingId(deviceId);
    try {
      await runSyncStep(
        "core",
        async () => await syncAttendanceDevice(token, deviceId),
        {
          pendingMessage: "Syncing device",
          successMessage: "Device synced",
        },
      );
      setReadyForResourceSync(true);
      setMessage("Device synced successfully.");
      setError(null);
      await fetchDeviceData();
    } catch (errorObject) {
      setError(
        errorObject instanceof Error ? errorObject.message : "Sync failed.",
      );
    } finally {
      setSyncingId("");
    }
  };

  const onTestConnection = async () => {
    const token = readStoredToken();
    if (!token) {
      setError("Authentication required. Please log in again.");
      showErrorAlert("Authentication required. Please log in again.");
      return;
    }

    setTestingConnection(true);
    try {
      await testAttendanceDeviceConnection(token, deviceId);
      setMessage(null);
      setError(null);
      showSuccessAlert("Device connection test completed.");
      await fetchDeviceData();
    } catch (errorObject) {
      const message =
        errorObject instanceof Error
          ? errorObject.message
          : "Connection test failed.";
      setError(message);
      showErrorAlert(message);
      await fetchDeviceData();
    } finally {
      setTestingConnection(false);
    }
  };

  const onPreviewSetup = async () => {
    const token = readStoredToken();
    if (!token) { setSetupPreviewError("Authentication required."); return; }
    setSetupPreviewLoading(true);
    setSetupPreviewError(null);
    try { setSetupPreview(await previewDeviceSetup(token, deviceId)); }
    catch (errorObject) { setSetupPreview(null); setSetupPreviewError(errorObject instanceof Error ? errorObject.message : "Could not load setup preview."); }
    finally { setSetupPreviewLoading(false); }
  };

  const onManageHikvisionDevice = async () => {
    const token = readStoredToken();
    if (!token) {
      setError("Authentication required. Please log in again.");
      return;
    }
    setSyncingResourceKey("all");
    setSyncStepStatus("all", "running", "Starting device import.");
    try {
      const payload = await manageHikvisionDevice(token, deviceId, { action: "SYNC_ALL", background: true });
      const jobId = readJobId(payload);
      if (jobId) {
        rememberSyncJob("all", jobId);
        setSyncStepStatus("all", "queued", `Import job ${jobId} was queued.`, jobId);
        setError(null);
        return;
      }
      const status = String(asRecord(payload)?.status ?? "UNKNOWN").toUpperCase();
      if (status === "FAILED" || status === "PARTIAL") {
        throw new Error(`Device import finished with ${status.toLowerCase()} results. Check synchronization history.`);
      }
      if (status !== "SUCCESS") throw new Error("Device import did not return a confirmed success status.");
      setSyncStepStatus("all", "success", "Device people and credential import completed.");
      setError(null);
      await fetchDeviceData();
    } catch (errorObject) {
      const message =
        errorObject instanceof Error
          ? errorObject.message
          : "Manage command failed.";
      setSyncStepStatus("all", "error", message);
    } finally {
      setSyncingResourceKey("");
    }
  };

  const openEmployeeAuditLogs = async (employee: AdminRecord) => {
    const token = readStoredToken();
    const employeeId = deviceAssignmentEmployeeId(employee);
    if (!token || employeeId === null) return;
    setEmployeeLogsLabel(
      readDisplayField(employee, [
        "full_name",
        "fullName",
        "employee_name",
        "employeeName",
        "name",
      ]) || `Employee ${employeeId}`,
    );
    setEmployeeLogsOpen(true);
    setEmployeeLogsLoading(true);
    try {
      const result = await listAccessEmployeeAuditLogs(token, employeeId, {
        deviceId: Number(deviceId),
        page: 1,
        limit: 20,
      });
      setEmployeeLogs(result.rows);
    } catch (errorObject) {
      setEmployeeLogs([]);
      showErrorAlert(
        errorObject instanceof Error
          ? errorObject.message
          : "Could not load employee logs.",
      );
    } finally {
      setEmployeeLogsLoading(false);
    }
  };

  const openDeviceFingerprints = async (employee: AdminRecord) => {
    const token = readStoredToken();
    const assignmentId = readNumberFromRecord(employee, ["id"]);
    if (!token || assignmentId === null) {
      showErrorAlert(!token ? "Authentication required. Please log in again." : "Device user assignment not found.");
      return;
    }
    const requestId = ++deviceFingerprintRequest.current;
    setDeviceFingerprintsLabel(employeeDisplayName(employee));
    setDeviceFingerprints(null);
    setDeviceFingerprintsError(null);
    setDeviceFingerprintsOpen(true);
    setDeviceFingerprintsLoading(true);
    try {
      const result = await getDeviceUserFingerprints(token, deviceId, assignmentId);
      if (deviceFingerprintRequest.current === requestId) setDeviceFingerprints(result);
    } catch (errorObject) {
      if (deviceFingerprintRequest.current === requestId) setDeviceFingerprintsError(errorObject instanceof Error ? errorObject.message : "Could not load fingerprints.");
    } finally {
      if (deviceFingerprintRequest.current === requestId) setDeviceFingerprintsLoading(false);
    }
  };

  const onSyncDeviceResource = async (
    resource: Exclude<DeviceSyncStepKey, "core" | "all">,
  ) => {
    const token = readStoredToken();
    if (!token) {
      setError("Authentication required. Please log in again.");
      return;
    }

    if (!readyForResourceSync && !device?.last_sync_at && canUpdateDevice) {
      setError("Sync the device first before syncing linked resources.");
      return;
    }

    setSyncingResourceKey(resource);
    try {
      const action =
        resource === "doors"
          ? async () => await syncAccessControlDeviceDoors(token, deviceId)
          : resource === "templates"
            ? async () =>
                await syncAccessControlDeviceTemplates(token, deviceId)
            : resource === "week-plans"
              ? async () =>
                  await syncAccessControlDeviceWeekPlans(token, deviceId)
              : resource === "users"
                ? async () => await syncHikvisionDeviceUsers(token, deviceId)
                : resource === "cards"
                  ? async () => await manageHikvisionDevice(token, deviceId, { action: "SYNC_CARDS" })
                  : async () => await syncHikvisionDeviceFingerprints(token, deviceId);

      const label =
        resource === "week-plans"
          ? "Week plans"
          : resource === "users"
            ? "Users"
            : resource === "fingerprints"
              ? "Fingerprints"
              : resource.charAt(0).toUpperCase() + resource.slice(1);

      if (resource === "users" || resource === "fingerprints") {
        setSyncStepStatus(resource, "running", `Queueing ${label.toLowerCase()} import`);
        const payload = await withTimeout(action(), env.NEXT_PUBLIC_DEVICE_BULK_ACTION_TIMEOUT_MS, `${label} import request timed out.`);
        const jobId = readJobId(payload);
        if (!jobId) throw new Error(`${label} import did not return a job ID.`);
        rememberSyncJob(resource, jobId);
        setSyncStepStatus(resource, "queued", `Import job ${jobId} was queued. Select Check status to see its result.`, jobId);
        setMessage(`${label} import queued. Completion has not yet been confirmed.`);
        setError(null);
        return;
      }

      await runSyncStep(resource, action, {
        pendingMessage: `Syncing ${label.toLowerCase()}`,
        successMessage: `${label} synced`,
        timeoutMs: env.NEXT_PUBLIC_DEVICE_ACTION_TIMEOUT_MS,
      });

      setMessage(`${label} synced successfully.`);
      setError(null);
      await fetchDeviceData();
    } catch (errorObject) {
      setSyncStepStatus(resource, "error", errorObject instanceof Error ? errorObject.message : "Import failed.");
      setError(null);
    } finally {
      setSyncingResourceKey("");
    }
  };

  const onCheckResourceJob = async (resource: DeviceSyncStepKey, jobId: string) => {
    const token = readStoredToken();
    if (!token) {
      setSyncStepStatus(resource, "error", "Authentication required. Please log in again.", jobId);
      return;
    }
    setSyncingResourceKey(resource);
    try {
      const job = await getHikvisionSyncJob(token, jobId, deviceId);
      const feedback = formatDeviceSyncJob(job, jobId);
      setSyncStepStatus(resource, feedback.state, feedback.message, jobId);
      if (feedback.state === "success") {
        void fetchDeviceData().catch(() => undefined);
      }
    } catch (errorObject) {
      const reason = errorObject instanceof Error ? errorObject.message : "Unknown error";
      const status = (errorObject as { status?: number } | null)?.status;
      if (status === 404) {
        if (jobStorageKey) {
          try {
            const stored = JSON.parse(sessionStorage.getItem(jobStorageKey) ?? "{}") as Record<string, unknown>;
            delete stored[resource];
            sessionStorage.setItem(jobStorageKey, JSON.stringify(stored));
          } catch { /* Job tracking is optional when session storage is unavailable. */ }
        }
        setSyncStepStatus(resource, "error", "The job is no longer available. Check synchronization history or start another import.");
      } else {
        setSyncStepStatus(resource, "queued", `Could not check job ${jobId}: ${reason}`, jobId);
      }
    } finally {
      setSyncingResourceKey("");
    }
  };

  const buildFingerprintCaptureSelection = React.useCallback(
    (options?: { fingerprintSlots?: FingerprintSlotSummary[] }) => {
      const selectedFingerprintId = credentialForm.fingerprint_id.trim();
      if (!selectedFingerprintId) {
        throw new Error(
          "Select the finger to capture before saving credentials.",
        );
      }

      const existingSlot = options?.fingerprintSlots?.find(
        (slot) => slot.id === selectedFingerprintId,
      );
      if (existingSlot) {
        throw new Error(
          `${existingSlot.label} is already saved for this employee. Choose another finger.`,
        );
      }

      const fingerNo = Number.parseInt(selectedFingerprintId, 10);
      if (!Number.isFinite(fingerNo) || fingerNo <= 0) {
        throw new Error("Select a valid finger position before capturing.");
      }

      return {
        fingerNo,
        fingerprintLabel:
          findFingerprintOptionById(selectedFingerprintId)?.label ??
          `Fingerprint Slot ${fingerNo}`,
      };
    },
    [credentialForm.fingerprint_id],
  );

  const saveCredentialsForEmployee = React.useCallback(
    async (
      token: string,
      employeeId: number,
      options?: { fingerprintSlots?: FingerprintSlotSummary[] },
    ) => {
      const userVerifyMode = credentialForm.user_verify_mode.trim();
      if (!userVerifyMode) {
        throw new Error(
          "Select or confirm the verify mode before saving credentials.",
        );
      }

      const allowedCredentialTypes = getAllowedCredentialTypes(userVerifyMode);
      if (!allowedCredentialTypes.size) {
        throw new Error(
          "Select a verify mode that allows this credential on this reader.",
        );
      }
      if (!allowedCredentialTypes.has(credentialForm.credential_type)) {
        throw new Error(
          "Select a credential type allowed by the saved verify mode.",
        );
      }

      if (credentialForm.credential_type === "CARD") {
        const cardNo = credentialForm.card_no.trim();
        if (!cardNo) throw new Error("Enter the card number.");
        await createEmployeeDeviceCard(token, employeeId, deviceId, {
          card_no: cardNo,
          user_verify_mode: userVerifyMode,
          sync_to_device: true,
        });
        return;
      }
      if (isPasswordCredential) {
        const pinPassword = credentialForm.pin_password.trim();
        if (!pinPassword) {
          throw new Error(
            credentialForm.credential_type === "PIN"
              ? "Enter a PIN before saving credentials."
              : "Enter a password before saving credentials.",
          );
        }

        try {
          await createEmployeeDevicePassword(token, employeeId, deviceId, {
            password: pinPassword,
            ...(userVerifyMode ? { user_verify_mode: userVerifyMode } : {}),
          });
        } catch (passwordError) {
          const status =
            typeof passwordError === "object" &&
            passwordError !== null &&
            "status" in passwordError &&
            typeof (passwordError as { status?: unknown }).status === "number"
              ? (passwordError as { status: number }).status
              : null;

          if (status === 404 || status === 409) {
            await updateEmployeeDevicePassword(token, employeeId, deviceId, {
              password: pinPassword,
              ...(userVerifyMode ? { user_verify_mode: userVerifyMode } : {}),
            });
          } else {
            throw passwordError;
          }
        }

        return;
      }

      if (isFingerprintCredential) {
        const { fingerNo } = buildFingerprintCaptureSelection(options);

        await captureEmployeeDeviceFingerprint(token, employeeId, deviceId, {
          finger_no: fingerNo,
          sync_to_device: credentialForm.sync_to_device,
        });

        const refreshedSlots = await loadFingerprintSlots(token, employeeId);
        const capturedSlot =
          refreshedSlots.find(
            (slot) => slot.slotNo === fingerNo || slot.id === String(fingerNo),
          ) ?? null;

        if (!capturedSlot) {
          throw new Error(
            "Fingerprint capture completed, but the saved fingerprint record could not be confirmed. Refresh and try again.",
          );
        }

        if (credentialForm.sync_to_device) {
          const normalizedStatus = capturedSlot.status.trim().toLowerCase();
          if (
            normalizedStatus &&
            /(failed|error|denied|unauthorized)/.test(normalizedStatus)
          ) {
            throw new Error(
              `Fingerprint was captured, but device sync failed: ${capturedSlot.status}.`,
            );
          }
        }

        return;
      }

      throw new Error("Select a supported credential type to continue.");
    },
    [
      buildFingerprintCaptureSelection,
      credentialForm,
      deviceId,
      isFingerprintCredential,
      isPasswordCredential,
      loadFingerprintSlots,
    ],
  );

  const showCredentialAlert = React.useCallback(
    (title: string, message: string) => {
      setCredentialAlertState({ title, message });
    },
    [setCredentialAlertState],
  );

  const onAssignEmployee = async () => {
    const token = readStoredToken();
    if (!token) {
      setAssignEmployeeError("Authentication required. Please log in again.");
      return;
    }
    if (!selectedEmployeeId) {
      setAssignEmployeeError("Select an employee to assign.");
      return;
    }
    if (deviceUserLookup.status !== "ready" || !deviceUserChoice) return;
    if (!selectedAccessGroupId) {
      setAssignEmployeeError("Select an access group for this employee.");
      return;
    }
    if (!credentialForm.user_verify_mode.trim()) {
      setAssignEmployeeError(
        "Select a verify mode before assigning this employee to the device.",
      );
      return;
    }

    setAssigningEmployee(true);
    setAssignEmployeeError(null);
    try {
      const response = asRecord(await registerEmployeeDeviceUser(token, selectedEmployeeId, deviceId, {
        ...(deviceUserChoice.kind === "existing"
          ? { employee_no: deviceUserChoice.employeeNo, link_existing: true }
          : {}),
        access_group_id: Number(selectedAccessGroupId),
        user_verify_mode: credentialForm.user_verify_mode.trim(),
        sync_now: true,
      }));
      const result = asRecord((asRecord(response?.data) ?? response)?.result);
      setAssignedReaderResult({
        ...(asRecord(result?.assignment) ?? {}),
        device_employee_no: result?.device_employee_no ?? (deviceUserChoice.kind === "existing" ? deviceUserChoice.employeeNo : null),
      });
      setAssignedEmployeeForCredentialStep(
        getEmployeeRecordById(selectedEmployeeId),
      );
      setAssignedEmployeeDetailsSnapshot({
        accessGroupId: selectedAccessGroupId,
        userVerifyMode: credentialForm.user_verify_mode.trim(),
      });
      setMessage("Employee linked in HRMS.");
      setError(null);
      await fetchDeviceData();
    } catch (errorObject) {
      setAssignEmployeeError(
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to assign employee.",
      );
    } finally {
      setAssigningEmployee(false);
    }
  };

  const onSaveAssignedEmployeeCredentials = async () => {
    const token = readStoredToken();
    if (!token) {
      setAssignEmployeeError("Authentication required. Please log in again.");
      return;
    }
    if (!assignedEmployeeForCredentialStep) {
      setAssignEmployeeError("Assign an employee to the device first.");
      return;
    }

    const employeeId = readNumberFromRecord(assignedEmployeeForCredentialStep, [
      "resolved_employee_id",
      "id",
      "employee_id",
      "employeeId",
    ]);
    if (employeeId === null) {
      setAssignEmployeeError("This employee does not have a valid id.");
      return;
    }

    if (!includeCredentialsOnAssign) {
      setAssignEmployeeOpen(false);
      resetAssignEmployeeDialog();
      return;
    }

    if (!assignCredentialModeReady) {
      setAssignEmployeeError("Select a supported verify mode and save the assignment details before adding credentials.");
      return;
    }

    const employeeName = employeeDisplayName(assignedEmployeeForCredentialStep);
    let captureDialogState: FingerprintCaptureDialogState | null = null;

    if (includeCredentialsOnAssign && isFingerprintCredential) {
      try {
        const { fingerprintLabel } = buildFingerprintCaptureSelection({
          fingerprintSlots: assignFingerprintSlots,
        });
        captureDialogState = {
          employeeName,
          fingerprintLabel,
        };
      } catch (errorObject) {
        const message =
          errorObject instanceof Error
            ? errorObject.message
            : "Select the finger to capture before saving credentials.";
        setAssignEmployeeError(message);
        showCredentialAlert("Fingerprint capture unavailable", message);
        return;
      }
    }

    setSavingCredentials(true);
    setAssignEmployeeError(null);
    try {
      if (captureDialogState) {
        setFingerprintCaptureDialogState(captureDialogState);
      }

      await saveCredentialsForEmployee(token, employeeId, {
        fingerprintSlots: assignFingerprintSlots,
      });

      setMessage(
        "Employee assigned to device and credentials saved successfully.",
      );
      setError(null);
      setAssignEmployeeOpen(false);
      resetAssignEmployeeDialog();
      await fetchDeviceData();
    } catch (errorObject) {
      const message =
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to save device credentials.";
      setAssignEmployeeError(message);
      showCredentialAlert("Fingerprint capture failed", message);
    } finally {
      setSavingCredentials(false);
      setFingerprintCaptureDialogState(null);
    }
  };

  const onUpdateAssignedEmployeeDetails = async () => {
    const token = readStoredToken();
    if (!token) {
      setAssignEmployeeError("Authentication required. Please log in again.");
      return;
    }
    if (!assignedEmployeeForCredentialStep) {
      setAssignEmployeeError("Assign an employee to the device first.");
      return;
    }

    const employeeId = readNumberFromRecord(assignedEmployeeForCredentialStep, [
      "resolved_employee_id",
      "id",
      "employee_id",
      "employeeId",
    ]);
    if (employeeId === null) {
      setAssignEmployeeError("This employee does not have a valid id.");
      return;
    }
    if (!selectedAccessGroupId) {
      setAssignEmployeeError("Select an access group for this employee.");
      return;
    }
    if (!credentialForm.user_verify_mode.trim()) {
      setAssignEmployeeError(
        "Select a verify mode before saving these assignment details.",
      );
      return;
    }

    setSavingAssignedEmployeeDetails(true);
    setAssignEmployeeError(null);
    try {
      const response = asRecord(await updateEmployeeDeviceUser(token, employeeId, deviceId, {
        access_group_id: Number(selectedAccessGroupId),
        user_verify_mode: credentialForm.user_verify_mode.trim(),
      }));
      const updated = asRecord((asRecord(response?.data) ?? response)?.assignment);
      if (updated) setAssignedReaderResult((previous) => ({ ...previous, ...updated }));
      setAssignedEmployeeDetailsSnapshot({
        accessGroupId: selectedAccessGroupId,
        userVerifyMode: credentialForm.user_verify_mode.trim(),
      });
      setEditingAssignedEmployeeDetails(false);
      setMessage("Assignment details updated successfully.");
      setError(null);
      await fetchDeviceData();
    } catch (errorObject) {
      setAssignEmployeeError(
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to update assignment details.",
      );
    } finally {
      setSavingAssignedEmployeeDetails(false);
    }
  };

  const requestManageCredentials = (employee: AdminRecord) => {
    setCredentialEmployee(employee);
    setManageCredentialsError(null);
    setCredentialForm(
      buildInitialCredentialForm(
        readStringFromRecord(employee, [
          "user_verify_mode",
          "userVerifyMode",
        ]) ?? DEFAULT_READER_VERIFY_MODE,
      ),
    );
    setManageCredentialsOpen(true);
  };

  const manageAllowedCredentialTypes = React.useMemo(
    () =>
      credentialForm.user_verify_mode
        ? getAllowedCredentialTypes(credentialForm.user_verify_mode)
        : undefined,
    [credentialForm.user_verify_mode],
  );
  const manageCredentialModeReady =
    (manageAllowedCredentialTypes?.has(credentialForm.credential_type) ??
      false) &&
    Boolean(manageAllowedCredentialTypes?.size);

  React.useEffect(() => {
    if (!manageCredentialsOpen || !credentialEmployee) {
      setManageFingerprintSlots([]);
      return;
    }

    const token = readStoredToken();
    if (!token) {
      setManageFingerprintSlots([]);
      return;
    }

    const employeeId = readNumberFromRecord(credentialEmployee, [
      "resolved_employee_id",
      "id",
      "employee_id",
      "employeeId",
    ]);
    if (employeeId === null) {
      setManageFingerprintSlots([]);
      return;
    }

    let cancelled = false;
    void loadFingerprintSlots(token, employeeId)
      .then((slots) => {
        if (!cancelled) {
          setManageFingerprintSlots(slots);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setManageFingerprintSlots([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [credentialEmployee, loadFingerprintSlots, manageCredentialsOpen]);

  React.useEffect(() => {
    if (!manageCredentialsOpen || !manageAllowedCredentialTypes?.size) {
      return;
    }

    if (manageAllowedCredentialTypes.has(credentialForm.credential_type)) {
      return;
    }

    const [nextCredentialType] = Array.from(manageAllowedCredentialTypes);
    if (!nextCredentialType) {
      return;
    }

    setCredentialForm((current) => ({
      ...buildInitialCredentialForm(),
      credential_type: nextCredentialType,
      user_verify_mode: current.user_verify_mode,
    }));
  }, [
    credentialForm.credential_type,
    manageAllowedCredentialTypes,
    manageCredentialsOpen,
  ]);

  const onSaveCredentials = async () => {
    const token = readStoredToken();
    if (!token) {
      setManageCredentialsError(
        "Authentication required. Please log in again.",
      );
      return;
    }
    if (!credentialEmployee) {
      setManageCredentialsError("Select an assigned employee first.");
      return;
    }

    if (!manageCredentialModeReady) {
      setManageCredentialsError("Set a supported verify mode on the employee's device assignment before adding credentials.");
      return;
    }

    const employeeId = readNumberFromRecord(credentialEmployee, [
      "resolved_employee_id",
      "id",
      "employee_id",
      "employeeId",
    ]);
    if (employeeId === null) {
      setManageCredentialsError("This employee does not have a valid id.");
      return;
    }

    const employeeName = employeeDisplayName(credentialEmployee);
    let captureDialogState: FingerprintCaptureDialogState | null = null;

    if (isFingerprintCredential) {
      try {
        const { fingerprintLabel } = buildFingerprintCaptureSelection({
          fingerprintSlots: manageFingerprintSlots,
        });
        captureDialogState = {
          employeeName,
          fingerprintLabel,
        };
      } catch (errorObject) {
        const message =
          errorObject instanceof Error
            ? errorObject.message
            : "Select the finger to capture before saving credentials.";
        setManageCredentialsError(message);
        showCredentialAlert("Fingerprint capture unavailable", message);
        return;
      }
    }

    setSavingCredentials(true);
    setManageCredentialsError(null);
    try {
      if (captureDialogState) {
        setFingerprintCaptureDialogState(captureDialogState);
      }

      await saveCredentialsForEmployee(token, employeeId, {
        fingerprintSlots: manageFingerprintSlots,
      });

      setMessage("Device credentials updated successfully.");
      setError(null);
      setManageCredentialsOpen(false);
      setCredentialEmployee(null);
      setCredentialForm(buildInitialCredentialForm());
      await fetchDeviceData();
    } catch (errorObject) {
      const message =
        errorObject instanceof Error
          ? errorObject.message
          : "Failed to update device credentials.";
      setManageCredentialsError(message);
      showCredentialAlert("Fingerprint capture failed", message);
    } finally {
      setSavingCredentials(false);
      setFingerprintCaptureDialogState(null);
    }
  };

  const onManageFingerprintAction = async (
    action: "sync" | "resync" | "disable" | "enable" | "delete",
    fingerprintId: string,
  ) => {
    const token = readStoredToken();
    if (!token) {
      setManageCredentialsError(
        "Authentication required. Please log in again.",
      );
      return;
    }
    if (!credentialEmployee) {
      setManageCredentialsError("Select an assigned employee first.");
      return;
    }

    const employeeId = readNumberFromRecord(credentialEmployee, [
      "resolved_employee_id",
      "id",
      "employee_id",
      "employeeId",
    ]);
    if (employeeId === null) {
      setManageCredentialsError("This employee does not have a valid id.");
      return;
    }

    const fingerprintKey = `${action}:${fingerprintId}`;
    const currentSlot =
      manageFingerprintSlots.find(
        (slot) =>
          slot.id === fingerprintId ||
          slot.recordId === fingerprintId ||
          String(slot.slotNo) === fingerprintId,
      ) ?? null;
    const backendFingerprintId = currentSlot?.recordId ?? fingerprintId;
    setManageFingerprintActionKey(fingerprintKey);
    setManageCredentialsError(null);

    try {
      if (action === "disable") {
        await disableEmployeeDeviceFingerprint(
          token,
          employeeId,
          deviceId,
          backendFingerprintId,
        );
      } else if (action === "enable") {
        await enableEmployeeDeviceFingerprint(
          token,
          employeeId,
          deviceId,
          backendFingerprintId,
        );
      } else if (action === "delete") {
        await deleteEmployeeDeviceFingerprint(
          token,
          employeeId,
          deviceId,
          backendFingerprintId,
          {},
        );
      } else {
        const payload = credentialForm.user_verify_mode.trim()
          ? { user_verify_mode: credentialForm.user_verify_mode.trim() }
          : {};

        if (action === "sync") {
          await syncEmployeeDeviceFingerprint(
            token,
            employeeId,
            deviceId,
            backendFingerprintId,
            payload,
          );
        } else {
          await resyncEmployeeDeviceFingerprint(
            token,
            employeeId,
            deviceId,
            backendFingerprintId,
            payload,
          );
        }
      }

      const slots = await loadFingerprintSlots(token, employeeId);
      setManageFingerprintSlots(slots);
      const slot =
        slots.find(
          (item) =>
            item.recordId === backendFingerprintId ||
            item.id === fingerprintId ||
            (currentSlot?.slotNo !== null &&
              item.slotNo === currentSlot?.slotNo),
        ) ?? null;
      const slotLabel = slot?.label ?? currentSlot?.label ?? "Fingerprint";
      setMessage(
        action === "delete"
          ? `${slotLabel} removed successfully.`
          : `${slotLabel} ${action === "disable" ? "disabled" : action === "enable" ? "enabled" : `${action}ed`} successfully.`,
      );
      setError(null);
    } catch (errorObject) {
      const message =
        errorObject instanceof Error
          ? errorObject.message
          : action === "delete"
            ? "Failed to remove fingerprint."
            : "Failed to update fingerprint.";
      setManageCredentialsError(message);
      showCredentialAlert(
        action === "delete"
          ? "Fingerprint removal failed"
          : "Fingerprint update failed",
        message,
      );
    } finally {
      setManageFingerprintActionKey("");
    }
  };

  async function requestRemoveEmployee(employee: AdminRecord) {
    const employeeId = deviceAssignmentEmployeeId(employee);
    const token = readStoredToken();
    if (!token || employeeId === null) return;
    if (!await fluentConfirm(`Remove ${employeeDisplayName(employee)} from ${deviceName}?`, { title: "Remove from this device", confirmLabel: "Remove employee" })) return;
    setRemovingEmployeeId(employeeId);
    try {
      await removeEmployeeDeviceAssignment(token, employeeId, deviceId);
      setMessage("Employee removed from this device.");
      await fetchDeviceData();
    } catch (cause) {
      showErrorAlert(cause instanceof Error ? cause.message : "Could not remove the employee.");
    } finally { setRemovingEmployeeId(null); }
  }

  async function resyncEmployee(employeeId: number) {
    const token = readStoredToken();
    if (!token) return;
    setResyncingEmployeeId(employeeId);
    try {
      const response = asRecord(await resyncEmployeeDeviceUser(token, employeeId, deviceId));
      const assignment = asRecord((asRecord(response?.data) ?? response)?.assignment);
      setMessage(`Employee sync sent. ${readerVerificationLabel(asRecord(assignment?.reader_verification))}.`);
      await fetchDeviceData();
    } catch (cause) {
      showErrorAlert(cause instanceof Error ? cause.message : "Could not synchronize the employee.");
    } finally { setResyncingEmployeeId(null); }
  }

  const deviceSummaryRows: Array<{
    label: string;
    value: string;
    emphasize?: boolean;
  }> = [
    {
      label: "Device Name",
      value: deviceName,
      emphasize: true,
    },
    {
      label: "Device Code",
      value:
        readDisplayField(device, [
          "device_code",
          "deviceCode",
          "code",
          "device_no",
          "deviceNo",
        ]) ?? "—",
    },
    {
      label: "Serial Number",
      value:
        readDisplayField(device, [
          "device_serial_number",
          "deviceSerialNumber",
          "serial_number",
          "serialNumber",
          "serial_no",
          "serialNo",
        ]) ?? "—",
    },
    {
      label: "Device Model",
      value:
        readDisplayField(device, [
          "device_model",
          "deviceModel",
          "model",
          "model_name",
          "modelName",
        ]) ?? "—",
    },
    {
      label: "Vendor",
      value:
        readDisplayField(device, [
          "vendor_name",
          "vendorName",
          "vendor",
          "manufacturer",
        ]) ?? "—",
    },
    {
      label: "Integration Type",
      value:
        readDisplayField(device, [
          "integration_type",
          "integrationType",
          "integration",
          "protocol",
        ]) ?? "—",
    },
    {
      label: "Status",
      value: formatStatusLabel(
        readDisplayField(device, [
          "status",
          "device_status",
          "deviceStatus",
          "connection_status",
        ]),
      ),
      emphasize: true,
    },
    {
      label: "IP Address",
      value:
        readDisplayField(device, [
          "ip_address",
          "ipAddress",
          "ip",
          "host",
          "hostname",
        ]) ?? "—",
    },
    {
      label: "Branch",
      value: (() => {
        const named = readDisplayField(
          device,
          ["branch", "branch_name", "branchName"],
          ["name", "title", "branch_name", "branchName"],
        );
        if (named && !/^\d+$/.test(named)) return named;
        const id = readDisplayField(device, ["branch_id", "branchId"]);
        if (id) return named && named !== id ? named : `Branch #${id}`;
        return named ?? "—";
      })(),
    },
    {
      label: "Timezone",
      value:
        readDisplayField(device, ["timezone", "time_zone", "timeZone", "tz"]) ??
        "—",
    },
    {
      label: "Device users",
      value: String(assignedEmployees.length),
      emphasize: true,
    },
    {
      label: "Last Synced",
      value: stringifyValue(
        device?.last_synced_at ??
          device?.lastSyncedAt ??
          device?.last_sync_at ??
          device?.synced_at,
      ),
    },
  ];
  const deviceHealth = asRecord(device?.health);
  const attendanceSyncRows: DeviceField[] = [
    {
      label: "Connection",
      value: formatStatusLabel(stringifyValue(deviceHealth?.status ?? "UNKNOWN")),
      status: true,
    },
    {
      label: "Last Checked",
      value: stringifyValue(deviceHealth?.tested_at),
    },
    {
      label: "Last Successful Connection",
      value: stringifyValue(deviceHealth?.last_success_at),
    },
    {
      label: "Connection Detail",
      value: stringifyValue(deviceHealth?.message),
    },
    { label: "Heartbeat", value: stringifyValue(asRecord(attendanceSyncSnapshot?.connection)?.last_heartbeat_at ?? device?.last_heartbeat_at) },
  ];
  const deviceSync = asRecord(attendanceSyncSnapshot?.sync);
  const deviceSyncResult = asRecord(deviceSync?.last_sync_result);
  const accessSyncRows: DeviceField[] = [
    { label: "Last device sync", value: stringifyValue(deviceSync?.last_sync_at ?? device?.last_sync_at) },
    { label: "Result", value: readDisplayField(deviceSyncResult, ["message"]) ?? "—" },
    { label: "Latest attendance job", value: formatStatusLabel(readDisplayField(attendanceJob, ["status"])), status: true },
    { label: "Attendance job result", value: formatStatusLabel(readDisplayField(attendanceJob, ["result_status"])), status: true },
    { label: "Attendance records saved", value: stringifyValue(attendanceJob?.total_records_saved) },
    { label: "Attendance sync error", value: stringifyValue(attendanceJob?.error_message) },
  ];
  async function pullAttendance() {
    const token = readStoredToken();
    if (!token) return;
    const timeZone = readStringFromRecord(device ?? {}, ["timezone"]) ?? "Africa/Dar_es_Salaam";
    const options = { year: "numeric", month: "2-digit", day: "2-digit" } as const;
    let dateParts: Intl.DateTimeFormatPart[];
    try {
      dateParts = new Intl.DateTimeFormat("en-CA", { ...options, timeZone }).formatToParts();
    } catch {
      dateParts = new Intl.DateTimeFormat("en-CA", options).formatToParts();
    }
    const dateValue = ["year", "month", "day"].map((part) => dateParts.find((entry) => entry.type === part)?.value).join("-");
    const result = await fluentForm(
      [{ name: "date", label: "Attendance date", type: "date", required: true, defaultValue: dateValue }],
      { title: "Pull attendance records", confirmLabel: "Queue sync" },
    );
    if (!result?.date) return;
    setAttendanceSyncing(true);
    try {
      const queued = asRecord(await syncHikvisionAttendanceByDate(token, deviceId, { date: result.date }));
      setMessage(readDisplayField(queued, ["message"]) ?? "Attendance sync queued.");
      await fetchDeviceData();
    } catch (cause) {
      showErrorAlert(cause instanceof Error ? cause.message : "Attendance sync failed.");
    } finally { setAttendanceSyncing(false); }
  }

  async function retryAttendance() {
    const token = readStoredToken();
    const startTime = readDisplayField(attendanceJob, ["sync_start_time"]);
    const endTime = readDisplayField(attendanceJob, ["sync_end_time"]);
    if (!token || !startTime || !endTime) return;
    setAttendanceSyncing(true);
    try {
      const request = {
        startTime,
        endTime,
        employeeNo: readDisplayField(attendanceJob, ["employee_no"]) ?? undefined,
        maxResults: readNumberFromRecord(attendanceJob ?? {}, ["max_results"]) ?? undefined,
      };
      const queued = asRecord(await syncHikvisionAttendance(token, deviceId, request));
      setMessage(readDisplayField(queued, ["message"]) ?? "Attendance sync queued.");
      await fetchDeviceData();
    } catch (cause) {
      showErrorAlert(cause instanceof Error ? cause.message : "Attendance retry failed.");
    } finally { setAttendanceSyncing(false); }
  }

  async function manageRestart(restart: boolean) {
    const token = readStoredToken();
    if (!token) return;
    if (restart && !await fluentConfirm(
      `Restart ${deviceName}? The device may be briefly unavailable while it starts up.`,
      { title: "Restart device", confirmLabel: "Restart device" },
    )) return;
    setRestartBusy(true);
    try {
      const result = asRecord(await manageHikvisionDevice(token, deviceId, { action: restart ? "RESTART" : "CHECK_RESTART" }));
      if (restart) {
        if (result?.accepted !== true) throw new Error("The device did not confirm the restart request.");
        setMessage("Device accepted the restart command. Test the connection after it comes back online.");
      } else {
        setRestartSupported(result?.supported === true);
      }
    } catch (cause) {
      showErrorAlert(cause instanceof Error ? cause.message : "Could not complete device maintenance.");
    } finally { setRestartBusy(false); }
  }

  async function removeDevice() {
    const token = readStoredToken();
    if (!token) return;
    const typed = await fluentPrompt(`Type ${deviceName} to confirm removal.`, "", { title: "Delete device", confirmLabel: "Delete device" });
    if (typed?.trim().toLowerCase() !== deviceName.trim().toLowerCase()) return;
    setDeletingDevice(true);
    try {
      await deleteAttendanceResourceById(token, "devices", deviceId);
      router.push("/dashboard/access-control/devices");
    } catch (cause) {
      showErrorAlert(cause instanceof Error ? cause.message : "Could not delete the device.");
    } finally { setDeletingDevice(false); }
  }

  const syncSteps: { id: Exclude<DeviceSyncStepKey, "all">; label: string; visible: boolean }[] = [
    { id: "core", label: "Device information", visible: isHikvision && canUpdateDevice },
    { id: "doors", label: "Doors", visible: doorInventoryEnabled && supportsLiveOperations && allows("access_doors:update") },
    { id: "templates", label: "Schedule templates", visible: supportsLiveOperations && allows("access_schedule_templates:update") },
    { id: "week-plans", label: "Week plans", visible: supportsLiveOperations && allows("access_week_plans:update") },
    { id: "users", label: "Device users", visible: supportsLiveOperations && canSync },
    { id: "fingerprints", label: "Fingerprints", visible: supportsLiveOperations && canSync },
    { id: "cards", label: "Access cards", visible: supportsLiveOperations && canSync },
  ];
  const visibleSyncSteps = syncSteps.filter((step) => step.visible);
  const allowResourceSync = readyForResourceSync || Boolean(device?.last_sync_at) || !canUpdateDevice;
  const attendanceJobState = readDisplayField(attendanceJob, ["status"])?.toLowerCase();
  const attendanceResult = readDisplayField(attendanceJob, ["result_status"])?.toLowerCase();
  const canRetryAttendance = (attendanceJobState === "failed" || attendanceResult === "partial" || attendanceResult === "failed")
    && Boolean(attendanceJob?.sync_start_time && attendanceJob?.sync_end_time);

  const deviceMetaLine = [
    readDisplayField(device, ["device_code", "deviceCode", "code"]),
    readDisplayField(device, ["ip_address", "ipAddress", "ip"]),
    readDisplayField(device, ["device_model", "deviceModel", "model"]),
  ]
    .filter(Boolean)
    .join(" · ");

  const deviceStatusLabel = formatStatusLabel(
    readDisplayField(device, ["status", "device_status", "deviceStatus"]),
  );

  return (
    <PageShell className="overflow-hidden" spacing="tight-top">
      <PageShellHeader
        withTabs
        dense
        title={deviceName}
        icon={FingerprintIcon}
        titleAddon={
          deviceStatusLabel !== "—" ? (
            <span className="ms-1.5"><RecordStatusTag status={deviceStatusLabel} label={deviceStatusLabel} tone={deviceStatusTone(deviceStatusLabel)} /></span>
          ) : null
        }
        description={deviceMetaLine || undefined}
        actions={
          <>
            {canOpenAccessControlDevices ? (
              <Link
                href="/dashboard/access-control/devices"
                aria-label="Devices"
                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground transition hover:text-primary"
              >
                <ArrowLeftIcon className="h-4 w-4" />
                <span className="hidden @2xl/main:inline">Devices</span>
              </Link>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="!size-8 !min-w-8 !p-0"
              onClick={() => void fetchDeviceData()}
              disabled={loading}
              aria-label="Refresh"
              title="Refresh device"
            >
              <ArrowClockwise16Regular className={loading ? "animate-spin" : undefined} />
            </Button>
          </>
        }
      />
      {device && <PageShellTabs
        ariaLabel="Device sections"
        idPrefix="attendance-device"
        dense
        active={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: "details", label: "Overview" },
          { id: "settings", label: "Settings & operations" },
          ...(canViewAccess ? [{ id: "access" as const, label: "Access control" }] : []),
          { id: "employees", label: "Employees & credentials", count: assignedEmployees.length },
          ...(canViewAttendance ? [{ id: "attendance" as const, label: "Attendance" }] : []),
          ...(visibleSyncSteps.length || canReadReconciliation ? [{ id: "sync" as const, label: "Synchronization" }] : []),
          ...(canSync ? [{ id: "logs" as const, label: "Logs & history" }] : []),
        ]}
      />}
      {error ? (
        <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700 sm:px-6 dark:border-rose-900/60 dark:bg-rose-950/25 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      {!device && loading && <PageShellBody><ProfileLoadingState label="Loading device…" /></PageShellBody>}
      {device && <PageShellBody
        idPrefix="attendance-device"
        tabId={activeTab}
        flush={
          activeTab === "access" ||
          activeTab === "attendance" ||
          activeTab === "logs" ||
          activeTab === "employees"
        }
      >
        {activeTab === "details" ? (
          <div className="flex flex-col gap-6">
            <DeviceFieldList
              title="Device details"
              fields={deviceSummaryRows.filter((row) => row.label !== "Device Name" && row.label !== "Status")}
            />
            <div className="grid gap-6 border-t border-border pt-6 lg:grid-cols-2">
              <DeviceFieldList title="Connection" fields={attendanceSyncRows} />
              <DeviceFieldList title="Synchronization" fields={accessSyncRows} />
            </div>
          </div>
        ) : null}

        {activeTab === "settings" && (
          <div className="flex flex-col gap-6">
            <DeviceFieldList
              title="Network and communication"
              actions={canUpdateDevice && <Button variant="outline" size="sm" onClick={() => setEditingDevice(true)}><PencilIcon className="size-4" aria-hidden="true" />Edit settings</Button>}
              fields={[
                ["IP address", "ip_address"], ["Port", "port"], ["Protocol", "protocol"],
                ["API authentication", "auth_type"], ["API username", "api_username"],
                ["Sync mode", "sync_mode"], ["Location", "location_description"],
                ["Firmware", "firmware_version"], ["MAC address", "mac_address"], ["Device type", "device_type"],
              ].map(([label, key]) => ({ label, value: readDisplayField(device, [key]) ?? "—" }))}
            />
            <section className="space-y-3 border-t border-border pt-6">
              <h2 className="text-sm font-semibold text-foreground">Device operations</h2>
              <div className="flex flex-wrap gap-2">
                {canUpdateDevice && <Button variant="outline" disabled={testingConnection} onClick={() => void onTestConnection()}>{testingConnection ? "Testing…" : "Test connection"}</Button>}
                {supportsLiveOperations && canUpdateDevice && canSync && (
                  <Button variant="outline" disabled={restartBusy} onClick={() => void manageRestart(restartSupported === true)}>
                    {restartSupported === true ? "Restart device" : "Check restart support"}
                  </Button>
                )}
                {allows("attendance_devices:delete") && <Button variant="outline" className="enabled:!text-destructive" disabled={deletingDevice} onClick={() => void removeDevice()}><Trash2Icon className="size-4" aria-hidden="true" />Delete device</Button>}
              </div>
              {restartSupported === false && <p role="status" className="text-sm text-muted-foreground">This device did not advertise remote restart support.</p>}
            </section>
            {canConfigureReconciliation && isHikvision && <DeviceReconciliationSettings deviceId={deviceId} />}
          </div>
        )}
        {activeTab === "access" && canViewAccess && (
          <DeviceAccessSettings
            deviceId={deviceId}
            deviceName={deviceName}
            allows={allows}
            showDoors={canReadDoors}
            doorImport={canReadDoors && supportsLiveOperations && allows("access_doors:update") ? {
              run: () => onSyncDeviceResource("doors"),
              disabled: !allowResourceSync || Boolean(syncingResourceKey) || syncingId.length > 0,
              busy: syncingResourceKey === "doors",
              error: deviceSyncStatus.doors?.state === "error" ? deviceSyncStatus.doors.message : undefined,
            } : undefined}
            hikvision={isHikvision}
            active={isActive}
            onChanged={() => { setSetupPreview(null); void fetchDeviceData() }}
            setupReview={canPreviewSetup ? {
              run: onPreviewSetup,
              loading: setupPreviewLoading,
              error: setupPreviewError,
              preview: setupPreview,
            } : undefined}
          />
        )}

        {activeTab === "employees" && showCredentialInventory && allows("employee_access_credentials:read") ? (
          <AccessControlActivityView
            section="access-credentials"
            deviceId={Number(deviceId)}
            heading="Biometric Access"
            toolbarActions={[{
              id: "back",
              label: "Back to employees",
              icon: <ArrowLeftIcon className="size-4" aria-hidden="true" />,
              onClick: () => setShowCredentialInventory(false),
              showFrom: "medium",
            }]}
          />
        ) : activeTab === "employees" ? (
          <div className="min-w-0">
            <PageShellToolbar
              summary={<span className="inline-flex flex-wrap items-center gap-1">{linkedEmployeeCount} linked · {assignedEmployees.length - linkedEmployeeCount} not linked
                    {(employeeSearch.trim() || employeeLinkFilter !== "all") && ` · ${filteredAssignedEmployees.length} shown`}
                    {assignedEmployees.length > linkedEmployeeCount && (
                      <DeviceHelpTip label="About unlinked reader users">Link imported reader users to HRMS to manage their access.</DeviceHelpTip>
                    )}</span>}
              search={
                <FluentSearchBox
                  size="small"
                  aria-label="Search device employees"
                  className="w-full !max-w-none"
                  placeholder="Name, HRMS or device number…"
                  value={employeeSearch}
                  onChange={(_event, data) => setEmployeeSearch(data.value)}
                />
              }
              filters={
                <PageShellField label="HR link">
                  <FluentSelect
                    ariaLabel="Filter employees by HR link"
                    size="small"
                    className="w-full"
                    value={employeeLinkFilter}
                    onChange={(value) => setEmployeeLinkFilter(value as "all" | "linked" | "unlinked")}
                    options={[
                      { value: "all", label: "All users" },
                      { value: "linked", label: "Linked to HR" },
                      { value: "unlinked", label: "Not linked to HR" },
                    ]}
                  />
                </PageShellField>
              }
              activeFilters={employeeLinkFilter === "all" ? [] : [{
                key: "link",
                label: employeeLinkFilter === "linked" ? "HR link: Linked to HR" : "HR link: Not linked to HR",
                clear: () => setEmployeeLinkFilter("all"),
              }]}
              actions={[
                ...(allows("employee_access_credentials:read")
                  ? [{
                      id: "biometric",
                      label: "Biometric Access",
                      icon: <FingerprintIcon className="size-4" aria-hidden="true" />,
                      onClick: () => setShowCredentialInventory(true),
                      showFrom: "extra-wide" as const,
                    }]
                  : []),
                ...(canSync && isHikvision
                  ? [{
                      id: "identities",
                      label: identityReviewLoading ? "Checking device…" : "Check identities",
                      icon: <ScanFaceIcon className="size-4" aria-hidden="true" />,
                      disabled: identityReviewLoading,
                      title: "Compare the device’s current users with HRMS. Past attendance is not checked.",
                      ariaLabel: "Check device identity differences",
                      showFrom: "extra-wide" as const,
                      onClick: async () => {
                        const token = readStoredToken();
                        if (!token) { setIdentityReviewError("Please sign in again."); return; }
                        setIdentityReviewLoading(true); setIdentityReviewError(null); setIdentityReview(null);
                        try { setIdentityReview(await reviewAttendanceDeviceIdentities(token, deviceId)); }
                        catch (errorObject) { setIdentityReviewError(errorObject instanceof Error ? errorObject.message : "Unable to check device identities."); }
                        finally { setIdentityReviewLoading(false); }
                      },
                    }]
                  : []),
                ...(canManageEmployeeAccess
                  ? [{
                      id: "manage",
                      label: "Manage access",
                      icon: <ShieldCheckIcon className="size-4" aria-hidden="true" />,
                      onClick: () => setManageAccessOpen(true),
                      showFrom: "medium" as const,
                    }]
                  : []),
                {
                  id: "enroll",
                  label: "Advanced enrollment",
                  icon: <PlusIcon className="size-4" aria-hidden="true" />,
                  disabled: !canAssignEmployees,
                  primary: true,
                  onClick: () => setAssignEmployeeOpen(true),
                },
              ]}
            />
            <ManageEmployeeAccessButton
              entry={{ device: { id: Number(deviceId), label: deviceName } }}
              open={manageAccessOpen}
              onOpenChange={setManageAccessOpen}
              onChanged={() => void fetchDeviceData()}
            />
            {employeesError ? (
              <p role="alert" className="border-b border-border px-4 py-2 text-sm text-destructive sm:px-6">{employeesError}</p>
            ) : null}
            {canSync && isHikvision && (identityReviewError || identityReview) ? (
              <section aria-label="Device identity differences" className="border-b border-border">
                {identityReviewError && <p role="alert" className="px-4 py-2 text-sm text-destructive sm:px-6">{identityReviewError}</p>}
                {identityReview && (
                  <ResizableTable<AttendanceDeviceIdentityReview["rows"][number]>
                    title="Identity differences"
                    data={identityReview.rows.filter((row) => row.status !== "MATCH")}
                    getRowId={(row) => row.device_employee_no}
                    itemsPerPage={50}
                    storageKey="device-records:identity-differences"
                    compact
                    modern
                    fluent
                    wrapCells
                    showSort={false}
                    showExport={false}
                    emptyContent="Every device user matches HRMS."
                    toolbarStart={
                      <p className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{identityReview.rows.filter((row) => row.status !== "MATCH").length} of {identityReview.total} users need review.</span>{" "}
                        Attendance is not automatically held by this check.
                      </p>
                    }
                    className="[&>div:last-child]:mb-0"
                    toolbarClassName="mb-0 border-b border-border bg-amber-50/60 px-4 py-2 sm:px-6 dark:bg-amber-950/20"
                    frameClassName="rounded-none border-0 shadow-none"
                    columns={[
                      { key: "device_no", label: "Device number", defaultWidth: 130, sortable: false, render: (row) => <span className="tabular-nums">{row.device_employee_no}</span> },
                      { key: "device_name", label: "Device name", defaultWidth: 180, sortable: false, render: (row) => row.device_name || "Name unavailable" },
                      { key: "employee", label: "Linked HR employee", defaultWidth: 220, sortable: false, render: (row) => <>{row.employee_name || "No linked employee"}{row.employee_no ? ` (${row.employee_no})` : ""}</> },
                      { key: "result", label: "Result", defaultWidth: 150, sortable: false, render: (row) => <DeviceStatusTag value={row.status} /> },
                      {
                        key: "actions",
                        label: "Action",
                        defaultWidth: 280,
                        sortable: false,
                        render: (row) => row.employee_id && canPerformPermission(actor.permissionLabels, "employee_device_assignments:update") ? (
                          <div className="flex flex-wrap justify-end gap-1">
                            {row.device_name && row.employee_name ? <Button variant="ghost" size="sm" disabled={identityReviewLoading} onClick={() => void correctDeviceName(row)}>Use HRMS name on device</Button> : null}
                            <Button variant="ghost" size="sm" className="enabled:!text-destructive" disabled={identityReviewLoading} onClick={() => void unlinkDeviceUser(row)}>Unlink from HRMS</Button>
                          </div>
                        ) : null,
                      },
                    ]}
                  />
                )}
              </section>
            ) : null}
            <ResizableTable<AdminRecord>
              title="Device employees"
              data={filteredAssignedEmployees}
              getRowId={(emp, index) => String(readNumberFromRecord(emp, ["id"]) ?? index)}
              itemsPerPage={50}
              storageKey="device-records:device-employees"
              compact
              modern
              fluent
              wrapCells
              showSort={false}
              showExport={false}
              className="[&>div:last-child]:mb-2 [&>div:last-child:not(:has(table))]:px-4 sm:[&>div:last-child:not(:has(table))]:px-6"
              frameClassName="rounded-none border-0 shadow-none"
              emptyContent={
                <span className="flex flex-col items-center gap-2 py-4">
                  <span className="text-sm font-medium text-foreground">
                    {assignedEmployees.length === 0 ? "No employees on this device yet" : "No matches for your search"}
                  </span>
                  {assignedEmployees.length === 0 && canAssignEmployees ? (
                    <Button variant="outline" size="sm" onClick={() => setAssignEmployeeOpen(true)}>
                      <PlusIcon className="size-4" aria-hidden="true" />
                      Assign employee
                    </Button>
                  ) : null}
                </span>
              }
              showToolbar={false}
              fillHeight
              pinFirstColumn
              columns={[
                {
                  key: "employee",
                  label: "Employee",
                  defaultWidth: 200,
                  sortable: false,
                  render: (emp) => <span className="font-medium text-foreground">{employeeDisplayName(emp)}</span>,
                },
                {
                  key: "hrms_no",
                  label: "HRMS No.",
                  defaultWidth: 120,
                  sortable: false,
                  render: (emp) => <span className="tabular-nums">{readStringFromRecord(emp, ["hrms_employee_no", "hrmsEmployeeNo"]) ?? "—"}</span>,
                },
                {
                  key: "device_no",
                  label: "Device user No.",
                  defaultWidth: 130,
                  sortable: false,
                  render: (emp) => <span className="tabular-nums">{readDeviceEmployeeNumber(emp) ?? "—"}</span>,
                },
                {
                  key: "hr_link",
                  label: "HR link",
                  defaultWidth: 110,
                  sortable: false,
                  render: (emp) => deviceAssignmentEmployeeId(emp) !== null
                    ? <RecordStatusTag status="Linked" tone="success" />
                    : <RecordStatusTag status="Not linked" tone="warning" />,
                },
                {
                  key: "verification",
                  label: "Reader verification",
                  defaultWidth: 200,
                  sortable: false,
                  render: (emp) => {
                    const verification = asRecord(emp.reader_verification);
                    const verificationTime = readStringFromRecord(verification ?? {}, ["checked_at"]);
                    const verificationDifferences = Array.isArray(verification?.differences)
                      ? verification.differences.filter((item): item is string => typeof item === "string").join(", ")
                      : "";
                    return (
                      <div className="flex flex-col items-start gap-0.5 py-1">
                        <RecordStatusTag
                          status={readerVerificationLabel(verification)}
                          label={readerVerificationLabel(verification)}
                          tone={verification?.status === "VERIFIED" ? "success" : "warning"}
                        />
                        {verificationTime && <span className="text-xs text-muted-foreground">{formatDateTime(verificationTime)}</span>}
                        {verificationDifferences && <span className="text-xs text-muted-foreground">{verificationDifferences}</span>}
                      </div>
                    );
                  },
                },
                {
                  key: "assigned",
                  label: "Assigned",
                  defaultWidth: 170,
                  sortable: false,
                  render: (emp) => stringifyValue(emp.created_at ?? emp.assigned_at ?? emp.updated_at),
                },
                {
                  key: "actions",
                  label: "Actions",
                  defaultWidth: 270,
                  sortable: false,
                  render: (emp) => {
                    const linkedEmployeeId = deviceAssignmentEmployeeId(emp);
                    const linked = linkedEmployeeId !== null;
                    const name = employeeDisplayName(emp);
                    const deviceEmployeeNo = readDeviceEmployeeNumber(emp) ?? "—";
                    const hrmsEmployeeNo = readStringFromRecord(emp, ["hrms_employee_no", "hrmsEmployeeNo"]) ?? "—";
                    return (
                      <div className="ms-auto flex flex-wrap items-center justify-end gap-1">
                        <ManageEmployeeAccessButton entry={{
                          device: { id: Number(deviceId), label: deviceName },
                          employee: linkedEmployeeId ? { id: linkedEmployeeId, label: name, number: hrmsEmployeeNo === "—" ? undefined : hrmsEmployeeNo } : undefined,
                          readerNumber: !linked && deviceEmployeeNo !== "—" ? deviceEmployeeNo : undefined,
                          readerUserName: !linked && name !== "Unknown employee" ? name : undefined,
                          tab: linked ? "current" : "add",
                        }} label={linked ? "Manage access for " + name : "Link reader user " + name} iconOnly onChanged={() => void fetchDeviceData()} />
                        {canViewDeviceFingerprints && (
                          <Button
                            appearance="subtle"
                            size="icon-lg"
                            aria-label="View imported fingerprints"
                            title="View imported fingerprints"
                            icon={<FingerprintIcon className="size-4" aria-hidden="true" />}
                            onClick={() => void openDeviceFingerprints(emp)}
                          />
                        )}
                        {supportsLiveOperations && canManageDeviceCredentials && linkedEmployeeId !== null && (
                          <Button
                            appearance="subtle"
                            size="icon-lg"
                            aria-label={resyncingEmployeeId === linkedEmployeeId ? "Syncing user" : "Sync user"}
                            title="Sync user"
                            aria-busy={resyncingEmployeeId === linkedEmployeeId}
                            icon={<RefreshCwIcon className={cn("size-4", resyncingEmployeeId === linkedEmployeeId && "motion-safe:animate-spin")} aria-hidden="true" />}
                            disabled={resyncingEmployeeId !== null}
                            onClick={() => void resyncEmployee(linkedEmployeeId)}
                          />
                        )}
                        {supportsLiveOperations && canManageDeviceCredentials && (
                          <Button
                            appearance="subtle"
                            size="icon-lg"
                            aria-label="Manage credentials"
                            title="Manage credentials"
                            icon={<KeyRoundIcon className="size-4" aria-hidden="true" />}
                            disabled={!linked}
                            onClick={() => requestManageCredentials(emp)}
                          />
                        )}
                        <Button
                          appearance="subtle"
                          size="icon-lg"
                          aria-label="Access history"
                          title="Access history"
                          icon={<HistoryIcon className="size-4" aria-hidden="true" />}
                          disabled={!linked || !canSync}
                          onClick={() => void openEmployeeAuditLogs(emp)}
                        />
                        <Button
                          appearance="subtle"
                          size="icon-lg"
                          className="enabled:!text-destructive enabled:hover:!bg-destructive/10"
                          aria-label="Remove employee"
                          title="Remove employee"
                          icon={<Trash2Icon className="size-4" aria-hidden="true" />}
                          disabled={!linked || !canRemoveEmployee || removingEmployeeId !== null}
                          onClick={() => void requestRemoveEmployee(emp)}
                        />
                      </div>
                    );
                  },
                },
              ] satisfies Column<AdminRecord>[]}
            />
          </div>
        ) : null}

        {activeTab === "attendance" && canViewAttendance && <DeviceAttendanceRecords deviceId={deviceId} />}

        {activeTab === "sync" ? (
          <div className="space-y-5">
            <div className="divide-y divide-border">
            {visibleSyncSteps.map(({ id: step, label }) => {
              const status = deviceSyncStatus[step] ?? {
                state: "idle" as DeviceSyncStepState,
                message: "Not started.",
              };
              const tone =
                status.state === "success"
                  ? "text-emerald-700 dark:text-emerald-300"
                  : status.state === "error"
                    ? "text-destructive"
                    : status.state === "running" || status.state === "queued"
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-muted-foreground";

              return (
                <div
                  key={step}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {label}
                    </p>
                    <p className={cn("text-xs", tone)}>
                      {status.message ??
                        (status.state === "idle"
                          ? "Not started"
                          : status.state)}
                    </p>
                  </div>
                  {step === "core" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      disabled={syncingId.length > 0}
                      onClick={() => void onSyncDevice()}
                    >
                      {syncingId.length > 0 ? "Syncing…" : "Sync device"}
                    </Button>
                  ) : status.jobId ? (
                    <div className="flex shrink-0 gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={syncingResourceKey === step}
                        onClick={() => void onCheckResourceJob(step, status.jobId!)}
                      >
                        {syncingResourceKey === step ? "Checking…" : "Check status"}
                      </Button>
                      {status.state !== "queued" && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!allowResourceSync || Boolean(syncingResourceKey) || syncingId.length > 0}
                          onClick={() => void onSyncDeviceResource(step)}
                        >
                          {status.state === "error" ? "Retry" : "Import again"}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      disabled={
                        !allowResourceSync ||
                        Boolean(syncingResourceKey) ||
                        syncingId.length > 0
                      }
                      onClick={() => void onSyncDeviceResource(step)}
                    >
                      {status.state === "error" ? "Retry" : "Import"}
                    </Button>
                  )}
                </div>
              );
            })}
            {supportsLiveOperations && canSync && <>
              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium">Users and credentials</p>
                  <p className={cn("text-xs", deviceSyncStatus.all.state === "error" ? "text-destructive" : "text-muted-foreground")} role="status">
                    {deviceSyncStatus.all.message ?? "Import device users, fingerprints, and cards together."}
                  </p>
                </div>
                {deviceSyncStatus.all.state === "queued" && deviceSyncStatus.all.jobId ? (
                  <Button variant="outline" size="sm" disabled={Boolean(syncingResourceKey)} onClick={() => void onCheckResourceJob("all", deviceSyncStatus.all.jobId!)}>Check status</Button>
                ) : (
                  <Button variant="outline" size="sm" disabled={Boolean(syncingResourceKey)} onClick={() => void onManageHikvisionDevice()}>{deviceSyncStatus.all.state === "running" ? "Starting…" : "Import all"}</Button>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium">Attendance</p>
                  <p className="text-xs text-muted-foreground">
                    {attendanceJobState ? `Latest job: ${formatStatusLabel(attendanceJobState)}` : "Pull records for a selected date."}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canRetryAttendance && <Button variant="outline" size="sm" disabled={attendanceSyncing} onClick={() => void retryAttendance()}>Retry attendance sync</Button>}
                  <Button variant="outline" size="sm" disabled={attendanceSyncing} onClick={() => void pullAttendance()}>{attendanceSyncing ? "Queueing…" : "Pull attendance"}</Button>
                </div>
              </div>
            </>}
            </div>
            {canReadReconciliation && <DeviceReconciliationOperations deviceId={deviceId} canInspect={canSync}
              canRetry={canConfigureReconciliation} canRetryCredential={allows("employee_access_credentials:update")} />}
          </div>
        ) : null}
        {activeTab === "logs" && canSync && <DeviceActivity deviceId={deviceId} hikvision={isHikvision} />}
      </PageShellBody>}
      {device && editingDevice && canUpdateDevice && <DeviceConfigurationDrawer device={device} deviceId={deviceId}
        onClose={() => setEditingDevice(false)} onSaved={(notice) => { setEditingDevice(false); setRestartSupported(null); setMessage(notice); void fetchDeviceData() }} />}

      <AppDrawer
        open={assignEmployeeOpen && Boolean(device) && canAssignEmployees}
        onOpenChange={(open) => {
          setAssignEmployeeOpen(open);
          if (!open) {
            resetAssignEmployeeDialog();
          }
        }}
        size="md"
        busy={assigningEmployee || savingCredentials}
        icon={<PlusIcon />}
        title="Assign Employee To Device"
        description="Credentials can be added after the assignment."
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setAssignEmployeeOpen(false);
                resetAssignEmployeeDialog();
              }}
            >
              {assignedEmployeeForCredentialStep ? "Close" : "Cancel"}
            </Button>
            <Button
              onClick={() =>
                void (assignedEmployeeForCredentialStep
                  ? onSaveAssignedEmployeeCredentials()
                  : onAssignEmployee())
              }
              disabled={
                assignedEmployeeForCredentialStep
                  ? savingCredentials || (includeCredentialsOnAssign && (!assignCredentialModeReady || (isFingerprintCredential && !canCaptureFingerprint(assignCredentialModeReady, credentialForm.fingerprint_id, assignFingerprintSlots.map((slot) => slot.slotNo !== null ? String(slot.slotNo) : slot.id)))))
                  : assigningEmployee ||
                    deviceUserLookup.status !== "ready" ||
                    !deviceUserChoice ||
                    !selectedEmployeeId ||
                    !selectedAccessGroupId ||
                    !credentialForm.user_verify_mode
              }
            >
              {assignedEmployeeForCredentialStep ? (
                savingCredentials ? (
                  <UmojaLoader variant="action" label="Saving..." />
                ) : includeCredentialsOnAssign && isFingerprintCredential ? (
                  "Save & Capture Fingerprint"
                ) : includeCredentialsOnAssign ? (
                  "Save Credentials"
                ) : (
                  "Done"
                )
              ) : assigningEmployee ? (
                "Assigning..."
              ) : (
                "Assign To Device"
              )}
            </Button>
          </>
        }
      >
          <div className="grid gap-4">
            {assignEmployeeError ? (
              <ProfileNotice tone="danger">{assignEmployeeError}</ProfileNotice>
            ) : null}
            {!assignedEmployeeForCredentialStep ? (
              <>
                <div className="grid gap-1">
                  <span className="text-sm font-medium text-foreground">
                    Employee
                  </span>
                  <div className="relative">
                    <button
                      type="button"
                      className="flex h-8 w-full items-center justify-between rounded-md border border-input bg-background px-3 text-left text-sm outline-none transition hover:bg-muted/40 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
                        disabled={assigningEmployee}
                      onClick={() =>
                        setAssignEmployeePickerOpen((current) => !current)
                      }
                      aria-expanded={assignEmployeePickerOpen}
                    >
                      <span
                        className={
                          selectedEmployeeId
                            ? "text-foreground"
                            : "text-muted-foreground"
                        }
                      >
                        {selectedAssignableEmployeeLabel}
                      </span>
                      <span className="text-xs text-muted-foreground" aria-hidden="true">
                        {assignEmployeePickerOpen ? "▲" : "▼"}
                      </span>
                    </button>
                    {assignEmployeePickerOpen ? (
                      <div className="absolute left-0 right-0 top-[calc(100%+0.25rem)] z-20 rounded-md border border-border bg-popover p-2 shadow-lg">
                        <FluentSearchBox
                          aria-label="Search employees"
                          className="w-full"
                          placeholder="Search employees by number or name"
                          value={assignEmployeeSearch}
                          onChange={(_event, data) =>
                            setAssignEmployeeSearch(data.value)
                          }
                          autoFocus
                        />
                        <div className="mt-2 max-h-56 overflow-y-auto">
                          {filteredAssignableEmployees.length ? (
                            filteredAssignableEmployees.map(
                              (employee, index) => {
                                const employeeId = readNumberFromRecord(
                                  employee,
                                  ["id", "employee_id", "employeeId"],
                                );
                                if (employeeId === null) return null;
                                const employeeNo = readEmployeeNumber(employee) ?? "-";

                                return (
                                  <button
                                    key={`assign-employee-${employeeId}-${index}`}
                                    type="button"
                                    className={cn(
                                      "flex w-full items-start justify-between gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-muted/60",
                                      selectedEmployeeId === String(employeeId) && "bg-primary/10",
                                    )}
                                    onClick={() => {
                                      const nextEmployeeId = String(employeeId);
                                      if (nextEmployeeId !== selectedEmployeeId) {
                                        setDeviceUserNumberInput("");
                                        lookUpDeviceUsers("");
                                        setSelectedEmployeeId(nextEmployeeId);
                                      }
                                      setAssignEmployeePickerOpen(false);
                                    }}
                                  >
                                    <span className="text-foreground">
                                      {employeeDisplayName(employee)}
                                    </span>
                                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                                      {employeeNo}
                                    </span>
                                  </button>
                                );
                              },
                            )
                          ) : (
                            <p className="px-3 py-3 text-sm text-muted-foreground">
                              {assignableEmployees.length === 0
                                ? "No active, unassigned employees are available for this device."
                                : "No active, unassigned employees matched your search."}
                            </p>
                          )}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
                <label className="grid gap-1">
                  <span className="text-sm font-medium text-foreground">
                    Access group
                  </span>
                  <FluentSelect
                    ariaLabel="Access Group"
                    className="w-full"
                    placeholder="Select access group"
                    value={selectedAccessGroupId}
                    onChange={setSelectedAccessGroupId}
                    options={[
                      { value: "", label: "Select access group" },
                      ...accessGroupOptions.map((group) => ({
                        value: group.id,
                        label: group.label,
                      })),
                    ]}
                  />
                </label>
                <div className="grid gap-2">
                  <label htmlFor="device-user-number" className="text-sm font-medium text-foreground">Find by device user number</label>
                  <div className="flex gap-2">
                    <Input id="device-user-number" value={deviceUserNumberInput} maxLength={100} className="min-w-0 flex-1"
                      disabled={!selectedEmployeeId || assigningEmployee}
                      onChange={(event) => setDeviceUserNumberInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && deviceUserNumberInput.trim()) {
                          event.preventDefault();
                          lookUpDeviceUsers(deviceUserNumberInput.trim());
                        }
                      }} />
                    <Button variant="outline" size="sm" disabled={!selectedEmployeeId || !deviceUserNumberInput.trim() || assigningEmployee}
                      onClick={() => lookUpDeviceUsers(deviceUserNumberInput.trim())}>Find</Button>
                    {deviceUserNumberQuery && <Button variant="outline" size="sm" disabled={assigningEmployee} onClick={() => {
                      setDeviceUserNumberInput("");
                      lookUpDeviceUsers("");
                    }}>Show name matches</Button>}
                  </div>
                  {deviceUserLookup.status === "failed" && <div className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
                    <span>Could not look up device users. {deviceUserLookup.message}</span>
                    <Button variant="outline" size="sm" onClick={() => lookUpDeviceUsers(deviceUserNumberQuery)}>Retry</Button>
                  </div>}
                  {deviceUserLookup.status === "ready" && deviceUserNumberQuery && !deviceUserLookup.matches.length && (
                    <p className="text-xs text-muted-foreground">No unlinked imported user has that number. Import the latest users from this device, then try again.</p>
                  )}
                  <FluentSelect
                    label="Device User"
                    ariaLabel="Device User"
                    className="w-full"
                    placeholder={deviceUserLookup.status === "loading" ? "Searching device users…" : "Choose a device user"}
                    value={deviceUserChoice?.kind === "new" ? "new" : deviceUserChoice ? `existing:${deviceUserChoice.employeeNo}` : ""}
                    onChange={(value) => setDeviceUserChoice(value === "new" ? { kind: "new" } : { kind: "existing", employeeNo: value.slice("existing:".length) })}
                    disabled={deviceUserLookup.status !== "ready" || assigningEmployee || Boolean(deviceUserNumberQuery && !deviceUserLookup.matches.length)}
                    options={deviceUserLookup.status === "ready" ? [
                      ...deviceUserLookup.matches.map((match) => ({
                        value: `existing:${match.employeeNo}`,
                        label: `${match.label} (${match.employeeNo})`,
                        description: match.detail ?? undefined,
                      })),
                      ...(!deviceUserNumberQuery ? [{ value: "new", label: "Register as a new device user" }] : []),
                    ] : []}
                  />
                  {deviceUserLookup.status === "ready" && !deviceUserNumberQuery && !deviceUserLookup.matches.length && (
                    <p className="text-xs text-muted-foreground">No imported users matched by name. If the employee already uses this reader, look up their device number before registering.</p>
                  )}
                </div>
                <label className="grid gap-1">
                  <span className="text-sm font-medium text-foreground">
                    Verify mode
                  </span>
                  <FluentSelect
                    ariaLabel="User Verify Mode"
                    className="w-full"
                    placeholder="Select verify mode"
                    value={credentialForm.user_verify_mode}
                    onChange={(value) =>
                      setCredentialForm((current) => ({
                        ...current,
                        user_verify_mode: value,
                      }))
                    }
                    options={[
                      { value: "", label: "Select verify mode" },
                      ...USER_VERIFY_MODE_OPTIONS.map((option) => ({
                        value: option.value,
                        label: option.label,
                      })),
                    ]}
                  />
                </label>
              </>
            ) : (
              <>
                <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                  Employee linked in HRMS. {readerVerificationLabel(asRecord(assignedReaderResult?.reader_verification))}.
                </p>
                <div className="text-sm text-muted-foreground">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">
                        {employeeDisplayName(assignedEmployeeForCredentialStep)}
                      </p>
                      <p className="mt-0.5">
                        HRMS Employee No.{" "}
                        {readEmployeeNumber(assignedEmployeeForCredentialStep) ?? "-"}
                      </p>
                      <p className="mt-0.5">Device User No.{" "}{readStringFromRecord(assignedReaderResult ?? {}, ["device_employee_no"]) ?? "—"}</p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (
                          editingAssignedEmployeeDetails &&
                          assignedEmployeeDetailsSnapshot
                        ) {
                          setSelectedAccessGroupId(
                            assignedEmployeeDetailsSnapshot.accessGroupId,
                          );
                          setCredentialForm((current) => ({
                            ...current,
                            user_verify_mode:
                              assignedEmployeeDetailsSnapshot.userVerifyMode,
                          }));
                        }
                        setEditingAssignedEmployeeDetails(
                          (current) => !current,
                        );
                      }}
                      disabled={savingAssignedEmployeeDetails}
                    >
                      <PencilIcon className="size-3.5" aria-hidden="true" />
                      {editingAssignedEmployeeDetails ? "Close edit" : "Edit"}
                    </Button>
                  </div>
                  {editingAssignedEmployeeDetails ? (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className="grid gap-1">
                        <span className="text-sm font-medium text-foreground">
                          Access group
                        </span>
                        <FluentSelect
                          ariaLabel="Access Group"
                          className="w-full"
                          placeholder="Select access group"
                          value={selectedAccessGroupId}
                          onChange={setSelectedAccessGroupId}
                          options={[
                            { value: "", label: "Select access group" },
                            ...accessGroupOptions.map((group) => ({
                              value: group.id,
                              label: group.label,
                            })),
                          ]}
                        />
                      </label>
                      <label className="grid gap-1">
                        <span className="text-sm font-medium text-foreground">
                          Verify mode
                        </span>
                        <FluentSelect
                          ariaLabel="User Verify Mode"
                          className="w-full"
                          placeholder="Select verify mode"
                          value={credentialForm.user_verify_mode}
                          onChange={(value) =>
                            setCredentialForm((current) => ({
                              ...current,
                              user_verify_mode: value,
                            }))
                          }
                          options={[
                            { value: "", label: "Select verify mode" },
                            ...USER_VERIFY_MODE_OPTIONS.map((option) => ({
                              value: option.value,
                              label: option.label,
                            })),
                          ]}
                        />
                      </label>
                      <div className="sm:col-span-2 flex justify-end">
                        <Button
                          size="sm"
                          onClick={() => void onUpdateAssignedEmployeeDetails()}
                          disabled={savingAssignedEmployeeDetails}
                        >
                          {savingAssignedEmployeeDetails
                            ? <UmojaLoader variant="action" label="Saving..." />
                            : "Save changes"}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-0.5">
                      Access group: {assignedSummaryAccessGroupLabel} · Verify mode: {assignedSummaryVerifyModeLabel}
                    </p>
                  )}
                </div>
                <Switch
                  checked={includeCredentialsOnAssign}
                  onChange={(_event, data) => setIncludeCredentialsOnAssign(data.checked)}
                  label="Add credentials now"
                />
                {includeCredentialsOnAssign ? (
                  <section className="grid gap-3 border-t border-border pt-4">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-semibold text-foreground">
                        Access credentials
                      </h3>
                      <DeviceHelpTip label="Access credentials help">
                        Choose the credential types that match the verify mode
                        saved on this assignment.
                      </DeviceHelpTip>
                    </div>
                    <div className="grid gap-1">
                      <span className="text-sm font-medium text-foreground">
                        Credential type
                      </span>
                      <CredentialTypePicker
                        value={credentialForm.credential_type}
                        onChange={(nextType) =>
                          setCredentialForm((current) => current.credential_type === nextType ? current : ({
                            ...buildInitialCredentialForm(),
                            credential_type: nextType,
                            user_verify_mode: current.user_verify_mode,
                          }))
                        }
                        allowedTypes={assignAllowedCredentialTypes}
                        requireVerifyMode
                      />
                    </div>
                    {!credentialForm.user_verify_mode ? (
                      <ProfileNotice tone="info">
                        Choose the verify mode first. Matching credential
                        options will unlock below.
                      </ProfileNotice>
                    ) : null}
                    {assignCredentialModeReady && credentialForm.credential_type === "CARD" && (
                      <label className="grid gap-1 text-sm font-medium text-foreground">Card number
                        <Input value={credentialForm.card_no} onChange={(event) => setCredentialForm(current => ({ ...current, card_no: event.target.value }))} />
                      </label>
                    )}
                    {assignCredentialModeReady && isPasswordCredential ? (
                      <label className="grid gap-1">
                        <span className="text-sm font-medium text-foreground">
                          {credentialForm.credential_type === "PIN"
                            ? "PIN password"
                            : "Password"}
                        </span>
                        <Input
                          value={credentialForm.pin_password}
                          onChange={(event) =>
                            setCredentialForm((current) => ({
                              ...current,
                              pin_password: event.target.value,
                            }))
                          }
                          placeholder={
                            credentialForm.credential_type === "PIN"
                              ? "Enter PIN password"
                              : "Enter password"
                          }
                        />
                      </label>
                    ) : null}
                    {assignCredentialModeReady && isFingerprintCredential ? (
                      <>
                        <div>
                          <span className="mb-1 flex items-center gap-1.5 text-sm font-medium text-foreground">
                            Fingerprint position
                            <DeviceHelpTip label="Fingerprint capture help">
                              The employee is already assigned. Saving here
                              captures the selected finger from the device and
                              can sync it immediately when enabled below.
                            </DeviceHelpTip>
                          </span>
                          <HandFingerprintSelector
                            value={credentialForm.fingerprint_id}
                            onChange={(nextFingerprintId) =>
                              setCredentialForm((current) => ({
                                ...current,
                                fingerprint_id: nextFingerprintId,
                              }))
                            }
                            occupiedSlots={assignFingerprintSlots}
                          />
                        </div>
                        <label className="flex items-center gap-2 text-sm text-foreground">
                          <Checkbox
                            checked={credentialForm.sync_to_device}
                            onCheckedChange={(checked) =>
                              setCredentialForm((current) => ({
                                ...current,
                                sync_to_device: checked,
                              }))
                            }
                          />
                          Sync captured fingerprint to device immediately
                        </label>
                      </>
                    ) : null}
                  </section>
                ) : null}
              </>
            )}
          </div>
      </AppDrawer>

      <AppDrawer
        open={manageCredentialsOpen && Boolean(device) && supportsLiveOperations && canManageDeviceCredentials}
        onOpenChange={(open) => {
          setManageCredentialsOpen(open);
          if (!open) {
            setManageCredentialsError(null);
            setCredentialEmployee(null);
            setCredentialForm(buildInitialCredentialForm());
          }
        }}
        size="md"
        busy={savingCredentials}
        icon={<KeyRoundIcon />}
        title="Manage Device Credentials"
        description={`${readStringFromRecord(credentialEmployee ?? {}, ["employee_name"]) ?? employeeDisplayName(credentialEmployee ?? {})} · Device User No. ${readDeviceEmployeeNumber(credentialEmployee ?? {}) ?? "—"} · ${deviceName}`}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setManageCredentialsOpen(false);
                setManageCredentialsError(null);
                setCredentialEmployee(null);
                setCredentialForm(buildInitialCredentialForm());
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void onSaveCredentials()}
              disabled={savingCredentials || !credentialEmployee || !manageCredentialModeReady || (isFingerprintCredential && !canCaptureFingerprint(manageCredentialModeReady, credentialForm.fingerprint_id, manageFingerprintSlots.map((slot) => slot.slotNo !== null ? String(slot.slotNo) : slot.id)))}
            >
              {savingCredentials
                ? <UmojaLoader variant="action" label="Saving..." />
                : isFingerprintCredential
                  ? "Save & Capture Fingerprint"
                  : "Save Credentials"}
            </Button>
          </>
        }
      >
          <div className="grid gap-4">
            {manageCredentialsError ? (
              <ProfileNotice tone="danger">{manageCredentialsError}</ProfileNotice>
            ) : null}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-semibold text-foreground">
                    Access credentials
                  </h3>
                  <DeviceHelpTip label="Credentials help">
                    Only credential types that match the saved verify mode can
                    be used. Fingerprints are captured from the physical device
                    after you save.
                  </DeviceHelpTip>
                </div>
                <p className="text-xs text-muted-foreground">
                  Verify mode:{" "}
                  <span className="font-medium text-primary">
                    {(USER_VERIFY_MODE_OPTIONS.find(
                      (option) =>
                        option.value === credentialForm.user_verify_mode,
                    )?.label ??
                      credentialForm.user_verify_mode) ||
                      "Not set"}
                  </span>
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">
                  Credential type
                </p>
                <CredentialTypePicker
                  value={credentialForm.credential_type}
                  onChange={(nextType) =>
                    setCredentialForm((current) => current.credential_type === nextType ? current : ({
                      ...buildInitialCredentialForm(),
                      credential_type: nextType,
                      user_verify_mode: current.user_verify_mode,
                    }))
                  }
                  allowedTypes={manageAllowedCredentialTypes}
                  requireVerifyMode
                />
                {!manageCredentialModeReady && (
                  <ProfileNotice>Set a supported verify mode on the employee&apos;s device assignment before adding credentials.</ProfileNotice>
                )}
              </div>

              {manageCredentialModeReady && credentialForm.credential_type === "CARD" && (
                <label className="grid gap-1 text-sm font-medium text-foreground">Card number
                  <Input value={credentialForm.card_no} onChange={(event) => setCredentialForm(current => ({ ...current, card_no: event.target.value }))} />
                </label>
              )}
              {manageCredentialModeReady && isPasswordCredential ? (
                <label className="grid gap-1">
                  <span className="text-sm font-medium text-foreground">
                    {credentialForm.credential_type === "PIN"
                      ? "PIN"
                      : "Password"}
                  </span>
                  <Input
                    value={credentialForm.pin_password}
                    onChange={(event) =>
                      setCredentialForm((current) => ({
                        ...current,
                        pin_password: event.target.value,
                      }))
                    }
                    placeholder={
                      credentialForm.credential_type === "PIN"
                        ? "Enter PIN"
                        : "Enter password"
                    }
                  />
                </label>
              ) : null}

              {manageCredentialModeReady && isFingerprintCredential ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Which finger?
                  </p>
                  <HandFingerprintSelector
                    value={credentialForm.fingerprint_id}
                    onChange={(nextFingerprintId) =>
                      setCredentialForm((current) => ({
                        ...current,
                        fingerprint_id: nextFingerprintId,
                      }))
                    }
                    occupiedSlots={manageFingerprintSlots}
                  />

                  {manageFingerprintSlots.length ? (
                    <div className="space-y-1 border-t border-border pt-3">
                      <h3 className="text-sm font-semibold text-foreground">
                        Saved fingerprints
                      </h3>
                      <div className="divide-y divide-border">
                        {manageFingerprintSlots.map((slot) => {
                          const isRunning = manageFingerprintActionKey.endsWith(
                            `:${slot.id}`,
                          );
                          return (
                            <div
                              key={`saved-fingerprint-${slot.id}`}
                              className="flex flex-wrap items-center justify-between gap-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-foreground">
                                  {slot.label}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  Slot {slot.id} · {slot.status} ·{" "}
                                  {slot.enabled ? "Enabled" : "Disabled"}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    void onManageFingerprintAction(
                                      "sync",
                                      slot.id,
                                    )
                                  }
                                  disabled={!!manageFingerprintActionKey}
                                >
                                  {isRunning &&
                                  manageFingerprintActionKey.startsWith("sync:")
                                    ? "Syncing..."
                                    : "Sync"}
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    void onManageFingerprintAction(
                                      "resync",
                                      slot.id,
                                    )
                                  }
                                  disabled={!!manageFingerprintActionKey}
                                >
                                  {isRunning &&
                                  manageFingerprintActionKey.startsWith(
                                    "resync:",
                                  )
                                    ? "Resyncing..."
                                    : "Resync"}
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    void onManageFingerprintAction(
                                      slot.enabled ? "disable" : "enable",
                                      slot.id,
                                    )
                                  }
                                  disabled={!!manageFingerprintActionKey}
                                >
                                  {isRunning &&
                                  (manageFingerprintActionKey.startsWith(
                                    "disable:",
                                  ) ||
                                    manageFingerprintActionKey.startsWith(
                                      "enable:",
                                    ))
                                    ? slot.enabled
                                      ? "Disabling..."
                                      : "Enabling..."
                                    : slot.enabled
                                      ? "Disable"
                                      : "Enable"}
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="enabled:!text-destructive"
                                  onClick={() =>
                                    void onManageFingerprintAction(
                                      "delete",
                                      slot.id,
                                    )
                                  }
                                  disabled={!!manageFingerprintActionKey}
                                >
                                  <Trash2Icon className="size-3.5" aria-hidden="true" />
                                  {isRunning &&
                                  manageFingerprintActionKey.startsWith(
                                    "delete:",
                                  )
                                    ? "Removing..."
                                    : "Remove"}
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <Checkbox
                      checked={credentialForm.sync_to_device}
                      onCheckedChange={(checked) =>
                        setCredentialForm((current) => ({
                          ...current,
                          sync_to_device: checked,
                        }))
                      }
                    />
                    Sync captured fingerprint to device immediately
                  </label>
                </div>
              ) : null}
            </div>
            {manageCredentialsOpen && credentialEmployee && allows("employee_device_assignments:read") && (() => {
              const employeeId = deviceAssignmentEmployeeId(credentialEmployee);
              return employeeId !== null && <EmployeeDeviceCards key={employeeId} employeeId={employeeId} deviceId={deviceId}
                canUpdate={canManageDeviceCredentials} canDelete={canRemoveEmployee}
                canRemovePassword={canManageDeviceCredentials && Boolean(manageAllowedCredentialTypes?.has("PIN") || manageAllowedCredentialTypes?.has("PASSWORD"))} />;
            })()}
          </div>
      </AppDrawer>

      <Dialog
        open={!!fingerprintCaptureDialogState}
        onOpenChange={(open) => {
          if (!open) {
            setFingerprintCaptureDialogState(null);
          }
        }}
      >
        <DialogPopup className="w-[min(92vw,24rem)] rounded-md border border-border bg-background p-6 text-foreground shadow-2xl sm:max-w-sm">
          <DialogHeader className="sr-only">
            <DialogTitle>Waiting for fingerprint capture</DialogTitle>
            <DialogDescription>
              Keep the selected finger on the device sensor until the capture
              completes.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-6 text-center text-foreground">
            <div className="space-y-2">
              <h3 className="text-xl font-semibold tracking-tight">
                Waiting for fingerprint input
              </h3>
              <p className="mx-auto max-w-xs text-sm leading-relaxed text-muted-foreground">
                Ask{" "}
                {fingerprintCaptureDialogState?.employeeName ?? "the employee"}{" "}
                to place their{" "}
                {fingerprintCaptureDialogState?.fingerprintLabel?.toLowerCase() ??
                  "selected finger"}{" "}
                on the device sensor.
              </p>
            </div>

            <div className="relative flex min-h-52 w-full items-center justify-center">
              <span className="absolute size-28 rounded-full border border-cyan-200 animate-ping [animation-duration:2.2s]" />
              <span className="absolute size-40 rounded-full border border-cyan-100 animate-pulse" />
              <span className="absolute inset-x-14 top-1/2 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-cyan-300/80 to-transparent animate-pulse" />
              <FingerprintIcon className="relative z-10 h-28 w-28 text-cyan-500 animate-pulse" />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-center gap-2">
                <span className="size-2 rounded-full bg-cyan-400 animate-bounce [animation-delay:0ms]" />
                <span className="size-2 rounded-full bg-cyan-400 animate-bounce [animation-delay:150ms]" />
                <span className="size-2 rounded-full bg-cyan-400 animate-bounce [animation-delay:300ms]" />
              </div>
              <p className="text-sm font-medium text-muted-foreground">
                Listening for a scan from the device sensor
              </p>
            </div>
          </div>
        </DialogPopup>
      </Dialog>

      <AlertDialog
        open={!!credentialAlertState}
        onOpenChange={(open) => {
          if (!open) {
            setCredentialAlertState(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {credentialAlertState?.title ?? "Action failed"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {credentialAlertState?.message ??
                "Something went wrong. Please try again."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setCredentialAlertState(null)}>
              OK
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AppDrawer
        open={deviceFingerprintsOpen}
        onOpenChange={(open) => { if (!open) deviceFingerprintRequest.current += 1; setDeviceFingerprintsOpen(open); }}
        size="md"
        icon={<FingerprintIcon />}
        title="Imported fingerprints"
        description={<>{deviceFingerprintsLabel}{deviceFingerprints ? ` · Device user ${deviceFingerprints.device_employee_no}` : ""}</>}
        footer={<Button variant="outline" onClick={() => { deviceFingerprintRequest.current += 1; setDeviceFingerprintsOpen(false); }}>Close</Button>}
      >
          {deviceFingerprintsLoading ? (
            <ProfileLoadingState label="Loading fingerprints…" rows={2} />
          ) : deviceFingerprintsError ? (
            <ProfileNotice tone="danger">{deviceFingerprintsError}</ProfileNotice>
          ) : deviceFingerprints && deviceFingerprints.fingerprints.length === 0 ? (
            <p className="text-sm text-muted-foreground">No fingerprints have been imported for this device user. Check the fingerprint sync result if fingerprints are enrolled on the device.</p>
          ) : deviceFingerprints ? (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">{deviceFingerprints.hr_employee_id ? "Linked to an HR employee." : "Not linked to an HR employee. Fingerprints are associated using the device user number."}</p>
              <ResizableTable<DeviceUserFingerprints["fingerprints"][number]>
                title="Imported fingerprints"
                data={deviceFingerprints.fingerprints}
                getRowId={(fingerprint) => String(fingerprint.id)}
                itemsPerPage={50}
                storageKey="device-records:imported-fingerprints"
                compact
                modern
                fluent
                showToolbar={false}
                columns={[
                  { key: "finger", label: "Finger", defaultWidth: 140, sortable: false, render: (fingerprint) => fingerprint.fingerprint_id ? `Slot ${fingerprint.fingerprint_id}` : "Unknown slot" },
                  { key: "reader", label: "Reader", defaultWidth: 120, sortable: false, render: (fingerprint) => fingerprint.card_reader_no ?? "—" },
                  { key: "status", label: "Status", defaultWidth: 140, sortable: false, render: (fingerprint) => <DeviceStatusTag value={fingerprint.status} /> },
                ]}
              />
            </div>
          ) : null}
      </AppDrawer>

      <AppDrawer
        open={employeeLogsOpen}
        onOpenChange={(open) => {
          setEmployeeLogsOpen(open);
          if (!open) {
            setEmployeeLogs([]);
            setEmployeeLogsLabel("");
          }
        }}
        size="md"
        icon={<HistoryIcon />}
        title="Access history"
        description={employeeLogsLabel || "Employee audit log"}
        footer={
          <Button variant="outline" onClick={() => setEmployeeLogsOpen(false)}>
            Close
          </Button>
        }
      >
          {employeeLogsLoading ? (
            <ProfileLoadingState label="Loading access history…" rows={2} />
          ) : employeeLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No audit events for this employee on this company yet.
            </p>
          ) : (
            <ResizableTable<AdminRecord>
              title="Access history"
              data={employeeLogs}
              getRowId={(row, index) => `emp-audit-${readNumberFromRecord(row, ["id"]) ?? index}`}
              itemsPerPage={25}
              storageKey="device-records:employee-access-history"
              compact
              modern
              fluent
              showToolbar={false}
              columns={[
                { key: "action", label: "Action", defaultWidth: 180, sortable: false, render: (row) => readDisplayField(row, ["action", "event"]) || "—" },
                { key: "status", label: "Status", defaultWidth: 130, sortable: false, render: (row) => <DeviceStatusTag value={readDisplayField(row, ["status"])} /> },
                { key: "when", label: "When", defaultWidth: 180, sortable: false, render: (row) => readDisplayField(row, ["created_at", "createdAt", "updated_at", "updatedAt"]) || "—" },
              ]}
            />
          )}
      </AppDrawer>
    </PageShell>
  );
}
