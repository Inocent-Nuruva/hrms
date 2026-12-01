"use client"
import { RequestError } from "@/components/request-error"
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main>
      <RequestError status={500} retry={reset} />
    </main>
  )
}
