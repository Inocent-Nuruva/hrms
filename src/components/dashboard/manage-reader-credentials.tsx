"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FluentSelect } from "@/components/ui/fluent-select";
import { Input } from "@/components/ui/input";
import { fluentConfirm } from "@/components/ui/fluent-dialog-service";
import {
  captureEmployeeDeviceFingerprint, changeEmployeeDeviceVerifyMode, createEmployeeDeviceCard, createEmployeeDevicePassword,
  deleteEmployeeDeviceFingerprint, disableEmployeeDeviceFingerprint, enableEmployeeDeviceFingerprint,
  listEmployeeDeviceFingerprints, resyncEmployeeDeviceFingerprint, updateEmployeeDevicePassword,
  type AdminRecord,
} from "@/lib/admin-api";
import { accessText } from "@/lib/employee-access-management";
import { READER_CREDENTIALS_BY_MODE, READER_FINGERS, READER_VERIFY_MODES } from "@/lib/reader-access-options";
import { EmployeeDeviceCards } from "./device-credentials";

type Credential = "Fingerprint" | "Card" | "Password";

function modeLabel(mode: string) {
  return READER_VERIFY_MODES.find((item) => item.value === mode)?.label ?? (mode || "Unconfigured");
}

function fingerNumber(row: AdminRecord) {
  return accessText(row, "finger_no", "fingerNo", "fingerprint_id", "fingerprintId", "finger_id");
}

