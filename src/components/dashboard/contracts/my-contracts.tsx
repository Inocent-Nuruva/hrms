"use client"

import * as React from "react"
import Link from "next/link"
import {
  CalendarLtr16Regular,
  DocumentBulletList16Regular,
  DocumentSignature20Regular,
  Warning16Regular,
} from "@fluentui/react-icons"
import { Download, ExternalLinkIcon } from "lucide-react"

import { toast } from "@/components/ui/fluent-toast-store"
import {
  errorMessage,
  fetchContractFile,
  getContract,
  listMyContracts,
  mySignatoryStatus,
  readAccessToken,
  saveBlob,
  type ContractDetail,
  type ContractRow,
  type ContractValidity,
} from "@/lib/contracts-api"
import { SelfServicePage, SelfServiceStack } from "@/components/dashboard/self-service/self-service-page"
import {
  RecordActionButton,
  RecordBadges,
  type ProfileRecordDisplay,
} from "@/components/dashboard/employee-profile/profile-record-views"
import {
  ProfileErrorState,
  ProfileLoadingState,
  ProfileNotice,
  ProfileReadOnlyCollection,
  RecordFilterChips,
  RecordStatusTag,
  type RecordTone,
} from "@/components/dashboard/employee-profile/profile-kit"

import { ContractSigningPanel } from "./contract-signing-panel"
import { CONTRACT_TYPE_LABELS, ContractPdfViewer, contractStatusLabel, contractValidityLabel, formatDate } from "./contract-ui"

const ACTION_NEEDED = ["PENDING_EMPLOYEE_SIGNATURE", "ISSUED"]
const HISTORICAL = ["SUPERSEDED", "CANCELLED", "TERMINATED"]

const VALIDITY_TONE: Record<ContractValidity, RecordTone> = {
  NOT_EFFECTIVE: "neutral",
  NOT_STARTED: "primary",
  ACTIVE: "success",
  EXPIRING: "warning",
  EXPIRED: "danger",
  SUPERSEDED: "neutral",
  TERMINATED: "danger",
}

const PRIMARY_LINK_CLASS =
  "inline-flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted"

function ValidityTag({ validity }: { validity?: ContractValidity }) {
  if (!validity) return null
  return <RecordStatusTag status={validity} label={contractValidityLabel(validity)} tone={VALIDITY_TONE[validity]} />
}

function period(row: Pick<ContractRow, "startDate" | "endDate">) {
  return `${formatDate(row.startDate)} – ${row.endDate ? formatDate(row.endDate) : "open-ended"}`
}

type ContractFilter = "" | "action" | "current" | "history"

