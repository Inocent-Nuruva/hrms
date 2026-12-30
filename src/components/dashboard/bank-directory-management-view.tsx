"use client"

import * as React from "react"
import { refreshBankDirectory } from "@/components/common/bank-select"
import { Add20Regular, Building32Color, Building48Color, BuildingBank20Regular, BuildingBank48Filled, Delete20Regular, Dismiss20Regular, DocumentFolder24Color, Edit20Regular, SearchSparkle48Color } from "@fluentui/react-icons"
import { Badge, Button, Persona } from "@fluentui/react-components"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { StandardTable, StandardTableBody, StandardTableCell, StandardTableHead, StandardTableHeader, StandardTableRow } from "@/components/ui/standard-fluent-table"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Checkbox } from "@/components/ui/checkbox"
import { FileDropzone } from "@/components/ui/file-dropzone"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"

import { fluentConfirm } from "@/components/ui/fluent-dialog-service"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { useAuth } from "@/hooks/useAuth"
import {
  createCompanyBank,
  deleteCompanyBank,
  listCompanyBanks,
  resolveBackendMediaUrl,
  updateCompanyBank,
  uploadCompanyBankLogo,
  type AdminRecord,
} from "@/lib/admin-api"
import { canPerformPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

function bankLogo(bank: AdminRecord | null) {
  return typeof bank?.logo_url === "string" ? bank.logo_url : ""
}

function BankEmptyState({
  search,
  onAdd,
  onClearSearch,
}: {
  search: string
  onAdd: () => void
  onClearSearch: () => void
}) {
  const noMatches = Boolean(search.trim())
  return <div role="status" className="flex min-h-72 flex-col items-center justify-center px-4 py-10 text-center sm:px-6">
    <div aria-hidden="true" className="relative mb-5 h-24 w-28">
      {noMatches ? <>
        <Building32Color className="absolute bottom-2 left-1 size-10" />
        <SearchSparkle48Color className="absolute right-0 top-0 size-16" />
      </> : <>
        <Building48Color className="absolute left-2 top-0 size-16" />
        <BuildingBank48Filled className="absolute bottom-0 right-1 size-12 text-primary" />
        <DocumentFolder24Color className="absolute bottom-0 left-0 size-9" />
      </>}
    </div>
    <h2 className="text-lg font-semibold text-foreground">{noMatches ? "No banks match your search" : "Start your bank directory"}</h2>
    <p className="mt-1 max-w-sm text-sm text-muted-foreground">{noMatches ? `No bank matches “${search.trim()}”. Try another name or clear the search.` : "Add banks so employees can select them for their records and payroll."}</p>
    <Button className="mt-5" appearance={noMatches ? "secondary" : "primary"} icon={noMatches ? <Dismiss20Regular /> : <Add20Regular />} onClick={noMatches ? onClearSearch : onAdd}>
      {noMatches ? "Clear search" : "Add a bank"}
    </Button>
  </div>
}

export function BankDirectoryManagementView() {
  const { user } = useAuth()
  return <CompanyBankDirectory key={user?.companyId ?? "signed-out"} />
}

function CompanyBankDirectory() {
  const actor = useDashboardActor()
  const allowed =
    actor.ready &&
    actor.scope === "company" &&
    canPerformPermission(actor.permissionLabels, "employees:update")
  const [banks, setBanks] = React.useState<AdminRecord[]>([])
  const [search, setSearch] = React.useState("")
  const [editing, setEditing] = React.useState<AdminRecord | null>(null)
  const [name, setName] = React.useState("")
  const [logoUrl, setLogoUrl] = React.useState("")
  const [file, setFile] = React.useState<File | null>(null)
  const [removeLogo, setRemoveLogo] = React.useState(false)
  const [active, setActive] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [loading, setLoading] = React.useState(true)
  const [loadAttempt, setLoadAttempt] = React.useState(0)
  const [loadError, setLoadError] = React.useState("")
  const [error, setError] = React.useState("")
  const [message, setMessage] = React.useState("")
  const [formOpen, setFormOpen] = React.useState(false)
  const nameInput = React.useRef<HTMLInputElement>(null)
  const query = search.trim().toLocaleLowerCase()
  const visibleBanks = query
    ? banks.filter((bank) => String(bank.name ?? "").toLocaleLowerCase().includes(query))
    : banks
  const activeCount = banks.filter((bank) => bank.is_active !== false).length

  // The form lives in a drawer: focus the name field once it has mounted.
  React.useEffect(() => {
    if (!formOpen) return
    const frame = window.requestAnimationFrame(() => nameInput.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [formOpen])

  React.useEffect(() => {
    let current = true
    const token = readStoredSessionTokens().accessToken
    if (!allowed || !token) return
    setLoading(true)
    setLoadError("")
    listCompanyBanks(token, true)
      .then((rows) => {
        if (current) setBanks(rows)
      })
      .catch((e: Error) => {
        if (current) setLoadError(e.message)
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [allowed, loadAttempt])

  // Bank pickers elsewhere cache the directory; drop it whenever it changes here.
  React.useEffect(() => {
    refreshBankDirectory()
  }, [banks])

  function openForm(bank: AdminRecord | null) {
    setEditing(bank)
    setName(typeof bank?.name === "string" ? bank.name : "")
    const url = bankLogo(bank)
    setLogoUrl(url.startsWith("/uploads/") ? "" : url)
    setActive(bank?.is_active !== false)
    setRemoveLogo(false)
    setFile(null)
    setError("")
    setMessage("")
    if (bank) nameInput.current?.focus()
  }

  function showBank(bank: AdminRecord) {
    setBanks((rows) =>
      [...rows.filter((row) => row.id !== bank.id), bank].sort((left, right) =>
        String(left.name).localeCompare(String(right.name))
      )
    )
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const token = readStoredSessionTokens().accessToken
    if (!allowed || !token || busy || !name.trim()) return
    setBusy(true)
    setError("")
    setMessage("")
    let saved: AdminRecord | undefined
    try {
      const details: AdminRecord = { name: name.trim(), is_active: active }
      const previous = bankLogo(editing)
      if (removeLogo) details.logo_url = null
      else if (
        !file &&
        (logoUrl.trim() || (previous && !previous.startsWith("/uploads/")))
      )
        details.logo_url = logoUrl.trim() || null
      saved = editing
        ? await updateCompanyBank(token, Number(editing.id), details)
        : await createCompanyBank(token, details)
      showBank(saved)
      if (file)
        showBank(await uploadCompanyBankLogo(token, Number(saved.id), file))
      openForm(null)
      setFormOpen(false)
      setMessage(editing ? "Bank updated." : "Bank added.")
    } catch (e) {
      const detail = e instanceof Error ? e.message : "The request failed."
      if (saved) {
        setEditing(saved)
        setError(`Bank details saved. The logo upload failed. ${detail}`)
      } else setError(detail)
    } finally {
      setBusy(false)
    }
  }

  async function remove(bank: AdminRecord) {
    if (
      !allowed ||
      busy ||
      !(await fluentConfirm(
        `Remove ${bank.name} from the directory? Existing employee and payroll records keep their saved bank details.`,
        { title: "Delete bank?", confirmLabel: "Delete bank" }
      ))
    )
      return
    const token = readStoredSessionTokens().accessToken
    if (!token) return
    setBusy(true)
    setMessage("")
    setError("")
    try {
      await deleteCompanyBank(token, Number(bank.id))
      setBanks((rows) => rows.filter((row) => row.id !== bank.id))
      if (editing?.id === bank.id) openForm(null)
      setMessage("Bank deleted.")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the bank.")
    } finally {
      setBusy(false)
    }
  }

  if (!actor.ready) return null
  if (!allowed)
    return (
      <p role="alert">You do not have access to manage this bank directory.</p>
    )
  return (
    <PageShell spacing="tight" className="overflow-hidden">
      <PageShellHeader
        title="Bank directory"
        description="Banks employees and payroll can pick from."
        icon={BuildingBank20Regular}
        dense
        actions={
          <Button
            appearance="primary"
            icon={<Add20Regular />}
            disabled={busy || loading}
            onClick={() => {
              openForm(null)
              setFormOpen(true)
            }}
          >
            New bank
          </Button>
        }
      />
      <PageShellToolbar
        search={<Input type="search" aria-label="Search banks" placeholder="Search banks" value={search} onChange={(_, data) => setSearch(data.value)} />}
        summary={loadError ? "Bank directory unavailable" : loading ? "Loading banks…" : `${visibleBanks.length} of ${banks.length} banks · ${activeCount} active`}
        onRefresh={() => setLoadAttempt((attempt) => attempt + 1)}
        refreshing={loading}
        refreshLabel="Refresh bank directory"
      />
      <PageShellBody flush>
        <div className="space-y-3 px-4 pt-3 sm:px-6">
        {error && !formOpen && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        {loadError && (
          <div role="alert">
            {loadError}{" "}
            <Button onClick={() => setLoadAttempt((n) => n + 1)}>
              Retry loading banks
            </Button>
          </div>
        )}
        {loading ? (
          <p role="status">Loading banks…</p>
        ) : null}
        </div>
        {!loading && !loadError && (visibleBanks.length ? <div className="w-full overflow-x-auto">
          <StandardTable className="min-w-[34rem] table-fixed">
            <StandardTableHeader><StandardTableRow>
              <StandardTableHead className="w-[58%]">Bank</StandardTableHead>
              <StandardTableHead className="w-[17%]">Status</StandardTableHead>
              <StandardTableHead className="w-[25%] text-right">Actions</StandardTableHead>
            </StandardTableRow></StandardTableHeader>
            <StandardTableBody>{visibleBanks.map((bank) => {
              const bankName = String(bank.name ?? "")
              const logo = resolveBackendMediaUrl(bankLogo(bank))
              return <StandardTableRow key={String(bank.id)}>
                <StandardTableCell title={bankName}><Persona
                  name={bankName}
                  primaryText={bankName}
                  size="medium"
                  avatar={{ image: logo ? { src: logo, alt: "", loading: "lazy", referrerPolicy: "no-referrer" } : undefined, icon: <BuildingBank20Regular />, color: "brand" }}
                  className="min-w-0"
                /></StandardTableCell>
                <StandardTableCell><Badge appearance="outline" color={bank.is_active === false ? "subtle" : "success"}>{bank.is_active === false ? "Inactive" : "Active"}</Badge></StandardTableCell>
                <StandardTableCell><div className="flex items-center justify-end gap-1">
                  <Button size="small" appearance="subtle" icon={<Edit20Regular />} disabled={busy} aria-label={`Edit ${bankName}`} title={`Edit ${bankName}`} onClick={() => { openForm(bank); setFormOpen(true) }}>Edit</Button>
                  <Button size="small" appearance="subtle" icon={<Delete20Regular />} disabled={busy} aria-label={`Delete ${bankName}`} title={`Delete ${bankName}`} onClick={() => void remove(bank)}>Delete</Button>
                </div></StandardTableCell>
              </StandardTableRow>
            })}</StandardTableBody>
          </StandardTable>
        </div> : <BankEmptyState
          search={banks.length ? search : ""}
          onClearSearch={() => setSearch("")}
          onAdd={() => { setSearch(""); openForm(null); setFormOpen(true) }}
        />)}
      </PageShellBody>
      <AppDrawer
        open={formOpen}
        onOpenChange={(open) => {
          if (open) return
          openForm(null)
          setFormOpen(false)
        }}
        size="md"
        busy={busy}
        icon={editing ? <Edit20Regular /> : <Add20Regular />}
        title={editing ? "Edit bank" : "Add bank"}
        footer={
          <>
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                openForm(null)
                setFormOpen(false)
              }}
            >
              Cancel
            </Button>
            <Button
              appearance="primary"
              type="submit"
              form="bank-directory-form"
              disabled={busy || loading || !name.trim()}
            >
              {editing ? "Save changes" : "Add bank"}
            </Button>
          </>
        }
      >
        <form id="bank-directory-form" onSubmit={save}>
          <fieldset
            disabled={busy || loading}
            className="grid gap-4"
          >
            <FormField label="Bank name" required>
              <Input
                ref={nameInput}
                required
                maxLength={160}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </FormField>
            <FormField label="Logo URL">
              <Input
                type="url"
                maxLength={500}
                disabled={removeLogo || Boolean(file)}
                value={logoUrl}
                onChange={(event) => setLogoUrl(event.target.value)}
              />
            </FormField>
            <FormField label="Or upload a logo">
              <FileDropzone
                file={file}
                disabled={removeLogo}
                accept="image/png,image/jpeg,image/webp"
                onFileChange={(next) => setFile(next)}
              />
            </FormField>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={active}
                  onCheckedChange={(checked) => setActive(checked)}
                />
                Active
              </label>
              {bankLogo(editing) && (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={removeLogo}
                    disabled={Boolean(file)}
                    onCheckedChange={(checked) => setRemoveLogo(checked)}
                  />
                  Remove existing logo
                </label>
              )}
            </div>
          </fieldset>
        </form>
        {error && formOpen && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        )}
      </AppDrawer>
    </PageShell>
  )
}
