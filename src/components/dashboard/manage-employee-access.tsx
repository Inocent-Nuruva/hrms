"use client";

import * as React from "react";
import { KeyRoundIcon, ShieldCheckIcon } from "lucide-react";
import { AppDrawer } from "@/components/ui/app-drawer";
import { Button } from "@/components/ui/button";
import { UmojaLoader } from "@/components/ui/umoja-loader";
import { Checkbox } from "@/components/ui/checkbox";
import { FluentSelect } from "@/components/ui/fluent-select";
import { Input } from "@/components/ui/input";
import { ServerSearchSelect, type ServerSearchFn } from "@/components/ui/server-search-select";
import { fluentConfirm, fluentPrompt } from "@/components/ui/fluent-dialog-service";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import {
  assignAccessGroupEmployees,
  assignAccessOrganizationEmployees,
  disableEmployeeDeviceUser,
  enableEmployeeDeviceUser,
  getAccessControlResourceById,
  getAttendanceResourceById,
  getEmployeeById,
  listAccessControlResources,
  listAccessOrganizationEmployees,
  listAttendanceDeviceAssignmentMatches,
  listEmployeeDevices,
  listEmployees,
  listGroupReconciliationOperations,
  previewEffectiveDeviceAccess,
  registerEmployeeDeviceUser,
  removeAccessGroupEmployee,
  removeEmployeeDeviceAssignment,
  retryDeviceReconciliationOperation,
  searchAccessControlResources,
  unlinkAttendanceDeviceUser,
  type AdminRecord,
} from "@/lib/admin-api";
import { canPerformPermission } from "@/lib/dashboard-permissions";
import {
  accessEmployee, accessId, accessText, listManageAccessGroups, loadGroupAccessRules,
  previewGroupMembershipRemoval, type AccessEmployee, type AccessEntry,
} from "@/lib/employee-access-management";
import { DEFAULT_READER_VERIFY_MODE, READER_VERIFY_MODES } from "@/lib/reader-access-options";
import { readStoredSessionTokens } from "@/lib/session-client";
import { ManageReaderCredentials } from "./manage-reader-credentials";
import { ProfileNotice } from "@/components/dashboard/employee-profile/profile-kit";
import { DeviceHelpTip } from "./device-record-table";

/** `stale` is the last loaded data while a new key loads, so lists don't empty mid-search. */
type Result<T> = { state: "idle" } | { state: "loading"; stale?: T } | { state: "error"; error: string } | { state: "ready"; data: T };
type Tab = NonNullable<AccessEntry["tab"]>;
type ReaderChoice = { kind: "new" } | { kind: "existing"; number: string };

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "The operation could not be completed.";
}

function record(value: unknown): AdminRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as AdminRecord : {};
}

function responseData(value: unknown) {
  const outer = record(value);
  return outer.data && !Array.isArray(outer.data) ? record(outer.data) : outer;
}

function useAccessQuery<T>(key: string | null, load: () => Promise<T>): Result<T> {
  const [resolved, setResolved] = React.useState<{ key: string; result: Result<T> } | null>(null);
  const request = React.useEffectEvent(load);
  React.useEffect(() => {
    if (key === null) return;
    let current = true;
    void request().then((data) => {
      if (current) setResolved({ key, result: { state: "ready", data } });
    }).catch((error: unknown) => {
      if (current) setResolved({ key, result: { state: "error", error: errorText(error) } });
    });
    return () => { current = false; };
  }, [key]);
  if (key === null) return { state: "idle" };
  if (resolved?.key === key) return resolved.result;
  return { state: "loading", stale: resolved?.result.state === "ready" ? resolved.result.data : undefined };
}

function QueryNotice({ result, label, retry }: { result: Result<unknown>; label: string; retry: () => void }) {
  if (result.state === "loading") return <UmojaLoader variant="content" compact label={`${label}…`} />;
  if (result.state !== "error") return null;
  return <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive"><span>{result.error}</span><Button size="sm" variant="outline" onClick={retry}>Retry</Button></div>;
}

function readerStatus(assignment: AdminRecord) {
  const status = record(assignment.reader_verification).status;
  if (status === "VERIFIED") return "Verified on reader";
  if (status === "MISMATCH") return "Reader settings differ";
  if (status === "UNAVAILABLE") return "Reader check unavailable";
  return "Reader settings unverified";
}

function employeeOption(employee: AccessEmployee) {
  return { value: String(employee.id), label: employee.number ? employee.label + " (" + employee.number + ")" : employee.label };
}

function groupDescription(row: AdminRecord) {
  return [accessText(row, "group_code"), accessText(row, "description")].filter(Boolean).join(" · ") || null;
}

function groupName(row: AdminRecord) {
  return accessText(row, "group_name", "name") || "Group " + accessText(row, "id");
}

function deviceName(row: AdminRecord) {
  return accessText(row, "device_name", "name") || "Reader " + accessText(row, "device_id", "id");
}

