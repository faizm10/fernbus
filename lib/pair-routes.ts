import type { NetworkIndex } from "@/lib/network"
import type { Agency, Mode } from "@/lib/types"

export type PairRoute = {
  routeId: string
  name: string
  mode: Mode
  agency?: Agency
  weekdayTrips: number
  /** The city in a country search that this route actually reaches. */
  place?: string
  placeId?: string
  /** The coach on this route reaches the typed destination after the typed origin. */
  forward: boolean
  /** The two cities are the first and last calls, one of them is a terminus, or both are stops along the way. */
  role: "termini" | "start" | "end" | "calls"
  between: string[]
}

function span(cities: string[], fromId: string, toId: string) {
  let best: { from: number; to: number } | null = null
  for (let from = 0; from < cities.length; from++) {
    if (cities[from] !== fromId) continue
    for (let to = from + 1; to < cities.length; to++) {
      if (cities[to] !== toId) continue
      if (!best || to - from < best.to - best.from) best = { from, to }
    }
  }
  return best
}

export function routesJoining(index: NetworkIndex, originId: string, destinationId: string): PairRoute[] {
  const routes = index.routesByCity.get(originId) ?? []
  const found: PairRoute[] = []
  for (const route of routes) {
    const forward = span(route.cities, originId, destinationId)
    const back = forward ? null : span(route.cities, destinationId, originId)
    const chosen = forward ?? back
    if (!chosen) continue
    const last = route.cities.length - 1
    const starts = chosen.from === 0
    const ends = chosen.to === last
    const between: string[] = []
    for (const cityId of route.cities.slice(chosen.from + 1, chosen.to)) {
      if (cityId === originId || cityId === destinationId) continue
      const name = index.cities.get(cityId)?.name
      if (!name || between[between.length - 1] === name) continue
      between.push(name)
    }
    found.push({
      routeId: route.id,
      name: route.name,
      mode: route.mode,
      agency: route.agency,
      weekdayTrips: route.weekdayTrips,
      forward: Boolean(forward),
      role: starts && ends ? "termini" : starts ? "start" : ends ? "end" : "calls",
      between,
    })
  }
  const rank = { termini: 0, start: 1, end: 1, calls: 2 }
  return found.sort((a, b) => rank[a.role] - rank[b.role] || b.weekdayTrips - a.weekdayTrips || a.name.localeCompare(b.name))
}

export function routesToCountry(index: NetworkIndex, originId: string, countryCode: string): PairRoute[] {
  const routes = index.routesByCity.get(originId) ?? []
  const found: PairRoute[] = []
  for (const route of routes) {
    const originIndexes: number[] = []
    const countryIndexes: number[] = []
    route.cities.forEach((cityId, indexOnRoute) => {
      if (cityId === originId) originIndexes.push(indexOnRoute)
      else if (index.cities.get(cityId)?.country === countryCode) countryIndexes.push(indexOnRoute)
    })
    if (!originIndexes.length || !countryIndexes.length) continue
    const forwardTargets = countryIndexes.filter((at) => originIndexes.some((originAt) => originAt < at))
    const backTargets = countryIndexes.filter((at) => originIndexes.some((originAt) => originAt > at))
    const forward = forwardTargets.length > 0
    const targets = forward ? forwardTargets : backTargets
    if (!targets.length) continue
    const countryAt = forward ? Math.max(...targets) : Math.min(...targets)
    const originAt = forward
      ? Math.max(...originIndexes.filter((at) => at < countryAt))
      : Math.min(...originIndexes.filter((at) => at > countryAt))
    const from = Math.min(originAt, countryAt)
    const to = Math.max(originAt, countryAt)
    const last = route.cities.length - 1
    const between: string[] = []
    for (const cityId of route.cities.slice(from + 1, to)) {
      if (cityId === originId) continue
      const name = index.cities.get(cityId)?.name
      if (!name || between[between.length - 1] === name) continue
      between.push(name)
    }
    const starts = from === 0
    const ends = to === last
    found.push({
      routeId: route.id,
      name: route.name,
      mode: route.mode,
      agency: route.agency,
      weekdayTrips: route.weekdayTrips,
      place: index.cities.get(route.cities[countryAt])?.name,
      placeId: route.cities[countryAt],
      forward,
      role: starts && ends ? "termini" : starts ? "start" : ends ? "end" : "calls",
      between,
    })
  }
  const rank = { termini: 0, start: 1, end: 1, calls: 2 }
  return found.sort((a, b) => rank[a.role] - rank[b.role] || b.weekdayTrips - a.weekdayTrips || a.name.localeCompare(b.name))
}

export function pairRole(route: PairRoute, origin: string, destination: string) {
  if (route.forward) {
    if (route.role === "termini") return "Starts and ends"
    if (route.role === "start") return `Starts in ${origin}, stops by ${destination}`
    if (route.role === "end") return `Stops by ${origin}, ends in ${destination}`
    return "Stops by both"
  }
  if (route.role === "termini") return "Starts and ends, the other way"
  if (route.role === "start") return `Starts in ${destination}, stops by ${origin}`
  if (route.role === "end") return `Stops by ${destination}, ends in ${origin}`
  return "Stops by both, the other way"
}
