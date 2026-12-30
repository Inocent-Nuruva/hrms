"use client"

import * as React from "react"
import { Badge, Button, Card, Field, Input, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow, Text, Textarea } from "@fluentui/react-components"
import { Add20Regular } from "@fluentui/react-icons"
import { AppDrawer } from "@/components/ui/app-drawer"
import { FluentSelect } from "@/components/ui/fluent-select"
import { readStoredToken } from "@/components/dashboard/employee-profile/profile-shared"
import { createAssetBatch, createAssetCategory, createInventoryAsset, issueInventoryAsset, listAssetBatches, listAssetCategories, listEmployees, listInventoryAssets, type AdminRecord, type AssetBatchRecord, type AssetCategoryRecord, type InventoryAssetRecord } from "@/lib/admin-api"

const types = ["Laptop", "Phone", "SIM card", "ID card", "Access card", "Keys", "Vehicle", "Other"]
const typeOptions = types.map((label) => ({ label, value: label.toLowerCase().replaceAll(" ", "_") }))
const fullName = (row: AdminRecord) => `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim() || String(row.employee_no ?? row.id)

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
  const [type, setType] = React.useState("")
  const [name, setName] = React.useState("")
  const [tag, setTag] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [condition, setCondition] = React.useState("")
  const [employeeSearch, setEmployeeSearch] = React.useState("")
  const [employees, setEmployees] = React.useState<AdminRecord[]>([])
  const [employeeId, setEmployeeId] = React.useState<number | null>(null)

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
        setCategoryId(String(row.id)); setCategoryOpen(false)
      } else {
        const row = await createAssetBatch(token, { batch_number: catalogName.trim(), description: catalogDescription.trim() || undefined })
        setBatches((current) => [row, ...current]); setBatchId(String(row.id)); setBatchOpen(false)
      }
      setCatalogName(""); setCatalogDescription("")
    } catch (cause) { setCatalogError(cause instanceof Error ? cause.message : "Could not save asset setup.") }
    finally { setSaving(false) }
  }

  React.useEffect(() => {
    const token = readStoredToken()
    if (!issueAsset || !token || employeeSearch.trim().length < 2) { setEmployees([]); return }
    let cancelled = false
    const timer = window.setTimeout(() => {
      void listEmployees(token, { page: 1, limit: 20, search: employeeSearch.trim() })
        .then((result) => { if (!cancelled) setEmployees(result.rows) })
        .catch((cause) => { if (!cancelled) setFormError(cause instanceof Error ? cause.message : "Could not search employees.") })
    }, 300)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [issueAsset, employeeSearch])

  async function create() {
    const token = readStoredToken()
    if (!token || !canCreate || saving) return
    if (!type || !name.trim() || !tag.trim() || !categoryId) { setFormError("Category, type, name and asset tag are required."); return }
    if (purchaseCost && (!Number.isFinite(Number(purchaseCost)) || Number(purchaseCost) < 0)) { setFormError("Enter a valid purchase cost."); return }
    setSaving(true); setFormError("")
    try {
      await createInventoryAsset(token, { asset_type: type, name: name.trim(), tag: tag.trim(), category_id: Number(categoryId), batch_id: batchId ? Number(batchId) : undefined, purchase_date: purchaseDate || undefined, purchase_cost: purchaseCost ? Number(purchaseCost) : undefined, warranty_expiry: warrantyExpiry || undefined, description: description.trim() || undefined, condition: condition.trim() || undefined })
      setCreateOpen(false); setType(""); setName(""); setTag(""); setDescription(""); setCondition(""); setPurchaseDate(""); setPurchaseCost(""); setWarrantyExpiry("")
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

  return <section className="mt-7 space-y-4" aria-label="Asset inventory">
    <div className="grid gap-3 md:grid-cols-2" aria-label="Asset setup">
      <Card className="space-y-2"><div className="flex items-center justify-between gap-2"><Text as="h2" size={400} weight="semibold">Categories</Text>{canCreate && <Button size="small" onClick={() => { setCatalogName(""); setCatalogDescription(""); setCatalogError(""); setCategoryOpen(true) }}>Create category</Button>}</div><Text size={200}>{categories.length ? categories.map((row) => row.name).join(", ") : "Create a category before adding assets."}</Text></Card>
      <Card className="space-y-2"><div className="flex items-center justify-between gap-2"><Text as="h2" size={400} weight="semibold">Batches</Text>{canCreate && <Button size="small" onClick={() => { setCatalogName(""); setCatalogDescription(""); setCatalogError(""); setBatchOpen(true) }}>Create batch</Button>}</div><Text size={200}>{batches.length ? batches.map((row) => row.batch_number).join(", ") : "Optional: group related purchases into a batch."}</Text></Card>
    </div>
    {catalogError && !categoryOpen && !batchOpen && <Text role="alert">{catalogError}</Text>}
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><Text as="h2" size={500} weight="semibold">Asset inventory</Text><p className="text-sm text-muted-foreground">Create an asset before assigning it. Available assets can then be issued to employees.</p></div>
      {canCreate && <Button appearance="primary" icon={<Add20Regular />} onClick={() => { setFormError(""); setCreateOpen(true) }}>Add asset</Button>}
    </div>
    <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); setPage(1); setFilter(search.trim()) }}>
      <Input aria-label="Search inventory" className="min-w-0 flex-1" placeholder="Asset name or tag" value={search} onChange={(_event, data) => setSearch(data.value)} maxLength={100} />
      <Button type="submit">Search</Button>
    </form>
    {error ? <Card><Text role="alert">{error}</Text><Button onClick={() => setRefresh((current) => current + 1)}>Retry</Button></Card>
      : loading ? <Text role="status">Loading inventory…</Text>
        : rows.length === 0 ? <Card><Text>No assets have been added to inventory yet.</Text>{canCreate && <Button onClick={() => setCreateOpen(true)}>Add the first asset</Button>}</Card>
          : <div className="overflow-x-auto rounded-lg border border-border"><Table aria-label="Asset inventory" size="small"><TableHeader><TableRow>
            <TableHeaderCell>Asset</TableHeaderCell><TableHeaderCell>Category</TableHeaderCell><TableHeaderCell>Batch</TableHeaderCell><TableHeaderCell>Tag</TableHeaderCell><TableHeaderCell>Status</TableHeaderCell><TableHeaderCell>Action</TableHeaderCell>
          </TableRow></TableHeader><TableBody>{rows.map((row) => <TableRow key={row.id}>
            <TableCell><strong>{row.name}</strong><div className="text-xs text-muted-foreground">{row.asset_type.replaceAll("_", " ")}</div></TableCell><TableCell>{categories.find((category) => category.id === row.category_id)?.name ?? "Uncategorized"}</TableCell><TableCell>{batches.find((batch) => batch.id === row.batch_id)?.batch_number ?? "—"}</TableCell><TableCell>{row.tag}</TableCell>
            <TableCell><Badge appearance="tint" color={row.status === "AVAILABLE" ? "success" : row.status === "MISSING" ? "danger" : "informative"}>{row.status}</Badge></TableCell>
            <TableCell>{canManage && row.status === "AVAILABLE" ? <Button size="small" onClick={() => { setIssueAsset(row); setFormError("") }}>Issue to employee</Button> : "—"}</TableCell>
          </TableRow>)}</TableBody></Table></div>}
    {total > 20 && <div className="flex items-center justify-end gap-2"><Text size={200}>Page {page} of {Math.ceil(total / 20)}</Text><Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><Button disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>Next</Button></div>}
    <AppDrawer open={createOpen} onOpenChange={setCreateOpen} title="Add asset" description="Register a physical asset in company inventory. It remains available until issued." size="sm" busy={saving} dirty={Boolean(type || name || tag || description || condition)} footer={<><Button onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</Button><Button appearance="primary" onClick={() => void create()} disabled={saving}>{saving ? "Saving…" : "Create asset"}</Button></>}>
      <div className="grid gap-4"><FluentSelect label="Category *" value={categoryId} onChange={setCategoryId} placeholder="Select category" options={categories.map((row) => ({ value: String(row.id), label: row.name }))} />
        {categories.length === 0 && <Text size={200}>Create a category first, then return to this form.</Text>}
        <FluentSelect label="Batch" value={batchId} onChange={setBatchId} placeholder="No batch" options={[{ value: "", label: "No batch" }, ...batches.map((row) => ({ value: String(row.id), label: row.batch_number }))]} />
        <FluentSelect label="Asset type *" value={type} onChange={setType} placeholder="Select type" options={typeOptions} />
        <Field label="Asset name" required><Input value={name} onChange={(_event, data) => setName(data.value)} maxLength={180} /></Field>
        <Field label="Asset tag or serial number" required><Input value={tag} onChange={(_event, data) => setTag(data.value)} maxLength={120} /></Field>
        <Field label="Description"><Textarea value={description} onChange={(_event, data) => setDescription(data.value)} maxLength={500} /></Field>
        <Field label="Current condition"><Input value={condition} onChange={(_event, data) => setCondition(data.value)} maxLength={50} /></Field>
        <Field label="Purchase date"><Input type="date" value={purchaseDate} onChange={(_event, data) => setPurchaseDate(data.value)} /></Field>
        <Field label="Purchase cost"><Input type="number" min="0" step="0.01" value={purchaseCost} onChange={(_event, data) => setPurchaseCost(data.value)} /></Field>
        <Field label="Warranty expiry"><Input type="date" value={warrantyExpiry} onChange={(_event, data) => setWarrantyExpiry(data.value)} /></Field>
        {formError && <Text role="alert">{formError}</Text>}</div>
    </AppDrawer>
    <AppDrawer open={categoryOpen || batchOpen} onOpenChange={(open) => { if (!open) { setCategoryOpen(false); setBatchOpen(false) } }} title={categoryOpen ? "Create asset category" : "Create asset batch"} description={categoryOpen ? "Group assets by purpose or type." : "Group assets acquired together."} size="sm" busy={saving} footer={<><Button disabled={saving} onClick={() => { setCategoryOpen(false); setBatchOpen(false) }}>Cancel</Button><Button appearance="primary" disabled={saving} onClick={() => void saveCatalog(categoryOpen ? "category" : "batch")}>{saving ? "Saving…" : categoryOpen ? "Create category" : "Create batch"}</Button></>}>
      <div className="grid gap-4"><Field label={categoryOpen ? "Category name" : "Batch number"} required><Input value={catalogName} onChange={(_event, data) => setCatalogName(data.value)} maxLength={categoryOpen ? 120 : 80} /></Field><Field label="Description"><Textarea value={catalogDescription} onChange={(_event, data) => setCatalogDescription(data.value)} maxLength={500} /></Field>{catalogError && <Text role="alert">{catalogError}</Text>}</div>
    </AppDrawer>
    <AppDrawer open={Boolean(issueAsset)} onOpenChange={(open) => { if (!open) { setIssueAsset(null); setEmployeeId(null); setEmployeeSearch("") } }} title="Issue asset" description={issueAsset ? `${issueAsset.name} (${issueAsset.tag})` : undefined} size="sm" busy={saving} footer={<><Button disabled={saving} onClick={() => setIssueAsset(null)}>Cancel</Button><Button appearance="primary" disabled={saving || !employeeId} onClick={() => void issue()}>{saving ? "Issuing…" : "Issue asset"}</Button></>}>
      <div className="space-y-3"><Field label="Find employee" required><Input value={employeeSearch} onChange={(_event, data) => { setEmployeeSearch(data.value); setEmployeeId(null) }} placeholder="Search by name or number" /></Field>
        {employees.length > 0 && <div className="max-h-48 overflow-auto" aria-label="Employee results">{employees.map((employee) => <Button key={String(employee.id)} appearance={employeeId === Number(employee.id) ? "primary" : "subtle"} className="w-full justify-start" onClick={() => { setEmployeeId(Number(employee.id)); setEmployeeSearch(fullName(employee)); setEmployees([]) }}>{fullName(employee)} ({String(employee.employee_no ?? "")})</Button>)}</div>}
        {employeeId && <Text size={200}>Employee selected.</Text>}{formError && <Text role="alert">{formError}</Text>}</div>
    </AppDrawer>
  </section>
}
