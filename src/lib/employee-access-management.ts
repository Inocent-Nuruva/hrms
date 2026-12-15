import {
  listAccessControlResources,
  listAccessGroupDevices,
  listAccessGroupDoors,
  previewEffectiveDeviceAccess,
  type AdminRecord,
  type EffectiveDeviceAccess,
} from "@/lib/admin-api";

export type AccessTarget = { id: number; label: string };
export type AccessEmployee = AccessTarget & { number?: string; active?: boolean };
export type AccessEntry = {
  employee?: AccessEmployee;
  group?: AccessTarget;
  device?: AccessTarget;
  door?: AccessTarget;
  readerNumber?: string;
  readerUserName?: string;
  tab?: "add" | "current" | "credentials";
};

export function accessText(row: AdminRecord, ...keys: string[]) {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

export function accessId(row: AdminRecord, ...keys: string[]) {
  const value = Number(accessText(row, ...keys));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function accessEmployee(row: AdminRecord): AccessEmployee | null {
  const id = accessId(row, "id", "employee_id");
  if (!id) return null;
  const label = accessText(row, "fullName", "full_name", "employee_name", "name") || [
    accessText(row, "first_name", "firstName"),
    accessText(row, "middle_name", "middleName"),
    accessText(row, "last_name", "lastName"),
  ].filter(Boolean).join(" ");
  const number = accessText(row, "employeeNo", "employee_no", "hrms_employee_no");
  const status = accessText(row, "employmentStatus", "employment_status");
  return { id, label: label || number || `Employee ${id}`, number, active: status ? status.toLowerCase() === "active" : undefined };
}

export async function listManageAccessGroups(token: string, filters: { device_id?: number; door_id?: number; employee_id?: number; search?: string }) {
  const rows: AdminRecord[] = [];
  for (let page = 1; ; page += 1) {
    const result = await listAccessControlResources(token, "groups", { ...filters, page, limit: 100, sortBy: "name", sortOrder: "ASC" });
    rows.push(...result.rows);
    if (!result.rows.length || page >= (result.totalPages ?? 1)) return rows;
  }
}

export async function loadGroupAccessRules(token: string, groupId: number) {
  const [doors, devices] = await Promise.all([listAccessGroupDoors(token, groupId), listAccessGroupDevices(token, groupId)]);
  const byDevice = new Map<number, AccessTarget>();
  for (const device of devices) {
    const id = accessId(device, "device_id");
    if (id) byDevice.set(id, { id, label: accessText(device, "device_name") || `Reader ${id}` });
  }
  const rules = doors.map((door) => {
    const id = accessId(door, "door_id", "id");
    const deviceId = accessId(door, "device_id", "door_device_id");
    if (deviceId && !byDevice.has(deviceId)) byDevice.set(deviceId, { id: deviceId, label: `Reader ${deviceId}` });
    return {
      id,
      deviceId,
      label: accessText(door, "door_name") || `Door ${accessText(door, "door_no") || id || "—"}`,
      schedule: accessText(door, "schedule_template_name") || accessText(door, "hikvision_template_no") || "Schedule unavailable",
    };
  });
  return { rules, devices: [...byDevice.values()] };
}

type Right = EffectiveDeviceAccess["desired_rights"][number];

export function compareGroupRemoval(before: readonly Right[], after: readonly Right[], groupId: number) {
  const changed = before.filter((right) => right.groups.some((group) => group.id === groupId));
  const remainingByDoor = new Map(after.map((right) => [right.door_no, right]));
  return {
    removed: changed.filter((right) => !remainingByDoor.has(right.door_no)),
    retained: changed.flatMap((right) => {
      const remaining = remainingByDoor.get(right.door_no);
      return remaining ? [remaining] : [];
    }),
  };
}

export async function previewGroupMembershipRemoval(token: string, employeeId: number, groupId: number) {
  const { devices } = await loadGroupAccessRules(token, groupId);
  return Promise.all(devices.map(async (device) => {
    const [before, after] = await Promise.all([
      previewEffectiveDeviceAccess(token, employeeId, device.id),
      previewEffectiveDeviceAccess(token, employeeId, device.id, groupId),
    ]);
    return {
      device: { ...device, label: before.device_name },
      ...compareGroupRemoval(before.desired_rights, after.desired_rights, groupId),
      issues: [...new Set([...before.issues, ...after.issues])],
    };
  }));
}
