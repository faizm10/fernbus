import { destinationsFor, loadNetwork, networkIndex, resolveRegion, searchPlaces } from "./catalog.ts"
import { formatClock, formatDuration, fold } from "./format.ts"
import { matchSide, planQuery } from "./match.ts"
import { pairRole, routesJoining, routesToCountry, type PairRoute } from "./pair-routes.ts"
import { planJourney, routeTimetable } from "./plan.ts"
import type { Mode, PlanTrip, Region } from "./types.ts"

const DATE = /^\d{4}-\d{2}-\d{2}$/

export function prepareTrip(input: { query?: string; stops?: string[]; date?: string; mode?: Mode; region?: Region }) {
  const stops = (input.stops ?? []).map((stop) => stop.trim()).filter(Boolean)
  const query = input.query?.trim() ?? ""
  const parts = query.split(/\s+to\s+/i).map((part) => part.trim()).filter(Boolean)
  const tokens = stops.length ? stops : parts.length ? parts : query ? [query] : []
  const region = resolveRegion(input.region, tokens, "place")
  const network = loadNetwork(region)
  const date = input.date?.trim() || null
  if (date && !DATE.test(date)) return { error: "bad date" }
  if (date && (date < network.feed.start || date > network.feed.end)) {
    return { error: "outside", feed: network.feed, region }
  }
  const mode = input.mode
  if (stops.length >= 2) return planStops(stops, date, mode, region)
  if (stops.length === 1) return describePlace(stops[0] ?? "", date, mode, region)

  if (query.length < 2) return { error: "empty" }
  if (parts.length > 2) return planStops(parts, date, mode, region)
  if (parts.length === 2) return preparePair(query, date, mode, region)
  return describePlace(query, date, mode, region)
}

export function presentJourney(originId: string, destinationId: string, date: string, mode?: Mode, region: Region = "eu") {
  const result = planJourney(originId, destinationId, date, region)
  const trips = result.trips.filter((trip) => !mode || trip.legs.every((leg) => leg.mode === mode))
  return {
    nextDate: trips.length ? null : result.nextDate,
    trips: pickSpread(trips).map(presentTrip),
  }
}

export function presentTimetable(routeId: string, date: string, region: Region = "eu") {
  if (!DATE.test(date)) return { error: "bad date" }
  const result = routeTimetable(routeId, date, region)
  return {
    nextDate: result.nextDate,
    trips: result.trips.map((trip) => ({
      from: trip.from,
      to: trip.to,
      departs: formatClock(trip.depMin),
      arrives: formatClock(trip.arrMin),
      duration: formatDuration(trip.arrMin - trip.depMin),
      calls: trip.calls.map((call) => ({
        city: call.city,
        arrives: formatClock(call.arrMin),
        departs: formatClock(call.depMin),
      })),
    })),
  }
}

function preparePair(query: string, date: string | null, mode: Mode | undefined, region: Region) {
  const network = loadNetwork(region)
  const plan = planQuery(network, query)
  if (!plan) {
    const parts = query.split(/\s+to\s+/i)
    return {
      error: "unmatched",
      from: matchSide(network, parts[0] ?? ""),
      to: matchSide(network, parts[1] ?? ""),
      hint: "Name a city on at least one side. Two countries have no single coach.",
    }
  }
  if (plan.kind === "country") return roadsToCountry(plan.from.id, plan.country.code, date, mode, region)
  return hop(plan.from.id, plan.to.id, date, mode, region)
}

function describePlace(token: string, date: string | null, mode: Mode | undefined, region: Region) {
  const network = loadNetwork(region)
  const side = matchSide(network, token)
  if (side.countryWins && side.country) {
    return {
      kind: "country",
      country: side.country.name,
      code: side.country.code,
      hint: "Add a city, as in Zagreb to " + side.country.name + ".",
    }
  }
  const city = resolveCity(token, region)
  if (!city) return { error: "unknown", query: token, cities: searchPlaces(token, region) }
  const destinations = (destinationsFor(city.id, region) ?? [])
    .filter((destination) => !mode || destination.mode === mode)
    .slice(0, 12)
    .map((destination) => ({
      cityId: destination.cityId,
      name: destination.name,
      country: destination.country,
      route: destination.routeName,
      mode: destination.mode,
      weekdayTrips: destination.weekdayTrips,
    }))
  return { kind: "city", city, date, destinations }
}

function planStops(stops: string[], date: string | null, mode: Mode | undefined, region: Region) {
  const resolved = stops.map((stop) => ({ stop, city: resolveCity(stop, region) }))
  const missing = resolved.filter((item) => !item.city)
  if (missing.length) {
    return {
      error: "unknown",
      missing: missing.map((item) => ({ stop: item.stop, cities: searchPlaces(item.stop, region) })),
    }
  }
  const cities = resolved.map((item) => item.city!)
  const legs = []
  for (let index = 0; index < cities.length - 1; index++) {
    const from = cities[index]!
    const to = cities[index + 1]!
    legs.push(hop(from.id, to.id, date, mode, region))
  }
  return {
    kind: "itinerary",
    date,
    mode: mode ?? "all",
    stops: cities,
    legs,
    hint: date
      ? "Each hop is this date. An arrival marked +1d reaches the next city the following morning."
      : "Pass a date to read clock times and duration.",
  }
}

