// @vitest-environment jsdom
import * as React from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { EmployeeImportView } from "@/components/dashboard/employee-import-view";
import { subscribeToAppToasts } from "@/components/ui/fluent-toast-store";
import { listEmployeeImportHistory } from "@/lib/admin-api";
import { persistAuthSession } from "@/lib/auth-session-store";

vi.mock("@/lib/admin-api", () => ({
  listEmployeeImportHistory: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
}));
vi.mock("@/components/ui/resizable-table", () => ({ ResizableTable: () => null }));

it("uses the saved session when Bulk import opens and tracks session changes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const notify = vi.fn();
  const unsubscribe = subscribeToAppToasts(notify);

  try {
    persistAuthSession({ accessToken: "saved-token", refreshToken: "refresh" }, null);
    await React.act(async () => root.render(<EmployeeImportView />));

    expect(listEmployeeImportHistory).toHaveBeenCalledWith("saved-token", { page: 1, limit: 20 });
    expect(notify).not.toHaveBeenCalled();

    await React.act(async () => {
      persistAuthSession({ accessToken: "renewed-token", refreshToken: "refresh" }, null);
    });

    expect(listEmployeeImportHistory).toHaveBeenLastCalledWith("renewed-token", { page: 1, limit: 20 });
    expect(notify).not.toHaveBeenCalled();

    await React.act(async () => persistAuthSession(null, null));

    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      intent: "error",
      title: "Authentication token not found. Please log in again.",
    }));
    expect(listEmployeeImportHistory).toHaveBeenCalledTimes(2);
  } finally {
    await React.act(async () => root.unmount());
    unsubscribe();
    window.localStorage.clear();
    vi.unstubAllGlobals();
  }
});
