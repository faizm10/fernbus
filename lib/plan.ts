import { existsSync } from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import type { Mode, PlanResult, PlanTrip, Region, RouteTimetable, RunningLeg, TimetableTrip } from "@/lib/types"

type Call = { seq: number; cityId: string; arr: number; dep: number }
type TripGroup = { id: number; routeId: string; calls: Call[] }
type Cache = {
  db: DatabaseSync
  start: string
  end: string
  services: Map<string, Uint8Array>
  routes: Map<string, { name: string; mode: Mode }>
  cities: Map<string, string>
  activeByDay: Map<string, string[]>
  activeDay: string | null
  trips: Map<string, TripGroup[]>
  insertActive: ReturnType<DatabaseSync["prepare"]>
}

const globalPlans = globalThis as typeof globalThis & { __flixPlans?: Partial<Record<Region, Cache>> }

function plannerFile(region: Region) {
  return region === "us"
    ? path.join(process.cwd(), "data", "us", "planner.sqlite")
    : path.join(process.cwd(), "data", "planner.sqlite")
}

function asBytes(value: unknown) {
  if (value instanceof Uint8Array) return value
  throw new Error("missing")
}

function load(region: Region = "eu"): Cache {
  const plans = (globalPlans.__flixPlans ??= {})
  const cached = plans[region]
  if (cached) return cached
  const file = plannerFile(region)
  if (!existsSync(file)) throw new Error("missing")
  const db = new DatabaseSync(file, { readOnly: true })
  db.exec("PRAGMA temp_store = MEMORY")
  const startRow = db.prepare("SELECT value FROM meta WHERE key = 'start'").get() as { value: string } | undefined
  const endRow = db.prepare("SELECT value FROM meta WHERE key = 'end'").get() as { value: string } | undefined
  if (!startRow || !endRow) throw new Error("missing")

  const services = new Map<string, Uint8Array>()
  for (const row of db.prepare("SELECT service_id, bits FROM services").all() as { service_id: string; bits: Uint8Array }[]) {
    services.set(row.service_id, asBytes(row.bits))
  }

  const routes = new Map<string, { name: string; mode: Mode }>()
  for (const row of db.prepare("SELECT id, name, mode FROM routes").all() as { id: string; name: string; mode: string }[]) {
    routes.set(row.id, { name: row.name, mode: row.mode === "train" ? "train" : "bus" })
  }

  const cities = new Map<string, string>()
  for (const row of db.prepare("SELECT id, name FROM cities").all() as { id: string; name: string }[]) {
    cities.set(row.id, row.name)
  }

  db.exec("CREATE TEMP TABLE IF NOT EXISTS active_services (service_id TEXT PRIMARY KEY)")
  const cache: Cache = {
    db,
    start: startRow.value,
    end: endRow.value,
    services,
    routes,
    cities,
    activeByDay: new Map(),
    activeDay: null,
    trips: new Map(),
    insertActive: db.prepare("INSERT OR IGNORE INTO active_services (service_id) VALUES (?)"),
  }
  plans[region] = cache
  return cache
}

function dayIndex(date: string, start: string) {
  const [y, m, d] = date.split("-").map(Number)
  const [ys, ms, ds] = start.split("-").map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ys, ms - 1, ds)) / 86400000)
}

function addDays(iso: string, count: number) {
  const [y, m, d] = iso.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + count)).toISOString().slice(0, 10)
}

function runs(bits: Uint8Array, index: number) {
  if (index < 0 || index >> 3 >= bits.length) return false
  return (bits[index >> 3] & (1 << (index & 7))) !== 0
}

function activeServices(cache: Cache, date: string) {
  const cached = cache.activeByDay.get(date)
  if (cached) return cached
  const index = dayIndex(date, cache.start)
  const ids: string[] = []
  for (const [id, bits] of cache.services) {
    if (runs(bits, index)) ids.push(id)
  }
  cache.activeByDay.set(date, ids)
  return ids
}

const ACTIVE_BATCH = 400

