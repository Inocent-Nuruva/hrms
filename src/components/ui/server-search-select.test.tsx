// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ServerSearchSelect, searchLocalOptions, type ServerSearchFn, type ServerSearchPage } from "./server-search-select"

type Device = { id: number; name: string; serial: string; assigned?: boolean }

const devices: Device[] = [
  { id: 1, name: "Main Gate", serial: "SN-001" },
  { id: 2, name: "Back Gate", serial: "SN-002", assigned: true },
  { id: 3, name: "Gate House", serial: "SN-003" },
]

let root: Root
let container: HTMLDivElement

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  document.body.innerHTML = ""
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function Harness({
  search,
  initial = "",
  selectedOption = null,
  onChange,
}: {
  search: ServerSearchFn<Device>
  initial?: string
  selectedOption?: Device | null
  onChange?: (value: string, option: Device | null) => void
}) {
  const [value, setValue] = React.useState(initial)
  return (
    <ServerSearchSelect<Device>
      label="Device"
      placeholder="Select a device"
      value={value}
      selectedOption={selectedOption}
      onChange={(next, option) => {
        setValue(next)
        onChange?.(next, option)
      }}
      search={search}
      getOptionValue={(device) => String(device.id)}
      getOptionLabel={(device) => device.name}
      getOptionDescription={(device) => device.serial}
      getOptionDisabled={(device) => (device.assigned ? "Already in this group" : false)}
    />
  )
}

function matching(query: string): ServerSearchPage<Device> {
  const needle = query.toLowerCase()
  return { items: devices.filter((device) => device.name.toLowerCase().includes(needle)), hasMore: false }
}

const trigger = () => container.querySelector<HTMLButtonElement>('[role="combobox"]')!
const searchBox = () => document.querySelector<HTMLInputElement>('input[role="combobox"]')!
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const statusText = () => document.querySelector('[role="status"]')?.textContent ?? ""

async function open() {
  await act(async () => trigger().click())
  await act(async () => {})
}

async function type(value: string) {
  const input = searchBox()
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
  await act(async () => {
    setter.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

async function wait(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
  await act(async () => {})
}

async function key(target: HTMLElement, name: string) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }))
  })
}

