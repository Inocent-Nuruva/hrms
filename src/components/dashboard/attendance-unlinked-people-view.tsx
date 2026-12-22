"use client"

import { useMemo, useState, type FormEvent } from "react"
import { Link20Regular, PersonQuestionMark20Regular } from "@fluentui/react-icons"

import { ATTENDANCE_TABLE_PROPS, AttendanceListError } from "@/components/dashboard/attendance-ops-ui"
import { PageShell, PageShellBody, PageShellHeader } from "@/components/dashboard/page-shell"
import { PageShellToolbar } from "@/components/dashboard/page-shell-toolbar"
import { AppDrawer } from "@/components/ui/app-drawer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ResizableTable, type Column } from "@/components/ui/resizable-table"
import { ServerSearchSelect, searchLocalOptions } from "@/components/ui/server-search-select"
import { useAdminResource } from "@/hooks/use-admin-resource"
import { useDashboardActor } from "@/hooks/use-dashboard-actor"
import { adminRequest } from "@/lib/admin-api"
import { notifyAttendanceReviewChanged } from "@/lib/attendance-review"
import { hasPermission } from "@/lib/dashboard-permissions"
import { readStoredSessionTokens } from "@/lib/session-client"

type Person = {
  device_id: number
  device_name: string | null
  employee_no: string
  person_name: string | null
  punches: number
  first_date: string
  last_date: string
  suggested_employee_id: number | null
}
type Employee = { id: number; employee_no: string; name: string; active: boolean; linked_devices: number[] }
type UnlinkedPeople = { people: Person[]; employees: Employee[] }

const path = "/api/attendance/review/unlinked-people"
const personKey = (person: Person) => `${person.device_id}:${person.employee_no}`

