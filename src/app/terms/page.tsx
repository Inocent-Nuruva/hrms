import {
  documentMetadata,
  PublicDocumentPage,
} from "@/components/public-document"
export const dynamic = "force-dynamic"
export const generateMetadata = () => documentMetadata("terms")
export default function Terms() {
  return <PublicDocumentPage name="terms" />
}
