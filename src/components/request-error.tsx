"use client"

import Link from "next/link"
import { Button } from "@/components/ui/button"

const messages: Record<number, [string, string]> = {
  400: [
    "Check your request",
    "The link or information submitted is incomplete. Return to the previous step and check the details.",
  ],
  401: [
    "Sign in to continue",
    "Your session is missing or has expired. Sign in to open your workspace.",
  ],
  403: [
    "Access is restricted",
    "Your account does not have access to this page. Contact your HR administrator if you need access.",
  ],
  404: [
    "Page not found",
    "This page may have moved, or the link may be incomplete.",
  ],
  429: [
    "Please wait before trying again",
    "Too many requests were received. Wait a moment before continuing.",
  ],
  500: [
    "We couldn't load this page",
    "Try again in a moment. If the issue continues, contact your HR administrator.",
  ],
  503: [
    "Service temporarily unavailable",
    "The service cannot respond right now. Please try again shortly.",
  ],
}

export function RequestError({
  status,
  retry,
}: {
  status: number
  retry?: () => void
}) {
  const [title, detail] = messages[status] ?? messages[500]
  return (
    <section
      aria-labelledby="request-error-title"
      className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center gap-4 px-5 py-10"
    >
      <p className="border-t-4 border-primary pt-5 text-sm text-muted-foreground">
        Request {status}
      </p>
      <h1 id="request-error-title" className="text-3xl font-semibold">
        {title}
      </h1>
      <p>{detail}</p>
      <div className="flex flex-wrap gap-3">
        {retry && <Button onClick={retry}>Try again</Button>}
        <Link
          className="inline-flex min-h-11 items-center text-primary underline"
          href="/login"
          prefetch={false}
        >
          Go to sign in
        </Link>
        {status !== 401 && (
          <Link
            className="inline-flex min-h-11 items-center text-primary underline"
            href="/dashboard"
            prefetch={false}
          >
            Open dashboard
          </Link>
        )}
      </div>
    </section>
  )
}
