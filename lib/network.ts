import type { City, Network, RouteRec, Stop } from "@/lib/types"

export type NetworkIndex = {
  cities: Map<string, City>
  stops: Map<string, Stop>
  routes: Map<string, RouteRec>
  routesByCity: Map<string, RouteRec[]>
  routesByStop: Map<string, RouteRec[]>
  often: RouteRec[]
}

export function indexNetwork(network: Network): NetworkIndex {
  const cities = new Map(network.cities.map((city) => [city.id, city]))
  const stops = new Map(network.stops.map((stop) => [stop.id, stop]))
  const routes = new Map(network.routes.map((route) => [route.id, route]))
  const routesByCity = new Map<string, RouteRec[]>()
  const routesByStop = new Map<string, RouteRec[]>()

  for (const route of network.routes) {
    for (const cityId of new Set(route.cities)) {
      const list = routesByCity.get(cityId) ?? []
      list.push(route)
      routesByCity.set(cityId, list)
    }
    for (const stopId of new Set(route.stops)) {
      const list = routesByStop.get(stopId) ?? []
      list.push(route)
      routesByStop.set(stopId, list)
    }
  }

  const often = [...network.routes].sort((a, b) => b.weekdayTrips - a.weekdayTrips).slice(0, 8)
  return { cities, stops, routes, routesByCity, routesByStop, often }
}
