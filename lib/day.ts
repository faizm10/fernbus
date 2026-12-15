import { parseDay, toIso } from "./format.ts"

/** The ISO day `days` after `day`. Works across month and daylight-saving changes. */
export function shiftDay(day: string | Date, days: number) {
  const base = typeof day === "string" ? parseDay(day) : new Date(day.getFullYear(), day.getMonth(), day.getDate())
  base.setDate(base.getDate() + days)
  return toIso(base)
}
