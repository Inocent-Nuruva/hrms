"use client"

import * as React from "react"

import { ContractWarningLink } from "./contract-warning"
import { listNotifications, type NotificationItem } from "@/lib/admin-api"
import { resolveNotificationUrl } from "@/lib/notification-attention"

export function HrContractAlerts({ token, refreshKey }: { token: string; refreshKey: number }) {
  const [data, setData] = React.useState<{ token: string; rows: NotificationItem[] } | null>(null)

  React.useEffect(() => {
    if (!token) return
    let request: AbortController | undefined
    const reload = () => {
      request?.abort()
      const controller = new AbortController()
      request = controller
      void listNotifications(token, { type: "PAYROLL_CONTRACT_WARNING", limit: 5 }, {
        signal: controller.signal, cacheTtlMs: 0, dedupe: false,
      }).then(({ rows }) => {
        if (!controller.signal.aborted) setData({ token, rows })
      }, () => {})
    }
    reload()
    window.addEventListener("focus", reload)
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") reload()
    }, 60_000)
    return () => {
      request?.abort()
      window.removeEventListener("focus", reload)
      window.clearInterval(timer)
    }
  }, [token, refreshKey])

  if (data?.token !== token || !data.rows.length) return null

  return (
    <section className="mx-3 mb-4 rounded-lg border border-border bg-card p-4 sm:mx-4" aria-labelledby="payroll-contract-alerts">
      <h2 id="payroll-contract-alerts" className="text-sm font-semibold">Payroll contract alerts</h2>
      <ul className="mt-2 divide-y divide-border">
        {data.rows.map((row) => (
          <li className="space-y-1 py-2 text-sm" key={row.id}>
            <p className="font-medium text-amber-700 dark:text-amber-300">{row.title}</p>
            <p>{row.message}</p>
            <ContractWarningLink href={resolveNotificationUrl(row)} />
          </li>
        ))}
      </ul>
    </section>
  )
}
