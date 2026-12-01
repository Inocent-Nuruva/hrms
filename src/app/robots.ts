import type { MetadataRoute } from "next"
import { headers } from "next/headers"
import { indexingOrigin, publishedDocuments } from "@/lib/public-documents"
export const dynamic = "force-dynamic"
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = indexingOrigin((await headers()).get("host"))
  const pages = origin ? await publishedDocuments() : []
  if (!pages.length) return { rules: { userAgent: "*", disallow: "/" } }
  return {
    rules: {
      userAgent: "*",
      disallow: "/",
      allow: [...pages.map((key) => "/" + key + "$"), "/sitemap.xml$", "/_next/static/", "/assets/hrms-sharing.png$"],
    },
    sitemap: origin + "/sitemap.xml",
  }
}
