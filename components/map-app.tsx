"use client"

import dynamic from "next/dynamic"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { DestinationBlind } from "@/components/destination-blind"
import { SearchPalette } from "@/components/search-palette"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cityDestinations } from "@/lib/destinations"
import { defaultDate, formatClock, formatDuration, formatWhen, modeLabel, toIso } from "@/lib/format"
import { boundsOf, pointAlong, sliceShape, unionBounds } from "@/lib/geo"
import { indexNetwork } from "@/lib/network"
import type { MapOverlay, Network, PlanTrip, RunningLeg, VehicleFilter } from "@/lib/types"

const NetworkMap = dynamic(() => import("@/components/map/NetworkMap").then((mod) => mod.NetworkMap), { ssr: false })

export function MapApp() {
  const [network, setNetwork] = useState<Network | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [vehicle, setVehicle] = useState<VehicleFilter>("all")
  const [focusCityId, setFocusCityId] = useState<string | null>(null)
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null)
  const [originId, setOriginId] = useState<string | null>(null)
  const [destinationId, setDestinationId] = useState<string | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [trips, setTrips] = useState<PlanTrip[] | null>(null)
  const [nextDate, setNextDate] = useState<string | null>(null)
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null)
  const [planStatus, setPlanStatus] = useState<"idle" | "loading" | "ready" | "missing" | "failed">("idle")
  const [clockOn, setClockOn] = useState(false)
  const [clockMin, setClockMin] = useState<number | null>(null)
  const [legs, setLegs] = useState<RunningLeg[]>([])
  const request = useRef(0)

  useEffect(() => {
    let cancelled = false
    fetch("/data/network.json")
      .then((response) => {
        if (!response.ok) throw new Error("missing")
        return response.json() as Promise<Network>
      })
      .then((data) => {
        if (cancelled) return
        setNetwork(data)
        setDate(defaultDate(data.feed.start, data.feed.end))
        const routeId = new URLSearchParams(window.location.search).get("route")
        if (routeId && data.routes.some((route) => route.id === routeId)) setSelectedRouteId(routeId)
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const index = useMemo(() => (network ? indexNetwork(network) : null), [network])
  const selectedRoute = selectedRouteId && index ? index.routes.get(selectedRouteId) ?? null : null
  const selectedStop = selectedStopId && index ? index.stops.get(selectedStopId) ?? null : null
  const selectedTrip = trips?.find((trip) => trip.id === selectedTripId) ?? null
  const serviceDate = date ?? network?.feed.start ?? ""
  const planning = Boolean(selectedTrip)

  const overlay: MapOverlay | null = useMemo(() => {
    if (!selectedTrip || !index) return null
    const lines = selectedTrip.legs.flatMap((leg) => {
      const route = index.routes.get(leg.routeId)
      const from = index.cities.get(leg.fromCityId)
      const to = index.cities.get(leg.toCityId)
      if (!route || !from || !to) return []
      return [{ mode: leg.mode, coords: sliceShape(route.shape, from, to) }]
    })
    const viaCity = selectedTrip.viaCityId ? index.cities.get(selectedTrip.viaCityId) : null
    return {
      lines,
      via: viaCity ? { name: viaCity.name, lon: viaCity.lon, lat: viaCity.lat } : null,
    }
  }, [selectedTrip, index])

  const focusBounds = useMemo(() => {
    if (!index) return null
    if (overlay?.lines.length) return boundsOf(overlay.lines.flatMap((line) => line.coords))
    if (selectedRoute) return selectedRoute.bbox
    if (focusCityId) {
      const routes = (index.routesByCity.get(focusCityId) ?? []).filter((route) => vehicle === "all" || route.mode === vehicle)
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
      if (event.key === "Escape") {
        setPaletteOpen(false)
        setSelectedStopId(null)
        setSelectedRouteId(null)
        setFocusCityId(null)
        setTrips(null)
        setNextDate(null)
        setSelectedTripId(null)
        setOriginId(null)
        setDestinationId(null)
        setPlanStatus("idle")
        return
      }
      if (event.key.toLowerCase() === "b") setVehicle((current) => (current === "bus" ? "all" : "bus"))
      if (event.key.toLowerCase() === "t") setVehicle((current) => (current === "train" ? "all" : "train"))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  async function showTrips(origin: string, destination: string, day = serviceDate) {
    if (!origin || !destination || origin === destination) return
    const id = ++request.current
    setPlanStatus("loading")
    setSelectedTripId(null)
    setSelectedRouteId(null)
    setSelectedStopId(null)
    setFocusCityId(null)
    setOriginId(origin)
    setDestinationId(destination)
    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ originId: origin, destinationId: destination, date: day }),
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
      setSelectedTripId(body.trips?.[0]?.id ?? null)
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
  const tracks = useMemo(() => {
    if (!index || !clockOn) return []
    return legs.flatMap((leg) => {
      const route = index.routes.get(leg.routeId)
      const from = index.cities.get(leg.fromCityId)
      const to = index.cities.get(leg.toCityId)
      if (!route || !from || !to || leg.arrMin <= leg.depMin) return []
      return [{ mode: leg.mode, dep: leg.depMin, arr: leg.arrMin, coords: sliceShape(route.shape, from, to) }]
    })
  }, [index, legs, clockOn])
  const coaches = useMemo(() => {
    if (!clockOn || clockMin == null) return []
    return tracks.flatMap((track) => {
      const span = track.arr - track.dep
      let progress = (clockMin - track.dep) / span
      if (progress < 0) progress = (clockMin + 1440 - track.dep) / span
      if (progress < 0 || progress > 1) return []
      const point = pointAlong(track.coords, progress)
      return point ? [{ lon: point[0], lat: point[1], mode: track.mode }] : []
    })
  }, [clockOn, clockMin, tracks])

  useEffect(() => {
    if (!clockOn) return
    const timer = window.setInterval(() => {
      setClockMin((current) => (current == null ? current : (current + 1) % 1440))
    }, 280)
    return () => window.clearInterval(timer)
  }, [clockOn])

  useEffect(() => {
    if (!clockOn || clockMin == null || !serviceDate) return
    const minute = Math.floor(clockMin / 15) * 15
    const controller = new AbortController()
    fetch(`/api/running?date=${serviceDate}&minute=${minute}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("failed"))))
      .then((body: { coaches?: RunningLeg[] }) => {
        if (!controller.signal.aborted) setLegs(body.coaches ?? [])
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return
        if (!controller.signal.aborted) setLegs([])
      })
    return () => controller.abort()
  }, [clockOn, clockMin == null ? null : Math.floor(clockMin / 15), serviceDate])

  function toggleClock() {
    if (clockOn) {
      setClockOn(false)
      setLegs([])
      return
    }
    const now = new Date()
    const today = toIso(now)
    const inFeed = network ? today >= network.feed.start && today <= network.feed.end : false
    setClockMin(inFeed ? now.getHours() * 60 + now.getMinutes() : 6 * 60)
    setClockOn(true)
  }

  const stopRoutes = selectedStop && index ? (index.routesByStop.get(selectedStop.id) ?? []).slice(0, 8) : []
  const blind = selectedTrip
    ? { text: `${selectedTrip.legs[0].from} — ${selectedTrip.legs[selectedTrip.legs.length - 1].to}`, time: formatClock(selectedTrip.depMin) }
    : selectedRoute
      ? { text: selectedRoute.name, time: selectedRoute.firstMin != null ? formatClock(selectedRoute.firstMin) : undefined }
      : selectedStop
        ? { text: selectedStop.name }
        : focusCity && !trips
          ? { text: focusCity.name }
          : null

  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <NetworkMap
        network={network}
        vehicle={vehicle}
        country={null}
        focusCityId={planning ? null : focusCityId}
        selectedRouteId={planning ? null : selectedRouteId}
        selectedStopId={planning ? null : selectedStopId}
        dimNetwork={planning}
        sheetOpen={false}
        overlay={overlay}
        focusBounds={focusBounds}
        coaches={coaches}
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
        <div className="pointer-events-auto absolute top-3 left-3 flex items-center gap-4 font-mono text-[11px] tracking-wide text-[#1a2420]">
          <button type="button" onClick={() => setPaletteOpen(true)} className="uppercase">
            Search ⌘K
          </button>
          <button type="button" onClick={() => setPaletteOpen(true)} className="uppercase">
            Plan
          </button>
          <button type="button" onClick={toggleClock} className="uppercase">
            {clockOn && clockMin != null ? `Pause ${formatClock(clockMin)}` : "Run"}
          </button>
          <span className="text-[#5c675f]">
            <button type="button" className={vehicle === "bus" ? "text-[#1F6B3A]" : undefined} onClick={() => setVehicle((current) => (current === "bus" ? "all" : "bus"))}>
              Bus B
            </button>
            {" · "}
            <button type="button" className={vehicle === "train" ? "text-[#8C3A12]" : undefined} onClick={() => setVehicle((current) => (current === "train" ? "all" : "train"))}>
              Train T
            </button>
          </span>
        </div>

        <p className="credit pointer-events-auto absolute bottom-2 left-16 max-w-[280px]">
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
          . Not an official Flix site.{" "}
          <Link href="/sources" className="underline">Sources</Link>
          {" · "}
          <Link href="/privacy" className="underline">Privacy</Link>
          {" · "}
          <Link href="/routes" className="underline">Routes</Link>
          {" · "}
          <Link href="/mcp" className="underline">Agents</Link>
        </p>

        {loadError ? (
          <p className="absolute top-12 left-3 text-sm">The network file is missing. Run npm run build:data, then refresh.</p>
        ) : null}
        {!network && !loadError ? <p className="absolute top-12 left-3 font-mono text-[11px]">Loading the network…</p> : null}

        {blind || trips || planStatus === "loading" || planStatus === "missing" || planStatus === "failed" ? (
          <div className="pointer-events-auto absolute right-3 bottom-20 left-3 flex flex-col items-center gap-2">
            {blind ? <DestinationBlind text={blind.text} time={blind.time} /> : null}
            {selectedRoute && selectedRoute.weekdayTrips === 0 ? (
              <p className="text-xs text-[#1a2420]">Does not run on weekdays in this timetable.</p>
            ) : null}
            {selectedRoute && selectedRoute.weekdayTrips > 0 ? (
              <p className="font-mono text-[11px] text-[#1a2420]">
                {selectedRoute.weekdayTrips}/day · {modeLabel(selectedRoute.mode)}
                {selectedRoute.lastMin != null && selectedRoute.firstMin != null ? ` · ${formatClock(selectedRoute.firstMin)}–${formatClock(selectedRoute.lastMin)}` : ""}
              </p>
            ) : null}
            {destinations.length > 0 ? (
              <div className="flex max-h-40 w-full max-w-xl flex-col overflow-y-auto">
                {destinations.map((destination) => (
                  <button
                    key={destination.cityId}
                    type="button"
                    className="py-0.5 text-center font-mono text-[11px] text-[#1a2420]"
                    onClick={() => focusCityId && void showTrips(focusCityId, destination.cityId)}
                  >
                    {destination.name} · {destination.routeName}
                    {destination.weekdayTrips > 0 ? ` · ${destination.weekdayTrips}/day` : ""}
                  </button>
                ))}
              </div>
            ) : null}
            {selectedStop && !selectedRoute ? (
              <div className="flex max-w-md flex-col items-center">
                {stopRoutes.map((route) => (
                  <button
                    key={route.id}
                    type="button"
                    className="py-0.5 text-center font-mono text-[11px] text-[#1a2420]"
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
            {planStatus === "loading" ? <p className="font-mono text-[11px]">Looking up trips…</p> : null}
            {planStatus === "missing" ? <p className="text-sm">The timetable is not built yet. Run npm run build:data, then try again.</p> : null}
            {planStatus === "failed" ? <p className="text-sm">The timetable could not be read.</p> : null}
            {trips && trips.length === 0 ? (
              <div className="text-center text-sm text-[#1a2420]">
                <p>No coach or train runs that day.</p>
                {nextDate && originId && destinationId ? (
                  <button type="button" className="mt-1 underline" onClick={() => void showTrips(originId, destinationId, nextDate)}>
                    Next trip is {formatWhen(nextDate)}.
                  </button>
                ) : null}
              </div>
            ) : null}
            {trips && trips.length > 0 ? (
              <div className="flex max-h-40 w-full max-w-xl flex-col overflow-y-auto">
                {trips.map((trip) => {
                  const last = trip.legs[trip.legs.length - 1]
                  const selected = trip.id === selectedTripId
                  return (
                    <button
                      key={trip.id}
                      type="button"
                      onClick={() => setSelectedTripId(trip.id)}
                      className={`py-1 text-center font-mono text-[11px] ${selected ? "text-[#1a2420]" : "text-[#5c675f]"}`}
                    >
                      {formatClock(trip.depMin)} {trip.legs[0].from} — {last.to} · {formatDuration(trip.arrMin - trip.depMin)}
                      {trip.kind === "direct"
                        ? ` · ${trip.legs[0].calls === 0 ? "No intermediate stops" : trip.legs[0].calls === 1 ? "1 stop" : `${trip.legs[0].calls} stops`}`
                        : ` · Change at ${trip.via}`}
                    </button>
                  )
                })}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {network ? (
        <SearchPalette
          open={paletteOpen}
          network={network}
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
        />
      ) : null}
    </main>
  )
}