function setActive(cache: Cache, ids: string[]) {
  cache.db.exec("DELETE FROM active_services")
  if (!ids.length) {
    cache.activeDay = null
    return
  }
  cache.db.exec("BEGIN")
  for (let offset = 0; offset < ids.length; offset += ACTIVE_BATCH) {
    const batch = ids.slice(offset, offset + ACTIVE_BATCH)
    for (const id of batch) cache.insertActive.run(id)
  }
  cache.db.exec("COMMIT")
}

function ensureActive(cache: Cache, date: string) {
  if (cache.activeDay === date) return
  setActive(cache, activeServices(cache, date))
  cache.activeDay = date
  cache.trips.clear()
}

function loadTrips(cache: Cache, cityId: string, day: string): TripGroup[] {
  const key = `${day}\0${cityId}`
  const hit = cache.trips.get(key)
  if (hit) return hit

  const meta = cache.db.prepare(`
    SELECT DISTINCT t.id AS id, t.route_id AS route_id
    FROM calls c
    JOIN trips t ON t.id = c.trip_id
    JOIN active_services s ON s.service_id = t.service_id
    WHERE c.city_id = ?
  `).all(cityId) as { id: number; route_id: string }[]

  if (!meta.length) {
    cache.trips.set(key, [])
    return []
  }

  const calls = new Map<number, Call[]>()
  const ids = meta.map((row) => row.id)
  for (let offset = 0; offset < ids.length; offset += ACTIVE_BATCH) {
    const group = ids.slice(offset, offset + ACTIVE_BATCH)
    const marks = group.map(() => "?").join(",")
    const rows = cache.db.prepare(`
      SELECT trip_id, seq, city_id, arr_min, dep_min
      FROM calls
      WHERE trip_id IN (${marks})
      ORDER BY trip_id, seq
    `).all(...group) as { trip_id: number; seq: number; city_id: string; arr_min: number; dep_min: number }[]
    for (const row of rows) {
      const list = calls.get(row.trip_id) ?? []
      list.push({ seq: row.seq, cityId: row.city_id, arr: row.arr_min, dep: row.dep_min })
      calls.set(row.trip_id, list)
    }
  }

  const trips: TripGroup[] = []
  for (const row of meta) {
    const list = calls.get(row.id)
    if (list && list.length >= 2) trips.push({ id: row.id, routeId: row.route_id, calls: list })
  }
  cache.trips.set(key, trips)
  if (cache.trips.size > 24) cache.trips.delete(cache.trips.keys().next().value ?? key)
  return trips
}

function hasDirect(cache: Cache, originId: string, destinationId: string) {
  const row = cache.db.prepare(`
    SELECT 1 AS ok
    FROM calls o
    JOIN calls d ON d.trip_id = o.trip_id AND d.city_id = ? AND d.seq > o.seq
    JOIN trips t ON t.id = o.trip_id
    JOIN active_services s ON s.service_id = t.service_id
    WHERE o.city_id = ?
    LIMIT 1
  `).get(destinationId, originId) as { ok: number } | undefined
  return Boolean(row)
}

function probeServices(cache: Cache, services: string[], sql: string, params: unknown[], serviceParams = 1) {
  if (!services.length) return false
  for (let offset = 0; offset < services.length; offset += ACTIVE_BATCH) {
    const batch = services.slice(offset, offset + ACTIVE_BATCH)
    const marks = batch.map(() => "?").join(",")
    const bind = [...params]
    for (let pass = 0; pass < serviceParams; pass++) bind.push(...batch)
    const row = cache.db.prepare(sql.replaceAll("/*SERVICES*/", marks)).get(...bind) as { ok: number } | undefined
    if (row) return true
  }
  return false
}

function hasDirectForServices(cache: Cache, originId: string, destinationId: string, services: string[]) {
  return probeServices(
    cache,
    services,
    `
    SELECT 1 AS ok
    FROM calls o
    JOIN calls d ON d.trip_id = o.trip_id AND d.city_id = ? AND d.seq > o.seq
    JOIN trips t ON t.id = o.trip_id
    WHERE o.city_id = ? AND t.service_id IN (/*SERVICES*/)
    LIMIT 1
  `,
    [destinationId, originId],
  )
}

