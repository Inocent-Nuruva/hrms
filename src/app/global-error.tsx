"use client"
import "./globals.css"
import { RequestError } from "@/components/request-error"
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <head>
        <title>Service error | HRMS</title>
        <meta name="robots" content="noindex, nofollow" />
      </head>
      <body>
        <main>
          <RequestError status={500} retry={reset} />
        </main>
      </body>
    </html>
  )
}