/** Employee self-service: my contracts, pending ones first. */
export function MyContractsView() {
  const [token, setToken] = React.useState("")
  const [rows, setRows] = React.useState<ContractRow[] | null>(null)
  const [signatoryContracts, setSignatoryContracts] = React.useState<
    NonNullable<Awaited<ReturnType<typeof mySignatoryStatus>>["contracts"]>
  >([])
  const [error, setError] = React.useState<string | null>(null)
  const [filter, setFilter] = React.useState<ContractFilter>("")
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => setToken(readAccessToken()), [])
  React.useEffect(() => {
    if (!token) return
    setError(null)
    listMyContracts(token)
      .then((result) =>
        setRows(
          [...result].sort(
            (a, b) => Number(ACTION_NEEDED.includes(b.status)) - Number(ACTION_NEEDED.includes(a.status)) || b.version - a.version,
          ),
        ),
      )
      .catch((cause: unknown) => setError(errorMessage(cause, "Could not load your contracts")))
    mySignatoryStatus(token)
      .then((result) => setSignatoryContracts(result.contracts ?? []))
      .catch(() => undefined)
  }, [token, attempt])

  const list = rows ?? []
  const actionCount = list.filter((row) => ACTION_NEEDED.includes(row.status)).length
  const current = list.find((row) => row.status === "SIGNED" && (row.validity === "ACTIVE" || row.validity === "EXPIRING"))
  const waitingForCompany = signatoryContracts.filter((contract) => contract.status === "PENDING_HR_SIGNATURE").length
  const filtered = list.filter((row) => {
    if (filter === "action") return ACTION_NEEDED.includes(row.status)
    if (filter === "history") return HISTORICAL.includes(row.status) || row.validity === "EXPIRED"
    if (filter === "current") return !HISTORICAL.includes(row.status) && row.validity !== "EXPIRED"
    return true
  })

  const download = (id: number) =>
    void fetchContractFile(token, id)
      .then((file) => saveBlob(file.blob, file.fileName))
      .catch((cause: unknown) => toast.error(errorMessage(cause, "Download failed")))

  const myRecords: ProfileRecordDisplay[] = filtered.map((row) => ({
    key: `contract-${row.id}`,
    heading: (
      <Link href={`/dashboard/me/contracts/${row.id}`} className="hover:underline">
        {row.title}
      </Link>
    ),
    searchText: [row.title, row.referenceNo, CONTRACT_TYPE_LABELS[row.contractType]].join(" "),
    badges: (
      <RecordBadges inline>
        <RecordStatusTag status={row.status} label={contractStatusLabel(row.status)} />
        <ValidityTag validity={row.validity} />
        {ACTION_NEEDED.includes(row.status) ? <RecordStatusTag status="action required" label="Action required" tone="warning" /> : null}
      </RecordBadges>
    ),
    fields: [
      { label: "Reference", value: row.referenceNo },
      { label: "Type", value: CONTRACT_TYPE_LABELS[row.contractType] ?? row.contractType },
      { label: "Effective", value: formatDate(row.startDate) },
      { label: "Expires", value: row.endDate ? formatDate(row.endDate) : "Open-ended" },
      { label: "Version", value: String(row.version) },
      ...(row.jobTitle ? [{ label: "Job title", value: row.jobTitle }] : []),
    ],
    actions: (
      <span className="inline-flex items-center gap-0.5">
        {row.status === "SIGNED" ? (
          <RecordActionButton label="Download" icon={<Download className="size-3.5" />} onClick={() => download(row.id)} iconOnly />
        ) : null}
        <Link href={`/dashboard/me/contracts/${row.id}`} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary hover:bg-muted">
          {ACTION_NEEDED.includes(row.status) ? "Review and sign" : "Open"}
          <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
        </Link>
      </span>
    ),
  }))

  const signatoryRecords: ProfileRecordDisplay[] = signatoryContracts.map((row) => ({
    key: `sign-${row.id}`,
    heading: (
      <Link href={`/dashboard/me/contracts/${row.id}`} className="hover:underline">
        {row.employeeName || "Employee"}
      </Link>
    ),
    badges: (
      <RecordBadges inline>
        <RecordStatusTag status={row.status} label={contractStatusLabel(row.status)} />
        {row.status === "PENDING_HR_SIGNATURE" ? <RecordStatusTag status="sign now" label="Sign now" tone="warning" /> : null}
      </RecordBadges>
    ),
    fields: [
      ...(row.employeeNo ? [{ label: "Employee no.", value: row.employeeNo }] : []),
      { label: "Contract", value: row.title },
      { label: "Reference", value: row.referenceNo },
      { label: "Type", value: CONTRACT_TYPE_LABELS[row.contractType] ?? row.contractType },
      { label: "Period", value: period(row) },
    ],
    actions: (
      <Link href={`/dashboard/me/contracts/${row.id}`} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary hover:bg-muted">
        Open
        <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
      </Link>
    ),
  }))

  return (
    <SelfServicePage
      icon={DocumentSignature20Regular}
      title="My contracts"
      description="View, download and sign your employment contracts."
      facts={
        rows
          ? [
              {
                icon: <DocumentSignature20Regular className="size-4" />,
                label: "Current contract",
                value: current ? current.title : "None in force",
                hint: current ? contractValidityLabel(current.validity) : null,
              },
              {
                icon: <CalendarLtr16Regular />,
                label: "Expires",
                value: current ? (current.endDate ? formatDate(current.endDate) : "Open-ended") : "—",
                hint: current ? `Effective ${formatDate(current.startDate)}` : null,
              },
              { icon: <Warning16Regular />, label: "Needs your signature", value: String(actionCount), hint: actionCount ? "Open the contract to sign" : "Nothing to sign" },
              { icon: <DocumentBulletList16Regular />, label: "All contracts", value: String(list.length), hint: `${list.filter((row) => HISTORICAL.includes(row.status)).length} historical` },
            ]
          : undefined
      }
    >
      <SelfServiceStack>
        {error ? <ProfileErrorState message={error} onRetry={() => setAttempt((value) => value + 1)} /> : null}
        {signatoryRecords.length ? (
          <ProfileReadOnlyCollection
            title="Contracts to sign for the company"
            description={
              waitingForCompany
                ? `You are the company signatory. ${waitingForCompany} ${waitingForCompany === 1 ? "is" : "are"} waiting for your signature.`
                : "You are the company signatory. None are waiting for you right now."
            }
            emptyMessage="No contracts to sign."
            records={signatoryRecords}
          />
        ) : null}
        {!rows && !error ? (
          <ProfileLoadingState label="Loading your contracts…" />
        ) : rows ? (
          <ProfileReadOnlyCollection
            title="My contracts"
            description={actionCount ? `${actionCount} waiting for your signature` : `${list.length} contract${list.length === 1 ? "" : "s"}`}
            emptyMessage={list.length ? "No contracts match this filter." : "You have no contracts yet."}
            records={myRecords}
            toolbar={
              list.length ? (
                <RecordFilterChips<ContractFilter>
                  ariaLabel="Filter contracts"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: "", label: "All", count: list.length },
                    { value: "action", label: "Needs signature", count: actionCount },
                    { value: "current", label: "Current", count: list.filter((row) => !HISTORICAL.includes(row.status) && row.validity !== "EXPIRED").length },
                    { value: "history", label: "History", count: list.filter((row) => HISTORICAL.includes(row.status) || row.validity === "EXPIRED").length },
                  ]}
                />
              ) : null
            }
          />
        ) : null}
      </SelfServiceStack>
    </SelfServicePage>
  )
}