/** One-change connection, same-day legs only (for empty-day and next-date scans). */
function hasTransferForServices(cache: Cache, originId: string, destinationId: string, services: string[]) {
  return probeServices(
    cache,
    services,
    `
    SELECT 1 AS ok
    FROM calls o
    JOIN trips t1 ON t1.id = o.trip_id AND t1.service_id IN (/*SERVICES*/)
    JOIN calls alight ON alight.trip_id = t1.id AND alight.seq > o.seq AND alight.city_id NOT IN (?, ?)
    JOIN calls board ON board.city_id = alight.city_id AND board.trip_id != t1.id AND board.dep_min - alight.arr_min BETWEEN ? AND ?
    JOIN trips t2 ON t2.id = board.trip_id AND t2.route_id != t1.route_id AND t2.service_id IN (/*SERVICES*/)
    JOIN calls dest ON dest.trip_id = t2.id AND dest.city_id = ? AND dest.seq > board.seq
    WHERE o.city_id = ?
    LIMIT 1
  `,
    [originId, destinationId, MIN_WAIT, MAX_WAIT, destinationId, originId],
    2,
  )
}

function dayHasTripServices(cache: Cache, originId: string, destinationId: string, services: string[]) {
  return hasDirectForServices(cache, originId, destinationId, services) || hasTransferForServices(cache, originId, destinationId, services)
}

function leg(
  cache: Cache,
  routeId: string,
  fromId: string,
  toId: string,
  depMin: number,
  arrMin: number,
  calls: number,
) {
  const route = cache.routes.get(routeId)
  return {
    routeId,
    routeName: route?.name ?? routeId,
    mode: route?.mode ?? "bus",
    from: cache.cities.get(fromId) ?? fromId,
    to: cache.cities.get(toId) ?? toId,
    fromCityId: fromId,
    toCityId: toId,
    depMin,
    arrMin,
    calls,
  }
}

function directs(cache: Cache, trips: TripGroup[], originId: string, destinationId: string) {
  const found: PlanTrip[] = []
  const seen = new Set<string>()
  const sorted = [...trips].sort((a, b) => {
    const ao = a.calls.find((call) => call.cityId === originId)
    const bo = b.calls.find((call) => call.cityId === originId)
    return (ao?.dep ?? 0) - (bo?.dep ?? 0)
  })

  for (const trip of sorted) {
    const origin = trip.calls.find((call) => call.cityId === originId)
    if (!origin) continue
    const destination = trip.calls.find((call) => call.cityId === destinationId && call.seq > origin.seq)
    if (!destination) continue
    const key = `${trip.routeId}-${origin.dep}-${destination.arr}`
    if (seen.has(key)) continue
    seen.add(key)
    found.push({
      id: `d-${trip.id}-${origin.seq}-${destination.seq}`,
      kind: "direct",
      depMin: origin.dep,
      arrMin: destination.arr,
      via: null,
      viaCityId: null,
      waitMin: null,
      legs: [leg(cache, trip.routeId, originId, destinationId, origin.dep, destination.arr, Math.max(0, destination.seq - origin.seq - 1))],
    })
    if (found.length >= 15) break
  }
  return found
}

const MIN_WAIT = 20
const MAX_WAIT = 18 * 60

function shiftTrips(trips: TripGroup[], minutes: number) {
  return trips.map((trip) => ({
    ...trip,
    calls: trip.calls.map((call) => ({ ...call, arr: call.arr + minutes, dep: call.dep + minutes })),
  }))
}

