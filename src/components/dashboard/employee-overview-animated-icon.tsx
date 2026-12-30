"use client"

import * as React from "react"
import Image from "next/image"
import type { EmployeeOverviewAction } from "./employee-overview"
import styles from "./employee-overview-animated-icon.module.css"

type IconKind = EmployeeOverviewAction["kind"]

export function EmployeeOverviewAnimatedIcon({ kind, split = false }: { kind: IconKind; split?: boolean }) {
  const prefix = React.useId().replace(/:/g, "")
  const gradient = (name: string) => `url(#${prefix}-${name})`

  return <span className={`${styles.icon} ${split ? styles.split : ""}`} aria-hidden="true">
    <Image
      src={`/employee-overview/classic-${kind}.png`}
      alt=""
      width={96}
      height={96}
      loading={kind === "attendance" ? "eager" : "lazy"}
      className={styles.staticIcon}
    />
    <svg className={styles.animatedIcon} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${prefix}-blue`} x1="20" y1="13" x2="73" y2="80" gradientUnits="userSpaceOnUse"><stop stopColor="#9DCEFF" /><stop offset=".32" stopColor="#3084F9" /><stop offset=".75" stopColor="#1758D9" /><stop offset="1" stopColor="#253A9F" /></linearGradient>
        <linearGradient id={`${prefix}-blueFace`} x1="31" y1="20" x2="66" y2="71" gradientUnits="userSpaceOnUse"><stop stopColor="#5FA8FF" /><stop offset=".6" stopColor="#1870E7" /><stop offset="1" stopColor="#2252C9" /></linearGradient>
        <linearGradient id={`${prefix}-pale`} x1="24" y1="21" x2="71" y2="78" gradientUnits="userSpaceOnUse"><stop stopColor="#FFFFFF" /><stop offset=".58" stopColor="#DCE8FF" /><stop offset="1" stopColor="#9ABDF1" /></linearGradient>
        <linearGradient id={`${prefix}-yellow`} x1="23" y1="24" x2="75" y2="78" gradientUnits="userSpaceOnUse"><stop stopColor="#FFF58A" /><stop offset=".55" stopColor="#FFC61D" /><stop offset="1" stopColor="#E99600" /></linearGradient>
        <linearGradient id={`${prefix}-green`} x1="28" y1="18" x2="71" y2="59" gradientUnits="userSpaceOnUse"><stop stopColor="#8AEF80" /><stop offset=".55" stopColor="#28C25F" /><stop offset="1" stopColor="#0F9B49" /></linearGradient>
        <filter id={`${prefix}-shadow`} x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="2" /></filter>
      </defs>

      <ellipse cx="48" cy="84" rx="30" ry="5" fill="#1B2D72" opacity=".18" filter={gradient("shadow")} />

      {kind === "attendance" && <>
        <g className={styles.clockRim}>
          <circle cx="48" cy="46" r="34" fill={gradient("blue")} stroke="#2B5EC4" strokeWidth="1.5" />
          <circle cx="48" cy="46" r="27" fill={gradient("blueFace")} stroke="#B5D9FF" strokeWidth="2" />
          <path d="M27 27c10-11 28-14 41-5" stroke="#CBE8FF" strokeWidth="3" strokeLinecap="round" opacity=".75" />
          <path d="M29 68c10 10 24 13 38 4" stroke="#122D9D" strokeWidth="2" strokeLinecap="round" opacity=".4" />
        </g>
        <g className={styles.clockHour}><path d="M48 46V29" stroke="#E7F0FF" strokeWidth="5" strokeLinecap="round" /></g>
        <g className={styles.clockMinute}><path d="M48 46 61 57" stroke="#F6FAFF" strokeWidth="4.5" strokeLinecap="round" /></g>
        <circle cx="48" cy="46" r="4" fill="#FFFFFF" stroke="#B7D4FF" />
      </>}

      {kind === "leave" && <>
        <rect x="18" y="20" width="60" height="61" rx="9" fill={gradient("pale")} stroke="#8EADE4" />
        <path d="M18 29a9 9 0 0 1 9-9h42a9 9 0 0 1 9 9v13H18V29Z" fill={gradient("blue")} />
        <g className={styles.calendarRingLeft}><rect x="31" y="13" width="6" height="18" rx="3" fill={gradient("yellow")} stroke="#DA9A15" /></g>
        <g className={styles.calendarRingRight}><rect x="59" y="13" width="6" height="18" rx="3" fill={gradient("yellow")} stroke="#DA9A15" /></g>
        <g className={styles.calendarDates} fill="#5FA2F1">
          <rect x="28" y="49" width="8" height="8" rx="1.5" /><rect x="44" y="49" width="8" height="8" rx="1.5" /><rect x="60" y="49" width="8" height="8" rx="1.5" />
          <rect x="28" y="64" width="8" height="8" rx="1.5" /><rect x="44" y="64" width="8" height="8" rx="1.5" /><rect x="60" y="64" width="8" height="8" rx="1.5" />
        </g>
      </>}

      {kind === "family" && <>
        <g className={styles.personBack}>
          <circle cx="65" cy="32" r="12" fill={gradient("pale")} />
          <path d="M46 72c0-11 8-21 19-21s19 10 19 21v3H46v-3Z" fill={gradient("pale")} />
        </g>
        <g className={styles.personFront}>
          <circle cx="37" cy="29" r="15" fill={gradient("blue")} />
          <path d="M12 73c0-15 10-27 25-27s25 12 25 27v4H12v-4Z" fill={gradient("blue")} />
          <path d="M20 61c7-11 26-15 36-2" stroke="#8CC5FF" strokeWidth="2.5" strokeLinecap="round" opacity=".7" />
        </g>
      </>}

      {kind === "finance" && <>
        <g className={styles.walletNotes}>
          <path d="m28 26 35-10 6 27-35 9-6-26Z" fill={gradient("green")} stroke="#169545" />
          <path d="m34 21 35-6 4 27-35 7-4-28Z" fill={gradient("green")} stroke="#169545" />
          <circle cx="52" cy="32" r="6" fill="#9BED94" opacity=".55" />
        </g>
        <rect x="15" y="34" width="66" height="46" rx="9" fill={gradient("blue")} stroke="#224BAE" />
        <path d="M17 44h61" stroke="#9BC8FF" strokeWidth="2" opacity=".7" />
        <g className={styles.walletClasp}>
          <path d="M61 51h24v19H61a7 7 0 0 1-7-7v-5a7 7 0 0 1 7-7Z" fill="#214EBD" stroke="#88ADFF" />
          <circle cx="68" cy="60" r="4" fill={gradient("pale")} />
        </g>
      </>}

      {kind === "documents" && <>
        <path d="M17 33a8 8 0 0 1 8-8h19l7 7h21a8 8 0 0 1 8 8v36H17V33Z" fill={gradient("yellow")} stroke="#D89400" />
        <g className={styles.folderPapers}>
          <path d="M33 20h31l8 8v30H33V20Z" fill={gradient("pale")} stroke="#BDD0EF" />
          <path d="M64 20v9h8" stroke="#BDD0EF" strokeWidth="2" />
          <path d="M40 37h23M40 45h18" stroke="#9DB5DB" strokeWidth="2" strokeLinecap="round" />
        </g>
        <g className={styles.folderFront}>
          <path d="M15 44h67l-5 34H20l-5-34Z" fill={gradient("yellow")} stroke="#D89400" />
          <path d="M23 49h53" stroke="#FFF1A0" strokeWidth="2.5" strokeLinecap="round" opacity=".8" />
        </g>
      </>}
    </svg>
  </span>
}
