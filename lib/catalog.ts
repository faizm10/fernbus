import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { cityDestinations } from "./destinations.ts"
import { scoreMatch } from "./format.ts"
import { matchSide } from "./match.ts"
import { indexNetwork, type NetworkIndex } from "./network.ts"
import type { Mode, Network, Region } from "./types.ts"

type CatalogStore = {
  networks: Partial<Record<Region, Network>>
  indexes: Partial<Record<Region, NetworkIndex>>
}

const globalCatalog = globalThis as typeof globalThis & { __flixCatalog?: CatalogStore }

function store(): CatalogStore {
  globalCatalog.__flixCatalog ??= { networks: {}, indexes: {} }
  return globalCatalog.__flixCatalog
}

export function parseRegion(value: string | null | undefined): Region {
  return value === "us" ? "us" : "eu"
}

function networkFile(region: Region) {
  return region === "us"
    ? path.join(process.cwd(), "public", "data", "us", "network.json")
    : path.join(process.cwd(), "public", "data", "network.json")
}

export function loadNetwork(region: Region = "eu"): Network {
  const cached = store().networks[region]
  if (cached) return cached
  const file = networkFile(region)
  if (!existsSync(file)) throw new Error("missing")
  const network = JSON.parse(readFileSync(file, "utf8")) as Network
  store().networks[region] = network
  return network
}

function loadIndex(region: Region = "eu") {
  const cached = store().indexes[region]
  if (cached) return cached
  const index = indexNetwork(loadNetwork(region))
  store().indexes[region] = index
  return index
}

export function networkIndex(region: Region = "eu") {
  return loadIndex(region)
}

function networkQuiet(region: Region) {
  try {
    return loadNetwork(region)
  } catch {
    return null
  }
}

function contains(network: Network, token: string, kind: "place" | "route" | "id") {
  if (kind === "id") {
    return network.cities.some((city) => city.id === token) || network.routes.some((route) => route.id === token)
  }
  if (kind === "route") {
    return network.routes.some((route) => route.id === token || scoreMatch(token, [route.name]) !== null)
  }
  if (network.cities.some((city) => city.id === token)) return true
  const side = matchSide(network, token)
  return Boolean(side.city || side.country)
}

/** When region is omitted, a name that exists in only one feed selects that feed. */
export function resolveRegion(explicit: string | null | undefined, tokens: string[], kind: "place" | "route" | "id" = "place"): Region {
  if (explicit === "eu" || explicit === "us") return explicit
  const lists = tokens
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 || kind === "id")
    .map((token) => {
      const found: Region[] = []
      for (const region of ["eu", "us"] as const) {
        const network = networkQuiet(region)
        if (network && contains(network, token, kind)) found.push(region)
      }
      return found
    })
    .filter((list) => list.length > 0)
  if (!lists.length) return "eu"
  let common = new Set<Region>(lists[0])
  for (const list of lists.slice(1)) {
    common = new Set([...common].filter((region) => list.includes(region)))
  }
  if (common.size === 1) return [...common][0]!
  const only = [...new Set(lists.filter((list) => list.length === 1).map((list) => list[0]!))]
  if (only.length === 1 && (common.size === 0 || common.has(only[0]!))) return only[0]!
  return "eu"
}

export function searchPlaces(query: string, region: Region = "eu") {
  return loadNetwork(region)
    .cities.flatMap((city) => {
      const score = scoreMatch(query, [city.name, ...city.aliases])
      return score === null ? [] : [{ city, score }]
    })
    .sort((a, b) => a.score - b.score || a.city.name.localeCompare(b.city.name))
    .slice(0, 12)
    .map(({ city }) => ({ id: city.id, name: city.name, country: city.country }))
}

export function searchRoutes(query: string, mode?: Mode, region: Region = "eu") {
  return loadNetwork(region)
    .routes.flatMap((route) => {
      if (mode && route.mode !== mode) return []
      const score = scoreMatch(query, [route.name])
      return score === null ? [] : [{ route, score }]
    })
    .sort((a, b) => a.score - b.score || b.route.weekdayTrips - a.route.weekdayTrips)
    .slice(0, 12)
    .map(({ route }) => ({
      id: route.id,
      name: route.name,
      mode: route.mode,
      ...(route.agency ? { agency: route.agency } : {}),
      weekdayTrips: route.weekdayTrips,
    }))
}

export function frequentRoutes(limit = 40, region: Region = "eu") {
  return [...loadNetwork(region).routes]
    .filter((route) => route.weekdayTrips > 0)
    .sort((a, b) => b.weekdayTrips - a.weekdayTrips || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((route) => ({
      id: route.id,
      name: route.name,
      mode: route.mode,
      ...(route.agency ? { agency: route.agency } : {}),
      weekdayTrips: route.weekdayTrips,
    }))
}

export function routeDetail(routeId: string, region: Region = "eu") {
  const network = loadNetwork(region)
  const route = network.routes.find((item) => item.id === routeId)
  if (!route) return null
  const stops = new Map(network.stops.map((stop) => [stop.id, stop.name]))
  const cities = new Map(network.cities.map((city) => [city.id, city.name]))
  return {
    id: route.id,
    name: route.name,
    mode: route.mode,
    ...(route.agency ? { agency: route.agency } : {}),
    weekdayTrips: route.weekdayTrips,
    weekendTrips: route.weekendTrips,
    firstMin: route.firstMin,
    lastMin: route.lastMin,
    cities: route.cities.map((id) => cities.get(id) ?? id),
    stops: route.stops.map((id) => stops.get(id) ?? id),
  }
}

export function destinationsFor(cityId: string, region: Region = "eu") {
  const index = loadIndex(region)
  if (!index.cities.has(cityId)) return null
  return cityDestinations(index, cityId)
}
