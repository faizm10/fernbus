import type { NetworkIndex } from "./network.ts"
import { matchesVehicle } from "./route-colors.ts"
import type { Mode, VehicleFilter } from "./types.ts"

export type Connection = {
  cityId: string
  name: string
  country: string
  routeId: string
  routeName: string
  mode: Mode
  weekdayTrips: number
  /** A city on the way when the origin and this stop do not share a coach. */
  via: string | null
}

/** Hub sits farther along the origin→destination axis than the destination (e.g. Nantes when heading to Paris from Istanbul). */
function hubBeyondDestination(index: NetworkIndex, originId: string, destinationId: string, hubId: string) {
  const origin = index.cities.get(originId)
  const dest = index.cities.get(destinationId)
  const hub = index.cities.get(hubId)
  if (!origin || !dest || !hub) return false
  const odx = dest.lon - origin.lon
  const ody = dest.lat - origin.lat
  const ohx = hub.lon - origin.lon
  const ohy = hub.lat - origin.lat
  const odLen = odx * odx + ody * ody
  if (odLen < 1e-12) return false
  return ohx * odx + ohy * ody > odLen * 1.01
}

/** Cities on a coach to the destination that Rome, for example, can reach in one or two rides. */
export function connectingHubs(index: NetworkIndex, originId: string, destinationId: string, vehicle: VehicleFilter = "all"): Connection[] {
  const fromOrigin = new Map<string, { via: string | null; viaId: string | null; trips: number }>()
  for (const route of index.routesByCity.get(originId) ?? []) {
    if (!matchesVehicle(route, vehicle)) continue
    for (const cityId of route.cities) {
      if (cityId === originId) continue
      const current = fromOrigin.get(cityId)
      if (!current || route.weekdayTrips > current.trips) fromOrigin.set(cityId, { via: null, viaId: null, trips: route.weekdayTrips })
    }
  }

  const weight = (cityId: string) => (index.routesByCity.get(cityId) ?? []).reduce((sum, route) => sum + route.weekdayTrips, 0)
  for (const mid of [...fromOrigin.keys()]) {
    if (fromOrigin.get(mid)?.via) continue
    const midName = index.cities.get(mid)?.name
    if (!midName) continue
    for (const route of index.routesByCity.get(mid) ?? []) {
      if (!matchesVehicle(route, vehicle)) continue
      for (const cityId of route.cities) {
        if (cityId === originId || cityId === mid || fromOrigin.get(cityId)?.via === null) continue
        const current = fromOrigin.get(cityId)
        const better = !current || route.weekdayTrips > current.trips || (route.weekdayTrips === current.trips && current.viaId != null && weight(mid) > weight(current.viaId))
        if (!better) continue
        fromOrigin.set(cityId, { via: midName, viaId: mid, trips: route.weekdayTrips })
      }
    }
  }

  const found: Connection[] = []
  const seen = new Set<string>()
  for (const route of index.routesByCity.get(destinationId) ?? []) {
    if (!matchesVehicle(route, vehicle)) continue
    for (const cityId of route.cities) {
      if (cityId === destinationId || cityId === originId || seen.has(cityId)) continue
      const reached = fromOrigin.get(cityId)
      const city = index.cities.get(cityId)
      if (!reached || !city || hubBeyondDestination(index, originId, destinationId, cityId)) continue
      seen.add(cityId)
      found.push({
        cityId,
        name: city.name,
        country: city.country,
        routeId: route.id,
        routeName: route.name,
        mode: route.mode,
        weekdayTrips: route.weekdayTrips,
        via: reached.via,
      })
    }
  }

  return found
    .sort((a, b) => Number(Boolean(a.via)) - Number(Boolean(b.via)) || b.weekdayTrips - a.weekdayTrips || a.name.localeCompare(b.name))
    .slice(0, 8)
}
