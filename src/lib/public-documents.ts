import { readFile } from "node:fs/promises"
import { cache } from "react"
import { resolveBackendOrigin } from "./backend-origin"

// Use the active publication, then the existing installation file if configured.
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
  try {
    const response = await fetch(new URL(`/api/public-policies/published/${key}`, resolveBackendOrigin()), {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
    });
    if (response.ok) {
      const result = await response.json();
      const text = result?.text ?? result?.data?.text;
      if (typeof text === "string" && text.trim()) return text;
    }
  } catch {
    // Fall back to approved text supplied by the installation.
  }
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
