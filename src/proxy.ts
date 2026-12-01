import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { workspacePageTitle } from "@/lib/workspace-page-title"

import {
  DASHBOARD_AUTH_COOKIE,
  DASHBOARD_TOKEN_COOKIE,
} from "@/lib/dashboard-permissions"

function isSafeNextPath(pathname: string) {
  return pathname.startsWith("/dashboard") || pathname.startsWith("/onboarding")
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (!isSafeNextPath(pathname)) {
    return NextResponse.next()
  }

  const hasAuthCookie = process.env.NEXT_PUBLIC_WEB_COOKIE_SESSION === "true"
    ? Boolean(request.cookies.get("__Host-hrms-access")?.value || request.cookies.get("__Host-hrms-refresh")?.value)
    : request.cookies.get(DASHBOARD_AUTH_COOKIE)?.value === "1" || Boolean(request.cookies.get(DASHBOARD_TOKEN_COOKIE)?.value)

  if (!hasAuthCookie) {
    const loginUrl = new URL("/login", request.url)
    loginUrl.searchParams.set("next", pathname)
    return NextResponse.redirect(loginUrl)
  }

  const headers = new Headers(request.headers)
  // Only route catalogue labels are forwarded. Discard any caller-supplied title.
  headers.set("x-hrms-page-title", encodeURIComponent(workspacePageTitle(pathname)))
  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ["/dashboard/:path*", "/onboarding/:path*"],
}
