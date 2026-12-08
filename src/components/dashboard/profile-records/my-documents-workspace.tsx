"use client"

import * as React from "react"
import Link from "next/link"
import { Briefcase20Regular, CalendarLtr20Regular, DocumentFolder20Regular, DocumentText20Regular, Mail20Regular, Person20Regular } from "@fluentui/react-icons"
import { SelfServicePage } from "@/components/dashboard/self-service/self-service-page"
import { MyDocumentsSection, type MyDocumentCategory } from "@/components/dashboard/profile-records/my-documents-section"
import { readStoredSessionTokens } from "@/lib/session-client"

type DocumentsTab = MyDocumentCategory | "requests"

const DOCUMENT_TABS: ReadonlyArray<{ id: DocumentsTab; label: string; icon: typeof DocumentFolder20Regular }> = [
  { id: "all", label: "All documents", icon: DocumentFolder20Regular },
  { id: "profile", label: "Profile files", icon: Person20Regular },
  { id: "records", label: "Employee records", icon: DocumentText20Regular },
  { id: "letters", label: "Issued letters", icon: Mail20Regular },
  { id: "requests", label: "Request files", icon: Briefcase20Regular },
]

export function MyDocumentsWorkspace() {
  const [token, setToken] = React.useState<string | null>(null)
  const [activeTab, setActiveTab] = React.useState<DocumentsTab>("all")

  React.useEffect(() => {
    setToken(readStoredSessionTokens().accessToken.trim())
  }, [])

  return (
    <SelfServicePage
      icon={DocumentFolder20Regular}
      title="My documents"
      description="Upload your documents and view files issued to you throughout your employment."
      tabs={DOCUMENT_TABS}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      idPrefix="my-documents"
    >
      {token === null ? <p className="text-sm text-muted-foreground">Loading documents…</p> : null}
      {token === "" ? <p className="text-sm text-muted-foreground">Sign in to view your documents.</p> : null}
      {token ? (
        <>
          <div hidden={activeTab === "requests"}>
            <MyDocumentsSection token={token} category={activeTab === "requests" ? "all" : activeTab} />
          </div>
          {activeTab === "requests" ? (
            <section aria-labelledby="workflow-documents-heading">
              <h2 id="workflow-documents-heading" className="text-sm font-semibold text-foreground">Request files</h2>
              <p className="mt-1 text-sm text-muted-foreground">Files attached to a request stay with that request and its approval history. Open the workflow to view and manage them.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/dashboard/me/contracts" className="inline-flex items-center gap-2 border border-border px-3 py-2 text-sm text-foreground hover:bg-muted">
                  <Briefcase20Regular aria-hidden="true" /> View contracts
                </Link>
                <Link href="/dashboard/me/leave/requests" className="inline-flex items-center gap-2 border border-border px-3 py-2 text-sm text-foreground hover:bg-muted">
                  <CalendarLtr20Regular aria-hidden="true" /> View leave requests
                </Link>
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </SelfServicePage>
  )
}
