// @vitest-environment node
import { existsSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import manifest from "@/app/manifest"
import { APP_NAME } from "./brand"

const read = (path: string) => readFileSync(path)
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"))
const pngSize = (path: string) => {
  const file = read(path)
  expect(file.toString("latin1", 1, 4), path).toBe("PNG")
  // Colour type 6 has an alpha channel, which the App Store rejects for icons.
  return { width: file.readUInt32BE(16), height: file.readUInt32BE(20), hasAlpha: file[25] === 6 }
}
const icoSizes = (path: string) => {
  const file = read(path)
  return Array.from({ length: file.readUInt16LE(4) }, (_, index) => file[6 + index * 16] || 256)
}

describe("brand assets", () => {
  it("ships every installed-app icon at the size the manifest promises", () => {
    const icons = manifest().icons ?? []
    for (const icon of icons.filter((entry) => entry.type === "image/png")) {
      const { width, height } = pngSize(`public${icon.src}`)
      expect(`${width}x${height}`, icon.src).toBe(icon.sizes)
    }
    expect(icons.filter((icon) => icon.purpose === "maskable").map((icon) => icon.sizes)).toEqual(["192x192", "512x512"])
  })

  it("precaches only files that exist", () => {
    const worker = readFileSync("public/sw.js", "utf8")
    for (const [, path] of worker.matchAll(/"(\/[\w-]+\.(?:png|ico|svg))"/g)) expect(existsSync(`public${path}`), path).toBe(true)
  })

  it("gives Windows every icon size it asks for", () => {
    expect(icoSizes("public/favicon.ico")).toEqual([16, 32, 48])
    expect(icoSizes("desktop/icon.ico")).toEqual([16, 20, 24, 32, 40, 48, 64, 128, 256])
  })

  it("has every image the mobile app config names, and an opaque store icon", () => {
    const paths = [...JSON.stringify(json("android/app.json")).matchAll(/"\.\/(assets\/images\/[^"]+)"/g)].map((match) => match[1])
    expect(paths.length).toBeGreaterThan(7)
    for (const path of paths) expect(existsSync(`android/${path}`), path).toBe(true)
    for (const path of ["android/assets/images/icon.png", "android/ios/HRMS/Images.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png"]) {
      expect(pngSize(path)).toEqual({ width: 1024, height: 1024, hasAlpha: false })
    }
  })

  it("uses the same product name in the web, desktop and mobile apps", () => {
    expect(json("package.json").build.productName).toBe(APP_NAME)
    expect(json("desktop/brand.json").name).toBe(APP_NAME)
    expect(json("android/app.json").expo.name).toBe(APP_NAME)
    expect(readFileSync("android/ios/HRMS/Info.plist", "utf8")).toMatch(new RegExp(`CFBundleDisplayName</key>\\s*<string>${APP_NAME}</string>`))
  })
})
