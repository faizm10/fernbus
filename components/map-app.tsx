"use client"

import dynamic from "next/dynamic"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { DestinationBlind } from "@/components/destination-blind"
import { TripForm } from "@/components/plan/trip-form"
import { SearchPalette } from "@/components/search-palette"
import { SPEEDS, SimulationBar } from "@/components/simulation-bar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cityDestinations } from "@/lib/destinations"
import { defaultDate, formatClock, formatDuration, formatWhen, modeLabel, toIso } from "@/lib/format"
import { shiftDay } from "@/lib/day"
import { boundsOf, measure, pointOn, sliceShape, unionBounds } from "@/lib/geo"
import { connectingHubs } from "@/lib/connections"
import { indexNetwork } from "@/lib/network"
import { pairRole, routesJoining, routesToCountry } from "@/lib/pair-routes"
import { colorByRoute, matchesVehicle, restingColor } from "@/lib/route-colors"
import type { MapOverlay, Network, PlanTrip, Region, RouteTimetable, RunningLeg, VehicleFilter } from "@/lib/types"

const NetworkMap = dynamic(() => import("@/components/map/NetworkMap").then((mod) => mod.NetworkMap), { ssr: false })

const HINT_KEY = "roadblind.hint"
const hintListeners = new Set<() => void>()
let hintMemory = false

function readHint() {
  if (hintMemory) return true
  try {
    return window.localStorage.getItem(HINT_KEY) === "closed"
  } catch {
    return false
  }
}

function subscribeHint(listener: () => void) {
  hintListeners.add(listener)
  return () => hintListeners.delete(listener)
}

function closeHint() {
  hintMemory = true
  try {
    window.localStorage.setItem(HINT_KEY, "closed")
  } catch {}
  for (const listener of hintListeners) listener()
}

