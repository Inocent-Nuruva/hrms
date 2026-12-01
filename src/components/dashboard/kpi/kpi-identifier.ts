export function kpiIdentifierFromName(name: string): string {
  const slug = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "")
  const code = /^[A-Z]/.test(slug) ? slug : `KPI_${slug}`
  return code.slice(0, 80).replace(/_+$/g, "") || "KPI"
}

/** Compact numeric code for new KPI definitions; existing identifiers remain valid. */
export function kpiNumericCodeFromName(name: string): string {
  const normalized = name.normalize("NFKD").trim().toLowerCase()
  if (!normalized) return ""
  let hash = 2166136261
  for (const character of normalized) hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619)
  return String(10000 + ((hash >>> 0) % 90000))
}
