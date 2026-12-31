import { cp, mkdir, rename, rm, symlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

// Windows only lets administrators create symbolic links. Copy the linked files
// and use a junction there, so desktop installers build on an ordinary account.
const onWindows = process.platform === "win32";

const standaloneStatic = ".next/standalone/.next/static";
const standalonePublic = ".next/standalone/public";

await rm(standaloneStatic, { recursive: true, force: true });
await rm(standalonePublic, { recursive: true, force: true });
await mkdir(".next/standalone/.next", { recursive: true });
await cp(".next/static", standaloneStatic, { recursive: true });
await cp("public", standalonePublic, { recursive: true });

// Keep the live server outside .next. Next.js clears .next at the start of a
// build, so a process started there can lose route files while serving traffic.
const releasesRoot = process.env.HRMS_FRONTEND_RELEASES_DIR || join(homedir(), ".local/share/hrms/frontend");
const release = join(releasesRoot, `release-${Date.now()}-${process.pid}`);
const nextLink = join(releasesRoot, `.current-${process.pid}`);
await mkdir(releasesRoot, { recursive: true });
try {
  await cp(".next/standalone", release, { recursive: true, dereference: onWindows });
  await symlink(release, nextLink, onWindows ? "junction" : "dir");
  // Windows cannot rename over an existing folder link. This removes only the link.
  if (onWindows) await rm(join(releasesRoot, "current"), { recursive: true, force: true });
  await rename(nextLink, join(releasesRoot, "current"));
} catch (error) {
  await rm(nextLink, { force: true });
  await rm(release, { recursive: true, force: true });
  throw error;
}
console.log(`Prepared frontend release: ${release}`);