describe("ServerSearchSelect", () => {
  it("shows a labelled combobox with the placeholder when empty", async () => {
    await act(async () => root.render(<Harness search={vi.fn()} />))
    const field = trigger()
    expect(field.getAttribute("aria-haspopup")).toBe("listbox")
    expect(field.getAttribute("aria-expanded")).toBe("false")
    expect(container.querySelector("label")?.getAttribute("for")).toBe(field.id)
    expect(field.textContent).toBe("Select a device")
  })

  it("sends no request for 1 character and one debounced request for 2 or more", async () => {
    const search = vi.fn<ServerSearchFn<Device>>(async (query) => matching(query))
    await act(async () => root.render(<Harness search={search} />))
    await open()
    expect(statusText()).toContain("Type at least 2 characters to search")

    await type("g")
    await wait(1000)
    expect(search).not.toHaveBeenCalled()
    expect(statusText()).toContain("Type at least 2 characters to search")

    await type("ga")
    await wait(100)
    await type("gat")
    await wait(100)
    await type(" gate ")
    expect(search).not.toHaveBeenCalled()
    expect(document.querySelector('[data-slot="server-search-loading"]')).not.toBeNull()

    await wait(300)
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith("gate", expect.objectContaining({ page: 1, limit: 20 }))
    expect(options().map((option) => option.textContent)).toEqual([
      "Main GateSN-001",
      "Back GateSN-002Already in this group",
      "Gate HouseSN-003",
    ])
    expect(document.querySelectorAll("mark")[0]?.textContent).toBe("Gate")
  })

  it("ignores an outdated response that arrives after a newer one", async () => {
    const pending: Array<(page: ServerSearchPage<Device>) => void> = []
    const signals: AbortSignal[] = []
    const search = vi.fn<ServerSearchFn<Device>>(
      (_query, { signal }) =>
        new Promise((resolve) => {
          signals.push(signal)
          pending.push(resolve)
        }),
    )
    await act(async () => root.render(<Harness search={search} />))
    await open()
    await type("main")
    await wait(300)
    await type("house")
    await wait(300)
    expect(search).toHaveBeenCalledTimes(2)
    expect(signals[0].aborted).toBe(true)

    await act(async () => pending[1](matching("house")))
    await act(async () => pending[0](matching("main")))
    expect(options().map((option) => option.textContent)).toEqual(["Gate HouseSN-003"])
  })

  it("selects with the keyboard, skips disabled options, closes and returns focus", async () => {
    const onChange = vi.fn()
    await act(async () => root.render(<Harness search={async (query) => matching(query)} onChange={onChange} />))
    await open()
    await type("gate")
    await wait(300)

    const input = searchBox()
    expect(input.getAttribute("aria-activedescendant")).toBe(options()[0].id)
    await key(input, "ArrowDown")
    expect(input.getAttribute("aria-activedescendant")).toBe(options()[2].id)
    await key(input, "Enter")
    await act(async () => {})

    expect(onChange).toHaveBeenCalledWith("3", devices[2])
    expect(trigger().getAttribute("aria-expanded")).toBe("false")
    expect(trigger().textContent).toBe("Gate House")
    expect(document.activeElement).toBe(trigger())
  })

  it("does not choose a disabled option on click", async () => {
    const onChange = vi.fn()
    await act(async () => root.render(<Harness search={async (query) => matching(query)} onChange={onChange} />))
    await open()
    await type("back")
    await wait(300)
    expect(options()[0].getAttribute("aria-disabled")).toBe("true")
    await act(async () => options()[0].click())
    expect(onChange).not.toHaveBeenCalled()
  })

  it("closes on Escape without letting the key reach the drawer around it", async () => {
    const outerKeyDown = vi.fn()
    await act(async () =>
      root.render(
        <div onKeyDown={outerKeyDown}>
          <Harness search={async (query) => matching(query)} />
        </div>,
      ),
    )
    await open()
    await key(searchBox(), "Escape")
    await act(async () => {})
    expect(trigger().getAttribute("aria-expanded")).toBe("false")
    expect(outerKeyDown).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(trigger())
  })

  it("shows a saved value's label on load and clears it", async () => {
    const onChange = vi.fn()
    const search = vi.fn()
    await act(async () =>
      root.render(<Harness search={search} initial="3" selectedOption={devices[2]} onChange={onChange} />),
    )
    expect(trigger().textContent).toBe("Gate House")
    expect(search).not.toHaveBeenCalled()

    const clear = container.querySelector<HTMLButtonElement>('button[aria-label="Clear Device"]')!
    await act(async () => clear.click())
    expect(onChange).toHaveBeenCalledWith("", null)
    expect(trigger().textContent).toBe("Select a device")
  })

  it("keeps the chosen label after the results change", async () => {
    await act(async () => root.render(<Harness search={async (query) => matching(query)} />))
    await open()
    await type("main")
    await wait(300)
    await act(async () => options()[0].click())
    await open()
    await type("house")
    await wait(300)
    await key(searchBox(), "Escape")
    await act(async () => {})
    expect(trigger().textContent).toBe("Main Gate")
  })

  it("starts the search from a pre-filled query when opened", async () => {
    const search = vi.fn<ServerSearchFn<Device>>(async (query) => matching(query))
    await act(async () =>
      root.render(
        <ServerSearchSelect<Device>
          aria-label="Employee"
          defaultQuery="house"
          value=""
          onChange={() => {}}
          search={search}
          getOptionValue={(device) => String(device.id)}
          getOptionLabel={(device) => device.name}
        />,
      ),
    )
    expect(search).not.toHaveBeenCalled()
    await open()
    expect(searchBox().value).toBe("house")
    await wait(300)
    expect(search).toHaveBeenCalledWith("house", expect.objectContaining({ page: 1 }))
    expect(options().map((option) => option.textContent)).toEqual(["Gate House"])
  })

  it("lists a page's own options as soon as it opens and narrows them as the user types", async () => {
    const onChange = vi.fn()
    await act(async () =>
      root.render(
        <ServerSearchSelect<Device>
          label="Shift"
          minChars={0}
          debounceMs={0}
          value=""
          onChange={onChange}
          search={searchLocalOptions(devices, (device) => `${device.name} ${device.serial}`)}
          getOptionValue={(device) => String(device.id)}
          getOptionLabel={(device) => device.name}
        />,
      ),
    )
    await open()
    expect(statusText()).not.toContain("Type at least")
    expect(options().map((option) => option.textContent)).toEqual(["Main Gate", "Back Gate", "Gate House"])

    await type("sn-003")
    await wait(0)
    expect(options().map((option) => option.textContent)).toEqual(["Gate House"])
    await act(async () => options()[0].click())
    expect(onChange).toHaveBeenCalledWith("3", devices[2])
  })

  it("pages local options like server results", async () => {
    const search = searchLocalOptions(devices, (device) => device.name)
    const signal = new AbortController().signal
    expect(await search("", { page: 1, limit: 2, signal })).toEqual({ items: devices.slice(0, 2), hasMore: true })
    expect(await search("", { page: 2, limit: 2, signal })).toEqual({ items: devices.slice(2), hasMore: false })
    expect(await search("GATE H", { page: 1, limit: 2, signal })).toEqual({ items: [devices[2]], hasMore: false })
  })

  it("says when nothing matches", async () => {
    await act(async () => root.render(<Harness search={async () => ({ items: [], hasMore: false })} />))
    await open()
    await type("zz")
    await wait(300)
    expect(statusText()).toContain('No results for "zz"')
  })

  it("shows an error with a Retry that searches again", async () => {
    const search = vi
      .fn<ServerSearchFn<Device>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementation(async (query) => matching(query))
    await act(async () => root.render(<Harness search={search} />))
    await open()
    await type("gate")
    await wait(300)
    expect(statusText()).toContain("Could not load results")

    const retry = [...document.querySelectorAll("button")].find((button) => button.textContent === "Retry")!
    await act(async () => retry.click())
    await act(async () => {})
    expect(search).toHaveBeenCalledTimes(2)
    expect(options()).toHaveLength(3)
  })

  it("loads the next page when the list is scrolled to the end", async () => {
    const search = vi.fn<ServerSearchFn<Device>>(async (_query, { page }) =>
      page === 1 ? { items: devices.slice(0, 2), hasMore: true } : { items: devices.slice(2), hasMore: false },
    )
    await act(async () => root.render(<Harness search={search} />))
    await open()
    await type("ga")
    await wait(300)
    expect(options()).toHaveLength(2)

    const list = document.querySelector<HTMLElement>('[role="listbox"]')!.parentElement!
    await act(async () => list.dispatchEvent(new Event("scroll")))
    await act(async () => {})
    expect(search).toHaveBeenLastCalledWith("ga", expect.objectContaining({ page: 2, limit: 20 }))
    expect(options()).toHaveLength(3)
  })

  it("marks the disabled, required and error states", async () => {
    await act(async () =>
      root.render(
        <ServerSearchSelect<Device>
          label="Device"
          required
          disabled
          error="Select a device to assign."
          value=""
          onChange={() => {}}
          search={vi.fn()}
          getOptionValue={(device) => String(device.id)}
          getOptionLabel={(device) => device.name}
        />,
      ),
    )
    const field = trigger()
    expect(field.disabled).toBe(true)
    expect(field.getAttribute("aria-required")).toBe("true")
    expect(field.getAttribute("aria-invalid")).toBe("true")
    const message = document.getElementById(field.getAttribute("aria-describedby")!)
    expect(message?.textContent).toBe("Select a device to assign.")
  })

  it("keeps the panel open and shows removable chips when several can be chosen", async () => {
    function Multi() {
      const [value, setValue] = React.useState<string[]>([])
      return (
        <ServerSearchSelect<Device>
          multiple
          label="Devices"
          value={value}
          onChange={(next) => setValue(next)}
          search={async (query) => matching(query)}
          getOptionValue={(device) => String(device.id)}
          getOptionLabel={(device) => device.name}
        />
      )
    }
    await act(async () => root.render(<Multi />))
    await open()
    await type("gate")
    await wait(300)
    await act(async () => options()[0].click())
    await act(async () => options()[2].click())

    expect(trigger().getAttribute("aria-expanded")).toBe("true")
    expect(options()[0].getAttribute("aria-selected")).toBe("true")
    const remove = container.querySelector<HTMLButtonElement>('button[aria-label="Remove Main Gate"]')!
    expect(container.querySelector('button[aria-label="Remove Gate House"]')).not.toBeNull()
    await act(async () => remove.click())
    expect(container.querySelector('button[aria-label="Remove Main Gate"]')).toBeNull()
  })
})
