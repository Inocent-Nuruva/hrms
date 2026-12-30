import type { ComponentProps, CSSProperties } from "react"
import type { Spinner } from "@fluentui/react-components"
import { UmojaLoader } from "@/components/ui/umoja-loader"
import { cn } from "@/lib/utils"

type FluentLoadingIndicatorProps = Omit<ComponentProps<typeof Spinner>, "size"> & {
  size?: "tiny" | "small" | "medium" | "large"
}

export function FluentLoadingIndicator({
  size,
  className,
  ...props
}: FluentLoadingIndicatorProps) {
  const resolvedSize = size ?? (
    /(?:^|\s)(?:size-6|h-6|w-6)(?:\s|$)/.test(className ?? "")
      ? "large"
      : /(?:^|\s)(?:size-5|h-5|w-5)(?:\s|$)/.test(className ?? "")
        ? "medium"
        : /(?:^|\s)(?:size-3|size-3\.5|h-3|w-3)(?:\s|$)/.test(className ?? "")
          ? "tiny"
          : "small"
  )

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-visible align-middle leading-none",
        className?.replace(/\banimate-spin\b/g, ""),
      )}
      style={{ "--umoja-action-size": resolvedSize === "tiny" ? ".875rem" : resolvedSize === "small" ? "1rem" : resolvedSize === "large" ? "1.5rem" : "1.25rem" } as CSSProperties}
    >
      <UmojaLoader variant="action" label={typeof props.label === "string" ? props.label : undefined} showLabel={Boolean(props.label)} aria-hidden={props["aria-hidden"] === true || props["aria-hidden"] === "true"} />
    </span>
  )
}
