import { cn } from "@/lib/utils"
import styles from "./umoja-mark.module.css"

type UmojaMarkProps = {
  /**
   * auto: follows light and dark mode. onBrand: for coloured panels.
   * monochrome: takes the surrounding text colour.
   */
  tone?: "auto" | "onBrand" | "monochrome"
  /** Bounces the three dots while something loads. */
  loading?: boolean
}

/**
 * The Umoja HRMS symbol. Decorative: show it with the product name or a label.
 * It fills its parent, so set the size on a wrapper.
 */
export function UmojaMark({ tone = "auto", loading = false }: UmojaMarkProps) {
  return <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false" data-umoja-mark={tone} className={cn(styles.mark, styles[tone], loading && styles.loading)}>
    <g className={styles.outer}>
      <circle cx="20" cy="23" r="10" /><circle cx="100" cy="23" r="10" />
      <path d="M10 42H30V62a30 30 0 0 0 60 0V42H110V62a50 50 0 0 1-100 0Z" />
    </g>
    <g className={styles.centre}>
      <circle cx="60" cy="20" r="13" />
      <path d="M40 42H80V62a20 20 0 0 1-40 0Z" />
    </g>
  </svg>
}
