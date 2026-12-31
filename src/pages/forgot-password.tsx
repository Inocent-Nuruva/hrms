import * as React from "react"
import Head from "next/head"
import { AppBrandName, AppLogo } from "@/components/app-brand-name"
import { APP_TITLE } from "@/lib/brand"
import { useRouter } from "next/router"
import { KeyRoundIcon } from "lucide-react"

import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm"
import { ThemeTogglerButton } from "@/components/animate-ui/components/buttons/theme-toggler"
import { BorderBeam } from "@/components/ui/border-beam"
import { Toaster } from "@/components/ui/sonner"
import { authService } from "@/services/authService"
import { ApiError } from "@/services/api"
import { IconBadge } from "@/components/ui/icon-badge"
import type { GetServerSideProps } from "next"
import { loadSignInBrand, readSignInCompanySlug, type SignInBrand } from "@/lib/server/sign-in-brand"

export const getServerSideProps: GetServerSideProps = async ({ query, res }) => {
  res.setHeader("Cache-Control", "private, no-store")
  return { props: { brand: await loadSignInBrand(query.company), companySlug: readSignInCompanySlug(query.company) } }
}

export default function ForgotPasswordPage({ brand, companySlug }: { brand?: SignInBrand | null; companySlug?: string | null }) {
  const router = useRouter()
  const [isLoading, setIsLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState<string | null>(null)

  const prefillEmail =
    typeof router.query.email === "string" ? router.query.email : ""

  const handleSubmit = async (payload: { email: string }) => {
    setIsLoading(true)
    setError(null)
    setSuccess(null)
    try {
      await authService.forgotPassword({ email: payload.email, companySlug: companySlug ?? undefined })
      // Same message whether or not the email exists (avoid account enumeration).
      setSuccess(
        "If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder."
      )
    } catch (err) {
      // Still show a soft success for generic 404s if the API tries not to leak accounts;
      // surface real validation/network errors.
      if (err instanceof ApiError && (err.statusCode === 404 || err.statusCode === 200)) {
        setSuccess(
          "If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder."
        )
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to send a reset link right now. Please try again."
        )
      }
    } finally {
      setIsLoading(false)
    }
  }

  const copyrightYear = new Date().getFullYear()

  return (
    <>
      <Head>
        <title>{`Forgot password | ${brand?.name ?? APP_TITLE}`}</title>
      </Head>

      <Toaster position="top-right" />

      <div className="pointer-events-none fixed inset-0 bg-background" />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-br from-slate-100 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950" />

      <div className="fixed right-3 top-3 z-20 md:right-4 md:top-4">
        <ThemeTogglerButton
          variant="outline"
          size="icon-sm"
          modes={["light", "dark", "system"]}
          className="border-border bg-card/90 text-foreground shadow-sm backdrop-blur-sm hover:bg-muted"
        />
      </div>

      <div
        className="relative flex min-h-screen items-center justify-center p-3 md:p-4 lg:p-6"
        style={{ zIndex: 1 }}
      >
        <div className="w-full max-w-[920px] animate-card-entrance">
          <div className="relative overflow-hidden rounded-xl p-[2px] shadow-sm md:rounded-2xl dark:shadow-none">
            <BorderBeam duration={5} colorFrom="#ffffff" colorTo="#a5b4fc" />

            <div className="relative z-10 overflow-hidden rounded-[10px] bg-card text-card-foreground md:grid md:min-h-[480px] md:grid-cols-5 md:rounded-[14px]">
              <div className="relative col-span-2 hidden overflow-hidden bg-gradient-to-br from-[#303194] to-[#252882] p-8 text-white md:flex lg:p-10">
                <div className="relative z-10 flex w-full flex-col">
                  <div className="shrink-0">
                    <span className="text-sm font-semibold tracking-tight">{brand?.name ?? <AppLogo onBrand />}</span>
                  </div>
                  <div className="flex flex-1 flex-col items-center justify-center text-center">
                    <IconBadge size="lg" tone="none" className="mb-5 bg-white/10 ring-1 ring-white/20 backdrop-blur-sm">
                      <KeyRoundIcon />
                    </IconBadge>
                    <p className="max-w-[28ch] text-sm leading-relaxed text-white/75">
                      We&apos;ll email a secure link so you can set a new password and get back to
                      work.
                    </p>
                  </div>
                  <div className="shrink-0 text-center text-xs text-white/60">
                    © {copyrightYear} {brand?.legalName ?? <AppBrandName />}
                  </div>
                </div>
                <div className="absolute inset-0 bg-[radial-gradient(#fff_0.8px,transparent_1px)] bg-[length:5px_5px] opacity-10" />
              </div>

              <div className="col-span-3 flex items-center bg-background p-4 md:p-6 lg:p-8 dark:bg-card">
                <div className="mx-auto w-full max-w-[380px]">
                  <div className="mb-5 space-y-1.5">
                    <IconBadge size="md" className="mb-3 md:hidden">
                      <KeyRoundIcon />
                    </IconBadge>
                    <h1 className="text-xl font-semibold tracking-tight text-foreground">
                      Forgot password
                    </h1>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      Request a one-time link to reset your account password.
                    </p>
                  </div>

                  <ForgotPasswordForm
                    onSubmit={handleSubmit}
                    loading={isLoading}
                    error={error}
                    success={success}
                    defaultEmail={prefillEmail}
                    companySlug={companySlug ?? undefined}
                  />
                </div>
              </div>
            </div>
          </div>

          <p className="mt-6 text-center text-[10px] text-muted-foreground md:hidden">
            © {copyrightYear} {brand?.legalName ?? <AppBrandName />}
          </p>
        </div>
      </div>
    </>
  )
}
