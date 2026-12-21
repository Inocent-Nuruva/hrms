"use client"

import { useEffect, useState } from "react"
import { adminRequest } from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"
import { Button } from "@/components/ui/button"
import { RecordStatusTag } from "@/components/dashboard/employee-profile/profile-kit"
import { DeviceHelpTip } from "./device-record-table"

export function DeviceReconciliationSettings({ deviceId }: { deviceId:string }) {
  const [enabled,setEnabled]=useState<boolean | null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const token=readStoredSessionTokens().accessToken
  const path=`/api/access-control/reconciliation-devices/${encodeURIComponent(deviceId)}`
  useEffect(()=>{
    let current=true
    setEnabled(null)
    setError("")
    if(token) adminRequest<{enabled:boolean}>(path,{token}).then(state=>{if(current) setEnabled(state.enabled)}).catch((e:Error)=>{if(current)setError(e.message)})
    return ()=>{current=false}
  },[path,token])
  async function change(){
    if(busy||enabled===null||!token)return
    setBusy(true)
    setError("")
    try{
      const state=await adminRequest<{enabled:boolean}>(path,{token,method:"PUT",body:{enabled:!enabled}})
      if(token===readStoredSessionTokens().accessToken)setEnabled(state.enabled)
    }catch(e){setError(e instanceof Error?e.message:"Cannot update reader settings.")}
    finally{setBusy(false)}
  }
  return <section className="space-y-2 border-t border-border pt-4">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-sm font-semibold text-foreground">Automatic access reconciliation</h2>
      <DeviceHelpTip label="About automatic access reconciliation">
        Applies new group, employment and supported card-status changes to this reader. HRMS reads the changes back and preserves independently configured door access.
      </DeviceHelpTip>
      {enabled!==null && <RecordStatusTag status={enabled?"Enabled":"Paused"} tone={enabled?"success":"neutral"} />}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="button" variant="outline" disabled={busy||enabled===null} onClick={()=>void change()}>{enabled===null?"Loading reader settings…":enabled?"Pause automatic reconciliation":"Enable automatic reconciliation for this reader"}</Button>
  </section>
}
