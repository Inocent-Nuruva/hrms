"use client"

import * as React from "react"

import { AppDrawer, type AppDrawerProps } from "@/components/ui/app-drawer"

/**
 * Employee-profile alias of the shared {@link AppDrawer}. Kept so existing
 * call sites keep working; all styling lives in AppDrawer.
 */
export function ProfileSidePanel({
  size = "md",
  ...props
}: Omit<AppDrawerProps, "size"> & { size?: "sm" | "md" | "lg" | "full" }) {
  return <AppDrawer size={size} {...props} />
}
