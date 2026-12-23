"use client"

import * as React from "react"
import { DownloadIcon, KeyRoundIcon } from "lucide-react"

import { FluentLoadingIndicator } from "@/components/common/FluentLoadingIndicator"
import { Button } from "@/components/ui/button"
import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { toast } from "@/components/ui/fluent-toast-store"
import {
  downloadEmployeeImportSignInSheet,
  getEmployeeImportSignInSheetStatus,
  type EmployeeImportSignInSheetStatus,
} from "@/lib/admin-api"
import { cn } from "@/lib/utils"

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`
}

function formatIssuedAt(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

/**
 * Sign-in sheet of an employee import: new employees get no verification
 * email; HR downloads their temporary passwords here instead. Each download
 * issues fresh passwords to everyone in the batch who has not signed in yet.
 */
export function EmployeeImportSignInSheet({
  token,
  batchId,
  dense = false,
}: {
  token: string
  batchId: string
  dense?: boolean
}) {
  const [status, setStatus] = React.useState<EmployeeImportSignInSheetStatus | null>(null)
  const [unavailable, setUnavailable] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [downloading, setDownloading] = React.useState(false)
  const requestRef = React.useRef(0)

  const load = React.useCallback(async () => {
    const request = ++requestRef.current
    setLoadError(null)
    for (let attempt = 1; ; attempt += 1) {
      try {
        const next = await getEmployeeImportSignInSheetStatus(token, batchId)
        if (request !== requestRef.current) return
        setStatus(next)
        setUnavailable(false)
        return
      } catch (error) {
        if (request !== requestRef.current) return
        // Any write elsewhere in the app cancels GETs in flight: ask again.
        if (isAbortError(error) && attempt < MAX_ATTEMPTS) continue
        const code = (error as { status?: number } | null)?.status
        if (code === 403 || code === 404) {
          // No employee_import:execute, or a batch this company cannot see.
          setUnavailable(true)
          return
        }
        setLoadError(
          isAbortError(error)
            ? "The sign-in sheet status could not be loaded."
            : error instanceof Error && error.message
              ? error.message
              : "The sign-in sheet status could not be loaded.",
        )
        return
      }
    }
  }, [batchId, token])

  React.useEffect(() => {
    void load()
    return () => {
      requestRef.current += 1
    }
  }, [load])

  if (unavailable) return null
  if (loadError || !status) {
    return (
      <SignInSheetFrame dense={dense}>
        <div className="flex min-w-0 items-center gap-2 text-[11px] leading-snug">
          {loadError ? (
            <>
              <p className="min-w-0 flex-1 text-muted-foreground">{loadError}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 shrink-0 px-2 text-[11px]"
                onClick={() => void load()}
              >
                Retry
              </Button>
            </>
          ) : (
            <>
              <FluentLoadingIndicator className="size-3 animate-spin text-muted-foreground" />
              <p className="text-muted-foreground">Checking who still needs a temporary password…</p>
            </>
          )}
        </div>
      </SignInSheetFrame>
    )
  }
  if (status.eligibleCount === 0 && !status.lastIssuedAt) return null

  const handleDownload = async () => {
    const count = status.eligibleCount
    const message = status.lastIssuedAt
      ? `A sheet was already issued on ${formatIssuedAt(status.lastIssuedAt)}. Downloading again gives new temporary passwords to the ${plural(count, "employee")} who have not signed in yet, and the earlier sheet stops working for them.`
      : `This gives ${plural(count, "employee")} a temporary password and downloads them in an Excel file. Keep the file confidential, and give each employee only their own row.`
    const confirmed = await fluentConfirm(message, {
      title: status.lastIssuedAt ? "Issue new temporary passwords" : "Download sign-in sheet",
      confirmLabel: "Download",
    })
    if (!confirmed) return

    setDownloading(true)
    try {
      const sheet = await downloadEmployeeImportSignInSheet(token, batchId)
      saveBlob(sheet.blob, sheet.filename)
      toast.success(`Sign-in sheet downloaded for ${plural(count, "employee")}.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The sign-in sheet could not be downloaded.")
    } finally {
      setDownloading(false)
      void load()
    }
  }

  return (
    <SignInSheetFrame dense={dense}>
      <div className={cn("flex min-w-0 gap-2", dense ? "items-center" : "items-start")}>
        <KeyRoundIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 text-[11px] leading-snug">
          <p className="font-medium text-foreground">
            {status.eligibleCount > 0
              ? `${plural(status.eligibleCount, "employee")} waiting for a temporary password`
              : "Every employee from this import has signed in or set a password"}
          </p>
          <p className="mt-0.5 text-muted-foreground">
            {status.lastIssuedAt
              ? `Last issued ${formatIssuedAt(status.lastIssuedAt)}${status.lastIssuedCount !== null ? ` to ${plural(status.lastIssuedCount, "employee")}` : ""}.`
              : "No verification email is sent. Give each employee their row; they set their own password at first sign-in."}
          </p>
        </div>
        {status.eligibleCount > 0 ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 shrink-0 gap-1.5 px-2 text-[11px]"
            disabled={downloading}
            onClick={() => void handleDownload()}
          >
            {downloading ? (
              <FluentLoadingIndicator className="size-3 animate-spin" />
            ) : (
              <DownloadIcon className="size-3" />
            )}
            {status.lastIssuedAt ? "Issue again" : "Download"}
          </Button>
        ) : null}
      </div>
    </SignInSheetFrame>
  )
}

const MAX_ATTEMPTS = 3

function isAbortError(error: unknown) {
  return error instanceof Error
    ? error.name === "AbortError"
    : (error as { name?: string } | null)?.name === "AbortError"
}

function SignInSheetFrame({ dense, children }: { dense: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "min-w-0 space-y-1.5",
        dense ? "rounded-lg border border-border bg-muted/20 px-2.5 py-2" : "border-t border-border pt-4 sm:col-span-2",
      )}
      data-testid="employee-import-sign-in-sheet"
    >
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        Sign-in sheet
      </p>
      {children}
    </div>
  )
}