export function AttendanceUnlinkedPeopleView() {
  const actor = useDashboardActor()
  const canLink = hasPermission(actor.companyWidePermissionLabels ?? actor.permissionLabels, "attendance_processing:execute")
  const { data, error, loading, refresh } = useAdminResource<UnlinkedPeople>(path, "Could not load unlinked people.")
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<Person>()
  const [employeeId, setEmployeeId] = useState("")
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const [message, setMessage] = useState("")

  const people = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    const rows = data?.people ?? []
    return term
      ? rows.filter((person) => `${person.person_name ?? ""} ${person.employee_no} ${person.device_name ?? ""}`.toLocaleLowerCase().includes(term))
      : rows
  }, [data, search])
  const employeeById = useMemo(() => new Map(data?.employees.map((employee) => [employee.id, employee])), [data])
  const choices = useMemo(() => !selected ? [] : (data?.employees ?? [])
    .filter((employee) => !employee.linked_devices.includes(selected.device_id)), [data, selected])
  const searchChoices = useMemo(
    () => searchLocalOptions(choices, (employee) => `${employee.name} ${employee.employee_no}`),
    [choices],
  )

  function open(person: Person) {
    setSelected(person)
    setEmployeeId(person.suggested_employee_id ? String(person.suggested_employee_id) : "")
    setSaveError("")
    setMessage("")
  }

  async function link(event: FormEvent) {
    event.preventDefault()
    if (!selected || !employeeId) return
    setSaving(true)
    setSaveError("")
    try {
      const { punches } = await adminRequest<{ punches: number }>(`${path}/link`, {
        token: readStoredSessionTokens().accessToken ?? undefined,
        method: "POST",
        body: { device_id: selected.device_id, employee_no: selected.employee_no, employee_id: Number(employeeId) },
      })
      setMessage(`${selected.person_name ?? `Number ${selected.employee_no}`} is linked to ${employeeById.get(Number(employeeId))?.name ?? "the employee"}. ${punches} past ${punches === 1 ? "punch is" : "punches are"} being added to their attendance.`)
      setSelected(undefined)
      notifyAttendanceReviewChanged()
      await refresh()
    } catch (problem) {
      setSaveError(problem instanceof Error ? problem.message : "Could not link this person.")
    } finally {
      setSaving(false)
    }
  }

  const columns: Column<Person>[] = [
    { key: "person_name", label: "Name on the reader", defaultWidth: 220, render: (row) => row.person_name ?? <span className="text-muted-foreground">No name</span> },
    { key: "employee_no", label: "Reader number", defaultWidth: 140 },
    { key: "device_name", label: "Reader", defaultWidth: 180, render: (row) => row.device_name ?? "—" },
    { key: "punches", label: "Punches", defaultWidth: 100, numeric: true },
    { key: "last_date", label: "Seen", defaultWidth: 200, render: (row) => row.first_date === row.last_date ? row.last_date : `${row.first_date} to ${row.last_date}` },
    { key: "suggested_employee_id", label: "Likely match", defaultWidth: 200, render: (row) => (row.suggested_employee_id && employeeById.get(row.suggested_employee_id)?.name) || "—" },
    ...(canLink ? [{
      key: "device_id", label: "Action", defaultWidth: 160, sortable: false,
      render: (row: Person) => <Button size="sm" variant="outline" onClick={() => open(row)}>Link to employee</Button>,
    }] : []),
  ]

  return <PageShell spacing="tight-top">
    <PageShellHeader
      dense
      icon={PersonQuestionMark20Regular}
      title="Unlinked people"
      description="People a reader recorded but HRMS cannot match to an employee. Link each one once and their punches follow."
    />
    <PageShellToolbar
      search={<Input type="search" aria-label="Search unlinked people" placeholder="Search name, number or reader" value={search} onChange={(event) => setSearch(event.target.value)} />}
      summary={data ? `${people.length} ${people.length === 1 ? "person" : "people"}` : null}
      onRefresh={() => void refresh()}
      refreshing={loading}
    />
    <AttendanceListError>{error}</AttendanceListError>
    {message && <p role="status" className="border-b border-border px-4 py-2 text-sm sm:px-6">{message}</p>}
    <PageShellBody flush>
      <ResizableTable
        {...ATTENDANCE_TABLE_PROPS}
        title="Unlinked people"
        data={people}
        columns={columns}
        getRowId={personKey}
        itemsPerPage={20}
        loading={loading && !data}
        storageKey="attendance-unlinked-people"
        emptyContent={<p className="py-8 text-center text-sm text-muted-foreground">{search ? "No one matches this search." : "Everyone the readers recorded is linked to an employee."}</p>}
      />
    </PageShellBody>
    {selected && <AppDrawer
      open
      onOpenChange={(next) => { if (!next) setSelected(undefined) }}
      size="sm"
      busy={saving}
      icon={<Link20Regular />}
      title="Link to employee"
      footer={<Button type="submit" form="link-unlinked-person" disabled={saving || !employeeId}>{saving ? "Linking…" : "Link employee"}</Button>}
    >
      <form id="link-unlinked-person" className="grid gap-4 text-sm" onSubmit={(event) => void link(event)}>
        {saveError && <p role="alert" className="text-destructive">{saveError}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted-foreground">Name on the reader</dt><dd>{selected.person_name ?? "No name"}</dd>
          <dt className="text-muted-foreground">Reader number</dt><dd>{selected.employee_no}</dd>
          <dt className="text-muted-foreground">Reader</dt><dd>{selected.device_name ?? "—"}</dd>
          <dt className="text-muted-foreground">Punches</dt><dd>{selected.punches}</dd>
        </dl>
        <ServerSearchSelect<Employee> label="Employee" required minChars={0} debounceMs={0}
          placeholder="Select an employee" searchPlaceholder="Search name or employee number"
          value={employeeId} onChange={(value) => setEmployeeId(value)}
          selectedOption={employeeById.get(Number(employeeId)) ?? null}
          search={searchChoices}
          getOptionValue={(employee) => String(employee.id)} getOptionLabel={(employee) => employee.name}
          getOptionDescription={(employee) => `${employee.employee_no}${employee.active ? "" : " · Not active"}`} />
        {selected.suggested_employee_id && employeeId === String(selected.suggested_employee_id) && <p className="text-muted-foreground">Suggested because the names match. Check that this is the same person.</p>}
        <p className="text-muted-foreground">Punches in closed months get their owner but do not change the closed figures. Nothing changes on the reader.</p>
      </form>
    </AppDrawer>}
  </PageShell>
}
