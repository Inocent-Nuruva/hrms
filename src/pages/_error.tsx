import NextError, { type ErrorProps } from "next/error"
import { RequestError } from "@/components/request-error"

function ErrorPage({ statusCode }: ErrorProps) {
  return (
    <RequestError
      status={statusCode}
      retry={statusCode >= 500 ? () => window.location.reload() : undefined}
    />
  )
}
ErrorPage.getInitialProps = NextError.getInitialProps
export default ErrorPage
