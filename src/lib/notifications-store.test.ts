import { afterEach, describe, expect, it, vi } from "vitest";

import {
  resolveNotificationsSocketOrigin,
  resolveNotificationsSocketUrl,
} from "./notifications-store";

describe("notifications socket URL resolution", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("prefers the configured API origin over the browser origin", () => {
    vi.stubEnv("NEXT_PUBLIC_BACKEND_URL", "");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://192.168.1.30:9999/api");
    vi.stubGlobal("window", {
      location: {
        origin: "http://192.168.1.50:3000",
        protocol: "http:",
      },
    });

    expect(resolveNotificationsSocketOrigin()).toBe("http://192.168.1.30:9999");
    expect(resolveNotificationsSocketUrl()).toBe("http://192.168.1.30:9999/notifications");
  });

  it("uses the browser origin when no API origin is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_BACKEND_URL", "");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    vi.stubGlobal("window", {
      location: {
        origin: "http://192.168.1.50:3000",
        protocol: "http:",
      },
    });

    expect(resolveNotificationsSocketOrigin()).toBe("http://192.168.1.50:3000");
  });

  it("uses the frontend origin for the UAT API proxy", () => {
    vi.stubEnv("NEXT_PUBLIC_BACKEND_URL", "http://192.168.1.30:9999");
    vi.stubEnv("NEXT_PUBLIC_WEB_COOKIE_SESSION", "false");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "/api");
    vi.stubGlobal("window", {
      location: {
        origin: "http://192.168.1.30:9990",
        protocol: "http:",
      },
    });

    expect(resolveNotificationsSocketOrigin()).toBe("http://192.168.1.30:9990");
    expect(resolveNotificationsSocketUrl()).toBe("http://192.168.1.30:9990/notifications");
  });

  it("uses the HTTPS frontend origin for cookie sessions", () => {
    vi.stubEnv("NEXT_PUBLIC_WEB_COOKIE_SESSION", "true");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://192.168.1.30:8888");
    vi.stubGlobal("window", {
      location: {
        origin: "https://hrms.example.test",
        protocol: "https:",
      },
    });

    expect(resolveNotificationsSocketUrl()).toBe("https://hrms.example.test/notifications");
  });
});
