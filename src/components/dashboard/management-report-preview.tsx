"use client"

import * as React from "react"
import { Button, Field } from "@fluentui/react-components"
import { adminRequest, downloadAdminBlob } from "@/lib/admin-api"

type Report = {
  title: string
  summary: string[]
  limitations: string[]
  sections: Array<{ title: string; columns: string[]; rows: Array<Record<string, string | number | null>> }>
}
type ReportOption = { value: string; label: string; endpoint: string }

export function ManagementReportPreview({ options, token, query }: {
  options: ReportOption[]; token: string; query: string
}) {
  const [selected, setSelected] = React.useState("")
  const [report, setReport] = React.useState<Report | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const option = options.find((item) => item.value === selected) ?? options[0]
  const getPath = (format: string) => option.endpoint + "/" + format + "?" +
    new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(query)), report: option.value })

  React.useEffect(() => { setReport(null) }, [query, selected])
  if (!option) return null
  async function run(format: string) {
    setError("")
    setBusy(true)
    try {
      if (format === "json") {
        setReport(await adminRequest<Report>(getPath(format), { token, dedupe: false }))
      } else {
        const file = await downloadAdminBlob(getPath(format), token, option.value + "." + format)
        const url = URL.createObjectURL(file.blob)
        const link = document.createElement("a")
        link.href = url
        link.download = file.filename
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the report.")
    } finally {
      setBusy(false)
    }
  }

  return <details className="mb-4 rounded-lg border p-3">
    <summary className="cursor-pointer font-medium">Management reports</summary>
    <div className="my-3 flex flex-wrap items-end gap-2">
      <Field label="Report">
        <select aria-label="Report" className="rounded border bg-background p-2" value={option.value} onChange={(event) => setSelected(event.target.value)}>
          {options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </Field>
      <Button disabled={busy} onClick={() => void run("json")}>Preview report</Button>
      {["csv", "xlsx", "pdf"].map((format) =>
        <Button key={format} disabled={busy} onClick={() => void run(format)}>Download {format.toUpperCase()}</Button>)}
    </div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {report && <section className="space-y-3" aria-label={report.title}>
      <h2 className="font-semibold">{report.title}</h2>
      {[...report.summary, ...report.limitations].map((line) => <p key={line} className="text-sm text-muted-foreground">{line}</p>)}
      {report.sections.map((section) => <div key={section.title} className="max-h-96 overflow-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{section.title}</caption>
          <thead><tr>{section.columns.map((column) => <th scope="col" key={column} className="border-b px-2 py-1">{column}</th>)}</tr></thead>
          <tbody>{section.rows.map((row, index) => <tr key={index}>
            {section.columns.map((column) => <td className="border-b px-2 py-1" key={column}>{row[column] ?? "—"}</td>)}
          </tr>)}</tbody>
        </table>
      </div>)}
    </section>}
  </details>
}