/** Whether the signed-in user may open Manage access for this entry. */
export function useCanManageEmployeeAccess(entry: AccessEntry) {
  const actor = useDashboardActor();
  return actor.ready && canPerformPermission(actor.permissionLabels, "access_groups:read") &&
    (Boolean(entry.employee) || canPerformPermission(actor.permissionLabels, "employees:read"));
}

export function ManageEmployeeAccessButton({ entry, onChanged, label = "Manage access", iconOnly = false, open: controlledOpen, onOpenChange }: {
  entry: AccessEntry;
  onChanged?: () => void;
  label?: string;
  iconOnly?: boolean;
  /** Pass with `onOpenChange` to open the drawer from elsewhere; no button is shown then. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [ownOpen, setOwnOpen] = React.useState(false);
  const changed = React.useRef(false);
  const allowed = useCanManageEmployeeAccess(entry);
  const controlled = controlledOpen !== undefined;
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  if (!allowed) return null;
  return <>
    {controlled ? null : iconOnly ? (
      <Button appearance="subtle" size="icon-lg" aria-label={label} title={label} icon={<ShieldCheckIcon className="size-4" aria-hidden="true" />} onClick={() => setOpen(true)} />
    ) : (
      <Button size="sm" variant="outline" aria-label={label} title={label} onClick={() => setOpen(true)}>
        <ShieldCheckIcon className="size-4" aria-hidden="true" />{label}
      </Button>
    )}
    {open && <ManageEmployeeAccessDrawer entry={entry} onChanged={() => { changed.current = true; }} onClose={() => {
      setOpen(false);
      if (changed.current) {
        changed.current = false;
        onChanged?.();
      }
    }} />}
  </>;
}

function ManageEmployeeAccessDrawer({ entry, onClose, onChanged }: { entry: AccessEntry; onClose: () => void; onChanged?: () => void }) {
  const actor = useDashboardActor();
  const allows = (permission: string) => canPerformPermission(actor.permissionLabels, permission);
  const token = readStoredSessionTokens().accessToken ?? "";
  const [tab, setTab] = React.useState<Tab>(entry.tab ?? "add");
  const [employee, setEmployee] = React.useState<AccessEmployee | null>(entry.employee ?? null);
  const [employeePicker, setEmployeePicker] = React.useState(!entry.employee);
  const [groupId, setGroupId] = React.useState(entry.group?.id ?? 0);
  // The chosen group's record, so its name stays shown after the results change.
  const [pickedGroup, setPickedGroup] = React.useState<AdminRecord | null>(null);
  const [deviceId, setDeviceId] = React.useState(entry.device?.id ?? 0);
  const [readerInput, setReaderInput] = React.useState(entry.readerNumber ?? "");
  const [readerLookup, setReaderLookup] = React.useState(entry.readerNumber ?? "");
  const [selectedReaderChoice, setReaderChoice] = React.useState<ReaderChoice | null>(null);
  const [failedReaderId, setFailedReaderId] = React.useState(0);
  const [selectedVerifyMode, setVerifyMode] = React.useState<string | null>(null);
  const [allowOrganizationAdd, setAllowOrganizationAdd] = React.useState(false);
  const [removeGroup, setRemoveGroup] = React.useState<AdminRecord | null>(null);
  const [inspectReader, setInspectReader] = React.useState(entry.door ? entry.device?.id ?? 0 : 0);
  const [operationGroup, setOperationGroup] = React.useState(entry.group?.id ?? 0);
  const [credentialsDevice, setCredentialsDevice] = React.useState(entry.device?.id ?? 0);
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string[]>([]);
  const [error, setError] = React.useState("");
  const [revision, setRevision] = React.useState(0);
  const refresh = () => setRevision((value) => value + 1);
  const employeeId = employee?.id;
  const loadingKey = (section: string, ...parts: Array<number | string | undefined>) => token ? [section, actor.version, revision, ...parts].join(":") : null;

  const searchEmployees = React.useCallback<ServerSearchFn<AccessEmployee>>(async (query, { page, limit, signal }) => {
    if (!token) throw new Error("Please sign in again.");
    const result = await listEmployees(token, { page, limit, search: query, employment_status: tab === "add" ? "active" : undefined }, { signal });
    return {
      items: result.rows.flatMap((row) => { const person = accessEmployee(row); return person ? [person] : []; }),
      hasMore: result.totalPages !== null ? page < result.totalPages : result.rows.length >= limit,
    };
  }, [token, tab]);
  const employeeDetail =useAccessQuery(employeeId && employee?.active === undefined ? loadingKey("employee", employeeId) : null,
    async () => accessEmployee(await getEmployeeById(employeeId!, token) ?? {}));
  const employeeActive = employee?.active ?? (employeeDetail.state === "ready" ? employeeDetail.data?.active : undefined);
  const searchGroups = React.useCallback<ServerSearchFn<AdminRecord>>(async (query, { page, limit, signal }) => {
    if (!token) throw new Error("Please sign in again.");
    const result = await searchAccessControlResources(token, "groups",
      { search: query, page, limit, device_id: entry.device?.id, door_id: entry.door?.id }, signal);
    return { items: result.rows, hasMore: result.hasMore };
  }, [token, entry.device?.id, entry.door?.id]);
  // Only whether any group covers the door, to explain an empty picker.
  const doorGroups = useAccessQuery(tab === "add" && entry.door && !entry.group ? loadingKey("door groups", entry.door.id) : null,
    async () => (await listAccessControlResources(token, "groups", { page: 1, limit: 1, door_id: entry.door?.id })).rows.length > 0);
  const groupDetails = useAccessQuery(tab === "add" && groupId ? loadingKey("group", groupId) : null,
    async () => {
      const [group, rules] = await Promise.all([getAccessControlResourceById(token, "groups", groupId), loadGroupAccessRules(token, groupId)]);
      if (!group) throw new Error("The access group could not be loaded.");
      return { group, ...rules };
    });
  const group = groupDetails.state === "ready" ? groupDetails.data : null;
  const organizationId = group ? accessId(group.group, "organization_id") : null;
  const membership = useAccessQuery(employeeId ? loadingKey("membership", employeeId) : null,
    () => listManageAccessGroups(token, { employee_id: employeeId }));
  const doorMemberships = useAccessQuery(tab === "current" && employeeId && entry.door ? loadingKey("door memberships", employeeId, entry.door.id) : null,
    () => listManageAccessGroups(token, { employee_id: employeeId, door_id: entry.door?.id }));
  const organization = useAccessQuery(tab === "add" && employeeId && organizationId && allows("access_organizations:read") &&
    membership.state === "ready" && !membership.data.some((row) => accessId(row, "id") === groupId)
    ? loadingKey("organization", organizationId, employeeId) : null, async () => {
    const [org, members] = await Promise.all([
      getAccessControlResourceById(token, "organizations", organizationId!), listAccessOrganizationEmployees(token, organizationId!),
    ]);
    return { name: accessText(org ?? {}, "org_name", "name") || "Organization " + organizationId,
      member: members.some((row) => accessId(row, "employee_id", "employeeId") === employeeId) };
  });
  const assignments = useAccessQuery(employeeId && allows("employee_device_assignments:read") ? loadingKey("readers", employeeId) : null,
    () => listEmployeeDevices(token, employeeId!));
  const linkedReaders = assignments.state === "ready" ? assignments.data : [];
  const selectedAssignment = linkedReaders.find((row) => accessId(row, "device_id") === deviceId);
  const readerMatches = useAccessQuery(tab === "add" && employeeId && deviceId && assignments.state === "ready" && !selectedAssignment
    ? loadingKey("reader lookup", employeeId, deviceId, readerLookup) : null,
  () => listAttendanceDeviceAssignmentMatches(token, deviceId, employeeId!, readerLookup || undefined));
  const entryReaderMatch = readerLookup && readerLookup === entry.readerNumber && deviceId === entry.device?.id && readerMatches.state === "ready"
    ? readerMatches.data.find((row) => accessText(row, "employee_no") === readerLookup)
    : undefined;
  const readerChoice: ReaderChoice | null = selectedReaderChoice ?? (entryReaderMatch ? { kind: "existing", number: readerLookup } : null);
  const verifyMode = selectedVerifyMode ?? accessText(entryReaderMatch ?? {}, "user_verify_mode");
  const readerDetails = useAccessQuery(tab === "add" && deviceId && allows("attendance_devices:read") ? loadingKey("reader details", deviceId) : null,
    () => getAttendanceResourceById(token, "devices", deviceId));
  const canReviewReaderChanges = allows("access_groups:read") && allows("data_scope:company");
  const canRetryReaderChanges = canReviewReaderChanges && allows("access_control_sync:execute") &&
    allows("access_groups:update") && allows("employee_device_assignments:update");
  const operations = useAccessQuery(employeeId && operationGroup && canReviewReaderChanges ? loadingKey("operations", operationGroup, employeeId) : null,
    async () => (await listGroupReconciliationOperations(token, operationGroup, employeeId)).data);
  const removalId = removeGroup ? accessId(removeGroup, "id") : null;
  const removalPreview = useAccessQuery(employeeId && removalId ? loadingKey("group removal", employeeId, removalId) : null,
    () => previewGroupMembershipRemoval(token, employeeId!, removalId!));
  const readerPreview = useAccessQuery(employeeId && inspectReader ? loadingKey("reader access", employeeId, inspectReader) : null,
    () => previewEffectiveDeviceAccess(token, employeeId!, inspectReader));
  const existingReaderRights = useAccessQuery(tab === "add" && employeeId && deviceId && groupId ? loadingKey("existing reader rights", employeeId, deviceId) : null,
    () => previewEffectiveDeviceAccess(token, employeeId!, deviceId));

  const member = membership.state === "ready" && membership.data.some((row) => accessId(row, "id") === groupId);
  const needsOrganization = organization.state === "ready" && !organization.data.member;
  const groupActive = group && accessText(group.group, "status").toUpperCase() === "ACTIVE" && group.group.is_active !== false;
  const groupReader = group?.devices.some((device) => device.id === deviceId);
  const groupPreview = group?.rules.filter((rule) => rule.deviceId === deviceId) ?? [];
  const canEnroll = allows("employee_device_assignments:create") && allows("employee_device_assignments:read") && allows("attendance_devices:read");
  const canChangeGroup = allows("access_groups:update");
  const selectedCredentialReader = linkedReaders.find((row) => accessId(row, "device_id") === credentialsDevice);
  const readerDevice = readerDetails.state === "ready" ? readerDetails.data : null;
  const availableModes = record(readerDevice?.metadata);
  const advertisedModes = record(availableModes.hikvision).supported_user_verify_modes;
  const modes = Array.isArray(advertisedModes) && advertisedModes.length
    ? READER_VERIFY_MODES.filter((mode) => advertisedModes.includes(mode.value)) : READER_VERIFY_MODES;
  const canSaveMembership = Boolean(employeeActive && groupActive && organizationId && membership.state === "ready" &&
    (member || (canChangeGroup && organization.state !== "loading" && organization.state !== "error" && (!needsOrganization || allowOrganizationAdd))));
  const canEnrollHere = Boolean(canSaveMembership && canEnroll && groupReader && groupPreview.length && modes.some((mode) => mode.value === verifyMode) && readerChoice &&
    readerMatches.state === "ready" && readerDevice && accessText(readerDevice, "status").toUpperCase() === "ACTIVE" &&
    (accessText(readerDevice, "integration_type").toLowerCase() === "hikvision" || accessText(readerDevice, "vendor_name").toLowerCase().includes("hikvision")));

  function resetReaderChoice(nextDevice: number) {
    const number = nextDevice === entry.device?.id ? entry.readerNumber ?? "" : "";
    setDeviceId(nextDevice);
    setReaderInput(number);
    setReaderLookup(number);
    setReaderChoice(null);
    setFailedReaderId(0);
    setVerifyMode(null);
  }

  async function run(task: () => Promise<void>) {
    if (busy || !token) return;
    setBusy(true);
    setError("");
    try { await task(); } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); refresh(); }
  }

  function note(message: string) { setFeedback((previous) => [...previous, message]); }

  async function saveAccess(enroll: boolean) {
    if (!employeeId || !group || !canSaveMembership || (enroll && !canEnrollHere)) return;
    await run(async () => {
      if (!member) {
        if (needsOrganization && organizationId) {
          await assignAccessOrganizationEmployees(token, organizationId, [employeeId]);
          note("Organization membership saved in HRMS.");
        }
        await assignAccessGroupEmployees(token, groupId, [employeeId], true);
        setOperationGroup(groupId);
        note(groupName(group.group) + " membership saved in HRMS. Reader changes are tracked separately.");
        onChanged?.();
      }
      if (!enroll || !readerChoice) return;
      let response: AdminRecord;
      setOperationGroup(groupId);
      try {
        response = responseData(await registerEmployeeDeviceUser(token, employeeId, deviceId, {
          access_group_id: groupId, user_verify_mode: verifyMode, sync_now: true, include_existing_groups: true,
          ...(readerChoice.kind === "existing" ? { employee_no: readerChoice.number, link_existing: true } : {}),
        }));
      } catch (cause) {
        setFailedReaderId(deviceId);
        throw cause;
      }
      setFailedReaderId(0);
      const result = record(response.result);
      const assignment = record(result.assignment);
      note("Reader user " + (accessText(result, "device_employee_no") || "assignment") + " linked in HRMS. " + readerStatus(assignment) + ".");
      if (result.status === "LINKED" && record(assignment.reader_verification).status === "MISMATCH") {
        note("Check Reader changes for door synchronization. The reader keeps its current verification settings when linked.");
      }
      setCredentialsDevice(deviceId);
      setReaderChoice(null);
      setTab("credentials");
      onChanged?.();
    });
  }

  async function removeMembership() {
    if (busy || !employeeId || !removalId || removalPreview.state !== "ready") return;
    await run(async () => {
      await removeAccessGroupEmployee(token, removalId, employeeId);
      note("Group membership removed in HRMS. Check the reader changes below.");
      setRemoveGroup(null);
      setOperationGroup(removalId);
      onChanged?.();
    });
  }

  async function changeReader(action: "disable" | "enable" | "remove" | "unlink", row: AdminRecord) {
    const id = accessId(row, "device_id");
    if (busy || !id || !employeeId || inspectReader !== id || readerPreview.state !== "ready") return;
    const name = deviceName(row);
    const number = accessText(row, "device_employee_no", "employee_no");
    let reason = "";
    if (action === "unlink") {
      if (!number) return;
      reason = (await fluentPrompt("Enter why you are unlinking the HRMS record. The reader user, its access and historical punches will be kept.", "", { title: "Unlink HRMS record", confirmLabel: "Unlink" }))?.trim() ?? "";
      if (!reason) return;
    } else {
      const instructions = {
        disable: "Disable all access and attendance use on " + name + "? The reader user and credentials are kept.",
        enable: "Restore use of the saved reader credentials on " + name + "?",
        remove: "Remove this user and their enrolled credentials from " + name + "? This affects all use of this reader.",
      };
      if (!(await fluentConfirm(instructions[action], { title: action === "remove" ? "Remove reader user" : action === "enable" ? "Enable reader access" : "Disable reader access", confirmLabel: action === "remove" ? "Remove reader user" : action === "enable" ? "Enable access" : "Disable access" }))) return;
    }
    await run(async () => {
      if (action === "unlink") await unlinkAttendanceDeviceUser(token, id, { employee_no: number, expected_employee_id: employeeId, reason });
      else if (action === "remove") await removeEmployeeDeviceAssignment(token, employeeId, id);
      else if (action === "enable") await enableEmployeeDeviceUser(token, employeeId, id);
      else await disableEmployeeDeviceUser(token, employeeId, id);
      note(name + (action === "unlink" ? " · HRMS record unlinked." : action === "remove" ? " · Reader user removed." : action === "enable" ? " · Reader access enabled." : " · Reader access disabled."));
      if (action === "remove" || action === "unlink") setInspectReader(0);
      onChanged?.();
    });
  }

  const readerUserLabel = [entry.readerUserName, entry.readerNumber].filter(Boolean).join(" · ");
  return (
    <AppDrawer open onOpenChange={(next) => { if (!next) onClose(); }} title="Manage access" icon={<KeyRoundIcon />} size="lg" busy={busy}
      description={entry.door?.label || entry.device?.label || entry.group?.label || undefined}
      footer={<>
        <Button variant="outline" onClick={onClose} disabled={busy}>Close</Button>
        {tab === "add" && group && <>
          {!member && <Button variant={deviceId ? "outline" : "default"} disabled={!canSaveMembership || busy} onClick={() => void saveAccess(false)}>{needsOrganization ? "Add to organization and group" : "Add to group"}</Button>}
          {deviceId > 0 && !selectedAssignment && <Button disabled={!canEnrollHere || busy} onClick={() => void saveAccess(true)}>
            {member && failedReaderId === deviceId ? "Retry this reader" :
              member ? (readerChoice?.kind === "existing" ? "Link reader user" : "Enroll on reader") :
              (needsOrganization ? "Add memberships and " : "Add to group and ") + (readerChoice?.kind === "existing" ? "link reader user" : "enroll on reader")}
          </Button>}
        </>}
      </>}>
      <div className="space-y-4">
        <div className="border-b border-border pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">{employee ? employeeOption(employee).label : readerUserLabel ? "Select the HRMS employee" : "Select an employee"}</p>
            {!entry.employee && <Button size="sm" variant="outline" disabled={busy} onClick={() => setEmployeePicker(!employeePicker)}>{employeePicker ? "Close search" : "Change employee"}</Button>}
          </div>
          {readerUserLabel && <p className="mt-1 text-sm text-muted-foreground">Reader user {readerUserLabel}</p>}
          {employeePicker && <div className="mt-3 grid gap-2 sm:max-w-xl">
            <ServerSearchSelect<AccessEmployee> aria-label="Employee" placeholder="Select an employee"
              searchPlaceholder="Search by name or HRMS number" defaultQuery={employee ? "" : entry.readerUserName ?? ""}
              value={employee ? String(employee.id) : ""} selectedOption={employee} disabled={busy}
              search={searchEmployees}
              getOptionValue={(person) => String(person.id)}
              getOptionLabel={(person) => person.label}
              getOptionDescription={(person) => person.number || null}
              onChange={(_value, next) => {
                setEmployee(next); setEmployeePicker(!next); setAllowOrganizationAdd(false); setRemoveGroup(null);
                setInspectReader(entry.door ? entry.device?.id ?? 0 : 0); setOperationGroup(entry.group?.id ?? 0); setFeedback([]); setError("");
                resetReaderChoice(entry.device?.id ?? 0);
              }} />
          </div>}
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Employee access actions">
          {([ ["add", "Add access"], ["current", "Current access"], ["credentials", "Credentials"] ] as const).map(([value, label]) =>
            <Button key={value} size="sm" variant={tab === value ? "default" : "outline"} aria-pressed={tab === value} disabled={busy} onClick={() => setTab(value)}>{label}</Button>)}
        </div>
        {error && <ProfileNotice tone="danger">{error}</ProfileNotice>}
        {feedback.length > 0 && <div role="status"><ProfileNotice tone="info">{feedback.slice(-4).map((item, index) => <p key={index}>{item}</p>)}</ProfileNotice></div>}

        {tab === "add" && <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section className="min-w-0 space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Group and reader</h3>
            {entry.group ? <FluentSelect label="Access group" value={String(entry.group.id)} disabled options={[{ value: String(entry.group.id), label: entry.group.label }]} onChange={() => undefined} />
              : <ServerSearchSelect<AdminRecord> label="Access group" placeholder="Select an access group"
                searchPlaceholder="Search by group name" disabled={busy}
                value={groupId ? String(groupId) : ""} selectedOption={pickedGroup}
                search={searchGroups}
                getOptionValue={(row) => String(accessId(row, "id") ?? "")}
                getOptionLabel={groupName}
                getOptionDescription={groupDescription}
                onChange={(value, row) => { setGroupId(Number(value) || 0); setPickedGroup(row); setAllowOrganizationAdd(false); resetReaderChoice(entry.device?.id ?? 0); setError(""); }} />}
            {entry.door && doorGroups.state === "ready" && !doorGroups.data && <p className="text-sm text-muted-foreground">No group matches this door. Configure a group for the door before adding an employee.</p>}
            <QueryNotice result={groupDetails} label="Loading group rules" retry={refresh} />
            <QueryNotice result={employeeDetail} label="Checking employee status" retry={refresh} />
            <QueryNotice result={membership} label="Checking membership" retry={refresh} />
            <QueryNotice result={organization} label="Checking organization membership" retry={refresh} />
            {employeeActive === false && <p className="text-sm text-destructive">Only active employees can be enrolled. You can remove existing access from the Current access tab.</p>}
            {group && !groupActive && <p className="text-sm text-destructive">This group is inactive.</p>}
            {group && !organizationId && <p className="text-sm text-destructive">Set the organization for this group before assigning access.</p>}
            {group && membership.state === "ready" && employeeId && <p className="text-sm">{member ? "Already a member" : "Membership required"} · {groupName(group.group)}</p>}
            {group && membership.state === "ready" && employeeId && !member && !canChangeGroup && <p className="text-sm text-muted-foreground">An access group administrator can add this employee.</p>}
            {needsOrganization && organization.state === "ready" && <div className="space-y-2 text-sm">
              <p>Membership in {organization.data.name} is also required.</p>
              {allows("access_organizations:update") ? <label className="flex items-center gap-2"><Checkbox checked={allowOrganizationAdd} disabled={busy} onCheckedChange={(checked) => setAllowOrganizationAdd(checked === true)} />Add to {organization.data.name} with this change</label> : <p className="text-muted-foreground">An organization administrator can add this employee first.</p>}
            </div>}
            {group && canEnroll && <FluentSelect label="Reader for enrollment" value={String(deviceId)} disabled={busy}
              options={[{ value: "0", label: "Group membership only" }, ...group.devices.map((device) => ({ value: String(device.id), label: device.id === entry.device?.id ? entry.device.label : device.label }))]}
              onChange={(value) => resetReaderChoice(Number(value))} />}
            {deviceId > 0 && canEnroll && <>
              <QueryNotice result={assignments} label="Checking readers" retry={refresh} />
              <QueryNotice result={readerDetails} label="Checking reader settings" retry={refresh} />
              {selectedAssignment ? <div className="flex flex-wrap items-center gap-2 text-sm"><span>Already linked · {readerStatus(selectedAssignment)}</span><Button size="sm" variant="outline" onClick={() => setTab("current")} disabled={busy}>View current access</Button></div> : employeeId && groupReader && <>
                <div className="flex flex-wrap gap-2">
                  <Input className="min-w-32 flex-1" aria-label="Find by device user number" placeholder="Exact device user number" value={readerInput} onChange={(event) => setReaderInput(event.target.value)} disabled={busy} />
                  <Button size="sm" variant="outline" disabled={!readerInput.trim() || busy} onClick={() => { setReaderLookup(readerInput.trim()); setReaderChoice(null); setVerifyMode(null); refresh(); }}>Find</Button>
                  {readerLookup && <Button size="sm" variant="outline" disabled={busy} onClick={() => { setReaderInput(""); setReaderLookup(""); setReaderChoice(null); setVerifyMode(null); }}>Name matches</Button>}
                </div>
                <QueryNotice result={readerMatches} label="Looking up reader users" retry={refresh} />
                {readerMatches.state === "ready" && readerLookup && !readerMatches.data.length && <p className="text-sm text-muted-foreground">No unlinked imported user has this number. Import the latest users from the reader and try again.</p>}
                <FluentSelect label="Device user" value={readerChoice?.kind === "new" ? "new" : readerChoice ? "reader:" + readerChoice.number : ""} disabled={readerMatches.state !== "ready" || busy}
                  options={readerMatches.state === "ready" ? [
                    ...readerMatches.data.map((row) => ({ value: "reader:" + accessText(row, "employee_no"), label: (accessText(row, "employee_name") || "Unnamed user") + " (" + accessText(row, "employee_no") + ")" })),
                    ...(!readerLookup ? [{ value: "new", label: "Register a new reader user" }] : []),
                  ] : []}
                  onChange={(value) => {
                    if (value === "new") { setReaderChoice({ kind: "new" }); setVerifyMode(DEFAULT_READER_VERIFY_MODE); return; }
                    const number = value.slice("reader:".length);
                    const match = readerMatches.state === "ready" ? readerMatches.data.find((row) => accessText(row, "employee_no") === number) : null;
                    if (!match) return;
                    setReaderChoice({ kind: "existing", number });
                    setVerifyMode(accessText(match, "user_verify_mode"));
                  }} />
                <FluentSelect label="Verification mode" value={verifyMode} onChange={setVerifyMode} options={[...modes]} disabled={busy} />
                {readerChoice?.kind === "existing" && <p className="text-sm text-muted-foreground">Linking keeps the reader’s current settings. Door changes are tracked separately under Reader changes.</p>}
              </>}
            </>}
          </section>

          <section className="min-w-0 space-y-3 border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <h3 className="text-sm font-semibold text-foreground">Access preview</h3>
            {group ? <>
              <p className="text-sm">{groupName(group.group)} · {group.devices.length} {group.devices.length === 1 ? "reader" : "readers"}</p>
              {group.devices.length > 0 && <p className="text-sm text-muted-foreground">{group.devices.map((reader) => reader.id === entry.device?.id ? entry.device.label : reader.label).join(", ")}</p>}
              {!group.rules.length && <p className="text-sm text-muted-foreground">This group has no configured door rules.</p>}
              <ul className="divide-y divide-border text-sm">
                {group.rules.map((rule, index) => <li key={String(rule.id) + ":" + index} className="py-2"><b>{rule.label}</b><p className="text-muted-foreground">{group.devices.find((reader) => reader.id === rule.deviceId)?.label ?? "Group reader"} · {rule.schedule}</p></li>)}
              </ul>
              {entry.door && group.rules.some((item) => item.id !== entry.door?.id) && <p className="text-sm font-medium">This group also grants the other doors listed above.</p>}
              {deviceId > 0 && group.devices.some((item) => item.id !== deviceId) && !member && <p className="text-sm text-muted-foreground">Group membership applies to every reader listed. This enrollment applies to the selected reader.</p>}
              <QueryNotice result={existingReaderRights} label="Checking the employee’s other group access" retry={refresh} />
              {existingReaderRights.state === "ready" && existingReaderRights.data.desired_rights.some((right) => right.groups.some((item) => item.id !== groupId)) &&
                <div className="space-y-1 border-t border-border pt-2 text-sm"><p className="font-medium">Other group access on this reader</p>{existingReaderRights.data.desired_rights.filter((right) => right.groups.some((item) => item.id !== groupId)).map((right) =>
                  <p key={right.door_no}>{right.door_name} · {right.groups.filter((item) => item.id !== groupId).map((item) => item.name).join(", ")}</p>)}</div>}
            </> : <p className="text-sm text-muted-foreground">Choose a group to see its doors and schedules.</p>}
          </section>
        </div>}

        {tab === "current" && employeeId && <div className="grid gap-6 lg:grid-cols-2">
          <section className="min-w-0 space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Group memberships</h3>
            <QueryNotice result={membership} label="Loading group memberships" retry={refresh} />
            <QueryNotice result={doorMemberships} label="Checking groups for this door" retry={refresh} />
            {membership.state === "ready" && !membership.data.length && <p className="text-sm text-muted-foreground">No group memberships.</p>}
            {membership.state === "ready" && membership.data.map((row) => <div key={String(row.id)} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2 text-sm">
              <div><p>{groupName(row)}</p>{doorMemberships.state === "ready" && doorMemberships.data.some((group) => group.id === row.id) && <p className="text-muted-foreground">Includes {entry.door?.label}</p>}</div><div className="flex flex-wrap gap-2">
                {canReviewReaderChanges && <Button size="sm" variant="outline" disabled={busy} onClick={() => setOperationGroup(accessId(row, "id") ?? 0)}>Reader changes</Button>}
                {canChangeGroup && <Button size="sm" variant="outline" disabled={busy} onClick={() => setRemoveGroup(row)}>Review removal</Button>}
              </div>
            </div>)}
            {removeGroup && <div className="space-y-2 border-l-2 border-destructive py-1 pl-3 text-sm">
              <h4 className="font-semibold text-foreground">Remove from {groupName(removeGroup)}</h4>
              <QueryNotice result={removalPreview} label="Checking what changes on each reader" retry={refresh} />
              {removalPreview.state === "ready" && <>
                {removalPreview.data.map(({ device, removed, retained, issues }) => <div key={device.id} className="border-t border-border py-2">
                  <strong>{device.label}</strong>
                  {removed.map((right) => <p key={right.door_no}>Removed from the HRMS plan · {right.door_name}</p>)}
                  {retained.map((right) => <p key={right.door_no}>Still granted · {right.door_name} through {right.groups.map((item) => item.name).join(", ")}</p>)}
                  {!removed.length && !retained.length && <p>No door changes in the current HRMS plan.</p>}
                  {issues.map((issue) => <p key={issue} className="text-muted-foreground">{issue}</p>)}
                </div>)}
                <p className="text-muted-foreground">This saves membership in HRMS. Reader verification is tracked under Reader changes.</p>
                <Button size="sm" variant="destructive" disabled={busy} onClick={() => void removeMembership()}>Confirm group removal</Button>
              </>}
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRemoveGroup(null)}>Cancel removal</Button>
            </div>}
          </section>
          <section className="min-w-0 space-y-3 border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <h3 className="text-sm font-semibold text-foreground">Linked readers</h3>
            <QueryNotice result={assignments} label="Loading linked readers" retry={refresh} />
            {assignments.state === "ready" && !linkedReaders.length && <p className="text-sm text-muted-foreground">No linked readers.</p>}
            {linkedReaders.map((row) => {
              const id = accessId(row, "device_id");
              if (!id) return null;
              return <div key={id} className="space-y-2 border-t border-border py-2 text-sm">
                <p><strong>{deviceName(row)}</strong> · {accessText(row, "device_employee_no", "employee_no")} · {row.valid_enabled === false ? "Disabled" : readerStatus(row)}</p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setInspectReader(inspectReader === id ? 0 : id)}>Review reader access</Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { setCredentialsDevice(id); setTab("credentials"); }}>Credentials</Button>
                </div>
                {inspectReader === id && <div className="space-y-2 border-l-2 border-border py-1 pl-3">
                  <QueryNotice result={readerPreview} label="Checking group access on this reader" retry={refresh} />
                  {readerPreview.state === "ready" && <>
                    {readerPreview.data.desired_rights.map((right) => <p key={right.door_no}>{right.door_name} · {right.groups.map((item) => item.name).join(", ")}</p>)}
                    {!readerPreview.data.desired_rights.length && <p>No doors are granted through active groups on this reader.</p>}
                    <p className="text-muted-foreground">These are HRMS group rights. Disabling or removing the reader user affects every door and attendance use on this reader.</p>
                    <div className="flex flex-wrap gap-2">
                      {allows("employee_device_assignments:update") && <>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void changeReader(row.valid_enabled === false ? "enable" : "disable", row)}>{row.valid_enabled === false ? "Enable reader access" : "Disable reader access"}</Button>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void changeReader("unlink", row)}>Unlink HRMS record</Button>
                      </>}
                      {allows("employee_device_assignments:delete") && <Button size="sm" variant="destructive" disabled={busy} onClick={() => void changeReader("remove", row)}>Remove reader user</Button>}
                    </div>
                  </>}
                </div>}
              </div>;
            })}
          </section>
        </div>}

        {tab === "credentials" && employeeId && <section className="space-y-3">
          <QueryNotice result={assignments} label="Loading linked readers" retry={refresh} />
          <FluentSelect label="Credential reader" value={credentialsDevice ? String(credentialsDevice) : ""}
            options={linkedReaders.map((row) => ({ value: accessText(row, "device_id"), label: deviceName(row) }))} disabled={busy}
            onChange={(value) => setCredentialsDevice(Number(value))} />
          {!selectedCredentialReader && assignments.state === "ready" && <p className="text-sm text-muted-foreground">Link the employee to a reader to enroll credentials.</p>}
          {selectedCredentialReader && <ManageReaderCredentials key={employeeId + ":" + credentialsDevice} token={token} employeeId={employeeId} deviceId={credentialsDevice}
            mode={accessText(selectedCredentialReader, "user_verify_mode")} allowUpdate={allows("employee_device_assignments:update")} allowDelete={allows("employee_device_assignments:delete")}
            busy={busy} onBusyChange={setBusy} onChanged={onChanged} />}
        </section>}

        {canReviewReaderChanges && operationGroup > 0 && employeeId && <section className="space-y-2 border-t border-border pt-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-foreground">Reader changes</h3>
              <DeviceHelpTip label="About reader changes">Door updates follow each reader’s reconciliation policy. A verified status confirms the door settings were checked on the reader.</DeviceHelpTip>
            </div>
            <Button variant="ghost" size="sm" onClick={refresh} disabled={busy}>Refresh status</Button>
          </div>
          <QueryNotice result={operations} label="Loading reader changes" retry={refresh} />
          {operations.state === "ready" && !operations.data.length && <p className="text-muted-foreground">No reader changes recorded for this employee in the selected group.</p>}
          {operations.state === "ready" && operations.data.slice(0, 20).map((operation) => <div key={operation.id} className="flex flex-wrap items-start justify-between gap-2 border-t border-border py-2">
            <div><p>{group?.devices.find((device) => device.id === operation.device_id)?.label || deviceName(linkedReaders.find((row) => accessId(row, "device_id") === operation.device_id) ?? { device_id: operation.device_id })} · {operation.status.replaceAll("_", " ").toLowerCase()}</p>{operation.last_error && <p className="text-muted-foreground">{operation.last_error}</p>}</div>
            {canRetryReaderChanges && operation.status === "RETRY" && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => {
              const queued = await retryDeviceReconciliationOperation(token, String(operation.device_id), operation.id);
              note(queued.queued ? "Reader change queued." : "The reader change was not queued. Refresh its status.");
            })}>Retry reader</Button>}
          </div>)}
        </section>}
      </div>
    </AppDrawer>
  );
}
