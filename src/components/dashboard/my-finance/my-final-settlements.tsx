"use client"

import { useEffect, useState } from "react"
import { ProfileSectionHeader } from "@/components/dashboard/employee-profile/profile-record-views"
import { Button } from "@/components/ui/button"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"
import { formatFinanceMoney } from "@/lib/my-finance-api"

const settlementsPath = "/api/payroll/my-final-settlements"

type Statement = { id: number; reference: string; exit_date: string; currency: string; net_amount: string }

export function MyFinalSettlements({ token }: { token: string }) {
  const [statements, setStatements] = useState<Statement[]>([])
  const [error, setError] = useState("")

  useEffect(() => {
    const request = new AbortController()
    void adminRequest<Statement[]>(settlementsPath, { token, signal: request.signal })
      .then((data) => {
        if (!Array.isArray(data)) throw new Error("Final settlement statements could not be loaded.")
        if (!request.signal.aborted) setStatements(data)
      })
      .catch((cause: unknown) => {
        if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : "Final settlement statements could not be loaded.")
      })
    return () => request.abort()
  }, [token])

  async function download(statement: Statement) {
    setError("")
    try {
      await downloadAdminBlob(`${settlementsPath}/${statement.id}/statement.pdf`, token, `${statement.reference}.pdf`)
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "The final settlement statement could not be downloaded.")
    }
  }

  if (!statements.length && !error) return null
  return <section aria-label="Final settlement statements" className="space-y-3">
    <ProfileSectionHeader title="Final settlement statements" />
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <ul className="divide-y rounded-md border">
      {statements.map((statement) => <li key={statement.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
        <div><p className="font-medium">{statement.reference}</p>
          <p className="text-muted-foreground">{statement.exit_date} · {formatFinanceMoney(statement.net_amount, statement.currency)}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void download(statement)}>Download statement</Button>
      </li>)}
    </ul>
  </section>
}