function transfers(cache: Cache, originTrips: TripGroup[], destTrips: TripGroup[], originId: string, destinationId: string) {
  const byCity = new Map<string, { trip: TripGroup; board: Call; dest: Call }[]>()
  for (const trip of destTrips) {
    const dest = [...trip.calls].reverse().find((call) => call.cityId === destinationId)
    if (!dest) continue
    for (const call of trip.calls) {
      if (call.seq >= dest.seq) break
      if (call.cityId === originId || call.cityId === destinationId) continue
      const list = byCity.get(call.cityId) ?? []
      list.push({ trip, board: call, dest })
      byCity.set(call.cityId, list)
    }
  }

  const found: PlanTrip[] = []
  const seen = new Set<string>()
  for (const trip of originTrips) {
    const origin = trip.calls.find((call) => call.cityId === originId)
    if (!origin) continue
    if (trip.calls.some((call) => call.cityId === destinationId && call.seq > origin.seq)) continue

    let best: { via: Call; board: Call; dest: Call; other: TripGroup; wait: number; arr: number } | null = null
    for (const call of trip.calls) {
      if (call.seq <= origin.seq) continue
      const options = byCity.get(call.cityId)
      if (!options) continue
      for (const option of options) {
        if (option.trip.routeId === trip.routeId) continue
        const wait = option.board.dep - call.arr
        if (wait < MIN_WAIT || wait > MAX_WAIT) continue
        if (!best || option.dest.arr < best.arr || (option.dest.arr === best.arr && wait < best.wait)) {
          best = { via: call, board: option.board, dest: option.dest, other: option.trip, wait, arr: option.dest.arr }
        }
      }
    }
    if (!best) continue
    const key = `${trip.routeId}-${best.other.routeId}-${origin.dep}-${best.arr}-${best.via.cityId}`
    if (seen.has(key)) continue
    seen.add(key)
    const viaName = cache.cities.get(best.via.cityId) ?? best.via.cityId
    found.push({
      id: `x-${trip.id}-${best.other.id}-${best.via.seq}`,
      kind: "transfer",
      depMin: origin.dep,
      arrMin: best.arr,
      via: viaName,
      viaCityId: best.via.cityId,
      waitMin: best.wait,
      legs: [
        leg(cache, trip.routeId, originId, best.via.cityId, origin.dep, best.via.arr, Math.max(0, best.via.seq - origin.seq - 1)),
        leg(cache, best.other.routeId, best.via.cityId, destinationId, best.board.dep, best.dest.arr, Math.max(0, best.dest.seq - best.board.seq - 1)),
      ],
    })
  }

  return found.sort((a, b) => a.arrMin - b.arrMin || a.depMin - b.depMin).slice(0, 8)
}

export function planJourney(originId: string, destinationId: string, date: string, region: Region = "eu"): PlanResult {
  const cache = load(region)
  if (date < cache.start || date > cache.end) return { trips: [], nextDate: null }

  const services = activeServices(cache, date)
  if (!services.length) {
    return { trips: [], nextDate: nextRunningDate(cache, originId, destinationId, date) }
  }
  ensureActive(cache, date)
  const originTrips = loadTrips(cache, originId, date)
  const destTrips = loadTrips(cache, destinationId, date)
  const direct = directs(cache, originTrips, originId, destinationId)

  let onward = destTrips
  const next = addDays(date, 1)
  if (direct.length < 15 && next <= cache.end) {
    const nextServices = activeServices(cache, next)
    if (nextServices.length) {
      ensureActive(cache, next)
      onward = destTrips.concat(shiftTrips(loadTrips(cache, destinationId, next), 1440))
      ensureActive(cache, date)
    }
  }

  const change = transfers(cache, originTrips, onward, originId, destinationId)
  const trips = [...direct, ...change]
  if (trips.length) return { trips, nextDate: null }

  const nextDate = nextRunningDate(cache, originId, destinationId, date)
  return { trips, nextDate }
}

export function routeTimetable(routeId: string, date: string, region: Region = "eu"): RouteTimetable {
  const cache = load(region)
  if (!routeId || date < cache.start || date > cache.end) return { trips: [], nextDate: null }
  const services = activeServices(cache, date)
  if (!services.length) return { trips: [], nextDate: nextRouteDate(cache, routeId, date) }
  ensureActive(cache, date)
  const trips = readRouteTrips(cache, routeId)
  return { trips, nextDate: trips.length ? null : nextRouteDate(cache, routeId, date) }
}