/** Contract viewer for the employee or the company signatory. */
export function MyContractViewer({ contractId }: { contractId: number }) {
  const [token, setToken] = React.useState("")
  const [contract, setContract] = React.useState<ContractDetail | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [opened, setOpened] = React.useState(false)

  React.useEffect(() => setToken(readAccessToken()), [])
  const load = React.useCallback(async () => {
    if (!token) return
    try {
      setError(null)
      setContract(await getContract(token, contractId))
    } catch (cause) {
      setError(errorMessage(cause, "Contract not found"))
    }
  }, [token, contractId])
  React.useEffect(() => void load(), [load])

  const party = contract?.signing.my_party
  const back = { href: "/dashboard/me/contracts", label: "My contracts" }

  return (
    <SelfServicePage
      icon={DocumentSignature20Regular}
      back={back}
      title={contract?.title ?? "Contract"}
      description={
        contract
          ? `${contract.referenceNo} · version ${contract.version}${party === "COMPANY" && contract.employeeName ? ` · ${contract.employeeName}` : ""}`
          : undefined
      }
      badges={
        contract ? (
          <RecordBadges inline>
            <RecordStatusTag status={contract.status} label={contractStatusLabel(contract.status)} />
            <ValidityTag validity={contract.validity} />
          </RecordBadges>
        ) : null
      }
      actions={
        contract?.can_view_document ? (
          <button
            type="button"
            className={PRIMARY_LINK_CLASS}
            onClick={() =>
              void fetchContractFile(token, contract.id)
                .then((file) => saveBlob(file.blob, file.fileName))
                .catch((cause: unknown) => toast.error(errorMessage(cause, "Download failed")))
            }
          >
            <Download className="size-4" /> {contract.status === "SIGNED" ? "Download signed contract" : "Download PDF"}
          </button>
        ) : null
      }
      facts={
        contract
          ? [
              { icon: <DocumentBulletList16Regular />, label: "Type", value: CONTRACT_TYPE_LABELS[contract.contractType] ?? contract.contractType, hint: contract.jobTitle },
              { icon: <CalendarLtr16Regular />, label: "Effective", value: formatDate(contract.startDate), hint: contract.departmentName },
              { icon: <CalendarLtr16Regular />, label: "Expires", value: contract.endDate ? formatDate(contract.endDate) : "Open-ended", hint: contractValidityLabel(contract.validity) || null },
              { icon: <DocumentSignature20Regular className="size-4" />, label: "Status", value: contractStatusLabel(contract.status), hint: contract.signatoryName ? `Company signatory: ${contract.signatoryName}` : null },
            ]
          : undefined
      }
    >
      {error ? (
        <ProfileErrorState message={error} onRetry={() => void load()} />
      ) : !contract ? (
        <ProfileLoadingState label="Loading contract…" rows={2} />
      ) : (
        <SelfServiceStack>
          {contract.status === "PENDING_VERIFICATION" ? (
            <ProfileNotice tone="info">
              Your signed copy was uploaded. HR is checking it; you will be notified when the contract is complete.
            </ProfileNotice>
          ) : null}
          {contract.status === "PENDING_HR_SIGNATURE" && party !== "COMPANY" ? (
            <ProfileNotice tone="info">The company signs first. You will be asked to sign once it has.</ProfileNotice>
          ) : null}
          {party ? (
            <ContractSigningPanel
              token={token}
              contract={contract}
              signerName={party === "COMPANY" ? (contract.signatory?.displayName ?? "") : (contract.employeeName ?? "")}
              opened={opened}
              onChanged={() => void load()}
            />
          ) : null}
          {contract.can_view_document ? (
            <ContractPdfViewer token={token} contractId={contract.id} documentId={contract.signing.current_document_id} onLoaded={() => setOpened(true)} />
          ) : null}
        </SelfServiceStack>
      )}
    </SelfServicePage>
  )
}
