"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { adminRequest } from "@/lib/admin-api"
import { readStoredSessionTokens } from "@/lib/session-client"

type AdminResource<T> = {
  data?: T
  error: string
  loading: boolean
  refresh: () => Promise<void>
}

/** Loads one admin endpoint and reloads it on request. A null path loads nothing. */
export function useAdminResource<T>(path: string | null, failure: string): AdminResource<T> {
  const [result, setResult] = useState<{ path: string; data?: T; error: string }>()
  const [refreshing, setRefreshing] = useState(false)
  const latestPath = useRef(path)

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!path) return
    const token = readStoredSessionTokens().accessToken ?? undefined
    try {
      const data = await adminRequest<T>(path, { token, signal, cacheTtlMs: 0 })
      if (!signal?.aborted && latestPath.current === path) setResult({ path, data, error: "" })
    } catch (problem) {
      if (signal?.aborted || latestPath.current !== path) return
      const error = problem instanceof Error ? problem.message : failure
      setResult((current) => ({ path, data: current?.path === path ? current.data : undefined, error }))
    }
  }, [failure, path])

  useEffect(() => {
    latestPath.current = path
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load, path])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }, [load])

  const current = result?.path === path ? result : undefined
  return {
    data: current?.data,
    error: current?.error ?? "",
    loading: refreshing || Boolean(path && !current),
    refresh,
  }
}
