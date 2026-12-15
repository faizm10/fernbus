import { readFileSync } from "node:fs"
import path from "node:path"
import { cityDestinations } from "./destinations.ts"
import { scoreMatch } from "./format.ts"
import { indexNetwork, type NetworkIndex } from "./network.ts"
import type { Mode, Network } from "./types.ts"

const globalCatalog = globalThis as typeof globalThis & { __flixNetwork?: Network; __flixIndex?: NetworkIndex }

export function loadNetwork(): Network {
  if (globalCatalog.__flixNetwork) return globalCatalog.__flixNetwork
  const file = path.join(process.cwd(), "public", "data", "network.json")
  const network = JSON.parse(readFileSync(file, "utf8")) as Network
  globalCatalog.__flixNetwork = network
  return network
}

function loadIndex() {
  if (!globalCatalog.__flixIndex) globalCatalog.__flixIndex = indexNetwork(loadNetwork())
  return globalCatalog.__flixIndex
}

export function networkIndex() {
  return loadIndex()
}

export function searchPlaces(query: string) {
  return loadNetwork()
    .cities.flatMap((city) => {
      const score = scoreMatch(query, [city.name, ...city.aliases])
      return score === null ? [] : [{ city, score }]
    })
    .sort((a, b) => a.score - b.score || a.city.name.localeCompare(b.city.name))
    .slice(0, 12)
    .map(({ city }) => ({ id: city.id, name: city.name, country: city.country }))
}

export function searchRoutes(query: string, mode?: Mode) {
  return loadNetwork()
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
      weekdayTrips: route.weekdayTrips,
    }))
}

export function frequentRoutes(limit = 40) {
  return [...loadNetwork().routes]
    .filter((route) => route.weekdayTrips > 0)
    .sort((a, b) => b.weekdayTrips - a.weekdayTrips || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((route) => ({
      id: route.id,
      name: route.name,
      mode: route.mode,
      weekdayTrips: route.weekdayTrips,
    }))
}

export function routeDetail(routeId: string) {
  const network = loadNetwork()
  const route = network.routes.find((item) => item.id === routeId)
  if (!route) return null
  const stops = new Map(network.stops.map((stop) => [stop.id, stop.name]))
  const cities = new Map(network.cities.map((city) => [city.id, city.name]))
  return {
    id: route.id,
    name: route.name,
    mode: route.mode,
    weekdayTrips: route.weekdayTrips,
    weekendTrips: route.weekendTrips,
    firstMin: route.firstMin,
    lastMin: route.lastMin,
    cities: route.cities.map((id) => cities.get(id) ?? id),
    stops: route.stops.map((id) => stops.get(id) ?? id),
  }
}

export function destinationsFor(cityId: string) {
  const index = loadIndex()
  if (!index.cities.has(cityId)) return null
  return cityDestinations(index, cityId)
}