export function ManageReaderCredentials({ token, employeeId, deviceId, mode, allowUpdate, allowDelete, busy, onBusyChange, onChanged }: {
  token: string;
  employeeId: number;
  deviceId: number;
  mode: string;
  allowUpdate: boolean;
  allowDelete: boolean;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onChanged?: () => void;
}) {
  const [currentMode, setCurrentMode] = useState(mode);
  const [nextMode, setNextMode] = useState(mode);
  const available = READER_CREDENTIALS_BY_MODE[currentMode] ?? [];
  const [type, setType] = useState<Credential | "">("");
  const [value, setValue] = useState("");
  const [version, setVersion] = useState(0);
  const [fingerprints, setFingerprints] = useState<{ version: number; rows: AdminRecord[]; error?: string } | null>(null);
  const [saving, setSaving] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const saved = fingerprints?.version === version ? fingerprints : null;

  useEffect(() => {
    let current = true;
    void listEmployeeDeviceFingerprints(token, employeeId, deviceId).then((rows) => {
      if (current) setFingerprints({ version, rows });
    }).catch((cause: unknown) => {
      if (current) setFingerprints({ version, rows: [], error: cause instanceof Error ? cause.message : "Could not load fingerprints." });
    });
    return () => { current = false; };
  }, [deviceId, employeeId, token, version]);

  async function run(label: string, action: () => Promise<unknown>) {
    if (busy) return;
    onBusyChange(true);
    setSaving(label);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice("Credential updated.");
      setValue("");
      setVersion((current) => current + 1);
      onChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The credential operation failed.");
    } finally {
      setSaving("");
      onBusyChange(false);
    }
  }

  function save() {
    if (!type || !available.includes(type) || !value.trim()) return;
    if (type === "Fingerprint") {
      const finger = READER_FINGERS.find((item) => item.value === value);
      if (!finger || !saved || saved.error || saved.rows.some((row) => fingerNumber(row) === value)) return;
      void run("Place the " + finger.label.toLowerCase() + " on the reader and hold it until capture finishes.", async () => {
        await captureEmployeeDeviceFingerprint(token, employeeId, deviceId, { finger_no: Number(value), sync_to_device: true });
        const rows = await listEmployeeDeviceFingerprints(token, employeeId, deviceId);
        const recorded = rows.find((row) => fingerNumber(row) === value);
        if (!recorded) throw new Error("Capture finished, but the saved fingerprint could not be confirmed. Refresh the saved fingerprints.");
        if (/failed|error|denied/i.test(accessText(recorded, "sync_status", "device_sync_status"))) {
          setFingerprints({ version, rows });
          throw new Error("Fingerprint captured. Retry synchronization from the saved fingerprint list.");
        }
      });
    } else if (type === "Card") {
      void run("Saving card…", () => createEmployeeDeviceCard(token, employeeId, deviceId, { card_no: value.trim(), user_verify_mode: currentMode, sync_to_device: true }));
    } else {
      const payload = { password: value.trim(), user_verify_mode: currentMode };
      void run("Saving password or PIN…", async () => {
        try { await createEmployeeDevicePassword(token, employeeId, deviceId, payload); }
        catch (cause) {
          const status = typeof cause === "object" && cause && "status" in cause ? cause.status : undefined;
          if (status !== 409 && status !== 404) throw cause;
          await updateEmployeeDevicePassword(token, employeeId, deviceId, payload);
        }
      });
    }
  }

  async function changeMode() {
    if (busy || !nextMode || nextMode === currentMode) return;
    const label = modeLabel(nextMode);
    const needsAll = /And/.test(nextMode);
    const confirmed = await fluentConfirm(
      needsAll
        ? `Change the reader to "${label}"? The employee will have to present ${(READER_CREDENTIALS_BY_MODE[nextMode] ?? []).join(" and ").toLowerCase()} together, and one of them alone will be rejected.`
        : `Change the reader to "${label}"? The employee can then use any one of: ${(READER_CREDENTIALS_BY_MODE[nextMode] ?? []).join(", ").toLowerCase()}. Door access is not changed.`,
      { title: "Change verification mode", confirmLabel: "Change mode" },
    );
    if (!confirmed) return;
    onBusyChange(true);
    setSaving("Updating the verification mode on the reader…");
    setError("");
    setNotice("");
    try {
      const response = await changeEmployeeDeviceVerifyMode(token, employeeId, deviceId, nextMode);
      const result = (response && typeof response === "object" && "data" in response ? (response as { data: unknown }).data : response) as { reader_confirmed?: boolean | null; message?: string } | null;
      setCurrentMode(nextMode);
      setType("");
      setValue("");
      setNotice(result?.reader_confirmed === false ? result.message ?? "The reader reported a different mode. Check the reader user." : "Verification mode updated on the reader.");
      onChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change the verification mode.");
    } finally {
      setSaving("");
      onBusyChange(false);
    }
  }

  return <div className="space-y-4 text-sm">
    <p>Verification mode · {modeLabel(currentMode)}</p>
    {allowUpdate && <section className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <FluentSelect label="Change verification mode" value={nextMode} disabled={busy}
        options={READER_VERIFY_MODES.map((item) => ({ value: item.value, label: item.label }))} onChange={setNextMode} />
      <Button className="w-max" size="sm" variant="outline" disabled={busy || !nextMode || nextMode === currentMode} onClick={() => void changeMode()}>Update mode</Button>
      {nextMode !== currentMode && /And/.test(nextMode) && <p className="text-xs text-destructive sm:col-span-2">This mode requires every listed credential at the same time. One credential alone will fail with “Authentication failed”.</p>}
    </section>}
    {saving && <p role="status" className="rounded-md bg-muted p-2">{saving}</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {allowUpdate && available.length > 0 && <section className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-2">
      <FluentSelect label="Credential type" value={type} disabled={busy} options={available.map((item) => ({ value: item, label: item === "Password" ? "Password or PIN" : item }))}
        onChange={(next) => { setType(next as Credential); setValue(""); }} />
      {type === "Fingerprint" ? <FluentSelect label="Finger position" value={value} onChange={setValue} disabled={busy || !saved || Boolean(saved.error)}
        options={READER_FINGERS.map((finger) => ({ ...finger, disabled: saved?.rows.some((row) => fingerNumber(row) === finger.value) }))} />
        : type && <label>{type === "Card" ? "Card number" : "Password or PIN"}<Input type={type === "Password" ? "password" : "text"} autoComplete="off" value={value} onChange={(event) => setValue(event.target.value)} disabled={busy} /></label>}
      <Button className="w-max" size="sm" disabled={busy || !value.trim() || (type === "Fingerprint" && (!saved || Boolean(saved.error)))} onClick={save}>{type === "Fingerprint" ? "Capture fingerprint" : "Save credential"}</Button>
    </section>}
    <section className="space-y-2 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-2"><h4 className="font-medium">Saved fingerprints</h4><Button size="sm" variant="ghost" onClick={() => setVersion((current) => current + 1)} disabled={busy}>Refresh fingerprints</Button></div>
      {!saved ? <p role="status">Loading fingerprints…</p> : saved.error ? <p role="alert" className="text-destructive">{saved.error}</p> : !saved.rows.length ? <p className="text-muted-foreground">No saved fingerprints.</p> : saved.rows.map((row) => {
        // Fingerprint routes look the credential up by its fingerprint number
        // (credential_no), not by the database row id.
        const id = accessText(row, "fingerprint_id", "fingerprintId");
        const finger = fingerNumber(row);
        const status = accessText(row, "credential_status", "status").toUpperCase();
        const disabled = status === "DISABLED" || status === "INACTIVE";
        return <div key={accessText(row, "id", "credential_id") || id || finger} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2">
          <span>{READER_FINGERS.find((item) => item.value === finger)?.label || "Fingerprint " + finger}{status && " · " + status.toLowerCase()}</span>
          {id && <div className="flex flex-wrap gap-2">
            {allowUpdate && <><Button size="sm" variant="outline" disabled={busy} onClick={() => void run("Updating fingerprint…", () => disabled ? enableEmployeeDeviceFingerprint(token, employeeId, deviceId, id) : disableEmployeeDeviceFingerprint(token, employeeId, deviceId, id))}>{disabled ? "Enable" : "Disable"}</Button>
              <Button size="sm" variant="outline" disabled={busy || disabled} onClick={() => void run("Synchronizing fingerprint…", () => resyncEmployeeDeviceFingerprint(token, employeeId, deviceId, id, {}))}>Sync</Button></>}
            {allowDelete && <Button size="sm" variant="outline" disabled={busy} onClick={async () => {
              if (await fluentConfirm("Remove this saved fingerprint from the selected reader?", { title: "Remove fingerprint", confirmLabel: "Remove" })) {
                await run("Removing fingerprint…", () => deleteEmployeeDeviceFingerprint(token, employeeId, deviceId, id));
              }
            }}>Remove</Button>}
          </div>}
        </div>;
      })}
    </section>
    <EmployeeDeviceCards key={version} employeeId={employeeId} deviceId={String(deviceId)} canUpdate={allowUpdate && !busy} canDelete={allowDelete && !busy} canRemovePassword={allowUpdate && !busy && available.includes("Password")} />
  </div>;
}