export function MapApp() {
  const [region, setRegion] = useState<Region>("eu")
  const [frame, setFrame] = useState(0)
  const [network, setNetwork] = useState<Network | null>(null)
  const [loadError, setLoadError] = useState(false)
  const openedRoute = useRef(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [vehicle, setVehicle] = useState<VehicleFilter>("all")
  const [focusCityId, setFocusCityId] = useState<string | null>(null)
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null)
  const [originId, setOriginId] = useState<string | null>(null)
  const [destinationId, setDestinationId] = useState<string | null>(null)
  const [countryCode, setCountryCode] = useState<string | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [trips, setTrips] = useState<PlanTrip[] | null>(null)
  const [nextDate, setNextDate] = useState<string | null>(null)
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null)
  const [planStatus, setPlanStatus] = useState<"idle" | "loading" | "ready" | "missing" | "failed">("idle")
  const [hoverRouteId, setHoverRouteId] = useState<string | null>(null)
  const [timesOpen, setTimesOpen] = useState(false)
  const [timetable, setTimetable] = useState<RouteTimetable | null>(null)
  const [timesStatus, setTimesStatus] = useState<"idle" | "loading" | "ready" | "missing" | "failed">("idle")
  const [openDeparture, setOpenDeparture] = useState<string | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const [simOpen, setSimOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [clockMin, setClockMin] = useState(6 * 60)
  const [speed, setSpeed] = useState<number>(SPEEDS[1].perSecond)
  const [watching, setWatching] = useState(false)
  const [legs, setLegs] = useState<RunningLeg[]>([])
  const hintClosed = useSyncExternalStore(subscribeHint, readHint, () => true)
  const request = useRef(0)

  useEffect(() => {
    let cancelled = false
    const url = region === "us" ? "/data/us/network.json" : "/data/network.json"
    setLoadError(false)
    fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error("missing")
        return response.json() as Promise<Network>
      })
      .then((data) => {
        if (cancelled) return
        setNetwork(data)
        setDate(defaultDate(data.feed.start, data.feed.end))
        if (openedRoute.current) return
        openedRoute.current = true
        const routeId = new URLSearchParams(window.location.search).get("route")
        if (region === "eu" && routeId && data.routes.some((route) => route.id === routeId)) setSelectedRouteId(routeId)
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
    return () => {
      cancelled = true
    }
  }, [region])

  const index = useMemo(() => (network ? indexNetwork(network) : null), [network])
  const selectedRoute = selectedRouteId && index ? index.routes.get(selectedRouteId) ?? null : null
  const selectedStop = selectedStopId && index ? index.stops.get(selectedStopId) ?? null : null
  const selectedTrip = trips?.find((trip) => trip.id === selectedTripId) ?? null
  const serviceDate = date ?? network?.feed.start ?? ""
  const originCity = originId && index ? index.cities.get(originId) ?? null : null
  const destinationCity = destinationId && index ? index.cities.get(destinationId) ?? null : null
  const country = countryCode && network ? network.countries.find((item) => item.code === countryCode) ?? null : null
  const pairRoutes = useMemo(() => {
    if (!index || !originId) return []
    const routes = countryCode
      ? routesToCountry(index, originId, countryCode)
      : destinationId && originId !== destinationId
        ? routesJoining(index, originId, destinationId)
        : []
    return routes.filter((route) => matchesVehicle(route, vehicle))
  }, [index, originId, destinationId, countryCode, vehicle])

  useEffect(() => {
    if (planStatus !== "ready" || !trips?.length || selectedTripId || pairRoutes.length > 0) return
    setSelectedTripId(trips[0].id)
  }, [planStatus, trips, selectedTripId, pairRoutes.length])
  const pairColors = useMemo(() => colorByRoute(pairRoutes.map((route) => route.routeId)), [pairRoutes])
  const showingPairs = pairRoutes.length > 0 && !selectedTrip && !selectedRoute
  const planning = Boolean(selectedTrip) || showingPairs

  const overlay: MapOverlay | null = useMemo(() => {
    if (!index) return null
    if (selectedTrip) {
      const lines = selectedTrip.legs.flatMap((leg) => {
        const route = index.routes.get(leg.routeId)
        const from = index.cities.get(leg.fromCityId)
        const to = index.cities.get(leg.toCityId)
        if (!route || !from || !to) return []
        return [{ mode: leg.mode, agency: route.agency, coords: sliceShape(route.shape, from, to) }]
      })
      const viaCity = selectedTrip.viaCityId ? index.cities.get(selectedTrip.viaCityId) : null
      return {
        lines,
        via: viaCity ? { name: viaCity.name, lon: viaCity.lon, lat: viaCity.lat } : null,
      }
    }
    if (!showingPairs || !originId || (!destinationId && !countryCode)) return null
    return {
      lines: pairRoutes.flatMap((item) => {
        const route = index.routes.get(item.routeId)
        const otherId = item.placeId ?? (item.forward ? destinationId : originId)
        const from = index.cities.get(item.forward ? originId : otherId ?? "")
        const to = index.cities.get(item.forward ? otherId ?? "" : originId)
        if (!route || !from || !to) return []
        return [{ mode: item.mode, color: pairColors.get(item.routeId), coords: sliceShape(route.shape, from, to) }]
      }),
      via: null,
    }
  }, [selectedTrip, index, showingPairs, pairRoutes, pairColors, originId, destinationId, countryCode])

  const focusBounds = useMemo(() => {
    if (!index) return null
    if (overlay?.lines.length) return boundsOf(overlay.lines.flatMap((line) => line.coords))
    if (selectedRoute) return selectedRoute.bbox
    if (focusCityId) {
      const routes = (index.routesByCity.get(focusCityId) ?? []).filter((route) => matchesVehicle(route, vehicle))
      const city = index.cities.get(focusCityId)
      if (!routes.length && city) return [city.lon - 0.8, city.lat - 0.8, city.lon + 0.8, city.lat + 0.8] as [number, number, number, number]
      return unionBounds(routes.map((route) => route.bbox))
    }
    return null
  }, [overlay, selectedRoute, focusCityId, index, vehicle])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target
      const typing = target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setPaletteOpen(true)
        return
      }
      if (typing) return
      if (event.key === " " && simOpen) {
        if (target instanceof HTMLButtonElement || target instanceof HTMLInputElement) return
        event.preventDefault()
        setPlaying((current) => !current)
        return
      }
      if (event.key === "Escape") {
        if (simOpen) {
          closeSimulation()
          return
        }
        if (timesOpen) {
          setTimesOpen(false)
          setOpenDeparture(null)
          return
        }
        setPaletteOpen(false)
        setSelectedStopId(null)
        setSelectedRouteId(null)
        setFocusCityId(null)
        setTrips(null)
        setNextDate(null)
        setSelectedTripId(null)
        setOriginId(null)
        setDestinationId(null)
        setCountryCode(null)
        setPlanStatus("idle")
        setPlanOpen(false)
        return
      }
      if (region === "us") {
        if (event.key.toLowerCase() === "f") setVehicle((current) => (current === "flix" ? "all" : "flix"))
        if (event.key.toLowerCase() === "g") setVehicle((current) => (current === "greyhound" ? "all" : "greyhound"))
      } else {
        if (event.key.toLowerCase() === "b") setVehicle((current) => (current === "bus" ? "all" : "bus"))
        if (event.key.toLowerCase() === "t") setVehicle((current) => (current === "train" ? "all" : "train"))
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [timesOpen, region, simOpen])

  function showCountry(origin: string, code: string) {
    setSelectedTripId(null)
    setSelectedRouteId(null)
    setSelectedStopId(null)
    setFocusCityId(null)
    setTrips(null)
    setNextDate(null)
    setPlanStatus("idle")
    setPlanOpen(true)
    setWatching(false)
    setOriginId(origin)
    setDestinationId(null)
    setCountryCode(code)
  }

  async function showTrips(origin: string, destination: string, day = serviceDate) {
    if (!origin || !destination || origin === destination) return
    const id = ++request.current
    setPlanStatus("loading")
    setSelectedTripId(null)
    setSelectedRouteId(null)
    setSelectedStopId(null)
    setFocusCityId(null)
    setPlanOpen(true)
    setWatching(false)
    setOriginId(origin)
    setDestinationId(destination)
    setCountryCode(null)
    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ originId: origin, destinationId: destination, date: day, region }),
      })
      const body = (await response.json()) as { trips?: PlanTrip[]; nextDate?: string | null; error?: string }
      if (id !== request.current) return
      if (!response.ok) {
        setTrips(null)
        setPlanStatus(body.error === "missing" ? "missing" : "failed")
        return
      }
      setTrips(body.trips ?? [])
      setNextDate(body.nextDate ?? null)
      setSelectedTripId(null)
      setPlanStatus("ready")
    } catch {
      if (id === request.current) setPlanStatus("failed")
    }
  }

  const focusCity = focusCityId && index ? index.cities.get(focusCityId) ?? null : null
  const destinations = useMemo(
    () => (index && focusCityId && !selectedTrip && !selectedRoute && !trips ? cityDestinations(index, focusCityId) : []),
    [index, focusCityId, selectedTrip, selectedRoute, trips],
  )
  const routeColors = useMemo(() => {
    const ids: string[] = []
    for (const destination of destinations) {
      if (!ids.includes(destination.routeId)) ids.push(destination.routeId)
    }
    return colorByRoute(ids)
  }, [destinations])
  const focusColors = useMemo(() => [...routeColors].map(([id, color]) => ({ id, color })), [routeColors])

  useEffect(() => {
    if (!timesOpen || !selectedRouteId || !serviceDate) {
      setTimetable(null)
      setTimesStatus("idle")
      setOpenDeparture(null)
      return
    }
    const controller = new AbortController()
    setTimesStatus("loading")
    setOpenDeparture(null)
    fetch(`/api/timetable?id=${encodeURIComponent(selectedRouteId)}&date=${serviceDate}&region=${region}`, { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json()) as RouteTimetable & { error?: string }
        if (controller.signal.aborted) return
        if (!response.ok) {
          setTimetable(null)
          setTimesStatus(body.error === "missing" ? "missing" : "failed")
          return
        }
        setTimetable({ trips: body.trips ?? [], nextDate: body.nextDate ?? null })
        setTimesStatus("ready")
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return
        if (!controller.signal.aborted) setTimesStatus("failed")
      })
    return () => controller.abort()
  }, [timesOpen, selectedRouteId, serviceDate, region])

  const simEnd = watching && selectedTrip ? Math.max(1440, Math.ceil(selectedTrip.arrMin / 30) * 30 + 30) : 1440
  const tracks = useMemo(() => {
    if (!index || !simOpen) return []
    return legs.flatMap((leg) => {
      const route = index.routes.get(leg.routeId)
      const from = index.cities.get(leg.fromCityId)
      const to = index.cities.get(leg.toCityId)
      if (!route || !from || !to || leg.arrMin <= leg.depMin || !matchesVehicle(route, vehicle)) return []
      return [{ mode: leg.mode, agency: route.agency, dep: leg.depMin, arr: leg.arrMin, line: measure(sliceShape(route.shape, from, to)) }]
    })
  }, [index, legs, simOpen, vehicle])

  const tripPath = useMemo(() => {
    if (!index || !selectedTrip) return []
    return selectedTrip.legs.flatMap((leg) => {
      const route = index.routes.get(leg.routeId)
      const from = index.cities.get(leg.fromCityId)
      const to = index.cities.get(leg.toCityId)
      if (!route || !from || !to) return []
      return [{ leg, agency: route.agency, line: measure(sliceShape(route.shape, from, to)) }]
    })
  }, [index, selectedTrip])

  const watchState = useMemo(() => {
    if (!simOpen || !watching || !selectedTrip || !tripPath.length) return null
    const first = tripPath[0]
    const last = tripPath[tripPath.length - 1]
    const title = `${first.leg.from} — ${last.leg.to}`
    const at = (point: [number, number] | null, mode = first.leg.mode, agency = first.agency) =>
      point ? { lon: point[0], lat: point[1], mode, agency, highlight: true } : null
    if (clockMin < first.leg.depMin) {
      return { title, status: `Waiting in ${first.leg.from} · leaves in ${formatDuration(Math.ceil(first.leg.depMin - clockMin))}`, dot: at(first.line.coords[0] ?? null) }
    }
    for (let i = 0; i < tripPath.length; i++) {
      const { leg, agency, line } = tripPath[i]
      if (clockMin <= leg.arrMin) {
        if (clockMin >= leg.depMin) {
          const progress = (clockMin - leg.depMin) / Math.max(1, leg.arrMin - leg.depMin)
          return {
            title,
            status: `${leg.from} → ${leg.to} · arrives ${formatClock(leg.arrMin)} · ${leg.routeName}`,
            dot: at(pointOn(line, progress), leg.mode, agency),
          }
        }
        const before = tripPath[i - 1]
        return {
          title,
          status: `Change in ${leg.from} · next coach in ${formatDuration(Math.ceil(leg.depMin - clockMin))}`,
          dot: at(before ? before.line.coords[before.line.coords.length - 1] : line.coords[0], before?.leg.mode, before?.agency),
        }
      }
    }
    return { title, status: `Arrived in ${last.leg.to} at ${formatClock(last.leg.arrMin)}`, dot: at(last.line.coords[last.line.coords.length - 1] ?? null, last.leg.mode, last.agency) }
  }, [simOpen, watching, selectedTrip, tripPath, clockMin])

  const coaches = useMemo(() => {
    if (!simOpen) return []
    const clock = clockMin % 1440
    const dots: { lon: number; lat: number; mode: RunningLeg["mode"]; agency?: (typeof tracks)[number]["agency"]; highlight?: boolean }[] = []
    for (const track of tracks) {
      const span = track.arr - track.dep
      let progress = (clock - track.dep) / span
      if (progress < 0) progress = (clock + 1440 - track.dep) / span
      if (progress < 0 || progress > 1) continue
      const point = pointOn(track.line, progress)
      if (point) dots.push({ lon: point[0], lat: point[1], mode: track.mode, agency: track.agency })
    }
    if (watchState?.dot) dots.push(watchState.dot)
    return dots
  }, [simOpen, clockMin, tracks, watchState])
  const onRoad = watchState?.dot ? coaches.length - 1 : coaches.length

  useEffect(() => {
    if (!simOpen || !playing) return
    let last = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      const step = ((now - last) / 1000) * speed
      last = now
      setClockMin((current) => {
        const next = current + step
        if (next < simEnd) return next
        if (watching) {
          setPlaying(false)
          return simEnd - 1
        }
        return next - simEnd
      })
    }, 80)
    return () => window.clearInterval(timer)
  }, [simOpen, playing, speed, simEnd, watching])

  const bucket = Math.floor(clockMin / 30)
  useEffect(() => {
    if (!simOpen || !serviceDate) return
    const day = bucket >= 48 ? shiftDay(serviceDate, 1) : serviceDate
    const minute = (bucket % 48) * 30
    const controller = new AbortController()
    fetch(`/api/running?date=${day}&minute=${minute}&span=30&region=${region}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("failed"))))
      .then((body: { coaches?: RunningLeg[] }) => {
        if (!controller.signal.aborted) setLegs(body.coaches ?? [])
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return
        if (!controller.signal.aborted) setLegs([])
      })
    return () => controller.abort()
  }, [simOpen, bucket, serviceDate, region])

  function chooseRegion(next: Region) {
    if (next === region) return
    request.current += 1
    setRegion(next)
    setFrame((current) => current + 1)
    setNetwork(null)
    setLoadError(false)
    setVehicle("all")
    setPaletteOpen(false)
    setFocusCityId(null)
    setSelectedRouteId(null)
    setSelectedStopId(null)
    setOriginId(null)
    setDestinationId(null)
    setCountryCode(null)
    setTrips(null)
    setNextDate(null)
    setSelectedTripId(null)
    setPlanStatus("idle")
    setTimesOpen(false)
    setOpenDeparture(null)
    setHoverRouteId(null)
    setPlanOpen(false)
    setSimOpen(false)
    setPlaying(false)
    setWatching(false)
    setLegs([])
  }

  function openSimulation() {
    const now = new Date()
    const today = serviceDate === toIso(now)
    setClockMin(today ? now.getHours() * 60 + now.getMinutes() : 6 * 60)
    setWatching(false)
    setSimOpen(true)
    setPlaying(true)
    dismissHint()
  }

  function closeSimulation() {
    setSimOpen(false)
    setPlaying(false)
    setWatching(false)
    setLegs([])
  }

  function watchTrip(trip: PlanTrip) {
    setSelectedTripId(trip.id)
    setClockMin(Math.max(0, trip.depMin - 15))
    setSpeed(SPEEDS[1].perSecond)
    setWatching(true)
    setSimOpen(true)
    setPlaying(true)
  }

  function openPlanner(seed?: { origin?: string; destination?: string }) {
    dismissHint()
    setPlanOpen(true)
    setSelectedRouteId(null)
    setSelectedStopId(null)
    setFocusCityId(null)
    setTimesOpen(false)
    const origin = seed?.origin ?? originId ?? (seed?.destination ? null : focusCityId ?? selectedStop?.cityId ?? null)
    const destination = seed?.destination ?? (seed?.origin ? null : destinationId)
    if (origin && destination && origin !== destination) {
      void showTrips(origin, destination)
      return
    }
    request.current += 1
    setTrips(null)
    setNextDate(null)
    setSelectedTripId(null)
    setPlanStatus("idle")
    setCountryCode(null)
    setOriginId(origin ?? null)
    setDestinationId(destination ?? null)
  }

  function closePlanner() {
    request.current += 1
    setPlanOpen(false)
    setTrips(null)
    setNextDate(null)
    setSelectedTripId(null)
    setPlanStatus("idle")
    setOriginId(null)
    setDestinationId(null)
    setCountryCode(null)
    setSelectedRouteId(null)
    setWatching(false)
  }

  function pickOrigin(id: string) {
    if (destinationId && destinationId !== id) return void showTrips(id, destinationId)
    if (countryCode) return showCountry(id, countryCode)
    setOriginId(id)
    if (destinationId === id) setDestinationId(null)
  }

  function pickDestination(id: string) {
    if (originId && originId !== id) return void showTrips(originId, id)
    setCountryCode(null)
    setDestinationId(id)
    if (originId === id) setOriginId(null)
  }

  function chooseDate(day: string) {
    setDate(day)
    setWatching(false)
    if (originId && destinationId && planOpen) void showTrips(originId, destinationId, day)
  }

  function dismissHint() {
    closeHint()
  }

  const stopRoutes = selectedStop && index ? (index.routesByStop.get(selectedStop.id) ?? []).slice(0, 8) : []
  const connections = useMemo(() => {
    if (!index || !originId || !destinationId || originId === destinationId) return []
    if (planStatus !== "ready" || (trips && trips.length > 0)) return []
    return connectingHubs(index, originId, destinationId, vehicle)
  }, [index, originId, destinationId, planStatus, trips, vehicle])

  const blind = selectedTrip
    ? { text: `${selectedTrip.legs[0].from} — ${selectedTrip.legs[selectedTrip.legs.length - 1].to}`, time: formatClock(selectedTrip.depMin) }
    : selectedRoute
      ? { text: selectedRoute.name, time: selectedRoute.firstMin != null ? formatClock(selectedRoute.firstMin) : undefined }
      : selectedStop
        ? { text: selectedStop.name }
        : originCity && country && !planOpen
          ? { text: `${originCity.name} — ${country.name}` }
          : originCity && destinationCity && !planOpen
            ? { text: `${originCity.name} — ${destinationCity.name}` }
          : focusCity && !trips
            ? { text: focusCity.name }
            : null

  const sidebarOpen = Boolean(planOpen || blind || trips || planStatus === "loading" || planStatus === "missing" || planStatus === "failed")

  return (
    <main className="flex h-dvh w-full flex-col overflow-hidden">
      <div className="flex h-[95%] min-h-0 flex-col min-[721px]:flex-row">
      {sidebarOpen ? (
        <aside className="order-2 flex max-h-[46%] min-h-0 w-full shrink-0 flex-col gap-3 overflow-y-auto border-t border-[#d5ddd6] bg-[#F7F8F6] px-4 py-4 min-[721px]:order-none min-[721px]:max-h-none min-[721px]:w-[340px] min-[721px]:border-t-0 min-[721px]:border-r">
          {planOpen && network ? (
            <TripForm
              cities={network.cities}
              origin={originCity?.name ?? null}
              destination={destinationCity?.name ?? country?.name ?? null}
              date={serviceDate}
              feedStart={network.feed.start}
              feedEnd={network.feed.end}
              onOrigin={pickOrigin}
              onDestination={pickDestination}
              onSwap={originId && destinationId ? () => void showTrips(destinationId, originId) : null}
              onDate={chooseDate}
              onClose={closePlanner}
            />
          ) : null}
          {blind ? <DestinationBlind text={blind.text} time={blind.time} /> : null}
          {(focusCity && destinations.length > 0) || (selectedStop && !selectedRoute) ? (
            <div className="flex gap-1.5">
              <button
                type="button"
                className="flex-1 rounded-md border border-[#d5ddd6] bg-white px-2 py-1.5 font-mono text-[11px] uppercase hover:bg-[#e8ece8]"
                onClick={() => openPlanner({ origin: focusCity?.id ?? selectedStop?.cityId })}
              >
                Trips from here
              </button>
              <button
                type="button"
                className="flex-1 rounded-md border border-[#d5ddd6] bg-white px-2 py-1.5 font-mono text-[11px] uppercase hover:bg-[#e8ece8]"
                onClick={() => openPlanner({ origin: originId && originId !== (focusCity?.id ?? selectedStop?.cityId) ? originId : undefined, destination: focusCity?.id ?? selectedStop?.cityId })}
              >
                Trips to here
              </button>
            </div>
          ) : null}
          {destinations.length > 0 ? <p className="font-mono text-[10px] tracking-wide text-[#5c675f] uppercase">Direct from {focusCity?.name}</p> : null}
          {selectedRoute ? (
            <p className="font-mono text-[11px] text-[#1a2420]">
                  {selectedRoute.weekdayTrips > 0 ? (
                <>
                  {selectedRoute.weekdayTrips}/day · {selectedRoute.agency === "greyhound" ? "Greyhound" : selectedRoute.agency === "flix" ? "FlixBus" : modeLabel(selectedRoute.mode)}
                  {selectedRoute.lastMin != null && selectedRoute.firstMin != null ? ` · ${formatClock(selectedRoute.firstMin)}–${formatClock(selectedRoute.lastMin)}` : ""}
                </>
              ) : (
                "Weekends only"
              )}
              {" · "}
              <button
                type="button"
                className="uppercase underline"
                style={{ color: timesOpen ? restingColor(selectedRoute) : undefined }}
                onClick={() => setTimesOpen((open) => !open)}
              >
                Times
              </button>
              {timesOpen ? <span className="text-[#5c675f]"> · {formatWhen(serviceDate)}</span> : null}
            </p>
          ) : null}
          {timesOpen && selectedRoute ? (
            <div className="flex flex-col">
              {timesStatus === "loading" ? <p className="py-1 font-mono text-[11px]">Reading the timetable…</p> : null}
              {timesStatus === "missing" ? <p className="py-1 text-sm">The timetable is not built yet.</p> : null}
              {timesStatus === "failed" ? <p className="py-1 text-sm">The timetable could not be read.</p> : null}
              {timesStatus === "ready" && timetable && timetable.trips.length === 0 ? (
                <div className="py-1 text-sm text-[#1a2420]">
                  <p>No departure that day.</p>
                  {timetable.nextDate ? (
                    <button type="button" className="mt-1 underline" onClick={() => setDate(timetable.nextDate)}>
                      Next departure is {formatWhen(timetable.nextDate)}.
                    </button>
                  ) : null}
                </div>
              ) : null}
              {timesStatus === "ready" && timetable
                ? timetable.trips.map((departure) => {
                    const open = openDeparture === departure.id
                    const ink = restingColor(selectedRoute)
                    return (
                      <div key={departure.id}>
                        <button
                          type="button"
                          className="w-full py-0.5 text-left font-mono text-[11px]"
                          style={{ color: open ? ink : "#1a2420" }}
                          onClick={() => setOpenDeparture((current) => (current === departure.id ? null : departure.id))}
                        >
                          {formatClock(departure.depMin)} {departure.from} — {departure.to} · {formatDuration(departure.arrMin - departure.depMin)}
                        </button>
                        {open ? (
                          <div className="pb-1 text-left font-mono text-[11px]">
                            {departure.calls.map((call, index) => {
                              const last = index === departure.calls.length - 1
                              const clock = last ? call.arrMin : call.depMin
                              return (
                                <p key={`${departure.id}-${index}`}>
                                  <span className="inline-block w-16" style={{ color: ink }}>{formatClock(clock)}</span>
                                  {call.city}
                                </p>
                              )
                            })}
                          </div>
                        ) : null}
                      </div>
                    )
                  })
                : null}
            </div>
          ) : null}
          {destinations.length > 0 ? (
            <div className="flex flex-col">
              {destinations.map((destination) => {
                const color = routeColors.get(destination.routeId) ?? "#1F6B3A"
                const hot = hoverRouteId === destination.routeId
                return (
                  <button
                    key={destination.cityId}
                    type="button"
                    className="py-0.5 text-left font-mono text-[11px]"
                    onMouseEnter={() => setHoverRouteId(destination.routeId)}
                    onMouseLeave={() => setHoverRouteId((current) => (current === destination.routeId ? null : current))}
                    onFocus={() => setHoverRouteId(destination.routeId)}
                    onBlur={() => setHoverRouteId(null)}
                    onClick={() => focusCityId && void showTrips(focusCityId, destination.cityId)}
                  >
                    <span
                      className="mr-1.5 inline-block size-1.5 rounded-full align-middle"
                      style={{ background: color, boxShadow: hot ? "0 0 0 2px #E6FF55" : "0 0 0 1px #f7f8f6" }}
                    />
                    <span style={{ color }}>{destination.name}</span>
                    <span className="text-[#5c675f]"> · {destination.routeName}</span>
                    {destination.weekdayTrips > 0 ? (
                      <span style={{ color: restingColor(index?.routes.get(destination.routeId) ?? { mode: destination.mode }) }}> · {destination.weekdayTrips}/day</span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          ) : null}
          {selectedStop && !selectedRoute ? (
            <div className="flex flex-col">
              {stopRoutes.map((route) => (
                <button
                  key={route.id}
                  type="button"
                  className="py-0.5 text-left font-mono text-[11px] text-[#1a2420]"
                  onClick={() => {
                    setSelectedRouteId(route.id)
                    setSelectedStopId(null)
                  }}
                >
                  {route.name}
                </button>
              ))}
            </div>
          ) : null}
          {country && originCity && pairRoutes.length === 0 ? (
            <p className="text-sm text-[#1a2420]">No direct coach or train from {originCity.name} reaches {country.name}.</p>
          ) : null}
          {planStatus === "loading" ? <p className="font-mono text-[11px]">Looking up trips…</p> : null}
          {planStatus === "missing" ? <p className="text-sm">The timetable is not built yet. Run npm run build:data, then try again.</p> : null}
          {planStatus === "failed" ? <p className="text-sm">The timetable could not be read.</p> : null}
          {trips && trips.length === 0 ? (
            <div className="text-sm text-[#1a2420]">
              <p>No coach or train runs that day with one change or fewer.</p>
              {nextDate && originId && destinationId ? (
                <button type="button" className="mt-1 underline" onClick={() => void showTrips(originId, destinationId, nextDate)}>
                  Next trip is {formatWhen(nextDate)}.
                </button>
              ) : null}
              {connections.length > 0 ? (
                <div className="mt-4">
                  <p className="font-mono text-[11px] tracking-wide text-[#5c675f] uppercase">Possible connections</p>
                  {connections.map((connection) => (
                    <button
                      key={connection.cityId}
                      type="button"
                      className="block w-full py-1 text-left font-mono text-[11px]"
                      onMouseEnter={() => setHoverRouteId(connection.routeId)}
                      onMouseLeave={() => setHoverRouteId((current) => (current === connection.routeId ? null : current))}
                      onClick={() => originId && void showTrips(originId, connection.cityId)}
                    >
                      <span className="text-[#1a2420]">{connection.name}</span>
                      <span className="text-[#5c675f]"> · {connection.routeName}</span>
                      {connection.via ? <span className="block text-[#1a2420]">via {connection.via}</span> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          {trips && trips.length > 0 ? (
            <div className="flex flex-col gap-1">
              <p className="font-mono text-[10px] tracking-wide text-[#5c675f] uppercase">
                {trips.length} {trips.length === 1 ? "trip" : "trips"} · {formatWhen(serviceDate)}
              </p>
              {trips.map((trip) => {
                const first = trip.legs[0]
                const last = trip.legs[trip.legs.length - 1]
                const selected = trip.id === selectedTripId
                const ink = restingColor(index?.routes.get(first.routeId) ?? { mode: first.mode })
                return (
                  <div
                    key={trip.id}
                    className={`rounded-md border ${selected ? "border-[#1a2420] bg-white" : "border-transparent hover:border-[#d5ddd6] hover:bg-white/60"}`}
                  >
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setSelectedTripId(trip.id)
                        setSelectedRouteId(null)
                        if (watching) setWatching(false)
                      }}
                      className="w-full px-2 py-1.5 text-left"
                    >
                      <span className="flex items-baseline justify-between gap-2 font-mono text-[13px] text-[#1a2420] tabular-nums">
                        <span>
                          {formatClock(trip.depMin)} → {formatClock(trip.arrMin)}
                        </span>
                        <span className="text-[11px] text-[#5c675f]">{formatDuration(trip.arrMin - trip.depMin)}</span>
                      </span>
                      <span className="block font-mono text-[11px]" style={{ color: ink }}>
                        {trip.kind === "direct"
                          ? `Direct · ${first.calls === 0 ? "no stops" : first.calls === 1 ? "1 stop" : `${first.calls} stops`}`
                          : `1 change in ${trip.via} · ${formatDuration(trip.waitMin ?? 0)} wait`}
                      </span>
                    </button>
                    {selected ? (
                      <div className="flex flex-col gap-1 border-t border-[#e3e8e4] px-2 py-1.5 font-mono text-[11px] text-[#1a2420]">
                        {trip.legs.map((leg, legIndex) => (
                          <div key={`${leg.routeId}-${leg.depMin}`}>
                            {legIndex > 0 && trip.waitMin != null ? (
                              <p className="py-0.5 text-[#5c675f]">Change · {formatDuration(trip.waitMin)} in {trip.via}</p>
                            ) : null}
                            <p>
                              <span className="inline-block w-12 tabular-nums">{formatClock(leg.depMin)}</span>
                              {leg.from}
                            </p>
                            <p className="line-clamp-1 pl-12 text-[#5c675f]">{leg.routeName}</p>
                            <p>
                              <span className="inline-block w-12 tabular-nums">{formatClock(leg.arrMin)}</span>
                              {leg.to}
                            </p>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => watchTrip(trip)}
                          className="mt-1 flex items-center justify-center gap-1.5 rounded-md bg-[#1a2420] px-2 py-1.5 text-[11px] tracking-wide text-[#F7F8F6] uppercase hover:bg-[#2c3a34]"
                        >
                          <span className="inline-block size-2 rounded-full bg-[#E6FF55]" />
                          {watching && simOpen ? "Watching on the map" : "Watch this trip on the map"}
                        </button>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : null}
          {pairRoutes.length > 0 && originCity && (destinationCity || country) ? (
            <div className="flex flex-col">
              <p className="font-mono text-[10px] tracking-wide text-[#5c675f] uppercase">{country ? `Direct routes to ${country.name}` : "Routes serving both cities"}</p>
              {pairRoutes.map((route) => {
                const color = pairColors.get(route.routeId) ?? "#1F6B3A"
                const picked = selectedRouteId === route.routeId
                const via = route.between.slice(0, 8).join(" · ")
                return (
                  <button
                    key={route.routeId}
                    type="button"
                    className="py-1 text-left font-mono text-[11px]"
                    onClick={() => {
                      setSelectedRouteId((current) => (current === route.routeId ? null : route.routeId))
                      setSelectedTripId(null)
                      setSelectedStopId(null)
                    }}
                  >
                    <span
                      className="mr-1.5 inline-block size-1.5 rounded-full align-middle"
                      style={{ background: color, boxShadow: picked ? "0 0 0 2px #E6FF55" : "0 0 0 1px #f7f8f6" }}
                    />
                    <span className="line-clamp-2" style={{ color }}>{route.name}</span>
                    <span className="text-[#5c675f]"> · {pairRole(route, originCity.name, route.place ?? destinationCity?.name ?? country?.name ?? "")}</span>
                    {route.weekdayTrips > 0 ? (
                      <span style={{ color: restingColor(route) }}> · {route.weekdayTrips}/day</span>
                    ) : null}
                    <span className="block text-[#1a2420]">{via || "No stop in between"}{route.between.length > 8 ? " · …" : ""}</span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </aside>
      ) : null}
      <div className="relative min-h-0 min-w-0 flex-1">
      <NetworkMap
        network={network}
        region={region}
        frame={frame}
        vehicle={vehicle}
        country={null}
        focusCityId={planning ? null : focusCityId}
        selectedRouteId={planning ? null : selectedRouteId}
        selectedStopId={planning ? null : selectedStopId}
        dimNetwork={planning}
        sheetOpen={sidebarOpen}
        overlay={overlay}
        focusBounds={focusBounds}
        coaches={coaches}
        focusColors={focusColors}
        hoverRouteId={hoverRouteId}
        onSelectRoute={(id) => {
          setSelectedRouteId(id)
          setSelectedStopId(null)
          setTrips(null)
          setSelectedTripId(null)
          setFocusCityId(null)
        }}
        onSelectStop={(id) => {
          setSelectedStopId(id)
          setSelectedRouteId(null)
          setTrips(null)
          setSelectedTripId(null)
        }}
      />

      <div className="pointer-events-none absolute inset-0 z-10">
        <div className="pointer-events-auto absolute top-3 right-3 left-3 flex flex-wrap items-center gap-2 font-mono text-[11px] tracking-wide text-[#1a2420]">
          <div className="flex items-center gap-1 rounded-lg border border-[#d5ddd6] bg-[#F7F8F6]/95 p-1 shadow-sm backdrop-blur">
            <button
              type="button"
              aria-pressed={planOpen}
              onClick={() => (planOpen ? closePlanner() : openPlanner())}
              className={`rounded-md px-2.5 py-1.5 uppercase ${planOpen ? "bg-[#1a2420] text-[#F7F8F6]" : "hover:bg-[#e8ece8]"}`}
            >
              Plan a trip
            </button>
            <button
              type="button"
              aria-pressed={simOpen}
              onClick={() => (simOpen ? closeSimulation() : openSimulation())}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 uppercase ${simOpen ? "bg-[#1a2420] text-[#F7F8F6]" : "hover:bg-[#e8ece8]"}`}
            >
              <span aria-hidden className={`inline-block size-1.5 rounded-full ${simOpen && playing ? "animate-pulse bg-[#E6FF55]" : "bg-current"}`} />
              {simOpen ? `Simulating ${formatClock(Math.floor(clockMin))}` : "Simulate the day"}
            </button>
            <button type="button" onClick={() => setPaletteOpen(true)} className="rounded-md px-2.5 py-1.5 uppercase hover:bg-[#e8ece8]">
              Search <span className="text-[#5c675f]">⌘K</span>
            </button>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-[#d5ddd6] bg-[#F7F8F6]/95 p-1 text-[#5c675f] shadow-sm backdrop-blur">
            <button type="button" aria-pressed={region === "eu"} className={`rounded-md px-2 py-1.5 ${region === "eu" ? "bg-white text-[#1a2420] shadow-xs" : "hover:text-[#1a2420]"}`} onClick={() => chooseRegion("eu")}>
              Europe
            </button>
            <button type="button" aria-pressed={region === "us"} className={`rounded-md px-2 py-1.5 ${region === "us" ? "bg-white text-[#1a2420] shadow-xs" : "hover:text-[#1a2420]"}`} onClick={() => chooseRegion("us")}>
              North America
            </button>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-[#d5ddd6] bg-[#F7F8F6]/95 p-1 text-[#5c675f] shadow-sm backdrop-blur">
            {(region === "us"
              ? ([
                  { key: "flix", label: "FlixBus", hotkey: "F", color: "#1F6B3A" },
                  { key: "greyhound", label: "Greyhound", hotkey: "G", color: "#1B4F8A" },
                ] as const)
              : ([
                  { key: "bus", label: "Bus", hotkey: "B", color: "#1F6B3A" },
                  { key: "train", label: "Train", hotkey: "T", color: "#8C3A12" },
                ] as const)
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={vehicle === item.key}
                title={`Show only ${item.label} (${item.hotkey})`}
                className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 ${vehicle === item.key ? "bg-white text-[#1a2420] shadow-xs" : "hover:text-[#1a2420]"}`}
                onClick={() => setVehicle((current) => (current === item.key ? "all" : item.key))}
              >
                <span className="inline-block size-1.5 rounded-full" style={{ background: item.color }} />
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {simOpen && network ? (
          <SimulationBar
            region={region}
            clockMin={clockMin}
            maxMin={simEnd}
            playing={playing}
            speed={speed}
            date={serviceDate}
            feedStart={network.feed.start}
            feedEnd={network.feed.end}
            count={onRoad}
            watch={watchState ? { title: watchState.title, status: watchState.status } : null}
            onPlay={() => setPlaying((current) => !current)}
            onSeek={(minute) => setClockMin(minute)}
            onSpeed={setSpeed}
            onDate={chooseDate}
            onStopWatching={() => setWatching(false)}
            onClose={closeSimulation}
          />
        ) : null}

        {!hintClosed && network && !sidebarOpen && !simOpen ? (
          <div className="pointer-events-auto absolute bottom-3 left-3 max-w-xs rounded-lg border border-[#d5ddd6] bg-[#F7F8F6]/95 p-3 text-[13px] text-[#1a2420] shadow-sm backdrop-blur">
            <p className="font-mono text-[10px] tracking-wide text-[#5c675f] uppercase">Two ways in</p>
            <button type="button" className="mt-1.5 block text-left hover:underline" onClick={() => openPlanner()}>
              <span className="font-medium">Plan a trip</span> — pick two cities and a date to see every coach and train between them.
            </button>
            <button type="button" className="mt-1.5 block text-left hover:underline" onClick={openSimulation}>
              <span className="font-medium">Simulate the day</span> — watch the timetable play out, every scheduled coach as a moving dot.
            </button>
            <button type="button" className="mt-2 font-mono text-[10px] text-[#5c675f] uppercase underline" onClick={dismissHint}>
              Got it
            </button>
          </div>
        ) : null}

        {loadError ? (
          <p className="absolute top-12 left-3 text-sm">The network file is missing. Run npm run build:data, then refresh.</p>
        ) : null}
        {!network && !loadError ? <p className="absolute top-12 left-3 font-mono text-[11px]">Loading the network…</p> : null}
      </div>
      </div>
      </div>

      <footer className="flex h-[5%] min-h-8 items-center border-t border-[#d5ddd6] bg-[#F7F8F6] px-4">
        <p className="credit">
          Schedule from {network?.feed.publisher ?? "FlixMobility Tech GmbH"}. Data under{" "}
          <Tooltip>
            <TooltipTrigger
              render={
                <a href="https://opendatacommons.org/licenses/odbl/1.0/" target="_blank" rel="noreferrer" className="underline" />
              }
            >
              ODbL
            </TooltipTrigger>
            <TooltipContent>Open Database License</TooltipContent>
          </Tooltip>
          . Not an official Flix or Greyhound site.{" "}
          <Link href="/sources" className="underline">Sources</Link>
          {" · "}
          <Link href="/privacy" className="underline">Privacy</Link>
          {" · "}
          <Link href="/routes" className="underline">Routes</Link>
          {" · "}
          <Link href="/mcp" className="underline">Agents</Link>
        </p>
      </footer>

      {network ? (
        <SearchPalette
          open={paletteOpen}
          network={network}
          hint={region === "us" ? "City, route, or New York to Chicago" : "City, route, or Berlin to Paris"}
          onOpenChange={setPaletteOpen}
          onCity={(id) => {
            setFocusCityId(id)
            setSelectedRouteId(null)
            setSelectedStopId(null)
            setTrips(null)
            setSelectedTripId(null)
          }}
          onRoute={(id) => {
            setSelectedRouteId(id)
            setSelectedStopId(null)
            setFocusCityId(null)
            setTrips(null)
            setSelectedTripId(null)
          }}
          onPlan={(from, to) => void showTrips(from, to)}
          onCountry={showCountry}
        />
      ) : null}
    </main>
  )
}
