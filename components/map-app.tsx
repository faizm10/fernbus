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
import { connectingHubs } from "@/lib/connections"
import { indexNetwork } from "@/lib/network"
import { pairRole, routesJoining, routesToCountry } from "@/lib/pair-routes"
import { colorByRoute, matchesVehicle, restingColor } from "@/lib/route-colors"
import type { MapOverlay, Network, PlanTrip, Region, RouteTimetable, RunningLeg, VehicleFilter } from "@/lib/types"

const NetworkMap = dynamic(() => import("@/components/map/NetworkMap").then((mod) => mod.NetworkMap), { ssr: false })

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
  const [clockOn, setClockOn] = useState(false)
  const [clockMin, setClockMin] = useState<number | null>(null)
  const [legs, setLegs] = useState<RunningLeg[]>([])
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
      if (event.key === "Escape") {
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
  }, [timesOpen, region])

  function showCountry(origin: string, code: string) {
    setSelectedTripId(null)
    setSelectedRouteId(null)
    setSelectedStopId(null)
    setFocusCityId(null)
    setTrips(null)
    setNextDate(null)
    setPlanStatus("idle")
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

  const tracks = useMemo(() => {
    if (!index || !clockOn) return []
    return legs.flatMap((leg) => {
      const route = index.routes.get(leg.routeId)
      const from = index.cities.get(leg.fromCityId)
      const to = index.cities.get(leg.toCityId)
      if (!route || !from || !to || leg.arrMin <= leg.depMin) return []
      return [{ mode: leg.mode, agency: route.agency, dep: leg.depMin, arr: leg.arrMin, coords: sliceShape(route.shape, from, to) }]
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
      return point ? [{ lon: point[0], lat: point[1], mode: track.mode, agency: track.agency }] : []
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
    fetch(`/api/running?date=${serviceDate}&minute=${minute}&region=${region}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("failed"))))
      .then((body: { coaches?: RunningLeg[] }) => {
        if (!controller.signal.aborted) setLegs(body.coaches ?? [])
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return
        if (!controller.signal.aborted) setLegs([])
      })
    return () => controller.abort()
  }, [clockOn, clockMin == null ? null : Math.floor(clockMin / 15), serviceDate, region])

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
    setClockOn(false)
    setClockMin(null)
    setLegs([])
  }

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
        : originCity && country
          ? { text: `${originCity.name} — ${country.name}` }
          : originCity && destinationCity
            ? { text: `${originCity.name} — ${destinationCity.name}` }
          : focusCity && !trips
            ? { text: focusCity.name }
            : null

  const sidebarOpen = Boolean(blind || trips || planStatus === "loading" || planStatus === "missing" || planStatus === "failed")

  return (
    <main className="flex h-dvh w-full flex-col overflow-hidden">
      <div className="flex h-[95%] min-h-0 flex-col min-[721px]:flex-row">
      {sidebarOpen ? (
        <aside className="order-2 flex max-h-[46%] min-h-0 w-full shrink-0 flex-col gap-3 overflow-y-auto border-t border-[#d5ddd6] bg-[#F7F8F6] px-4 py-4 min-[721px]:order-none min-[721px]:max-h-none min-[721px]:w-[340px] min-[721px]:border-t-0 min-[721px]:border-r">
          {blind ? <DestinationBlind text={blind.text} time={blind.time} /> : null}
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
          {pairRoutes.length > 0 && originCity && (destinationCity || country) && !selectedTrip ? (
            <div className="flex flex-col">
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
          {planStatus === "loading" ? <p className="font-mono text-[11px]">Looking up trips…</p> : null}
          {planStatus === "missing" ? <p className="text-sm">The timetable is not built yet. Run npm run build:data, then try again.</p> : null}
          {planStatus === "failed" ? <p className="text-sm">The timetable could not be read.</p> : null}
          {trips && trips.length === 0 ? (
            <div className="text-sm text-[#1a2420]">
              <p>No coach or train runs that day in one change.</p>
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
            <div className="flex flex-col">
              {trips.map((trip) => {
                const last = trip.legs[trip.legs.length - 1]
                const selected = trip.id === selectedTripId
                const ink = restingColor(index?.routes.get(trip.legs[0].routeId) ?? { mode: trip.legs[0].mode })
                return (
                  <button
                    key={trip.id}
                    type="button"
                    onClick={() => setSelectedTripId(trip.id)}
                    className="py-1 text-left font-mono text-[11px]"
                    style={{ color: selected ? ink : "#5c675f" }}
                  >
                    {trip.kind === "direct" ? (
                      <>
                        {formatClock(trip.depMin)} {trip.legs[0].from} — {last.to} · {formatDuration(trip.arrMin - trip.depMin)}
                        {` · ${trip.legs[0].calls === 0 ? "No intermediate stops" : trip.legs[0].calls === 1 ? "1 stop" : `${trip.legs[0].calls} stops`}`}
                      </>
                    ) : (
                      <span className="block">
                        {trip.legs.map((leg, index) => (
                          <span key={`${leg.routeId}-${leg.depMin}`} className="block">
                            {formatClock(leg.depMin)} {leg.from} — {leg.to} {formatClock(leg.arrMin)} ·{" "}
                            <span className="line-clamp-1">{leg.routeName}</span>
                            {index === 0 && trip.waitMin != null ? ` · ${formatDuration(trip.waitMin)} in ${trip.via}` : ""}
                          </span>
                        ))}
                      </span>
                    )}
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
        <div className="pointer-events-auto absolute top-3 right-3 left-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] tracking-wide text-[#1a2420]">
          <button type="button" onClick={() => setPaletteOpen(true)} className="uppercase">
            Search ⌘K
          </button>
          <span className="text-[#5c675f]">
            <button type="button" className={region === "eu" ? "text-[#1a2420] underline" : undefined} onClick={() => chooseRegion("eu")}>
              Europe
            </button>
            {" · "}
            <button type="button" className={region === "us" ? "text-[#1a2420] underline" : undefined} onClick={() => chooseRegion("us")}>
              North America
            </button>
          </span>
          <button type="button" onClick={() => setPaletteOpen(true)} className="uppercase">
            Plan
          </button>
          <button type="button" onClick={toggleClock} className="uppercase">
            {clockOn && clockMin != null ? `Pause ${formatClock(clockMin)}` : "Run"}
          </button>
          {region === "us" ? (
            <span className="text-[#5c675f]">
              <button type="button" className={vehicle === "flix" ? "text-[#1F6B3A]" : undefined} onClick={() => setVehicle((current) => (current === "flix" ? "all" : "flix"))}>
                Flix F
              </button>
              {" · "}
              <button type="button" className={vehicle === "greyhound" ? "text-[#1B4F8A]" : undefined} onClick={() => setVehicle((current) => (current === "greyhound" ? "all" : "greyhound"))}>
                Greyhound G
              </button>
            </span>
          ) : (
            <span className="text-[#5c675f]">
              <button type="button" className={vehicle === "bus" ? "text-[#1F6B3A]" : undefined} onClick={() => setVehicle((current) => (current === "bus" ? "all" : "bus"))}>
                Bus B
              </button>
              {" · "}
              <button type="button" className={vehicle === "train" ? "text-[#8C3A12]" : undefined} onClick={() => setVehicle((current) => (current === "train" ? "all" : "train"))}>
                Train T
              </button>
            </span>
          )}
        </div>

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
