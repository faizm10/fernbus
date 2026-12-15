"use client"

import { useEffect, useRef, useState } from "react"
import mapboxgl, {
  type ExpressionSpecification,
  type FilterSpecification,
  type GeoJSONSource,
  type Map as MbMap,
  type MapMouseEvent,
  type Marker,
} from "mapbox-gl"
import { unionBounds } from "@/lib/geo"
import { FLIX_INK, GREYHOUND_INK, TRAIN_INK } from "@/lib/route-colors"
import type { Agency, MapOverlay, Mode, Network, Region, VehicleFilter } from "@/lib/types"

mapboxgl.workerUrl = "/mapbox-gl-csp-worker.js"
mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? ""

const EMPTY = { type: "FeatureCollection" as const, features: [] }

const RESTING_COLOR: ExpressionSpecification = [
  "case",
  ["==", ["get", "mode"], "train"],
  TRAIN_INK,
  ["==", ["get", "agency"], "greyhound"],
  GREYHOUND_INK,
  FLIX_INK,
]

type Props = {
  network: Network | null
  region: Region
  frame: number
  vehicle: VehicleFilter
  country: string | null
  focusCityId: string | null
  selectedRouteId: string | null
  selectedStopId: string | null
  dimNetwork: boolean
  sheetOpen: boolean
  overlay: MapOverlay | null
  focusBounds: [number, number, number, number] | null
  coaches: { lon: number; lat: number; mode: Mode; agency?: Agency; highlight?: boolean }[]
  focusColors: { id: string; color: string }[]
  hoverRouteId: string | null
  onSelectRoute: (id: string) => void
  onSelectStop: (id: string) => void
}

