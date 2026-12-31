import { z } from "zod";
import { apiRequest } from "@/services/api";

const side = z.enum(["SOURCE", "RECEIVING"]);
const kind = z.enum([
  "leave",
  "loan_advance",
  "wage_hold",
  "final_settlement",
  "payroll",
]);
const id = z.number().int().positive();
const entry = z.object({
  kind,
  status: z.enum([
    "ACTION_REQUIRED",
    "LOCAL_WORKFLOW",
    "RETAINED",
    "RESOLVED",
    "NOT_APPLICABLE",
  ]),
  detail: z.string(),
  records: z.array(
    z.object({
      kind: z.string(),
      id,
      status: z.string(),
      effective_from: z.string().nullable(),
      effective_to: z.string().nullable(),
      parent_id: id.nullable(),
    }),
  ),
});

const workflows = z.object({
  side,
  confirmed_at: z.iso.datetime().nullable(),
  archived: z.boolean(),
  can_complete: z.boolean(),
  blockers: z.array(z.object({ side, kind })),
  snapshot: z
    .object({
      side,
      company_id: id,
      employee_id: id.nullable(),
      recorded_at: z.iso.datetime(),
      items: z.array(entry),
    })
    .nullable(),
  source_separations: z.array(
    z.object({ id, reference: z.string(), last_working_date: z.iso.date() }),
  ),
});

export type IntercompanyWorkflows = z.infer<typeof workflows>;
export type IntercompanyWorkflowItem = z.infer<typeof entry>;

export function getIntercompanyWorkflows(
  token: string,
  id: number,
  signal: AbortSignal,
) {
  return apiRequest(
    `/api/intercompany-employment-handoffs/${id}/workflows`,
    workflows,
    { token, signal },
  );
}
