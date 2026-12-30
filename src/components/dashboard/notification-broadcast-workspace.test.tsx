// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { NotificationBroadcastWorkspace } from "./notification-broadcast-workspace";

const fixtures = vi.hoisted(() => ({
  actor: { ready: true, scope: "company", permissionLabels: [] as string[], companyWidePermissionLabels: [] as string[] },
  request: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@/hooks/use-dashboard-actor", () => ({ useDashboardActor: () => fixtures.actor }));
vi.mock("@/lib/admin-api", () => ({ adminRequest: fixtures.request }));
vi.mock("@/lib/session-client", () => ({ readStoredSessionTokens: () => ({ accessToken: "test-session" }) }));
vi.mock("@/components/ui/fluent-dialog-service", () => ({ fluentConfirm: fixtures.confirm }));

it("requires the company-wide grant and only queues after confirmation", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  fixtures.request.mockImplementation(async (_path, options) => options.method === "POST"
    ? { requestId: options.body.requestId, recipientCount: 2 }
    : { recipientCount: 2, enabledChannels: ["IN_APP", "EMAIL", "SMS"], history: [] });
  try {
    await act(async () => root.render(<NotificationBroadcastWorkspace />));
    expect(host.textContent).toContain("Broadcast permission is required");
    expect(fixtures.request).not.toHaveBeenCalled();
    fixtures.actor.companyWidePermissionLabels = ["notifications:broadcast"];
    await act(async () => root.render(<NotificationBroadcastWorkspace />));
    expect(host.textContent).toContain("In-app notifications, Email, SMS");
    const change = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    await act(async () => {
      change(host.querySelector("input")!, "Office hours");
      change(host.querySelector("textarea")!, "The office opens at 9.");
    });
    const submit = () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    fixtures.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await act(async () => { submit(); });
    expect(fixtures.request).toHaveBeenCalledTimes(1);
    await act(async () => { submit(); });
    expect(fixtures.request).toHaveBeenCalledWith("/api/notifications/broadcasts", expect.objectContaining({
      method: "POST",
      body: expect.objectContaining({ title: "Office hours", message: "The office opens at 9." }),
    }));
    expect(host.textContent).toContain("Broadcast queued for 2 employee accounts.");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it("keeps selected-recipient messaging available without granting all-employee sends", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixtures.actor.permissionLabels = ["notifications:send", "data_scope:company"];
  fixtures.actor.companyWidePermissionLabels = [];
  fixtures.request.mockResolvedValue({ recipientCount: 2, enabledChannels: ["IN_APP"], history: [] });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<NotificationBroadcastWorkspace />));
    expect(host.textContent).toContain("Select recipients");
    expect(host.textContent).not.toContain("Send to all employees");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    fixtures.actor.permissionLabels = [];
    vi.unstubAllGlobals();
  }
});
