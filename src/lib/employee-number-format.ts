export const employeeNumberPrefixPattern = /^[A-Z0-9]{2,20}$/

export function formatEmployeeNumber(prefix: string, sequence: string | number) {
  const digits = String(sequence)
  if (!employeeNumberPrefixPattern.test(prefix) || !/^[1-9]\d*$/.test(digits)) return null
  return `${prefix}-${digits.padStart(4, "0")}`
}