export function NetworkMap({
  network,
  region,
  frame,
  vehicle,
  country,
  focusCityId,
  selectedRouteId,
  selectedStopId,
  dimNetwork,
  sheetOpen,
  overlay,
  focusBounds,
  coaches,
  focusColors,
  hoverRouteId,
  onSelectRoute,
  onSelectStop,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MbMap | null>(null)
  const viaRef = useRef<Marker | null>(null)
  const [ready, setReady] = useState(false)
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null)
  const onRoute = useRef(onSelectRoute)
  const onStop = useRef(onSelectStop)
  const framed = useRef("")
  onRoute.current = onSelectRoute
  onStop.current = onSelectStop

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const map = new mapboxgl.Map({
      container,
      style: "mapbox://styles/mapbox/light-v11",
      center: [10.5, 50.2],
      zoom: 3.7,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: true,
    })
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "bottom-right")
    map.on("load", () => {
      map.addSource("routes", { type: "geojson", data: EMPTY, promoteId: "id" })
      map.addSource("stops", { type: "geojson", data: EMPTY, promoteId: "id" })
      map.addSource("legs", { type: "geojson", data: EMPTY })
      map.addSource("coaches", { type: "geojson", data: EMPTY })
      map.addLayer({
        id: "routes-casing",
        type: "line",
        source: "routes",
        filter: ["==", ["get", "id"], ""],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#E6FF55",
          "line-width": ["interpolate", ["linear"], ["zoom"], 3, 2.2, 8, 3.2, 12, 4.4],
          "line-opacity": 0.95,
        },
      })
      map.addLayer({
        id: "routes-line",
        type: "line",
        source: "routes",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": RESTING_COLOR,
          "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 6, 1.1, 10, 1.8],
          "line-opacity": 0.38,
        },
      })
      map.addLayer({
        id: "legs-casing",
        type: "line",
        source: "legs",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#E6FF55",
          "line-width": ["interpolate", ["linear"], ["zoom"], 3, 2.6, 8, 4],
        },
      })
      map.addLayer({
        id: "legs-line",
        type: "line",
        source: "legs",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": RESTING_COLOR,
          "line-width": ["interpolate", ["linear"], ["zoom"], 3, 1.5, 8, 2.6],
        },
      })
      map.addLayer({
        id: "coaches",
        type: "circle",
        source: "coaches",
        layout: { "circle-sort-key": ["case", ["get", "highlight"], 1, 0] },
        paint: {
          "circle-radius": ["case", ["get", "highlight"], 7, ["interpolate", ["linear"], ["zoom"], 3, 1.6, 8, 3.4]],
          "circle-color": RESTING_COLOR,
          "circle-stroke-width": ["case", ["get", "highlight"], 3, 1],
          "circle-stroke-color": ["case", ["get", "highlight"], "#E6FF55", "#F7F8F6"],
        },
      })
      map.addLayer({
        id: "stops",
        type: "circle",
        source: "stops",
        paint: {
          "circle-radius": ["case", ["==", ["get", "id"], ""], 5, 3],
          "circle-color": ["case", ["==", ["get", "id"], ""], "#E6FF55", "#1A2420"],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#F7F8F6",
        },
      })
      map.on("click", (event: MapMouseEvent) => {
        const stops = map.queryRenderedFeatures(event.point, { layers: ["stops"] })
        const stopId = stops[0]?.properties?.id
        if (typeof stopId === "string" && stopId) {
          onStop.current(stopId)
          return
        }
        const routes = map.queryRenderedFeatures(event.point, { layers: ["routes-line"] })
        const routeId = routes[0]?.properties?.id
        if (typeof routeId === "string" && routeId) onRoute.current(routeId)
      })
      map.on("mousemove", "routes-line", (event: MapMouseEvent) => {
        map.getCanvas().style.cursor = "pointer"
        const name = event.features?.[0]?.properties?.name
        if (typeof name === "string") setHover({ name, x: event.point.x, y: event.point.y })
      })
      map.on("mouseleave", "routes-line", () => {
        map.getCanvas().style.cursor = ""
        setHover(null)
      })
      map.on("mouseenter", "stops", () => {
        map.getCanvas().style.cursor = "pointer"
      })
      map.on("mouseleave", "stops", () => {
        map.getCanvas().style.cursor = ""
      })
      mapRef.current = map
      setReady(true)
    })
    const observer = new ResizeObserver(() => map.resize())
    observer.observe(container)
    return () => {
      observer.disconnect()
      viaRef.current?.remove()
      map.remove()
      mapRef.current = null
      setReady(false)
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const source = map.getSource("routes") as GeoJSONSource | undefined
    if (!network) {
      source?.setData(EMPTY)
      return
    }
    source?.setData({
      type: "FeatureCollection",
      features: network.routes.map((route) => ({
        type: "Feature" as const,
        id: route.id,
        properties: {
          id: route.id,
          name: route.name,
          mode: route.mode,
          agency: route.agency ?? "",
          cc: `,${route.cc},`,
          cities: `,${route.cities.join(",")},`,
        },
        geometry: { type: "LineString" as const, coordinates: route.shape },
      })),
    })
  }, [ready, network])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const parts: FilterSpecification[] = []
    if (!dimNetwork && (vehicle === "bus" || vehicle === "train")) parts.push(["==", ["get", "mode"], vehicle])
    if (!dimNetwork && (vehicle === "flix" || vehicle === "greyhound")) parts.push(["==", ["get", "agency"], vehicle])
    if (!dimNetwork && country) parts.push([">=", ["index-of", `,${country},`, ["get", "cc"]], 0])
    if (!dimNetwork && focusCityId) parts.push([">=", ["index-of", `,${focusCityId},`, ["get", "cities"]], 0])
    const lineFilter: FilterSpecification | null = parts.length ? (["all", ...parts] as FilterSpecification) : null
    map.setFilter("routes-line", lineFilter)
    const picked = selectedRouteId && !dimNetwork ? selectedRouteId : ""
    const hover = !picked && hoverRouteId ? hoverRouteId : ""
    const marked = picked || hover
    const colors = !picked && !dimNetwork ? focusColors : []
    const casing = ["all", ["==", ["get", "id"], marked], ...(lineFilter ? [lineFilter] : [])] as FilterSpecification
    map.setFilter("routes-casing", casing)
    const fallback = RESTING_COLOR
    const pairs = colors.flatMap((item) => [item.id, item.color])
    map.setPaintProperty("routes-line", "line-color", (pairs.length ? ["match", ["get", "id"], ...pairs, fallback] : fallback) as ExpressionSpecification)
    const colored = colors.length ? ["in", ["get", "id"], ["literal", colors.map((item) => item.id)]] : null
    const emphasis = marked ? ["==", ["get", "id"], marked] : null
    map.setPaintProperty(
      "routes-line",
      "line-opacity",
      dimNetwork ? 0.12 : emphasis && colored ? ["case", emphasis, 1, colored, 0.34, 0.1] : emphasis ? ["case", emphasis, 1, 0.1] : colored ? ["case", colored, 0.92, 0.16] : 0.38,
    )
    const widthAt = (hot: number, marked: number, rest: number) =>
      emphasis && colored ? ["case", emphasis, hot, colored, marked, rest] : emphasis ? ["case", emphasis, hot, rest] : colored ? ["case", colored, marked, rest] : rest
    map.setPaintProperty("routes-line", "line-width", [
      "interpolate",
      ["linear"],
      ["zoom"],
      3,
      widthAt(1.8, 1.15, 0.6),
      6,
      widthAt(2.6, 1.7, 1.1),
      10,
      widthAt(3.4, 2.2, 1.8),
    ])
    map.setLayoutProperty(
      "routes-line",
      "line-sort-key",
      emphasis && colored ? ["case", emphasis, 2, colored, 1, 0] : emphasis ? ["case", emphasis, 2, 0] : colored ? ["case", colored, 1, 0] : 0,
    )
  }, [ready, vehicle, country, focusCityId, selectedRouteId, dimNetwork, focusColors, hoverRouteId])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const source = map.getSource("stops") as GeoJSONSource | undefined
    if (!network) {
      source?.setData(EMPTY)
      return
    }
    const route = selectedRouteId ? network.routes.find((item) => item.id === selectedRouteId) : null
    const cityStops = focusCityId ? network.stops.filter((stop) => stop.cityId === focusCityId) : []
    const points = route
      ? route.stops.flatMap((id) => {
          const stop = network.stops.find((item) => item.id === id)
          return stop ? [stop] : []
        })
      : !dimNetwork
        ? cityStops
        : []
    source?.setData({
      type: "FeatureCollection",
      features: points.map((stop) => ({
        type: "Feature" as const,
        id: stop.id,
        properties: { id: stop.id, name: stop.name },
        geometry: { type: "Point" as const, coordinates: [stop.lon, stop.lat] },
      })),
    })
    map.setPaintProperty("stops", "circle-radius", ["case", ["==", ["get", "id"], selectedStopId ?? ""], 5, 3])
    map.setPaintProperty("stops", "circle-color", ["case", ["==", ["get", "id"], selectedStopId ?? ""], "#E6FF55", "#1A2420"])
  }, [ready, network, selectedRouteId, selectedStopId, focusCityId, dimNetwork])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const source = map.getSource("legs") as GeoJSONSource | undefined
    source?.setData({
      type: "FeatureCollection",
      features: (overlay?.lines ?? []).map((line, index) => ({
        type: "Feature" as const,
        properties: { mode: line.mode, agency: line.agency ?? "", id: String(index), color: line.color ?? "" },
        geometry: { type: "LineString" as const, coordinates: line.coords },
      })),
    })
    const colored = (overlay?.lines ?? []).some((line) => line.color)
    map.setPaintProperty(
      "legs-line",
      "line-color",
      (colored
        ? ["case", ["!=", ["get", "color"], ""], ["get", "color"], RESTING_COLOR]
        : RESTING_COLOR) as ExpressionSpecification,
    )
    viaRef.current?.remove()
    viaRef.current = null
    if (overlay?.via) {
      const el = document.createElement("div")
      el.className = "via-mark"
      el.textContent = overlay.via.name
      viaRef.current = new mapboxgl.Marker({ element: el })
        .setLngLat([overlay.via.lon, overlay.via.lat])
        .addTo(map)
    }
  }, [ready, overlay])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const source = map.getSource("coaches") as GeoJSONSource | undefined
    source?.setData({
      type: "FeatureCollection",
      features: coaches.map((coach, index) => ({
        type: "Feature" as const,
        properties: { mode: coach.mode, agency: coach.agency ?? "", id: String(index), highlight: Boolean(coach.highlight) },
        geometry: { type: "Point" as const, coordinates: [coach.lon, coach.lat] },
      })),
    })
  }, [ready, coaches])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !focusBounds) return
    const narrow = window.innerWidth < 721
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    map.resize()
    map.fitBounds(
      [
        [focusBounds[0], focusBounds[1]],
        [focusBounds[2], focusBounds[3]],
      ],
      {
        padding: { top: 56, bottom: sheetOpen && narrow ? 24 : 48, left: 28, right: 28 },
        duration: reduce ? 0 : 650,
        maxZoom: 9,
      },
    )
  }, [ready, focusBounds, sheetOpen])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const key = `${frame}:${region}:${network ? network.feed.start : "empty"}`
    if (framed.current === key) return
    if (frame === 0 && region === "eu") {
      framed.current = key
      return
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const duration = reduce ? 0 : 650
    framed.current = key
    if (region === "us" && network) {
      const bounds = unionBounds(network.routes.map((route) => route.bbox))
      if (bounds) {
        map.resize()
        map.fitBounds(
          [
            [bounds[0], bounds[1]],
            [bounds[2], bounds[3]],
          ],
          { padding: { top: 72, bottom: 48, left: 36, right: 36 }, duration, maxZoom: 4.2 },
        )
        return
      }
    }
    map.easeTo({
      center: region === "us" ? [-98, 39] : [10.5, 50.2],
      zoom: region === "us" ? 3.15 : 3.7,
      duration,
    })
  }, [ready, network, region, frame])

  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="h-full w-full" />
      {hover ? (
        <div
          className="pointer-events-none absolute z-10 font-mono text-[11px] text-[#1a2420]"
          style={{ left: hover.x + 14, top: hover.y + 14, textShadow: "0 0 4px #f7f8f6, 0 0 4px #f7f8f6" }}
        >
          {hover.name}
        </div>
      ) : null}
    </div>
  )
}
