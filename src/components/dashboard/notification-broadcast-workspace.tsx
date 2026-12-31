"use client";

import * as React from "react";
import { Button, Field, Input, Textarea } from "@fluentui/react-components";
import { Megaphone20Regular } from "@fluentui/react-icons";
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell";
import { fluentConfirm } from "@/components/ui/fluent-dialog-service";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import { adminRequest } from "@/lib/admin-api";
import { canPerformPermission } from "@/lib/dashboard-permissions";
import { readStoredSessionTokens } from "@/lib/session-client";
import { HrBroadcastView } from "@/components/dashboard/hr-broadcast-view";

const path = "/api/notifications/broadcasts";
const labels: Record<string, string> = {
  IN_APP: "In-app notifications",
  PUSH: "Push notifications",
  EMAIL: "Email",
  SMS: "SMS",
};
type Receipt = { requestId: string; recipientCount: number; createdAt: string };
type Overview = {
  recipientCount: number;
  enabledChannels: string[];
  disabledChannels: { channel: string; reason: string }[];
  history: (Receipt & { title: string })[];
};

export function NotificationBroadcastWorkspace() {
  const actor = useDashboardActor();
  const broadcastPermission = { permissions: ["notifications:broadcast", "notifications:send"], mode: "any" as const };
  const allowed = actor.scope === "company" && (actor.companyWidePermissionLabels?.length
    ? canPerformPermission(actor.companyWidePermissionLabels, broadcastPermission)
    : canPerformPermission(actor.permissionLabels, broadcastPermission) && canPerformPermission(actor.permissionLabels, "data_scope:company"));
  const canSelectEmployees = actor.ready && canPerformPermission(actor.permissionLabels, "notifications:send");
  const [overview, setOverview] = React.useState<Overview | null>(null);
  const [title, setTitle] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const attempt = React.useRef<{ requestId: string; title: string; message: string } | null>(null);
  const sending = React.useRef(false);

  const load = React.useCallback(async () => {
    const token = readStoredSessionTokens()?.accessToken;
    if (!token) return;
    setOverview(await adminRequest<Overview>(path, { token, dedupe: false }));
  }, []);

  React.useEffect(() => {
    if (actor.ready && allowed)
      void load().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load broadcasts."));
  }, [actor.ready, allowed, load]);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = readStoredSessionTokens()?.accessToken;
    if (!allowed || !token || !overview?.recipientCount || !overview.enabledChannels.length ||
      !title.trim() || !message.trim() || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const confirmed = await fluentConfirm(
        `Queue “${title.trim()}” for ${overview.recipientCount} active employee accounts using their enabled channels?`,
        { title: "Send company broadcast", confirmLabel: "Queue broadcast" },
      );
      if (!confirmed) return;
      const draft = { title: title.trim(), message: message.trim() };
      if (attempt.current?.title !== draft.title || attempt.current?.message !== draft.message)
        attempt.current = { requestId: crypto.randomUUID(), ...draft };
      const receipt = await adminRequest<Receipt>(path, { token, method: "POST", body: attempt.current, dedupe: false });
      attempt.current = null;
      setTitle("");
      setMessage("");
      setNotice(`Broadcast queued for ${receipt.recipientCount} employee accounts.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not queue the broadcast.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <PageShell>
      <PageShellHeader icon={Megaphone20Regular} title="Company broadcasts" />
      <PageShellBody>
        {!actor.ready ? <p>Loading access…</p> : !allowed && !canSelectEmployees ? <p>Broadcast permission is required.</p> : <>
        {canSelectEmployees && <HrBroadcastView embedded />}
        {allowed && (
          <div className="max-w-3xl space-y-6">
            <h2 className="text-lg font-semibold">Send to all employees</h2>
            <p className="text-sm text-muted-foreground">Choose this option to contact every active employee account in the company. Each employee receives a message addressed by name.</p>
            {!overview && !error && <p>Loading employee audience and channels…</p>}
            {!overview && error && <Button onClick={() => { setError(""); void load().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load broadcasts.")); }}>Retry</Button>}
            {overview && <>
              <div className="space-y-1 text-sm">
                <p><strong>Audience:</strong> {overview.recipientCount} active employee accounts</p>
                <p><strong>Enabled channels:</strong> {overview.enabledChannels.map((channel) => labels[channel] ?? channel).join(", ") || "None"}</p>
                <p className="text-muted-foreground">Delivery depends on recipient preferences and available contact details or registered devices.</p>
              </div>
              <form className="space-y-4" onSubmit={(event) => void send(event)}>
                <Field label="Subject" required>
                  <Input value={title} onChange={(_, data) => setTitle(data.value)} maxLength={120} disabled={busy} required />
                </Field>
                <Field label="Message" required hint={`${message.length}/1000 characters`}>
                  <Textarea value={message} onChange={(_, data) => setMessage(data.value)} maxLength={1000} rows={6} disabled={busy} required />
                </Field>
                <Button type="submit" appearance="primary" disabled={busy || !overview.recipientCount || !overview.enabledChannels.length || !title.trim() || !message.trim()}>
                  {busy ? "Processing…" : "Review and send"}
                </Button>
              </form>
              <section className="space-y-2 border-t border-border pt-4" aria-label="Recent broadcasts">
                <h2 className="font-semibold">Recent broadcasts</h2>
                {overview.history.length ? (
                  <ul className="divide-y divide-border">{overview.history.map((item) => (
                    <li key={item.requestId} className="py-3 text-sm">
                      <p className="font-medium">{item.title}</p>
                      <p className="text-muted-foreground">Queued for {item.recipientCount} employee accounts · {new Date(item.createdAt).toLocaleString()}</p>
                    </li>
                  ))}</ul>
                ) : <p className="text-sm text-muted-foreground">No broadcasts have been queued.</p>}
              </section>
            </>}
            {error && <p role="alert" className="text-destructive">{error}</p>}
            {notice && <p role="status">{notice}</p>}
          </div>
        )}</>}
      </PageShellBody>
    </PageShell>
  );
}
