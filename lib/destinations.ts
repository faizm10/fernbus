import type { NetworkIndex } from "@/lib/network"
import type { Mode } from "@/lib/types"

export type CityDestination = {
  cityId: string
  name: string
  country: string
  routeId: string
  routeName: string
  mode: Mode
  weekdayTrips: number
}

export function cityDestinations(index: NetworkIndex, cityId: string, limit = 36): CityDestination[] {
  const routes = index.routesByCity.get(cityId) ?? []
  const best = new Map<string, CityDestination & { total: number }>()
  for (const route of routes) {
    for (const otherId of new Set(route.cities)) {
      if (otherId === cityId) continue
      const city = index.cities.get(otherId)
      if (!city) continue
      const current = best.get(otherId)
      if (!current) {
        best.set(otherId, {
          cityId: otherId,
          name: city.name,
          country: city.country,
          routeId: route.id,
          routeName: route.name,
          mode: route.mode,
          weekdayTrips: route.weekdayTrips,
          total: route.weekdayTrips,
        })
        continue
      }
      current.total += route.weekdayTrips
      if (route.weekdayTrips > current.weekdayTrips) {
        current.routeId = route.id
        current.routeName = route.name
        current.mode = route.mode
        current.weekdayTrips = route.weekdayTrips
      }
    }
  }
  return [...best.values()]
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ total: _total, ...destination }) => destination)
}
