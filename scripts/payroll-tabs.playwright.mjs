import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const result = spawnSync(
  process.execPath,
  [
    require.resolve("@playwright/test/cli"),
    "test",
    "payroll-tabs.spec.ts",
    "--project=chromium",
    "--reporter=list",
    ...process.argv.slice(2),
  ],
  {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    env: { PLAYWRIGHT_BASE_URL: "http://127.0.0.1:3001", ...process.env },
    stdio: "inherit",
  },
)
if (result.error) throw result.error
process.exitCode = result.status ?? 1
