import { z } from "zod"
import { resolveBackendOrigin } from "@/lib/backend-origin"

const brandSchema = z.object({
  name: z.string().min(1),
  legalName: z.string().min(1),
  logoUrl: z.string().nullable(),
  supportEmail: z.string().nullable(),
})

export type SignInBrand = z.infer<typeof brandSchema> & { slug: string }

export function readSignInCompanySlug(value: string | string[] | undefined) {
  return typeof value === "string" && value.length <= 120 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : null
}

export async function loadSignInBrand(value: string | string[] | undefined): Promise<SignInBrand | null> {
  const slug = readSignInCompanySlug(value)
  if (!slug) return null
  try {
    const response = await fetch(`${resolveBackendOrigin()}/api/auth/sign-in-brand/${slug}`, {
      cache: "no-store", signal: AbortSignal.timeout(3_000),
    })
    if (!response.ok) return null
    const brand = brandSchema.safeParse(await response.json())
    return brand.success ? { ...brand.data, slug } : null
  } catch {
    return null
  }
}
