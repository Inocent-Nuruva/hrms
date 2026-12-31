"use client"

import { useEffect, useState, type FormEvent } from "react"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { apiRequest } from "@/services/api"

const settings = z.object({
  version: z.string(), enabled: z.boolean(), logo_url: z.string(), support_email: z.string(),
})

export function CompanySignInBranding({ companyId, token }: { companyId: number; token: string }) {
  const url = `/api/companies/${companyId}/sign-in-branding`
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState<z.infer<typeof settings> | null>(null)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [load, setLoad] = useState(0)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void apiRequest(url, settings, { token, signal: controller.signal }).then(
      (result) => { if (!controller.signal.aborted) setCurrent(result) },
      (failure: unknown) => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Branding could not be loaded.") },
    )
    return () => controller.abort()
  }, [url, token, open, load])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!current || pending) return
    const fields = new FormData(event.currentTarget)
    const logo = String(fields.get("logo_url") ?? "")
    setPending(true)
    setError("")
    setNotice("")
    try {
      const updated = await apiRequest(url, settings, {
        token, method: "PATCH", body: {
          version: current.version,
          enabled: fields.has("enabled"),
          logo_url: fields.has("clear_logo") ? "" : logo || (current.logo_url.startsWith("data:") ? current.logo_url : ""),
          support_email: String(fields.get("support_email") ?? ""),
          reason: String(fields.get("reason") ?? ""),
        },
      })
      setCurrent(updated)
      setNotice(updated.enabled ? "Sign-in branding published." : "Sign-in branding is disabled.")
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Branding could not be saved.")
    } finally {
      setPending(false)
    }
  }

  return <details className="rounded-md border p-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-sm font-medium">Public sign-in branding</summary>
    {open && <div className="mt-3 space-y-3">
      {current ? <form key={current.version} onSubmit={save} className="space-y-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={current.enabled} /> Show branding on company sign-in links</label>
        <label className="grid gap-1 text-sm">Public logo path
          <Input name="logo_url" placeholder="/uploads/companies/logo.png" defaultValue={current.logo_url.startsWith("data:") ? "" : current.logo_url} />
        </label>
        {current.logo_url.startsWith("data:") && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="clear_logo" /> Remove the existing embedded logo</label>}
        <label className="grid gap-1 text-sm">Public support email<Input name="support_email" type="email" maxLength={254} defaultValue={current.support_email} /></label>
        <label className="grid gap-1 text-sm">Approval reference or reason<Input name="reason" required minLength={3} maxLength={250} /></label>
        <Button type="submit" disabled={pending}>Save branding</Button>
      </form> : !error && <p role="status" className="text-sm text-muted-foreground">Loading branding…</p>}
      {error && <><p role="alert" className="text-sm text-destructive">{error}</p>
        <Button type="button" variant="outline" disabled={pending} onClick={() => { setError(""); setCurrent(null); setLoad((value) => value + 1) }}>Reload branding</Button></>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
    </div>}
  </details>
}
