"use client"

import { UmojaLoader } from "@/components/ui/umoja-loader"
import { cn } from "@/lib/utils"

export function AccessSkeleton({ className, variant = "table" }: { className?: string; variant?: "table" | "dashboard" }) {
  return <div className={cn("flex min-h-40 w-full items-center justify-center", className)}>
    <UmojaLoader variant="content" label={variant === "dashboard" ? "Preparing your workspace" : "Checking your access"} />
  </div>
}

export function DashboardShellSkeleton() {
  return <UmojaLoader variant="startup" label="Preparing your workspace" className="min-h-svh" delayMs={0} />
}
