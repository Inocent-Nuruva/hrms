"use client"

import * as React from "react"
import { Badge, Button, Card, Combobox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Input, Option, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow, Text, Textarea } from "@fluentui/react-components"
import { Add20Regular, Search20Regular } from "@fluentui/react-icons"
import { Layers3, Package } from "lucide-react"
import { AppDrawer } from "@/components/ui/app-drawer"
import { DateInput } from "@/components/ui/date-input"
import { FluentSelect } from "@/components/ui/fluent-select"
import { UmojaLoader } from "@/components/ui/umoja-loader"
import { readStoredToken } from "@/components/dashboard/employee-profile/profile-shared"
import { createAssetBatch, createAssetCategory, createInventoryAsset, issueInventoryAsset, listAssetBatches, listAssetCategories, listEmployees, listInventoryAssets, type AdminRecord, type AssetBatchRecord, type AssetCategoryRecord, type InventoryAssetRecord } from "@/lib/admin-api"

const fullName = (row: AdminRecord) => `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim() || String(row.employee_no ?? row.id)
const legacyAssetTypes: Record<string, string> = {
  laptop: "laptop", laptops: "laptop", phone: "phone", phones: "phone",
  "sim card": "sim_card", "sim cards": "sim_card", "id card": "id_card", "id cards": "id_card",
  "access card": "access_card", "access cards": "access_card", key: "keys", keys: "keys",
  vehicle: "vehicle", vehicles: "vehicle",
}
const legacyTypeForCategory = (name: string) => legacyAssetTypes[name.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ")] ?? "other"

function EmptyInventoryIllustration() {
  return <svg viewBox="0 0 190 140" fill="none" className="h-28 w-40 max-w-full text-primary" aria-hidden="true">
    <ellipse cx="95" cy="124" rx="78" ry="11" fill="currentColor" opacity=".11" />
    <path d="M51 56 95 66l44-10v54l-44 11-44-11V56Z" fill="var(--card)" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
    <path d="M95 66v55M51 56l44-14 44 14M51 56 36 77l43 10 16-21M139 56l15 21-43 10-16-21" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
    <path d="M95 42v-18m-25 24-11-12m61 12 11-12" stroke="currentColor" strokeWidth="5" strokeLinecap="round" opacity=".35" />
  </svg>
}

export function AssetInventorySection({ canManage, canCreate, onIssued }: { canManage: boolean; canCreate: boolean; onIssued: () => void }) {
  const [rows, setRows] = React.useState<InventoryAssetRecord[]>([])
  const [total, setTotal] = React.useState(0)
  const [page, setPage] = React.useState(1)
  const [search, setSearch] = React.useState("")
  const [filter, setFilter] = React.useState("")
  const [refresh, setRefresh] = React.useState(0)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState("")
  const [createOpen, setCreateOpen] = React.useState(false)
  const [issueAsset, setIssueAsset] = React.useState<InventoryAssetRecord | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [formError, setFormError] = React.useState("")
  const [categories, setCategories] = React.useState<AssetCategoryRecord[]>([])
  const [batches, setBatches] = React.useState<AssetBatchRecord[]>([])
  const [categoryOpen, setCategoryOpen] = React.useState(false)
  const [batchOpen, setBatchOpen] = React.useState(false)
  const [catalogName, setCatalogName] = React.useState("")
  const [catalogDescription, setCatalogDescription] = React.useState("")
  const [catalogError, setCatalogError] = React.useState("")
  const [categoryId, setCategoryId] = React.useState("")
  const [batchId, setBatchId] = React.useState("")
  const [purchaseDate, setPurchaseDate] = React.useState("")
  const [purchaseCost, setPurchaseCost] = React.useState("")
  const [warrantyExpiry, setWarrantyExpiry] = React.useState("")
  const [name, setName] = React.useState("")
  const [tag, setTag] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [condition, setCondition] = React.useState("")
  const [employeeSearch, setEmployeeSearch] = React.useState("")
  const [employees, setEmployees] = React.useState<AdminRecord[]>([])
  const [employeeLoading, setEmployeeLoading] = React.useState(false)
  const [employeeId, setEmployeeId] = React.useState<number | null>(null)
  function closeCatalog() {
    setCategoryOpen(false)
    setBatchOpen(false)
  }

  function openCatalog(kind: "category" | "batch") {
    setCatalogName("")
    setCatalogDescription("")
    setCatalogError("")
    setCategoryOpen(kind === "category")
    setBatchOpen(kind === "batch")
  }

  React.useEffect(() => {
    const token = readStoredToken()
    if (!token) return
    let cancelled = false
    void listInventoryAssets(token, { page, search: filter }).then((result) => {
      if (cancelled) return
      setRows(result.rows)
      setTotal(result.total)
      setError("")
    }).catch((cause) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load inventory.") })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [page, filter, refresh])

  React.useEffect(() => {
    const token = readStoredToken()
    if (!token) return
    let cancelled = false
    void Promise.all([listAssetCategories(token), listAssetBatches(token)]).then(([categoryRows, batchRows]) => {
      if (cancelled) return
      setCategories(categoryRows)
      setBatches(batchRows)
    }).catch((cause) => { if (!cancelled) setCatalogError(cause instanceof Error ? cause.message : "Could not load asset setup.") })
    return () => { cancelled = true }
  }, [])

  async function saveCatalog(kind: "category" | "batch") {
    const token = readStoredToken()
    if (!token || !canCreate || saving) return
    if (!catalogName.trim()) { setCatalogError(kind === "category" ? "Enter a category name." : "Enter a batch number."); return }
    setSaving(true); setCatalogError("")
    try {
      if (kind === "category") {
        const row = await createAssetCategory(token, { name: catalogName.trim(), description: catalogDescription.trim() || undefined })
        setCategories((current) => [...current, row].sort((a, b) => a.name.localeCompare(b.name)))
        setCategoryId(String(row.id)); closeCatalog()
      } else {
        const row = await createAssetBatch(token, { batch_number: catalogName.trim(), description: catalogDescription.trim() || undefined })
        setBatches((current) => [row, ...current]); setBatchId(String(row.id)); closeCatalog()
      }
      setCatalogName(""); setCatalogDescription("")
    } catch (cause) { setCatalogError(cause instanceof Error ? cause.message : "Could not save asset setup.") }
    finally { setSaving(false) }
  }

  React.useEffect(() => {
    const token = readStoredToken()
    const query = employeeSearch.trim()
    if (!issueAsset || !token || employeeId || (query.length > 0 && query.length < 2)) return
    let cancelled = false
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void listEmployees(token, { page: 1, limit: 20, search: query || undefined }, { signal: controller.signal })
        .then((result) => { if (!cancelled) setEmployees(result.rows) })
        .catch((cause) => { if (!cancelled) setFormError(cause instanceof Error ? cause.message : "Could not search employees.") })
        .finally(() => { if (!cancelled) setEmployeeLoading(false) })
    }, query ? 300 : 0)
    return () => { cancelled = true; window.clearTimeout(timer); controller.abort() }
  }, [issueAsset, employeeSearch, employeeId])

  async function create() {
    const token = readStoredToken()
    if (!token || !canCreate || saving) return
    if (!name.trim() || !tag.trim() || !categoryId) { setFormError("Category, name and asset tag are required."); return }
    if (purchaseCost && (!Number.isFinite(Number(purchaseCost)) || Number(purchaseCost) < 0)) { setFormError("Enter a valid purchase cost."); return }
    setSaving(true); setFormError("")
    try {
      const selectedCategory = categories.find((category) => String(category.id) === categoryId)
      await createInventoryAsset(token, { asset_type: legacyTypeForCategory(selectedCategory?.name ?? ""), name: name.trim(), tag: tag.trim(), category_id: Number(categoryId), batch_id: batchId ? Number(batchId) : undefined, purchase_date: purchaseDate || undefined, purchase_cost: purchaseCost ? Number(purchaseCost) : undefined, warranty_expiry: warrantyExpiry || undefined, description: description.trim() || undefined, condition: condition.trim() || undefined })
      setCreateOpen(false); setName(""); setTag(""); setDescription(""); setCondition(""); setPurchaseDate(""); setPurchaseCost(""); setWarrantyExpiry("")
      setPage(1); setRefresh((current) => current + 1)
    } catch (cause) { setFormError(cause instanceof Error ? cause.message : "Could not create asset.") }
    finally { setSaving(false) }
  }

  async function issue() {
    const token = readStoredToken()
    if (!token || !issueAsset || !employeeId || !canManage || saving) { setFormError("Select an employee to issue this asset."); return }
    setSaving(true); setFormError("")
    try {
      await issueInventoryAsset(token, issueAsset.id, employeeId)
      setIssueAsset(null); setEmployeeId(null); setEmployeeSearch(""); setEmployees([])
      setRefresh((current) => current + 1); onIssued()
    } catch (cause) { setFormError(cause instanceof Error ? cause.message : "Could not issue the asset.") }
    finally { setSaving(false) }
  }

  return <section className="mt-8" aria-label="Asset inventory">
    <div className="grid gap-5 border-b border-border pb-7 md:grid-cols-2 md:gap-0" aria-label="Asset setup">
      <div className="flex min-w-0 flex-wrap items-center gap-4 md:pr-6">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary" aria-hidden="true"><Layers3 className="size-7" strokeWidth={1.7} /></span>
        <div className="min-w-0 flex-1"><h2 className="text-base font-semibold text-foreground">Categories</h2><p className="mt-0.5 text-sm text-muted-foreground">{categories.length ? categories.map((row) => row.name).join(", ") : "Create a category before adding assets."}</p></div>
        {canCreate && <Button size="large" className="!w-full sm:!w-auto" onClick={() => openCatalog("category")}>Create category</Button>}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-4 border-t border-border pt-5 md:border-l md:border-t-0 md:py-0 md:pl-6">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary" aria-hidden="true"><Package className="size-7" strokeWidth={1.7} /></span>
        <div className="min-w-0 flex-1"><h2 className="text-base font-semibold text-foreground">Batches</h2><p className="mt-0.5 text-sm text-muted-foreground">{batches.length ? batches.map((row) => row.batch_number).join(", ") : "Optional: group related purchases into a batch."}</p></div>
        {canCreate && <Button size="large" className="!w-full sm:!w-auto" onClick={() => openCatalog("batch")}>Create batch</Button>}
      </div>
    </div>
    {catalogError && !categoryOpen && !batchOpen && <Text role="alert">{catalogError}</Text>}
    <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
      <div><h2 className="text-xl font-semibold text-foreground">Asset inventory</h2><p className="mt-1 text-sm text-muted-foreground">Create an asset before assigning it. Available assets can then be issued to employees.</p></div>
      {canCreate && <Button appearance="primary" size="large" icon={<Add20Regular />} onClick={() => { setFormError(""); setCreateOpen(true) }}>Add asset</Button>}
    </div>
    <form className="mt-6 flex flex-col gap-3 sm:flex-row" onSubmit={(event) => { event.preventDefault(); setPage(1); setFilter(search.trim()) }}>
      <Input aria-label="Search inventory" size="large" contentBefore={<Search20Regular />} className="!min-w-0 !w-full sm:!flex-1" placeholder="Asset name or tag" value={search} onChange={(_event, data) => setSearch(data.value)} maxLength={100} />
      <Button size="large" className="sm:min-w-28" type="submit">Search</Button>
    </form>
    {error ? <Card className="mt-6"><Text role="alert">{error}</Text><Button onClick={() => setRefresh((current) => current + 1)}>Retry</Button></Card>
      : loading ? <UmojaLoader variant="content" label="Loading inventory" className="min-h-64" />
        : rows.length === 0 ? <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 py-6 text-center">
            <EmptyInventoryIllustration />
            <p className="text-base text-foreground">{filter ? "No assets match your search." : "No assets have been added to inventory yet."}</p>
            {canCreate && !filter && <Button appearance="primary" size="large" className="mt-1" onClick={() => setCreateOpen(true)}>Add the first asset</Button>}
          </div>
          : <div className="mt-6 overflow-x-auto rounded-lg border border-border"><Table aria-label="Asset inventory" size="small"><TableHeader><TableRow>
            <TableHeaderCell>Asset</TableHeaderCell><TableHeaderCell>Category</TableHeaderCell><TableHeaderCell>Batch</TableHeaderCell><TableHeaderCell>Tag</TableHeaderCell><TableHeaderCell>Status</TableHeaderCell><TableHeaderCell>Action</TableHeaderCell>
          </TableRow></TableHeader><TableBody>{rows.map((row) => <TableRow key={row.id}>
            <TableCell><strong>{row.name}</strong></TableCell><TableCell>{categories.find((category) => category.id === row.category_id)?.name ?? "Uncategorized"}</TableCell><TableCell>{batches.find((batch) => batch.id === row.batch_id)?.batch_number ?? "—"}</TableCell><TableCell>{row.tag}</TableCell>
            <TableCell><Badge appearance="tint" color={row.status === "AVAILABLE" ? "success" : row.status === "MISSING" ? "danger" : "informative"}>{row.status}</Badge></TableCell>
            <TableCell>{canManage && row.status === "AVAILABLE" ? <Button size="small" onClick={() => { setIssueAsset(row); setFormError("") }}>Issue to employee</Button> : "—"}</TableCell>
          </TableRow>)}</TableBody></Table></div>}
    {total > 20 && <div className="flex items-center justify-end gap-2"><Text size={200}>Page {page} of {Math.ceil(total / 20)}</Text><Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><Button disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>Next</Button></div>}
    <AppDrawer open={createOpen && !categoryOpen && !batchOpen} onOpenChange={setCreateOpen} title="Add asset" description="Register a physical asset in company inventory. It remains available until issued." size="sm" busy={saving} dirty={Boolean(name || tag || description || condition)} footer={<><Button onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</Button><Button appearance="primary" onClick={() => void create()} disabled={saving}>{saving ? "Saving…" : "Create asset"}</Button></>}>
      <div className="grid gap-4"><div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <FluentSelect label="Category *" value={categoryId} onChange={setCategoryId} placeholder="Select category" options={categories.map((row) => ({ value: String(row.id), label: row.name }))} />
          {canCreate && <Button icon={<Add20Regular />} onClick={() => openCatalog("category")}>Add category</Button>}
        </div>
        {categories.length === 0 && <Text size={200}>No categories yet. Add one here to continue.</Text>}
        <FluentSelect label="Batch" value={batchId} onChange={setBatchId} placeholder="No batch" options={[{ value: "", label: "No batch" }, ...batches.map((row) => ({ value: String(row.id), label: row.batch_number }))]} />
        <Field label="Asset name" required><Input value={name} onChange={(_event, data) => setName(data.value)} maxLength={180} /></Field>
        <Field label="Asset tag or serial number" required><Input value={tag} onChange={(_event, data) => setTag(data.value)} maxLength={120} /></Field>
        <Field label="Description"><Textarea value={description} onChange={(_event, data) => setDescription(data.value)} maxLength={500} /></Field>
        <Field label="Current condition"><Input value={condition} onChange={(_event, data) => setCondition(data.value)} maxLength={50} /></Field>
        <Field label="Purchase date"><DateInput aria-label="Purchase date" className="!max-w-none" value={purchaseDate} onValueChange={setPurchaseDate} /></Field>
        <Field label="Purchase cost"><Input type="number" min="0" step="0.01" value={purchaseCost} onChange={(_event, data) => setPurchaseCost(data.value)} /></Field>
        <Field label="Warranty expiry"><DateInput aria-label="Warranty expiry" className="!max-w-none" value={warrantyExpiry} onValueChange={setWarrantyExpiry} /></Field>
        {formError && <Text role="alert">{formError}</Text>}</div>
    </AppDrawer>
    <Dialog open={categoryOpen || batchOpen} onOpenChange={(_event, data) => { if (!data.open && !saving) closeCatalog() }}>
      <DialogSurface><DialogBody>
        <DialogTitle>{categoryOpen ? "Create asset category" : "Create asset batch"}</DialogTitle>
        <DialogContent className="grid gap-4">
          <Text size={200}>{categoryOpen ? "Add a category for this asset. Your asset details will stay in the sheet." : "Group assets acquired together."}</Text>
          <Field label={categoryOpen ? "Category name" : "Batch number"} required><Input value={catalogName} onChange={(_event, data) => setCatalogName(data.value)} maxLength={categoryOpen ? 120 : 80} /></Field>
          <Field label="Description"><Textarea value={catalogDescription} onChange={(_event, data) => setCatalogDescription(data.value)} maxLength={500} /></Field>
          {catalogError && <Text role="alert">{catalogError}</Text>}
        </DialogContent>
        <DialogActions><Button disabled={saving} onClick={closeCatalog}>Cancel</Button><Button appearance="primary" disabled={saving} onClick={() => void saveCatalog(categoryOpen ? "category" : "batch")}>{saving ? "Saving…" : categoryOpen ? "Create category" : "Create batch"}</Button></DialogActions>
      </DialogBody></DialogSurface>
    </Dialog>
    <AppDrawer open={Boolean(issueAsset)} onOpenChange={(open) => { if (!open) { setIssueAsset(null); setEmployeeId(null); setEmployeeSearch(""); setEmployees([]); setEmployeeLoading(false) } }} title="Issue asset" description={issueAsset ? `${issueAsset.name} (${issueAsset.tag})` : undefined} size="sm" busy={saving} footer={<><Button disabled={saving} onClick={() => setIssueAsset(null)}>Cancel</Button><Button appearance="primary" disabled={saving || !employeeId} onClick={() => void issue()}>{saving ? "Issuing…" : "Issue asset"}</Button></>}>
      <div className="space-y-3"><Field label="Employee" required hint="Select an employee or type a name or employee number.">
        <Combobox aria-label="Employee" className="!w-full" placeholder="Search employees" value={employeeSearch} selectedOptions={employeeId ? [String(employeeId)] : []} onFocus={(event) => event.currentTarget.select()} onChange={(event) => { const query = event.target.value; setEmployeeSearch(query); setEmployeeId(null); setEmployees([]); setFormError(""); setEmployeeLoading(query.trim().length >= 2 || query.length === 0) }} onOptionSelect={(_event, data) => { const employee = employees.find((row) => String(row.id) === data.optionValue); if (!employee) return; setEmployeeId(Number(employee.id)); setEmployeeSearch(`${fullName(employee)} (${String(employee.employee_no ?? "")})`); setEmployeeLoading(false) }} positioning="below" listbox={{ style: { maxHeight: 240, overflowY: "auto", zIndex: 100000 } }}>
          {employees.map((employee) => <Option key={String(employee.id)} value={String(employee.id)} text={`${fullName(employee)} (${String(employee.employee_no ?? "")})`}>{fullName(employee)} ({String(employee.employee_no ?? "")})</Option>)}
        </Combobox>
      </Field>
        {employeeLoading && <Text size={200} role="status">Searching employees…</Text>}{formError && <Text role="alert">{formError}</Text>}</div>
    </AppDrawer>
  </section>
}
