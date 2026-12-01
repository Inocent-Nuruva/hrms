import { readFile } from "node:fs/promises"
import { cache } from "react"

// Deployment mounts approved, versioned plain text. Drafts stay outside public/.
export const publicDocuments = {
  privacy: {
    title: "Privacy policy",
    description:
      "How the HRMS handles personal information and how to exercise your privacy rights.",
    fileVariable: "HRMS_PRIVACY_POLICY_FILE",
  },
  terms: {
    title: "Terms of use",
    description: "The approved terms for accessing and using the HRMS.",
    fileVariable: "HRMS_TERMS_FILE",
  },
} as const
export type PublicDocument = keyof typeof publicDocuments

export const approvedText = cache(async (key: PublicDocument) => {
  const file = process.env[publicDocuments[key].fileVariable]
  if (!file) return null
  try {
    return (await readFile(file, "utf8")).trim() || null
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
    throw error
  }
})

export function indexingOrigin(host: string | null) {
  if (
    process.env.APP_ENV !== "production" ||
    process.env.NODE_ENV !== "production" ||
    process.env.HRMS_PUBLIC_INDEXING !== "true"
  )
    return null
  try {
    const url = new URL(process.env.HRMS_PUBLIC_ORIGIN ?? "")
    if (
      url.protocol === "https:" &&
      url.host === host &&
      url.href === url.origin + "/"
    )
      return url.origin
  } catch {
    /* Unconfigured deployments are private. */
  }
  return null
}

export async function publishedDocuments() {
  const keys = Object.keys(publicDocuments) as PublicDocument[]
  const states = await Promise.all(keys.map(approvedText))
  return keys.filter((_, index) => states[index] !== null)
}
