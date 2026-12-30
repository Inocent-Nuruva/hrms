// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { HrBroadcastView } from "./hr-broadcast-view";

const fixtures = vi.hoisted(() => ({
  actor: { ready: true, permissionLabels: ["notifications:send"] },
  search: vi.fn(),
  send: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@/hooks/use-dashboard-actor", () => ({ useDashboardActor: () => fixtures.actor }));
vi.mock("@/lib/admin-api", () => ({
  searchHrBroadcastRecipients: fixtures.search,
  sendHrBroadcast: fixtures.send,
}));
vi.mock("@/components/dashboard/employee-profile/profile-shared", () => ({ readStoredToken: () => "test-session" }));
vi.mock("@/components/ui/fluent-dialog-service", () => ({ fluentConfirm: fixtures.confirm }));

it("selects employees and previews their personalized message before sending", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixtures.search.mockResolvedValue([{ id: 12, first_name: "Amina", last_name: "Test", employee_no: "T12" }]);
  fixtures.send.mockResolvedValue({ selected: 1, accepted: 1, skipped: 0, failed: 0 });
  fixtures.confirm.mockResolvedValue(true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const change = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  try {
    await act(async () => root.render(<HrBroadcastView embedded />));
    await act(async () => change(host.querySelector("input")!, "Amina"));
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(fixtures.search).toHaveBeenCalledWith("test-session", "Amina");
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent === "Add")!;
    await act(async () => add.click());
    const fields = host.querySelectorAll("input");
    await act(async () => {
      change(fields[1], "Document requirement");
      change(host.querySelector("textarea")!, "Please upload your updated document.");
    });
    expect(host.textContent).toContain("Hello Amina");
    const send = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Send broadcast"))!;
    await act(async () => send.click());
    expect(fixtures.send).toHaveBeenCalledWith("test-session", expect.objectContaining({
      employeeIds: [12], title: "Document requirement", message: "Please upload your updated document.",
    }));
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
