"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

type TableScrollContainerProps = React.ComponentProps<"div"> & {
  responsive?: boolean
}

export function TableScrollContainer({
  className,
  children,
  responsive = false,
  ...props
}: TableScrollContainerProps) {
  return (
    <div
      data-responsive-table={responsive || undefined}
      className={cn(
        "w-full max-w-full overflow-x-auto overflow-y-hidden",
        responsive
          ? "min-w-0 overscroll-x-contain focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
          : "[&_table]:w-full [&_table]:max-w-full [&_table]:min-w-0 [&_table]:table-auto [&_th]:whitespace-nowrap [&_td]:whitespace-nowrap",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}
