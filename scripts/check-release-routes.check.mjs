import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyRoutes } from "./check-release-routes.mjs";

function manifest(origin) {
  return {
    dynamicRoutes: [{ page: "/api/profile-media/[companyId]/[filename]" }],
    rewrites: {
      beforeFiles: [{ source: "/uploads/:path*", destination: `${origin}/uploads/:path*` }],
      afterFiles: [
        { source: "/socket.io", destination: `${origin}/socket.io/` },
        { source: "/socket.io/:path*", destination: `${origin}/socket.io/:path*` },
      ],
      fallback: [{ source: "/api/:path*", destination: `${origin}/api/:path*` }],
    },
  };
}
test("accepts environment-specific backend routes and rejects cross-environment routes", () => {
  const uat = { APP_ENV: "uat", NEXT_PUBLIC_API_BASE_URL: "/api" };
  const prod = { APP_ENV: "production", NEXT_PUBLIC_API_BASE_URL: "/api" };
  assert.doesNotThrow(() => verifyRoutes(manifest("http://127.0.0.1:9999"), uat));
  assert.doesNotThrow(() => verifyRoutes(manifest("http://localhost:8888"), prod));
  assert.throws(() => verifyRoutes(manifest("http://localhost:8888"), uat));
  assert.throws(() => verifyRoutes(manifest("http://127.0.0.1:9999"), prod));
});

test("rejects a release missing the local profile media handler", () => {
  const uat = { APP_ENV: "uat", NEXT_PUBLIC_API_BASE_URL: "/api" };
  const routes = manifest("http://127.0.0.1:9999");
  routes.dynamicRoutes = [];
  assert.throws(() => verifyRoutes(routes, uat), /missing the protected profile media route/);
});

test("rejects an API proxy that runs before dynamic local routes", () => {
  const uat = { APP_ENV: "uat", NEXT_PUBLIC_API_BASE_URL: "/api" };
  const routes = manifest("http://127.0.0.1:9999");
  routes.rewrites.afterFiles.push(routes.rewrites.fallback.pop());
  assert.throws(() => verifyRoutes(routes, uat), /Unexpected \/api/);
});
