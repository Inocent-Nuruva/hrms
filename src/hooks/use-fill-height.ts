import * as React from "react"

const MIN_FILL_HEIGHT = 320

/**
 * Height left for a block that should end at the bottom of the dashboard pane:
 * the visible page minus everything above and below the block. Neither part
 * depends on the block's own height, so it settles. `maxHeight` is null when
 * disabled or outside the dashboard.
 */
export function useFillHeight(ref: React.RefObject<HTMLElement | null>, enabled = true) {
  const [maxHeight, setMaxHeight] = React.useState<number | null>(null)
  const [scrolls, setScrolls] = React.useState(false)

  React.useEffect(() => {
    const el = ref.current
    const pane = el?.closest<HTMLElement>("[data-dashboard-scroll]")
    const content = pane?.firstElementChild
    if (!enabled || !el || !pane || !content) {
      setMaxHeight(null)
      return
    }
    const measure = () => {
      const block = el.getBoundingClientRect()
      const above = block.top - pane.getBoundingClientRect().top + pane.scrollTop
      const below = content.getBoundingClientRect().bottom - block.bottom
      const next = Math.max(MIN_FILL_HEIGHT, Math.floor(pane.clientHeight - above - below))
      setMaxHeight((current) => (current !== null && Math.abs(current - next) < 2 ? current : next))
      setScrolls((el.firstElementChild?.clientHeight ?? 0) > next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(pane)
    observer.observe(content)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    return () => observer.disconnect()
  }, [enabled, ref])

  return { maxHeight, scrolls }
}
