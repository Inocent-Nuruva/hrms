import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"

export const bankFileFields = [
  "LINE_REFERENCE", "DEBIT_ACCOUNT", "BENEFICIARY_ACCOUNT", "BENEFICIARY_NAME",
  "BANK_CODE", "BRANCH_CODE", "AMOUNT", "CURRENCY", "VALUE_DATE", "PAYROLL_NUMBER", "BATCH_REFERENCE",
] as const

type FileColumn = { field: typeof bankFileFields[number]; label: string }
export type FundingAccountInput = {
  label: string; bank_code: string; currency: string; account: string; statement_source: string
  gl_account_id: number; max_batch_amount: string; max_line_amount: string
  delimiter: "," | ";" | "\t"; include_header: boolean; columns: FileColumn[]
}
export type FundingAccount = Omit<FundingAccountInput, "account" | "columns" | "delimiter" | "include_header"> & {
  id: number; masked_account: string; verified_by: number | null; disabled_at: string | null
  layout: Pick<FundingAccountInput, "delimiter" | "include_header" | "columns">
}
export type PaymentBatch = {
  id: number; funding_id: number; reference: string; status: "DRAFT" | "APPROVED" | "RELEASED" | "SUBMITTED" | "CANCELLED"
  value_date: string; version: number; currency: string; total: string; line_count: number
  funding_label: string; funding_mask: string; cash_account: string; statement_source: string
  prepared_by: number; approved_by: number | null; released_by: number | null
  bank_reference: string | null; file_hash: string
  confirmed_amount: string; unconfirmed_amount: string
}
export type PaymentBatchLine = {
  id: number; batch_id: number; employee_id: number; employee_name: string; account_mask: string
  amount: string; paid: string; line_reference: string; retry_of: number | null
  state: "RESERVED" | "PENDING" | "PARTIAL" | "PAID" | "REJECTED" | "RETURNED" | "CANCELLED"
}
export type BankOutcome = {
  line_reference: string; bank_reference: string; kind: "CONFIRMED" | "REJECTED" | "RETURNED"; paid_on: string
  evidence: string; amount?: string; original_reference?: string; statement_id?: number; line_number?: number
}
export type PaymentWorkspace = {
  due_on: string; obligations: { employee_id: number; name: string; currency: string; outstanding: string; reserved: boolean }[]
  batches: PaymentBatch[]; lines: PaymentBatchLine[]
  events: (Omit<BankOutcome, "line_reference"> & {
    id: number; line_id: number; settlement_id: number; reverses_id: number | null
    debit_account: string | null; credit_account: string | null
  })[]
}

const base = "/api/payroll/payments"
const batchPath = (id: number) => base + "/batches/" + id
const post = <T,>(token: string, path: string, body: Record<string, unknown>) =>
  adminRequest<T>(path, { token, method: "POST", body })

export const payrollPaymentsApi = {
  funding: (token: string) => adminRequest<{
    accounts: FundingAccount[]; cash_accounts: { id: number; code: string; name: string }[]
  }>(base + "/funding-accounts", { token }),
  workspace: (token: string, periodId: number) =>
    adminRequest<PaymentWorkspace>(base + "/periods/" + periodId, { token }),
  createFunding: (token: string, body: FundingAccountInput) =>
    post<{ id: number }>(token, base + "/funding-accounts", body),
  decideFunding: (token: string, id: number, action: "verify" | "disable", evidence: string) =>
    post<{ id: number }>(token, base + "/funding-accounts/" + id + "/" + action, { evidence }),
  createBatch: (token: string, periodId: number, body: {
    funding_id: number; reference: string; value_date: string; employee_ids: number[]
  }) => post<{ id: number }>(token, base + "/periods/" + periodId + "/batches", body),
  decide: (token: string, batch: PaymentBatch, action: "APPROVE" | "RELEASE" | "CANCEL", evidence: string) =>
    post<{ id: number }>(token, batchPath(batch.id) + "/decision", { action, expected_version: batch.version, evidence }),
  download: (token: string, batch: PaymentBatch) =>
    downloadAdminBlob(batchPath(batch.id) + "/file", token, batch.reference + ".csv"),
  downloadReconciliation: (token: string, periodId: number) =>
    downloadAdminBlob(base + "/periods/" + periodId + "/report.csv", token, "payroll-payments-" + periodId + ".csv"),
  submit: (token: string, batch: PaymentBatch, bank_reference: string, evidence: string) =>
    post<{ id: number }>(token, batchPath(batch.id) + "/submitted", { bank_reference, evidence, file_hash: batch.file_hash }),
  recordResult: (token: string, id: number, result: BankOutcome) =>
    post<{ recorded: number }>(token, batchPath(id) + "/results", { results: [result] }),
  importResults: (token: string, id: number, csv: string) =>
    post<{ recorded: number }>(token, batchPath(id) + "/results-import", { csv }),
}
