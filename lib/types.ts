export type Mode = "bus" | "train"
export type Agency = "flix" | "greyhound"
export type Region = "eu" | "us"
export type VehicleFilter = "all" | Mode | Agency
export type AppMode = "explore" | "plan"

export type City = {
  id: string
  name: string
  country: string
  lat: number
  lon: number
  aliases: string[]
}

export type Stop = {
  id: string
  name: string
  cityId: string
  lat: number
  lon: number
}

export type RouteRec = {
  id: string
  name: string
  mode: Mode
  agency?: Agency
  cc: string
  cities: string[]
  stops: string[]
  shape: [number, number][]
  bbox: [number, number, number, number]
  weekdayTrips: number
  weekendTrips: number
  firstMin: number | null
  lastMin: number | null
}

export type Network = {
  feed: { start: string; end: string; publisher: string }
  countries: { code: string; name: string }[]
  cities: City[]
  stops: Stop[]
  routes: RouteRec[]
}

export type PlanLeg = {
  routeId: string
  routeName: string
  mode: Mode
  from: string
  to: string
  fromCityId: string
  toCityId: string
  depMin: number
  arrMin: number
  calls: number
}

export type PlanTrip = {
  id: string
  kind: "direct" | "transfer"
  depMin: number
  arrMin: number
  via: string | null
  viaCityId: string | null
  waitMin: number | null
  legs: PlanLeg[]
}

export type PlanResult = {
  trips: PlanTrip[]
  nextDate: string | null
}

export type TimetableCall = {
  city: string
  arrMin: number
  depMin: number
}

export type TimetableTrip = {
  id: string
  depMin: number
  arrMin: number
  from: string
  to: string
  calls: TimetableCall[]
}

export type RouteTimetable = {
  trips: TimetableTrip[]
  nextDate: string | null
}

export type RunningLeg = {
  routeId: string
  mode: Mode
  fromCityId: string
  toCityId: string
  depMin: number
  arrMin: number
}

export type MapOverlay = {
  lines: { mode: Mode; coords: [number, number][]; color?: string; agency?: Agency }[]
  via: { name: string; lon: number; lat: number } | null
}
