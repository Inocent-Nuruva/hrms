import type { NextRequest } from "next/server"
import { backendUrl } from "@/lib/server/http"

export const dynamic = "force-dynamic"

const responseHeaders = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ companyId: string; filename: string }> },
) {
  const { companyId, filename } = await params
  if (!/^[1-9]\d*$/.test(companyId) || !/^(employee|user)-\d+(?:-[a-z0-9_.-]{1,180})?\.(jpe?g|webp|png|gif)$/i.test(filename)) {
    return new Response(null, { status: 404, headers: responseHeaders })
  }
  const cookieName = process.env.NEXT_PUBLIC_WEB_COOKIE_SESSION === "true"
    ? "__Host-hrms-access"
    : "hrms_dashboard_token"
  const credentials = request.cookies.getAll(cookieName)
  const credential = credentials.length === 1 ? credentials[0].value : ""
  if (!/^[A-Za-z0-9._~-]{1,16384}$/.test(credential)) {
    return new Response(null, { status: 401, headers: responseHeaders })
  }
  const result = await fetch(backendUrl(`/api/profile-photos/${companyId}/${filename}`), {
    headers: { Authorization: `Bearer ${credential}` },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
  })
  const type = result.headers.get("content-type")?.split(";")[0]
  if (!result.ok || !type || !/^image\/(jpeg|webp|png|gif)$/.test(type)) {
    await result.body?.cancel()
    return new Response(null, { status: result.ok ? 502 : result.status, headers: responseHeaders })
  }
  return new Response(result.body, { headers: { ...responseHeaders, "Content-Type": type } })
}
