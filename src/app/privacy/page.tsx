import {
  documentMetadata,
  PublicDocumentPage,
} from "@/components/public-document"
export const dynamic = "force-dynamic"
export const generateMetadata = () => documentMetadata("privacy")
export default function Privacy() {
  return <PublicDocumentPage name="privacy" />
}
