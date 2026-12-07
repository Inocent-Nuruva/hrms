"use client"

import { useEffect, useRef } from "react"

export function useScrollSelectedTab(active: string | null) {
  const railRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (active === null) return
    const rail = railRef.current
    const tab = rail && Array.from(rail.querySelectorAll<HTMLElement>('[role="tab"][aria-selected="true"]')).at(-1)
    if (!rail || !tab) return

    const revealTab = () => {
      if (rail.clientWidth === 0) return
      const left = rail.getBoundingClientRect().left + rail.clientLeft
      const right = left + rail.clientWidth
      const bounds = tab.getBoundingClientRect()
      if (bounds.left < left) rail.scrollLeft += bounds.left - left
      else if (bounds.right > right) rail.scrollLeft += bounds.right - right
    }

    revealTab()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(revealTab)
    observer.observe(rail)
    observer.observe(tab)
    return () => observer.disconnect()
  }, [active])

  return railRef
}
