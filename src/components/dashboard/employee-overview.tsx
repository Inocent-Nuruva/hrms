"use client"

import * as React from "react"
import Link from "next/link"
import { CalendarDays, ChevronRight, Clock3, FolderOpen, UsersRound, Wallet } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"
import { EmployeeOverviewAnimatedIcon } from "./employee-overview-animated-icon"
import iconStyles from "./employee-overview-animated-icon.module.css"
import overviewStyles from "./employee-overview.module.css"

export type EmployeeOverviewLayout = "classic" | "split" | "minimal"
export type EmployeeOverviewBackground = "reference" | "aurora" | "geometric" | "glow" | "lavender" | "original"
export type EmployeeOverviewAction = { href: string; title: string; kind: "attendance" | "leave" | "family" | "finance" | "documents" }

export type EmployeeOverviewData = {
  name: string
  initials: string
  photoUrl?: string
  rolesLabel: string
  status: string
  attendance: string
  attendanceTone: string
  checkIn: string
  checkOut: string
  leaveLeft: string
  leaveTypes: string
  details: { label: string; value: string }[]
  actions: EmployeeOverviewAction[]
}

const actionIcons = {
  attendance: Clock3,
  leave: CalendarDays,
  family: UsersRound,
  finance: Wallet,
  documents: FolderOpen,
} as const

