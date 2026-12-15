/** Letters only, so İstanbul matches Istanbul. */
export function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
}

/** Lower is a closer hit. Null means the query is not in any field. */
export function scoreMatch(query: string, fields: string[]) {
  const needle = fold(query.trim())
  if (needle.length < 2) return null
  let best: number | null = null
  for (const field of fields) {
    const value = fold(field)
    const at = value.indexOf(needle)
    if (at < 0) continue
    const boundary = at === 0 || value[at - 1] === " " || value[at - 1] === "-" || value[at - 1] === "("
    if (!boundary) continue
    const score = at === 0 ? 0 : 1
    if (best === null || score < best) best = score
  }
  return best
}

export function formatClock(min: number) {
  const day = Math.floor(min / 1440)
  const clock = ((min % 1440) + 1440) % 1440
  const hh = String(Math.floor(clock / 60)).padStart(2, "0")
  const mm = String(clock % 60).padStart(2, "0")
  return day > 0 ? `${hh}:${mm} +${day}d` : `${hh}:${mm}`
}

export function formatDuration(mins: number) {
  const m = Math.max(0, mins)
  const h = Math.floor(m / 60)
  const rest = m % 60
  if (h === 0) return `${rest}m`
  if (rest === 0) return `${h}h`
  return `${h}h ${rest}m`
}

export function formatWhen(iso: string) {
  const [y, m, d] = iso.split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  })
}

export function parseDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number)
  return new Date(y, m - 1, d)
}

export function toIso(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function defaultDate(start: string, end: string) {
  const now = new Date()
  const iso = toIso(now)
  if (iso >= start && iso <= end) return iso
  return start
}

export function modeLabel(mode: "bus" | "train") {
  return mode === "train" ? "Train" : "Bus"
}
