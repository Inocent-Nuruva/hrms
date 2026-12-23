/** Mirrors backend holiday-catalog.countries.ts; the backend rejects any other code. */
export const HOLIDAY_IMPORT_COUNTRIES = [
  { code: "TZ", label: "Tanzania" },
  { code: "KE", label: "Kenya" },
  { code: "UG", label: "Uganda" },
  { code: "RW", label: "Rwanda" },
  { code: "BI", label: "Burundi" },
  { code: "CD", label: "DR Congo" },
  { code: "ZM", label: "Zambia" },
  { code: "MW", label: "Malawi" },
  { code: "MZ", label: "Mozambique" },
  { code: "ET", label: "Ethiopia" },
  { code: "SS", label: "South Sudan" },
] as const

export type HolidayImportCountryCode = (typeof HOLIDAY_IMPORT_COUNTRIES)[number]["code"]

export function holidayImportCountryLabel(code: string) {
  return HOLIDAY_IMPORT_COUNTRIES.find((entry) => entry.code === code)?.label ?? code
}

/** From November, HR is usually preparing next year's calendar. */
export function defaultHolidayImportYear(today = new Date()) {
  return today.getMonth() >= 10 ? today.getFullYear() + 1 : today.getFullYear()
}