function iconHueRotation(color: string): string {
  const hex = /^#([\da-f]{6})$/i.exec(color.trim())?.[1]
  if (!hex) return "205deg"
  const [red, green, blue] = [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
  const high = Math.max(red, green, blue)
  const low = Math.min(red, green, blue)
  const range = high - low
  let hue = 0
  if (range) {
    if (high === red) hue = ((green - blue) / range) % 6
    else if (high === green) hue = (blue - red) / range + 2
    else hue = (red - green) / range + 4
  }
  return `${Math.round((hue * 60 + 330) % 360)}deg`
}

function Identity({ data, variant }: { data: EmployeeOverviewData; variant: EmployeeOverviewLayout }) {
  return <div className={cn("flex min-w-0 items-center gap-3", variant !== "classic" && "sm:gap-3")}>
    <Avatar className={cn("shrink-0 border", variant === "split" ? overviewStyles.splitRule : "border-[#e2e4fa]", variant === "classic" ? "size-12 sm:size-14" : variant === "split" ? "size-12 sm:size-14" : "size-11 sm:size-12")}>
      {data.photoUrl ? <AvatarImage src={data.photoUrl} alt={data.name} /> : null}
      <AvatarFallback className={cn("text-xl font-semibold", variant === "split" ? overviewStyles.splitAvatarFallback : "bg-[#e8e7ff] text-[#454395] dark:bg-indigo-900 dark:text-indigo-100")}>{data.initials}</AvatarFallback>
    </Avatar>
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h1 className={cn("min-w-0 break-words font-semibold tracking-tight sm:leading-tight", variant === "classic" ? "text-lg text-[#071c3e] sm:text-xl" : variant === "split" ? cn(overviewStyles.splitInk, "text-lg sm:text-xl") : "text-lg text-[#454395]")}>{data.name}</h1>
        <span className={cn("inline-flex items-center gap-1.5 font-medium text-[#268126]", variant === "classic" ? "rounded-full bg-[#bdf1da] px-2 py-0.5 text-xs" : variant === "split" ? "rounded-full border border-[#8fcf72] bg-white/35 px-2 py-0.5 text-xs" : "px-1 py-0.5 text-sm") }>
          <span className="size-2 rounded-full bg-[#079329]" aria-hidden="true" />{data.status}
        </span>
      </div>
      {data.rolesLabel ? <p className={cn(variant === "split" ? "text-muted-foreground" : "text-[#555b6a]", variant === "classic" ? "mt-0.5 text-xs sm:text-sm" : variant === "split" ? "mt-1 text-xs sm:text-sm" : "mt-0.5 text-xs sm:text-sm")}>{data.rolesLabel}</p> : null}
      {variant === "classic" ? <p className="mt-1 text-xs sm:hidden"><Present data={data} /></p> : null}
    </div>
  </div>
}

function Details({ data, orientation }: { data: EmployeeOverviewData; orientation: "row" | "list" | "grid" }) {
  return <dl className={cn("min-w-0", orientation === "row" ? "grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 xl:grid-cols-5" : orientation === "grid" ? "grid grid-cols-[minmax(0,1.3fr)_minmax(0,.7fr)] gap-x-3 gap-y-1.5" : "grid gap-1")}>
    {data.details.map((detail) => <div key={detail.label} className={cn("min-w-0", orientation === "list" && "grid grid-cols-[minmax(6.5rem,36%)_1fr] gap-2", orientation === "grid" && detail.label.toLowerCase() === "branch" && "col-span-2")}>
      <dt className={cn(orientation === "list" ? "text-muted-foreground" : "text-[#555b6a]", orientation === "row" ? "text-xs" : "text-xs sm:text-sm")}>{detail.label}</dt>
      <dd className={cn("break-words font-medium", orientation === "list" ? "text-sm text-foreground" : orientation === "row" ? "mt-0.5 text-sm text-[#101d36]" : "text-sm text-[#101d36] sm:text-base")}>{detail.value}</dd>
    </div>)}
  </dl>
}

function Present({ data }: { data: EmployeeOverviewData }) {
  const present = /present|late|half/i.test(data.attendanceTone)
  return <span className={cn("inline-flex items-center gap-2 font-semibold", present ? "text-[#218626]" : "text-[#4b4b5d]")}>
    <span className={cn("size-2.5 rounded-full", present ? "bg-[#079329]" : "bg-amber-500")} aria-hidden="true" />{data.attendance}
  </span>
}

function Shortcut({ action, variant }: { action: EmployeeOverviewAction; variant: EmployeeOverviewLayout }) {
  const Icon = actionIcons[action.kind]
  if (variant === "minimal") return <Link href={action.href} data-dashboard-action="true" data-icon-kind={action.kind} className={cn(iconStyles.minimalShortcut, "group flex min-h-9 items-center gap-2.5 rounded-md px-2 py-0.5 text-sm text-[#292a32] outline-none focus-visible:ring-2 focus-visible:ring-primary")}>
    <Icon aria-hidden="true" className={cn(iconStyles.minimalIcon, "size-5 shrink-0 text-primary")} strokeWidth={1.55} />
    <span className="min-w-0 flex-1">{action.title}</span>
    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
  </Link>

  return <Link href={action.href} data-dashboard-action="true" className={cn(iconStyles.shortcut, "group flex min-w-0 items-center rounded-lg font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary", variant === "split" ? "flex-col gap-0.5 px-1 py-0.5 text-center text-xs lg:whitespace-nowrap" : "gap-1.5 px-0.5 py-0.5 text-xs sm:text-sm")}>
    <span className="inline-flex size-10 shrink-0 items-center justify-center">
      <EmployeeOverviewAnimatedIcon kind={action.kind} split={variant === "split"} />
    </span>
    <span className="min-w-0">{action.title}</span>
    {variant === "classic" ? <ChevronRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" /> : null}
  </Link>
}

function MobileShortcut({ action, layout }: { action: EmployeeOverviewAction; layout: EmployeeOverviewLayout }) {
  const Icon = actionIcons[action.kind]
  return <Link href={action.href} data-dashboard-action="true" className={cn(
    "group flex min-w-0 items-center rounded-lg text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary",
    layout === "minimal" ? "min-h-10 gap-1.5 px-1 text-xs" : "min-h-14 flex-col justify-center gap-1 px-1 py-1 text-center text-xs font-medium",
  )}>
    <Icon aria-hidden="true" className={cn("shrink-0 text-primary", layout === "minimal" ? "size-5" : "size-6", layout === "split" && "rounded-full bg-primary/10 p-1 size-8")} strokeWidth={1.7} />
    <span className="min-w-0 break-words">{action.title}</span>
  </Link>
}

export function EmployeeOverviewMobile({ data, layout }: { data: EmployeeOverviewData; layout: EmployeeOverviewLayout }) {
  const stats = [
    { label: "Leave left", value: data.leaveLeft },
    { label: "Leave types", value: data.leaveTypes },
  ]

  return <div className={cn("relative z-10 sm:hidden", layout === "split" && "border-l-4 border-primary", layout === "minimal" && "px-2")} data-mobile-overview-layout={layout}>
    <div className={cn("px-3 pb-2 pt-3", layout === "split" && "bg-primary/10", layout === "minimal" && "pb-1 pt-2")}><Identity data={data} variant="classic" /></div>
    <dl aria-label="Leave summary" className={cn("grid grid-cols-2 gap-1 px-2 py-2", layout === "classic" && "border-y border-border", layout === "split" && "border-b border-primary/20 bg-primary/5", layout === "minimal" && "border-b border-border py-1.5")}>
      {stats.map((stat) => <div key={stat.label} className={cn("min-w-0 px-1", layout === "minimal" ? "text-left" : "text-center", layout === "classic" && "border-r border-border last:border-r-0", layout === "split" && "border-r border-primary/20 last:border-r-0")}>
        <dt className="text-[10px] leading-4 text-muted-foreground">{stat.label}</dt>
        <dd className="truncate text-xs font-semibold tabular-nums text-foreground" title={stat.value}>{stat.value}</dd>
      </div>)}
    </dl>
    <nav aria-label="Employee quick actions" className={cn("grid gap-1 px-2 py-1.5", layout === "minimal" ? "grid-cols-2" : "grid-cols-3", layout === "split" && "bg-primary/5")}>
      {data.actions.map((action) => <MobileShortcut key={action.href} action={action} layout={layout} />)}
    </nav>
    <details className="border-t border-border px-3 py-2 text-sm text-foreground">
      <summary className="cursor-pointer font-medium">Employee details</summary>
      <div className="pt-3"><Details data={data} orientation="row" /></div>
    </details>
  </div>
}

export function EmployeeOverviewClassic({ data }: { data: EmployeeOverviewData }) {
  return <div className="relative z-10">
    <div className="flex flex-col gap-3 px-4 py-3 sm:gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-3 lg:px-5">
      <Identity data={data} variant="classic" />
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3 sm:gap-x-3 lg:shrink-0" aria-label="Attendance and leave summary">
        {[
          { label: "Today", value: <Present key="today" data={data} /> },
          { label: "Leave left", value: data.leaveLeft },
          { label: "Leave types", value: data.leaveTypes },
        ].map((stat) => <div key={stat.label} className={cn("min-w-0 lg:border-r lg:border-[#d4d8e2] lg:pr-3 last:border-0 last:pr-0", stat.label === "Today" && "hidden sm:block")}>
          <dt className="text-xs text-[#5d6573]">{stat.label}</dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[#071c3e] sm:text-base">{stat.value}</dd>
        </div>)}
      </dl>
    </div>
    <div className="border-y border-[#d5dce5] px-4 py-2.5 lg:px-5"><Details data={data} orientation="row" /></div>
    <nav aria-label="Employee quick actions" className="grid gap-1 bg-[#f7faff] px-3 py-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 lg:px-4">
      {data.actions.map((action) => <Shortcut key={action.href} action={action} variant="classic" />)}
    </nav>
  </div>
}

export function EmployeeOverviewSplit({ data }: { data: EmployeeOverviewData }) {
  return <div className="relative z-10 grid lg:grid-cols-[minmax(18rem,38%)_minmax(0,1fr)]">
    <div className={cn(overviewStyles.splitPanel, "relative space-y-3 overflow-hidden border-b px-4 pb-6 pt-4 lg:min-h-[14rem] lg:border-b-0 lg:border-r lg:px-5 lg:py-3")}>
      <div aria-hidden="true" className={cn(overviewStyles.splitWave, "pointer-events-none absolute inset-x-0 bottom-0 h-[12%] [clip-path:ellipse(75%_75%_at_80%_95%)] lg:h-[18%]")} />
      <svg aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-12 w-full" viewBox="0 0 620 200" fill="none"><path d="M0 200C155 156 260 221 420 135C510 89 550 83 620 20" stroke="var(--overview-split-rule)" strokeWidth="2"/><path d="M200 200C340 142 430 170 620 40" stroke="var(--overview-split-rule)" strokeOpacity=".8" strokeWidth="2"/></svg>
      <div className="relative"><Identity data={data} variant="split" /></div>
      <div className="relative"><Details data={data} orientation="list" /></div>
    </div>
    <div className="min-w-0 bg-[var(--overview-surface)] px-4 py-3 lg:px-5">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(10rem,0.8fr)]">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-foreground">Attendance today <Present data={data} /></h2>
        </div>
        <div className={cn(overviewStyles.splitRule, "border-t pt-3 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0")}>
          <h2 className="text-base font-semibold text-foreground">Leave overview</h2>
          <dl className="mt-2 flex gap-4"><div><dd className={cn(overviewStyles.splitInk, "text-xl font-semibold tabular-nums")}>{data.leaveLeft}</dd><dt className="text-xs text-muted-foreground">Leave left</dt></div><div><dd className={cn(overviewStyles.splitInk, "text-xl font-semibold tabular-nums")}>{data.leaveTypes}</dd><dt className="text-xs text-muted-foreground">Leave types</dt></div></dl>
        </div>
      </div>
      <nav aria-label="Employee quick actions" className={cn(overviewStyles.splitRule, "mt-2 border-t pt-1.5")}>
        <h2 className="mb-0.5 text-base font-semibold text-foreground">Quick actions</h2>
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-5">{data.actions.map((action) => <Shortcut key={action.href} action={action} variant="split" />)}</div>
      </nav>
    </div>
  </div>
}

export function EmployeeOverviewMinimal({ data }: { data: EmployeeOverviewData }) {
  const detailOrder = ["employee no.", "position", "department", "joined", "branch"]
  const detailRank = (label: string) => {
    const index = detailOrder.indexOf(label.toLowerCase())
    return index === -1 ? detailOrder.length : index
  }
  const minimalData = { ...data, details: [...data.details].sort((a, b) => detailRank(a.label) - detailRank(b.label)) }
  return <div className="relative z-10 grid gap-0 lg:min-h-[13.5rem] lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)_minmax(13rem,0.85fr)]">
    <div className="relative isolate space-y-2 overflow-hidden px-4 py-3 sm:px-5">
      <div className="relative z-10"><Identity data={data} variant="minimal" /></div>
      <div className="relative z-10"><Details data={minimalData} orientation="grid" /></div>
      <svg aria-hidden="true" className="pointer-events-none absolute -bottom-1 left-0 z-0 h-12 w-full" viewBox="0 0 600 80" preserveAspectRatio="none"><path d="M0 20C105 10 125 85 220 53C330 15 365 60 600 75V80H0Z" fill="#eeedff"/><path d="M0 48C120 26 153 86 280 65C420 44 510 70 600 78V80H0Z" fill="#dedbff" fillOpacity=".65"/></svg>
    </div>
    <div className="border-t border-[#c8c6f0] px-4 py-3 sm:px-5 lg:border-l lg:border-t-0">
      <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-[#57586b]">Today <Present data={data} /></h2>
      <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-[#c8c6f0] pt-3"><div><dt className="text-xs text-[#555b6a] sm:text-sm">Leave left</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums text-[#454395]">{data.leaveLeft}</dd></div><div><dt className="text-xs text-[#555b6a] sm:text-sm">Leave types</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums text-[#454395]">{data.leaveTypes}</dd></div></dl>
    </div>
    <nav aria-label="Employee quick actions" className="border-t border-[#c8c6f0] px-3 py-2 lg:border-l lg:border-t-0 lg:py-3">
      {data.actions.map((action) => <Shortcut key={action.href} action={action} variant="minimal" />)}
    </nav>
  </div>
}

export function EmployeeOverview({ data, layout, background, accent, artwork }: { data: EmployeeOverviewData; layout: EmployeeOverviewLayout; background: EmployeeOverviewBackground; accent: string; artwork?: React.ReactNode }) {
  const sectionRef = React.useRef<HTMLElement>(null)
  React.useEffect(() => {
    if (accent !== "var(--primary)") return
    const syncSystemColor = () => {
      const primary = getComputedStyle(document.documentElement).getPropertyValue("--primary")
      sectionRef.current?.style.setProperty("--overview-icon-hue", iconHueRotation(primary))
    }
    const observer = new MutationObserver(syncSystemColor)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] })
    syncSystemColor()
    return () => observer.disconnect()
  }, [accent])
  const surface = background === "lavender" ? "#faf9ff" : background === "aurora" ? "#f8fbff" : background === "geometric" ? "#fafbfe" : background === "glow" ? "#f9faff" : "var(--card)"
  return <section ref={sectionRef} aria-label="Employee overview" data-overview-layout={layout} data-overview-background={background} className={cn("employee-overview relative isolate overflow-hidden rounded-2xl border bg-[var(--overview-surface)]", layout === "classic" ? "border-[#cad4e2]" : layout === "split" ? overviewStyles.splitFrame : "border-[#d5d3f2]")} style={{ "--overview-accent": accent, "--overview-surface": surface, "--overview-split-rule": "color-mix(in srgb, var(--overview-accent) 25%, var(--overview-surface))", "--overview-split-ink": "color-mix(in srgb, var(--overview-accent) 72%, var(--foreground))", "--overview-icon-hue": iconHueRotation(accent) } as React.CSSProperties}>
    {background === "original" ? artwork : null}
    <EmployeeOverviewMobile data={data} layout={layout} />
    <div className="hidden sm:block">{layout === "classic" ? <EmployeeOverviewClassic data={data} /> : layout === "split" ? <EmployeeOverviewSplit data={data} /> : <EmployeeOverviewMinimal data={data} />}</div>
  </section>
}
