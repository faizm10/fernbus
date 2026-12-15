import type { Agency, Mode, VehicleFilter } from "@/lib/types"

/** Resting FlixBus. Trains and Greyhound have their own inks. */
export const FLIX_INK = "#1F6B3A"
export const GREYHOUND_INK = "#1B4F8A"
export const TRAIN_INK = "#8C3A12"

export function restingColor(route: { mode: Mode; agency?: Agency }) {
  if (route.mode === "train") return TRAIN_INK
  if (route.agency === "greyhound") return GREYHOUND_INK
  return FLIX_INK
}

export function matchesVehicle(route: { mode: Mode; agency?: Agency }, vehicle: VehicleFilter) {
  if (vehicle === "all") return true
  if (vehicle === "flix" || vehicle === "greyhound") return route.agency === vehicle
  return route.mode === vehicle
}

/** Dark enough to read on the light basemap, and distinct from the resting bus and train colors. */
const PALETTE = [
  "#1B4F8A",
  "#8A2E2E",
  "#0E6B6B",
  "#6B2D5B",
  "#8A5A08",
  "#3D4A9A",
  "#0F5C8C",
  "#9A3B4A",
  "#6B3A1F",
  "#4A3F8C",
  "#1F4E79",
  "#7A3E6D",
]

export function colorByRoute(routeIds: string[]): Map<string, string> {
  const colors = new Map<string, string>()
  for (const id of routeIds) {
    if (colors.has(id)) continue
    colors.set(id, PALETTE[colors.size % PALETTE.length]!)
  }
  return colors
}
