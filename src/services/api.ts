import { z } from "zod";
import { API_BASE_URL } from "@/utils/constants";
import { ApiError, requestJson } from "@/lib/request-json";

export { ApiError } from "@/lib/request-json";

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  token?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}
function buildUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
function apiTarget(path: string, token?: string) {
  const webSession = process.env.NEXT_PUBLIC_WEB_COOKIE_SESSION === "true" &&
    typeof window !== "undefined" && path.startsWith("/api/");
  if (webSession && !window.isSecureContext) {
    throw new Error("A secure connection is required to use this workspace.");
  }
  return {
    url: webSession ? path : buildUrl(path),
    headers: {
      ...(webSession ? { "X-HRMS-Web-Session": "1" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
}

export async function apiRequest<S extends z.ZodType>(
  path: string,
  schema: S,
  options: RequestOptions = {},
): Promise<z.output<S>> {
  const { method = "GET", body, token, headers, signal } = options;
  const target = apiTarget(path, token);
  const multipart = typeof FormData !== "undefined" && body instanceof FormData;
  return requestJson(target.url, schema, {
    method,
    headers: {
      ...(multipart ? {} : { "Content-Type": "application/json" }),
      ...target.headers,
      ...headers,
    },
    body: multipart ? body : body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal,
  });
}

export async function apiDownload(
  path: string,
  contentType: string,
  { token, signal }: Pick<RequestOptions, "token" | "signal">,
) {
  const target = apiTarget(path, token);
  const response = await fetch(target.url, {
    headers: { ...target.headers, Accept: contentType },
    signal: signal ?? AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  if (!response.ok) throw new ApiError("Could not download the report.", response.status);
  if (response.headers.get("content-type")?.split(";")[0] !== contentType) {
    throw new Error("The service returned an unexpected file format.");
  }
  return await response.blob();
}
