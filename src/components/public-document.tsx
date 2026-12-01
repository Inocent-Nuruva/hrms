import type { Metadata } from "next"
import { headers } from "next/headers"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  approvedText,
  indexingOrigin,
  publicDocuments,
  type PublicDocument,
} from "@/lib/public-documents"
import { env } from "@/lib/env"

export async function documentMetadata(key: PublicDocument): Promise<Metadata> {
  const { title, description } = publicDocuments[key]
  const origin = indexingOrigin((await headers()).get("host"))
  if (!(await approvedText(key)) || !origin)
    return { title, robots: { index: false, follow: false } }
  const url = origin + "/" + key
  const image = {
    url: origin + "/assets/hrms-sharing.png",
    width: 1200,
    height: 630,
    alt: env.NEXT_PUBLIC_APP_NAME,
  }
  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: env.NEXT_PUBLIC_APP_NAME,
      url,
      title,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image.url],
    },
  }
}

export async function PublicDocumentPage({ name }: { name: PublicDocument }) {
  const content = await approvedText(name)
  if (!content) notFound()
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <Link className="text-primary underline" href="/login" prefetch={false}>
        Go to sign in
      </Link>
      <h1 className="my-6 text-3xl font-semibold">
        {publicDocuments[name].title}
      </h1>
      <div className="whitespace-pre-wrap break-words leading-relaxed">
        {content}
      </div>
    </main>
  )
}
