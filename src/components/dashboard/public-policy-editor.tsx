"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Field, Input, Textarea } from "@fluentui/react-components";
import { FileText } from "lucide-react";
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell";
import { FluentSelect } from "@/components/ui/fluent-select";
import { fluentConfirm } from "@/components/ui/fluent-dialog-service";
import { useDashboardActor } from "@/hooks/use-dashboard-actor";
import { canPerformPermission } from "@/lib/dashboard-permissions";
import { adminRequest } from "@/lib/admin-api";
import { readStoredSessionTokens } from "@/lib/session-client";

type Kind = "privacy" | "terms";
type Workspace = {
  draft: { id: number; revision: number; body: string } | null;
  published: { version: number; text: string; published_at: string } | null;
  publications: {
    id: number;
    published_at: string;
    approval_reference: string;
    published_by_name?: string;
  }[];
};
const root = "/api/platform/public-policies";
const token = () => readStoredSessionTokens().accessToken;

export function PublicPolicyEditor() {
  const actor = useDashboardActor();
  const allowed =
    actor.scope === "platform" && canPerformPermission(actor.permissionLabels, "companies:update");
  const [kind, setKind] = useState<Kind>("privacy");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [body, setBody] = useState("");
  const [reference, setReference] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!actor.ready || !allowed) return;
    let active = true;
    setWorkspace(null);
    setError("");
    adminRequest<Workspace>(`${root}/${kind}`, { token: token(), dedupe: false })
      .then((data) => {
        if (active) {
          setWorkspace(data);
          setBody(data.draft?.body ?? data.published?.text ?? "");
        }
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load the policy.");
      });
    return () => {
      active = false;
    };
  }, [actor.ready, allowed, kind, revision]);

  async function save() {
    if (!workspace || !body.trim()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const draft = workspace.draft;
      const data = await adminRequest<Workspace>(`${root}/${kind}/draft`, {
        token: token(),
        method: "PATCH",
        body: { body, draft_id: draft?.id, revision: draft?.revision },
        dedupe: false,
      });
      setWorkspace(data);
      setBody(data.draft?.body ?? body);
      setMessage("Draft saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the draft.");
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    const draft = workspace?.draft;
    if (!draft || !reference.trim() || draft.body !== body) return;
    if (
      !(await fluentConfirm("Publish this approved text to the public sign-in site?", {
        confirmLabel: "Publish approved text",
      }))
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await adminRequest<Workspace>(`${root}/${kind}/publish`, {
        token: token(),
        method: "POST",
        body: {
          draft_id: draft.id,
          revision: draft.revision,
          approval_reference: reference.trim(),
        },
        dedupe: false,
      });
      setWorkspace(data);
      setReference("");
      setMessage("Approved text published.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not publish the policy.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell>
      <PageShellHeader
        icon={FileText}
        title="Public policies"
        description="Manage the privacy policy and terms shown on this installation’s sign-in site."
      />
      <PageShellBody>
        {!actor.ready ? (
          <p role="status">Loading…</p>
        ) : !allowed ? (
          <p>Platform access is required.</p>
        ) : (
          <div className="max-w-3xl space-y-5">
            <FluentSelect
              label="Document"
              value={kind}
              disabled={busy}
              onChange={(value) => {
                setKind(value as Kind);
                setReference("");
                setMessage("");
              }}
              options={[
                { value: "privacy", label: "Privacy policy" },
                { value: "terms", label: "Terms of use" },
              ]}
            />
            {error && (
              <p role="alert" className="text-destructive">
                {error}{" "}
                <Button disabled={busy} onClick={() => setRevision((value) => value + 1)}>
                  Reload
                </Button>
              </p>
            )}
            {message && <p role="status">{message}</p>}
            {workspace ? (
              <>
                <Field
                  label="Draft text"
                  hint="Enter the organization’s approved wording as plain text."
                >
                  <Textarea
                    resize="vertical"
                    rows={15}
                    maxLength={60000}
                    value={body}
                    disabled={busy}
                    onChange={(_, data) => setBody(data.value)}
                  />
                </Field>
                <Button
                  disabled={busy || !body.trim() || body === workspace.draft?.body}
                  onClick={() => void save()}
                >
                  Save draft
                </Button>
                {workspace.draft && (
                  <section className="space-y-3 border-t pt-4">
                    <Field label="Approval reference" required>
                      <Input
                        maxLength={500}
                        value={reference}
                        onChange={(_, data) => setReference(data.value)}
                      />
                    </Field>
                    <Button
                      appearance="primary"
                      disabled={busy || !reference.trim() || body !== workspace.draft.body}
                      onClick={() => void publish()}
                    >
                      Publish approved text
                    </Button>
                  </section>
                )}
                {workspace.published && (
                  <section className="space-y-2 border-t pt-4">
                    <Link className="text-primary underline" href={`/${kind}`}>
                      Open public document
                    </Link>
                    <h2 className="font-semibold">Publication history</h2>
                    <ul className="divide-y">
                      {workspace.publications.map((item) => (
                        <li key={item.id} className="py-2 text-sm">
                          Version {item.id} · {item.published_at.slice(0, 10)} ·{" "}
                          {item.published_by_name ?? "Former account"} · {item.approval_reference}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            ) : (
              !error && <p role="status">Loading document…</p>
            )}
          </div>
        )}
      </PageShellBody>
    </PageShell>
  );
}
