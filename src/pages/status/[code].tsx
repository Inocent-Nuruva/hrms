import type { GetServerSideProps } from "next"
import Head from "next/head"
import { RequestError } from "@/components/request-error"
import { APP_TITLE } from "@/lib/brand"

export const getServerSideProps: GetServerSideProps = async ({
  params,
  res,
}) => {
  const code = Number(params?.code)
  if (![400, 401, 403, 404, 429, 500, 503].includes(code))
    return { notFound: true }
  res.statusCode = code
  res.setHeader("Cache-Control", "no-store")
  return { props: { code } }
}
export default function StatusPage({ code }: { code: number }) {
  return (
    <>
      <Head>
        <title>{`Request ${code} | ${APP_TITLE}`}</title>
      </Head>
      <RequestError status={code} />
    </>
  )
}