function readRouteTrips(cache: Cache, routeId: string): TimetableTrip[] {
  const rows = cache.db.prepare(`
    SELECT t.id AS trip_id, c.seq, c.city_id, c.arr_min, c.dep_min
    FROM trips t
    JOIN calls c ON c.trip_id = t.id
    WHERE t.route_id = ?
      AND t.service_id IN (SELECT service_id FROM active_services)
    ORDER BY t.id, c.seq
  `).all(routeId) as { trip_id: number; seq: number; city_id: string; arr_min: number; dep_min: number }[]

  const grouped = new Map<number, Call[]>()
  for (const row of rows) {
    const list = grouped.get(row.trip_id) ?? []
    list.push({ seq: row.seq, cityId: row.city_id, arr: row.arr_min, dep: row.dep_min })
    grouped.set(row.trip_id, list)
  }

  const seen = new Set<string>()
  const trips: TimetableTrip[] = []
  for (const [id, calls] of grouped) {
    if (calls.length < 2) continue
    const signature = calls.map((call) => `${call.cityId}@${call.dep}@${call.arr}`).join("|")
    if (seen.has(signature)) continue
    seen.add(signature)
    const first = calls[0]
    const last = calls[calls.length - 1]
    if (!first || !last) continue
    trips.push({
      id: String(id),
      depMin: first.dep,
      arrMin: last.arr,
      from: cache.cities.get(first.cityId) ?? first.cityId,
      to: cache.cities.get(last.cityId) ?? last.cityId,
      calls: calls.map((call) => ({
        city: cache.cities.get(call.cityId) ?? call.cityId,
        arrMin: call.arr,
        depMin: call.dep,
      })),
    })
  }
  return trips.sort((a, b) => a.depMin - b.depMin || a.from.localeCompare(b.from))
}

function nextRouteDate(cache: Cache, routeId: string, date: string) {
  for (let step = 1; step <= 21; step++) {
    const next = addDays(date, step)
    if (next > cache.end) return null
    const services = activeServices(cache, next)
    if (!services.length) continue
    ensureActive(cache, next)
    const row = cache.db.prepare(`
      SELECT 1 AS ok
      FROM trips
      WHERE route_id = ?
        AND service_id IN (SELECT service_id FROM active_services)
      LIMIT 1
    `).get(routeId) as { ok: number } | undefined
    if (row) return next
  }
  return null
}

/** Legs on the road at `minute`, or at any moment of the `span` minutes after it. */
export function runningAt(date: string, minute: number, region: Region = "eu", span = 0): RunningLeg[] {
  const cache = load(region)
  if (date < cache.start || date > cache.end) return []
  const clock = ((minute % 1440) + 1440) % 1440
  const services = activeServices(cache, date)
  if (!services.length) return []
  ensureActive(cache, date)
  const width = Math.max(0, Math.min(120, Math.floor(span)))
  const later = clock + 1440
  const rows = cache.db.prepare(`
    SELECT route_id, from_city, to_city, dep_min, arr_min
    FROM legs
    WHERE service_id IN (SELECT service_id FROM active_services)
      AND ((dep_min <= ? AND arr_min > ?) OR (dep_min <= ? AND arr_min > ?))
  `).all(clock + width, clock, later + width, later) as {
    route_id: string
    from_city: string
    to_city: string
    dep_min: number
    arr_min: number
  }[]
  return rows.map((row) => ({
    routeId: row.route_id,
    mode: cache.routes.get(row.route_id)?.mode ?? "bus",
    fromCityId: row.from_city,
    toCityId: row.to_city,
    depMin: row.dep_min,
    arrMin: row.arr_min,
  }))
}

function nextRunningDate(cache: Cache, originId: string, destinationId: string, date: string) {
  for (let step = 1; step <= 21; step++) {
    const next = addDays(date, step)
    if (next > cache.end) return null
    const services = activeServices(cache, next)
    if (!services.length) continue
    if (dayHasTripServices(cache, originId, destinationId, services)) return next
  }
  return null
}