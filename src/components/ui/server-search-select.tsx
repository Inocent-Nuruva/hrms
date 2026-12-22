"use client"

import * as React from "react"
import { CheckIcon, ChevronDownIcon, Loader2Icon, SearchIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useDebouncedValue } from "@/hooks/use-debounced-value"
import { cn } from "@/lib/utils"

/** One page of results from the server. */
export type ServerSearchPage<T> = { items: T[]; hasMore: boolean }

/**
 * Searches the server for `query` (already trimmed, at least `minChars` long).
 * `signal` is aborted when a newer search or a closed panel makes the request
 * outdated; pass it to fetch so the request is cancelled.
 */
export type ServerSearchFn<T> = (
  query: string,
  context: { page: number; limit: number; signal: AbortSignal },
) => Promise<ServerSearchPage<T>>

/**
 * A search function over options a page already has in memory: short lists
 * that come with the page (shifts, branches, a scoped options endpoint). Use it
 * with `minChars={0}` and `debounceMs={0}` so the list shows as soon as the
 * panel opens; typing narrows it. Large data sets should search the server.
 */
export function searchLocalOptions<T>(options: readonly T[], text: (option: T) => string): ServerSearchFn<T> {
  return async (query, { page, limit }) => {
    const needle = query.toLowerCase()
    const matches = needle ? options.filter((option) => text(option).toLowerCase().includes(needle)) : [...options]
    return { items: matches.slice((page - 1) * limit, page * limit), hasMore: matches.length > page * limit }
  }
}

type CommonProps<T> = {
  search: ServerSearchFn<T>
  getOptionValue: (option: T) => string
  getOptionLabel: (option: T) => string
  /** Smaller secondary text under the label, such as a serial number or location. */
  getOptionDescription?: (option: T) => string | null | undefined
  /** Disabled options stay listed but cannot be chosen; return text to say why. */
  getOptionDisabled?: (option: T) => boolean | string
  label?: React.ReactNode
  /** Accessible name when there is no visible label. */
  "aria-label"?: string
  id?: string
  placeholder?: string
  searchPlaceholder?: string
  /** Search text already filled in when the panel opens, e.g. a name to match against. */
  defaultQuery?: string
  /** Characters needed (after trimming) before searching. Default 2. */
  minChars?: number
  debounceMs?: number
  /** Results asked for per request (`limit` in the search context). Default 20. */
  pageSize?: number
  disabled?: boolean
  required?: boolean
  error?: string | null
  hint?: React.ReactNode
  className?: string
}

type SingleProps<T> = CommonProps<T> & {
  multiple?: false
  value: string
  onChange: (value: string, option: T | null) => void
  /** The option behind `value` (e.g. a saved value), so its label shows before any search. */
  selectedOption?: T | null
}

type MultipleProps<T> = CommonProps<T> & {
  multiple: true
  value: string[]
  onChange: (value: string[], options: T[]) => void
  /** The options behind `value`, so their labels show before any search. */
  selectedOptions?: T[]
}

export type ServerSearchSelectProps<T> = SingleProps<T> | MultipleProps<T>

type Results<T> = {
  term: string
  items: T[]
  page: number
  hasMore: boolean
  status: "idle" | "loading" | "ready" | "error"
  loadingMore: boolean
  moreFailed: boolean
}

const IDLE: Results<never> = {
  term: "",
  items: [],
  page: 1,
  hasMore: false,
  status: "idle",
  loadingMore: false,
  moreFailed: false,
}

/** Distance from the bottom of the list, in pixels, that loads the next page. */
const LOAD_MORE_THRESHOLD = 48

/** Wraps each case-insensitive occurrence of `term` in `text` with <mark>. */
function Highlight({ text, term }: { text: string; term: string }) {
  const needle = term.toLowerCase()
  const haystack = text.toLowerCase()
  if (!needle || haystack.length !== text.length || !haystack.includes(needle)) return <>{text}</>
  const parts: React.ReactNode[] = []
  let from = 0
  let at = haystack.indexOf(needle)
  while (at !== -1) {
    if (at > from) parts.push(text.slice(from, at))
    parts.push(
      <mark key={at} className="rounded-[2px] bg-primary/15 font-semibold text-inherit">
        {text.slice(at, at + needle.length)}
      </mark>,
    )
    from = at + needle.length
    at = haystack.indexOf(needle, from)
  }
  if (from < text.length) parts.push(text.slice(from))
  return <>{parts}</>
}

