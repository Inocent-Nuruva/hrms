import { RequestError } from "@/components/request-error"
export const metadata = { title: "Page not found" }
export default function NotFound() {
  return (
    <main>
      <RequestError status={404} />
    </main>
  )
}
