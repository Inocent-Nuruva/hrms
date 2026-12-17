import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"

export type LedgerLine = {
  account_id: number; debit: string; credit: string; cost_centre?: string; memo?: string;
  account_code?: string; account_name?: string; sequence?: number; branch?: string; department?: string;
}
export type LedgerJournal = {
  id: number; posting_on: string; source_on: string; source_kind: string; source_key: string;
  currency: string; total: string; reference: string; description: string; evidence?: string; reverses_id?: number | null;
}
export type LedgerPending = {
  source_kind: string; source_key: string; source_on: string; reference: string; description: string; currency: string;
  reason: string; employee_delta?: string; employer_delta?: string; amount?: string | null; reverses_journal_id?: number | null;
}
export type LedgerBalance = {
  account_id: number; code: string; name: string; account_type: string; currency: string;
  opening: string; debit: string; credit: string; closing: string;
}
export type LedgerDraftInput = {
  kind: "ADJUSTMENT" | "OPENING" | "SOURCE" | "REVERSAL"; reference: string; posting_on: string;
  currency: string; description: string; evidence: string; lines?: LedgerLine[];
  linked_kind?: string; linked_key?: string; reverses_id?: number;
}
export type LedgerDraft = LedgerDraftInput & {
  id: number; version: number; state: "SUBMITTED" | "POSTED" | "REJECTED"; lines: LedgerLine[];
}
export type ErpDestinationInput = {
  code: string; label: string; account_map: Record<string, string>; cost_centre_map: Record<string, string>;
}
export type LedgerWorkspace = {
  starts_on: string | null; month: string; periods: { month_start: string; closed_at: string | null; close_evidence?: string }[];
  accounts: { id: number; code: string; name: string; status: string; account_type: string }[];
  journals: LedgerJournal[]; balances: LedgerBalance[]; pending: LedgerPending[]; drafts: LedgerDraft[];
  destinations: (ErpDestinationInput & { id: number })[];
  deliveries: { id: number; destination_id: number; journal_id: number; status: "READY" | "EXPORTED" | "FAILED" | "ACKNOWLEDGED";
    attempts: number; external_reference?: string | null; delivery_note?: string | null }[];
}

const base = "/api/payroll/ledger"
const post = <T,>(token: string, route: string, body: Record<string, unknown>) =>
  adminRequest<T>(base + route, { token, method: "POST", body })

export const payrollLedgerApi = {
  workspace: (token: string, month?: string) =>
    adminRequest<LedgerWorkspace>(base + (month ? "?month=" + encodeURIComponent(month) : ""), { token }),
  journal: (token: string, id: number) =>
    adminRequest<LedgerJournal & { lines: LedgerLine[] }>(base + "/journals/" + id, { token }),
  open: (token: string, month_start: string) => post<{ month_start: string }>(token, "/periods", { month_start }),
  close: (token: string, month: string, evidence: string) =>
    post<{ month_start: string }>(token, "/periods/" + month + "/close", { evidence }),
  sync: (token: string) => post<{ posted: number; examined: number }>(token, "/sync", {}),
  draft: (token: string, body: LedgerDraftInput) => post<{ id: number }>(token, "/drafts", body),
  decide: (token: string, draft: LedgerDraft, action: "POST" | "REJECT", evidence: string) =>
    post<{ id: number; state: string }>(token, "/drafts/" + draft.id + "/decision", { expected_version: draft.version, action, evidence }),
  destination: (token: string, body: ErpDestinationInput) => post<{ id: number }>(token, "/erp/destinations", body),
  queue: (token: string, destination_id: number, journal_id: number) =>
    post<{ id: number }>(token, "/erp/deliveries", { destination_id, journal_id }),
  export: (token: string, id: number, format: "json" | "csv") =>
    downloadAdminBlob(base + "/erp/deliveries/" + id + "/file?format=" + format, token, "payroll-ledger-" + id + "." + format),
  outcome: (token: string, id: number, status: "ACKNOWLEDGED" | "FAILED", evidence: string, external_reference?: string) =>
    post<{ id: number; status: string }>(token, "/erp/deliveries/" + id + "/outcome", { status, evidence, external_reference }),
}