function hop(originId: string, destinationId: string, date: string | null, mode: Mode | undefined, region: Region) {
  const index = networkIndex(region)
  const origin = index.cities.get(originId)
  const destination = index.cities.get(destinationId)
  if (!origin || !destination) return { error: "unknown", originId, destinationId }
  const roads = presentRoads(routesJoining(index, originId, destinationId), origin.name, destination.name, mode)
  const timed = date ? presentJourney(originId, destinationId, date, mode, region) : null
  return {
    from: { id: origin.id, name: origin.name, country: origin.country },
    to: { id: destination.id, name: destination.name, country: destination.country },
    roads: roads.slice(0, 8),
    coaches: timed?.trips ?? [],
    nextDate: timed && timed.trips.length === 0 ? timed.nextDate : null,
    note: roads.length ? undefined : timed?.trips.length ? "No coach calls at both cities. The timed trip changes along the way." : "No coach calls at both cities.",
  }
}

function roadsToCountry(originId: string, countryCode: string, date: string | null, mode: Mode | undefined, region: Region) {
  const index = networkIndex(region)
  const origin = index.cities.get(originId)
  const country = loadNetwork(region).countries.find((item) => item.code === countryCode)
  if (!origin || !country) return { error: "unknown" }
  const roads = routesToCountry(index, originId, countryCode).filter((road) => !mode || road.mode === mode)
  const listed = roads.slice(0, 8).map((road) => {
    const sample = date && road.placeId ? sampleOnRoute(originId, road.placeId, road.routeId, date, mode, region) : null
    return { ...presentRoad(road, origin.name, road.place ?? country.name), coach: sample }
  })
  return {
    kind: "country",
    from: { id: origin.id, name: origin.name, country: origin.country },
    country: country.name,
    code: country.code,
    date,
    roads: listed,
    note: listed.length ? undefined : `No direct coach from ${origin.name} reaches ${country.name}.`,
  }
}

function sampleOnRoute(originId: string, placeId: string, routeId: string, date: string, mode: Mode | undefined, region: Region) {
  try {
    const result = planJourney(originId, placeId, date, region)
    const trips = result.trips.filter(
      (trip) => trip.kind === "direct" && trip.legs[0]?.routeId === routeId && (!mode || trip.legs.every((leg) => leg.mode === mode)),
    )
    const picked = pickSpread(trips)[0]
    return picked ? presentTrip(picked) : null
  } catch {
    return null
  }
}

function presentRoads(roads: PairRoute[], origin: string, destination: string, mode?: Mode) {
  return roads.filter((road) => !mode || road.mode === mode).map((road) => presentRoad(road, origin, road.place ?? destination))
}

function presentRoad(road: PairRoute, origin: string, destination: string) {
  return {
    routeId: road.routeId,
    name: road.name,
    mode: road.mode,
    weekdayTrips: road.weekdayTrips,
    role: pairRole(road, origin, destination),
    between: road.between.slice(0, 8),
    reaches: road.place ?? destination,
  }
}

function resolveCity(token: string, region: Region) {
  const network = loadNetwork(region)
  const byId = network.cities.find((city) => city.id === token)
  if (byId) return { id: byId.id, name: byId.name, country: byId.country }
  const places = searchPlaces(token, region)
  const exact = places.find((place) => fold(place.name) === fold(token))
  return exact ?? places[0] ?? null
}

function presentTrip(trip: PlanTrip) {
  return {
    kind: trip.kind,
    departs: formatClock(trip.depMin),
    arrives: formatClock(trip.arrMin),
    duration: formatDuration(trip.arrMin - trip.depMin),
    via: trip.via,
    wait: trip.waitMin == null ? null : formatDuration(trip.waitMin),
    legs: trip.legs.map((leg) => ({
      routeId: leg.routeId,
      route: leg.routeName,
      mode: leg.mode,
      from: leg.from,
      to: leg.to,
      departs: formatClock(leg.depMin),
      arrives: formatClock(leg.arrMin),
      duration: formatDuration(leg.arrMin - leg.depMin),
      stopsBetween: leg.calls,
    })),
  }
}

function pickSpread(trips: PlanTrip[]) {
  const directs = trips.filter((trip) => trip.kind === "direct")
  if (!directs.length) {
    return trips
      .filter((trip) => trip.kind === "transfer")
      .slice()
      .sort((a, b) => a.arrMin - a.depMin - (b.arrMin - b.depMin))
      .slice(0, 3)
  }
  const local = (min: number) => ((min % 1440) + 1440) % 1440
  const shortest = (list: PlanTrip[]) => list.slice().sort((a, b) => a.arrMin - a.depMin - (b.arrMin - b.depMin))[0]
  const windows = [
    [7 * 60, 11 * 60],
    [11 * 60, 15 * 60],
    [15 * 60, 21 * 60],
    [21 * 60, 31 * 60],
  ] as const
  const picked: PlanTrip[] = []
  const seen = new Set<string>()
  for (const [start, end] of windows) {
    const found = shortest(
      directs.filter((trip) => {
        if (seen.has(trip.id)) return false
        const dep = local(trip.depMin)
        const hour = dep < 7 * 60 ? dep + 1440 : dep
        return hour >= start && hour < end
      }),
    )
    if (!found) continue
    seen.add(found.id)
    picked.push(found)
  }
  return picked.length ? picked : directs.slice(0, 3)
}
