import { UmojaMark } from "@/components/umoja-mark"
import { APP_BRAND } from "@/lib/brand"
import { cn } from "@/lib/utils"

/** The product name on screen: first word extra bold, second in normal weight. */
export function AppBrandName({ className }: { className?: string }) {
  return (
    <span className={className}>
      <span className="font-extrabold">{APP_BRAND.primary}</span>{" "}
      <span className="font-normal">{APP_BRAND.secondary}</span>
    </span>
  )
}

/** The product symbol and name side by side. Use onBrand on coloured panels. */
export function AppLogo({ onBrand = false, className }: { onBrand?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="size-7 shrink-0"><UmojaMark tone={onBrand ? "onBrand" : "auto"} /></span>
      <AppBrandName />
    </span>
  )
}
