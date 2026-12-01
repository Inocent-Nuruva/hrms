import { indexingOrigin, publishedDocuments } from "@/lib/public-documents"
export const dynamic = "force-dynamic"
export async function GET(request: Request) {
  const origin = indexingOrigin(request.headers.get("host"))
  const pages = origin ? await publishedDocuments() : []
  if (!pages.length)
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    })
  const entries = pages
    .map((key) => `<url><loc>${origin}/${key}</loc></url>`)
    .join("")
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`,
    {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  )
}