/**
 * A select that searches the server as the user types: a closed field like the
 * other form inputs, and a panel with a search box and a scrollable result list.
 *
 * Searching waits for `minChars` characters and a pause in typing, cancels
 * outdated requests, and loads the next page when the list is scrolled to the
 * end. The panel renders inside the nearest dialog (or the page body), so it
 * is never clipped by the drawer, card or table the field sits in.
 */
export function ServerSearchSelect<T>(props: ServerSearchSelectProps<T>) {
  const {
    search,
    getOptionValue,
    getOptionLabel,
    getOptionDescription,
    getOptionDisabled,
    label,
    id,
    placeholder = "Select an option",
    searchPlaceholder = "Type to search",
    defaultQuery = "",
    minChars = 2,
    debounceMs = 300,
    pageSize = 20,
    disabled = false,
    required = false,
    error,
    hint,
    className,
  } = props
  const autoId = React.useId()
  const triggerId = id ?? `${autoId}-trigger`
  const labelId = `${autoId}-label`
  const valueId = `${autoId}-value`
  const messageId = `${autoId}-message`
  const listboxId = `${autoId}-listbox`
  const optionId = (index: number) => `${autoId}-option-${index}`

  const fieldRef = React.useRef<HTMLDivElement | null>(null)
  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const searchRef = React.useRef(search)
  const moreRequestRef = React.useRef<AbortController | null>(null)
  // Set when Tab leaves the panel, so closing does not pull focus back.
  const leavingByTabRef = React.useRef(false)

  const [open, setOpen] = React.useState(false)
  const [portalContainer, setPortalContainer] = React.useState<HTMLElement | null>(null)
  const [query, setQuery] = React.useState("")
  const [results, setResults] = React.useState<Results<T>>(IDLE)
  const [activeIndex, setActiveIndex] = React.useState(-1)
  const [retryCount, setRetryCount] = React.useState(0)
  // Options seen through a selection, so their labels stay after the results change.
  const [known, setKnown] = React.useState<ReadonlyMap<string, T>>(() => new Map())

  React.useEffect(() => {
    searchRef.current = search
  })

  const term = query.trim()
  const debouncedTerm = useDebouncedValue(term, debounceMs)

  const firstEnabled = React.useCallback(
    (items: T[]) => items.findIndex((item) => !getOptionDisabled?.(item)),
    [getOptionDisabled],
  )

  React.useEffect(() => {
    if (!open || debouncedTerm.length < minChars) return
    const controller = new AbortController()
    setResults({ ...IDLE, term: debouncedTerm, status: "loading" })
    setActiveIndex(-1)
    searchRef.current(debouncedTerm, { page: 1, limit: pageSize, signal: controller.signal }).then(
      (page) => {
        if (controller.signal.aborted) return
        setResults({ ...IDLE, term: debouncedTerm, items: page.items, hasMore: page.hasMore, status: "ready" })
        setActiveIndex(firstEnabled(page.items))
      },
      () => {
        if (controller.signal.aborted) return
        setResults({ ...IDLE, term: debouncedTerm, status: "error" })
      },
    )
    return () => {
      controller.abort()
      moreRequestRef.current?.abort()
    }
  }, [open, debouncedTerm, minChars, pageSize, retryCount, firstEnabled])

  const values = props.multiple ? props.value : props.value ? [props.value] : []
  const seeds = props.multiple ? props.selectedOptions ?? [] : props.selectedOption ? [props.selectedOption] : []
  const optionFor = (value: string): T | undefined =>
    known.get(value) ??
    seeds.find((option) => getOptionValue(option) === value) ??
    results.items.find((option) => getOptionValue(option) === value)
  const labelFor = (value: string) => {
    const option = optionFor(value)
    return option ? getOptionLabel(option) : value
  }

  const accessibleName =
    typeof label === "string" ? label : props["aria-label"] ?? "options"
  const showingResults = results.status === "ready" && results.term === term
  const items = showingResults ? results.items : []
  const failed = results.status === "error" && results.term === term
  // Typed enough but the results for it are not in yet (debouncing or in flight).
  const pending = term.length >= minChars && !showingResults && !failed

  function remember(option: T) {
    setKnown((previous) => new Map(previous).set(getOptionValue(option), option))
  }

  function changeOpen(next: boolean) {
    if (next) {
      leavingByTabRef.current = false
      setQuery(defaultQuery)
      setPortalContainer(
        fieldRef.current?.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]') ?? null,
      )
    } else {
      setQuery("")
      setResults(IDLE)
      setActiveIndex(-1)
    }
    setOpen(next)
  }

  function choose(option: T) {
    const disabledReason = getOptionDisabled?.(option)
    if (disabledReason) return
    const value = getOptionValue(option)
    remember(option)
    if (props.multiple) {
      const nextValues = values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value]
      const nextOptions = nextValues.flatMap((entry) => {
        const match = entry === value ? option : optionFor(entry)
        return match ? [match] : []
      })
      props.onChange(nextValues, nextOptions)
      return
    }
    props.onChange(value, option)
    triggerRef.current?.focus()
    changeOpen(false)
  }

  function clear() {
    if (props.multiple) props.onChange([], [])
    else props.onChange("", null)
    triggerRef.current?.focus()
  }

  function removeValue(value: string) {
    if (!props.multiple) return
    const nextValues = values.filter((entry) => entry !== value)
    props.onChange(
      nextValues,
      nextValues.flatMap((entry) => {
        const option = optionFor(entry)
        return option ? [option] : []
      }),
    )
  }

  function loadMore() {
    const current = results
    if (current.status !== "ready" || !current.hasMore || current.loadingMore) return
    moreRequestRef.current?.abort()
    const controller = new AbortController()
    moreRequestRef.current = controller
    const nextPage = current.page + 1
    setResults((previous) => ({ ...previous, loadingMore: true, moreFailed: false }))
    searchRef.current(current.term, { page: nextPage, limit: pageSize, signal: controller.signal }).then(
      (page) => {
        if (controller.signal.aborted) return
        setResults((previous) => {
          if (previous.term !== current.term) return previous
          const seen = new Set(previous.items.map(getOptionValue))
          return {
            ...previous,
            items: [...previous.items, ...page.items.filter((item) => !seen.has(getOptionValue(item)))],
            page: nextPage,
            hasMore: page.hasMore,
            loadingMore: false,
          }
        })
      },
      () => {
        if (controller.signal.aborted) return
        setResults((previous) =>
          previous.term === current.term ? { ...previous, loadingMore: false, moreFailed: true } : previous,
        )
      },
    )
  }

  function moveActive(step: 1 | -1) {
    if (items.length === 0) return
    let index = activeIndex
    for (let tries = 0; tries < items.length; tries += 1) {
      index = index + step
      if (index < 0) index = items.length - 1
      if (index >= items.length) index = 0
      if (!getOptionDisabled?.(items[index])) break
    }
    setActiveIndex(index)
    if (step === 1 && index >= items.length - 3) loadMore()
  }

  React.useEffect(() => {
    if (activeIndex < 0) return
    document.getElementById(`${autoId}-option-${activeIndex}`)?.scrollIntoView?.({ block: "nearest" })
  }, [activeIndex, autoId])

  function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault()
        moveActive(1)
        break
      case "ArrowUp":
        event.preventDefault()
        moveActive(-1)
        break
      case "Home":
      case "End": {
        const fromStart = firstEnabled(event.key === "Home" ? items : [...items].reverse())
        if (fromStart < 0) break
        event.preventDefault()
        setActiveIndex(event.key === "Home" ? fromStart : items.length - 1 - fromStart)
        break
      }
      case "Enter":
        event.preventDefault()
        if (activeIndex >= 0 && items[activeIndex]) choose(items[activeIndex])
        break
      case "Escape":
        // Close only this panel, not the drawer or dialog around the field.
        event.preventDefault()
        event.stopPropagation()
        triggerRef.current?.focus()
        changeOpen(false)
        break
      case "Tab":
        // Leave the field: focus moves on from the trigger as if the panel was never open.
        leavingByTabRef.current = true
        triggerRef.current?.focus()
        changeOpen(false)
        break
    }
  }

  function onTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault()
      changeOpen(true)
    }
  }

  const hasValue = values.length > 0
  const singleLabel = !props.multiple && hasValue ? labelFor(values[0]) : null
  const describedBy = error || hint ? messageId : undefined

  return (
    <div className={cn("grid min-w-0 grid-cols-1 content-start gap-1.5", className)}>
      {label ? (
        <label id={labelId} htmlFor={triggerId} className="text-xs font-medium leading-4 text-foreground">
          {label}
          {required ? (
            <>
              <span className="ml-0.5 text-destructive" aria-hidden="true">
                *
              </span>
              <span className="sr-only"> (required)</span>
            </>
          ) : null}
        </label>
      ) : null}
      <Popover open={open} onOpenChange={(next) => changeOpen(next)}>
        <div
          ref={fieldRef}
          data-slot="server-search-select"
          data-invalid={error ? "true" : undefined}
          data-disabled={disabled ? "true" : undefined}
          className={cn(
            "relative flex min-h-8 w-full min-w-0 flex-wrap items-center gap-1 rounded-[var(--borderRadiusMedium,4px)] border border-[var(--colorNeutralStroke1,#d1d1d1)] border-b-[var(--colorNeutralStrokeAccessible,#616161)] bg-[var(--colorNeutralBackground1,#ffffff)] py-0.5 pl-2.5 pr-14 text-sm text-foreground transition-colors",
            "hover:border-[var(--colorNeutralStroke1Hover,#c7c7c7)] hover:border-b-[var(--colorNeutralStrokeAccessibleHover,#575757)]",
            "after:pointer-events-none after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:scale-x-0 after:rounded-b-[var(--borderRadiusMedium,4px)] after:bg-[var(--colorCompoundBrandStroke,#0f6cbd)] after:transition-transform focus-within:after:scale-x-100",
            "has-[[data-slot=server-search-trigger]:focus-visible]:outline-2 has-[[data-slot=server-search-trigger]:focus-visible]:outline-offset-2 has-[[data-slot=server-search-trigger]:focus-visible]:outline-[var(--colorStrokeFocus2,#000000)]",
            error &&
              "border-[var(--colorPaletteRedBorder2,#c50f1f)] border-b-[var(--colorPaletteRedBorder2,#c50f1f)] hover:border-[var(--colorPaletteRedBorder2,#c50f1f)] hover:border-b-[var(--colorPaletteRedBorder2,#c50f1f)] after:bg-[var(--colorPaletteRedBorder2,#c50f1f)]",
            disabled &&
              "cursor-not-allowed border-[var(--colorNeutralStrokeDisabled,#e0e0e0)] border-b-[var(--colorNeutralStrokeDisabled,#e0e0e0)] bg-[var(--colorNeutralBackgroundDisabled,#f0f0f0)] text-[var(--colorNeutralForegroundDisabled,#bdbdbd)] hover:border-[var(--colorNeutralStrokeDisabled,#e0e0e0)] hover:border-b-[var(--colorNeutralStrokeDisabled,#e0e0e0)]",
          )}
        >
          {props.multiple
            ? values.map((value) => {
                const chipLabel = labelFor(value)
                return (
                  <span
                    key={value}
                    className="relative z-10 inline-flex max-w-full items-center gap-1 rounded-sm bg-muted py-0.5 pl-2 pr-0.5 text-xs text-foreground"
                  >
                    <span className="truncate">{chipLabel}</span>
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`Remove ${chipLabel}`}
                      onClick={() => removeValue(value)}
                      className="inline-flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:pointer-events-none"
                    >
                      <XIcon className="size-3" aria-hidden="true" />
                    </button>
                  </span>
                )
              })
            : null}
          <PopoverTrigger
            ref={triggerRef}
            id={triggerId}
            data-slot="server-search-trigger"
            disabled={disabled}
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listboxId : undefined}
            aria-labelledby={label ? `${labelId} ${valueId}` : undefined}
            aria-label={label ? undefined : props["aria-label"]}
            aria-required={required || undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            onKeyDown={onTriggerKeyDown}
            className={cn(
              "flex h-7 min-w-24 flex-1 items-center text-left outline-none disabled:cursor-not-allowed",
              // The trigger fills the field so the chevron area opens the panel too.
              "after:absolute after:inset-0 after:content-['']",
            )}
          >
            <span
              id={valueId}
              className={cn("truncate", !singleLabel && "text-[var(--colorNeutralForeground4,#707070)]")}
            >
              {props.multiple ? (hasValue ? <span className="sr-only">{`${values.length} selected`}</span> : placeholder) : singleLabel ?? placeholder}
            </span>
          </PopoverTrigger>
          <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center gap-0.5">
            {hasValue && !disabled ? (
              <button
                type="button"
                aria-label={props.multiple ? "Clear all selections" : `Clear ${accessibleName}`}
                onClick={clear}
                className="pointer-events-auto relative z-10 inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
            <ChevronDownIcon
              className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")}
              aria-hidden="true"
            />
          </span>
        </div>
        <PopoverContent
          anchor={fieldRef}
          portalContainer={portalContainer ?? undefined}
          sideOffset={4}
          initialFocus={inputRef}
          finalFocus={() => (leavingByTabRef.current ? false : true)}
          className="w-[var(--anchor-width)] min-w-[min(16rem,calc(100vw-1rem))] max-w-[calc(100vw-1rem)] p-0"
        >
          <div className="border-b border-border p-2">
            <div className="relative">
              <SearchIcon
                className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls={listboxId}
                aria-autocomplete="list"
                aria-activedescendant={activeIndex >= 0 && items[activeIndex] ? optionId(activeIndex) : undefined}
                aria-label={`Search ${accessibleName}`}
                autoComplete="off"
                spellCheck={false}
                data-control="free"
                value={query}
                placeholder={searchPlaceholder}
                onChange={(event) => setQuery(event.target.value)}
                // Typing replaces a pre-filled search instead of adding to it.
                onFocus={(event) => event.currentTarget.select()}
                onKeyDown={onSearchKeyDown}
                className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              />
            </div>
          </div>
          <div
            className="max-h-[280px] overflow-y-auto overscroll-contain p-1"
            onScroll={(event) => {
              const list = event.currentTarget
              if (list.scrollTop + list.clientHeight >= list.scrollHeight - LOAD_MORE_THRESHOLD) loadMore()
            }}
          >
            <div
              id={listboxId}
              role="listbox"
              aria-label={accessibleName}
              aria-multiselectable={props.multiple || undefined}
              aria-busy={pending || undefined}
            >
              {items.map((item, index) => {
                const value = getOptionValue(item)
                const selected = values.includes(value)
                const disabledReason = getOptionDisabled?.(item)
                const description = getOptionDescription?.(item)
                return (
                  <div
                    key={value}
                    id={optionId(index)}
                    role="option"
                    aria-selected={selected}
                    aria-disabled={disabledReason ? true : undefined}
                    data-active={index === activeIndex ? "true" : undefined}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseMove={() => {
                      if (!disabledReason && index !== activeIndex) setActiveIndex(index)
                    }}
                    onClick={() => choose(item)}
                    className={cn(
                      "flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-sm",
                      "data-[active=true]:bg-muted",
                      selected && "text-primary",
                      disabledReason && "cursor-not-allowed opacity-60",
                    )}
                  >
                    <CheckIcon
                      className={cn("mt-0.5 size-4 shrink-0", selected ? "opacity-100" : "opacity-0")}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-foreground">
                        <Highlight text={getOptionLabel(item)} term={term} />
                      </span>
                      {description ? (
                        <span className="block truncate text-xs text-muted-foreground">
                          <Highlight text={description} term={term} />
                        </span>
                      ) : null}
                      {typeof disabledReason === "string" ? (
                        <span className="block truncate text-xs text-muted-foreground">{disabledReason}</span>
                      ) : null}
                    </span>
                  </div>
                )
              })}
            </div>
            <div role="status" aria-live="polite">
              {term.length < minChars ? (
                <p className="px-2 py-3 text-center text-sm text-muted-foreground">
                  {`Type at least ${minChars} characters to search`}
                </p>
              ) : pending ? (
                <div className="grid gap-1 p-1" data-slot="server-search-loading">
                  <span className="sr-only">Loading results</span>
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="grid gap-1.5 rounded-sm px-2 py-1.5" aria-hidden="true">
                      <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
                      <div className="h-2.5 w-1/3 animate-pulse rounded bg-muted" />
                    </div>
                  ))}
                </div>
              ) : failed ? (
                <div className="grid justify-items-center gap-2 px-2 py-3 text-center">
                  <p className="text-sm text-destructive">Could not load results</p>
                  <Button size="sm" variant="outline" onClick={() => setRetryCount((count) => count + 1)}>
                    Retry
                  </Button>
                </div>
              ) : showingResults && items.length === 0 ? (
                <p className="px-2 py-3 text-center text-sm text-muted-foreground">
                  {term ? `No results for "${term}"` : "No options available"}
                </p>
              ) : results.loadingMore ? (
                <p className="flex items-center justify-center gap-2 px-2 py-2 text-xs text-muted-foreground">
                  <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
                  Loading more…
                </p>
              ) : results.moreFailed ? (
                <div className="flex items-center justify-center gap-2 px-2 py-2 text-xs">
                  <span className="text-destructive">Could not load more results</span>
                  <Button size="sm" variant="outline" onClick={loadMore}>
                    Retry
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </PopoverContent>
      </Popover>
      {error ? (
        <p id={messageId} role="alert" className="text-[11px] leading-snug text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="text-[11px] leading-snug text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
