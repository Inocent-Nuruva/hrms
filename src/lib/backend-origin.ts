export function resolveBackendOrigin() {
  const configuredOrigin =
    process.env.INTERNAL_BACKEND_URL?.trim() ||
    process.env.BACKEND_ORIGIN?.trim() ||
    process.env.NEXT_PUBLIC_BACKEND_ORIGIN?.trim();
  const rawValue = configuredOrigin || process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  const fallback =
    process.env.APP_ENV?.trim().toLowerCase() === "uat"
      ? "http://127.0.0.1:9999"
      : "http://localhost:8888";
  const url = new URL(!rawValue || rawValue === "/api" ? fallback : rawValue);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["/", "/api", "/api/"].includes(url.pathname)
  ) {
    throw new Error("The backend rewrite target must be an absolute HTTP(S) origin.");
  }
  return url.origin;
}
