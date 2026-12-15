export function sliceShape(
  shape: [number, number][],
  from: { lon: number; lat: number },
  to: { lon: number; lat: number },
) {
  if (shape.length < 2) return shape
  const start = nearest(shape, from.lon, from.lat)
  const end = nearest(shape, to.lon, to.lat)
  if (start === end) return shape
  const a = Math.min(start, end)
  const b = Math.max(start, end)
  const part = shape.slice(a, b + 1)
  return part.length >= 2 ? part : shape
}

export function boundsOf(coords: [number, number][]) {
  let minLon = Infinity
  let minLat = Infinity
  let maxLon = -Infinity
  let maxLat = -Infinity
  for (const [lon, lat] of coords) {
    minLon = Math.min(minLon, lon)
    minLat = Math.min(minLat, lat)
    maxLon = Math.max(maxLon, lon)
    maxLat = Math.max(maxLat, lat)
  }
  if (!Number.isFinite(minLon)) return null
  return [minLon, minLat, maxLon, maxLat] as [number, number, number, number]
}

export function unionBounds(boxes: [number, number, number, number][]) {
  return boundsOf(boxes.flatMap((box) => [[box[0], box[1]], [box[2], box[3]]] as [number, number][]))
}

export function pointAlong(coords: [number, number][], progress: number): [number, number] | null {
  if (!coords.length) return null
  if (coords.length === 1 || progress <= 0) return coords[0]
  if (progress >= 1) return coords[coords.length - 1]
  const lengths = [0]
  let total = 0
  for (let i = 1; i < coords.length; i++) {
    const dx = (coords[i][0] - coords[i - 1][0]) * Math.cos((((coords[i][1] + coords[i - 1][1]) / 2) * Math.PI) / 180)
    const dy = coords[i][1] - coords[i - 1][1]
    total += Math.hypot(dx, dy)
    lengths.push(total)
  }
  if (total === 0) return coords[0]
  const target = progress * total
  for (let i = 1; i < coords.length; i++) {
    if (lengths[i] < target) continue
    const span = lengths[i] - lengths[i - 1]
    const t = span === 0 ? 0 : (target - lengths[i - 1]) / span
    return [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t]
  }
  return coords[coords.length - 1]
}

function nearest(coords: [number, number][], lon: number, lat: number) {
  let best = 0
  let score = Infinity
  for (let i = 0; i < coords.length; i++) {
    const dx = coords[i][0] - lon
    const dy = coords[i][1] - lat
    const dist = dx * dx + dy * dy
    if (dist < score) {
      score = dist
      best = i
    }
  }
  return best
}

export type Measured = { coords: [number, number][]; lengths: number[]; total: number }

/** Cumulative lengths once, so a moving dot does not re-measure its trace every frame. */
export function measure(coords: [number, number][]): Measured {
  const lengths = [0]
  let total = 0
  for (let i = 1; i < coords.length; i++) {
    const dx = (coords[i][0] - coords[i - 1][0]) * Math.cos((((coords[i][1] + coords[i - 1][1]) / 2) * Math.PI) / 180)
    const dy = coords[i][1] - coords[i - 1][1]
    total += Math.hypot(dx, dy)
    lengths.push(total)
  }
  return { coords, lengths, total }
}

export function pointOn(line: Measured, progress: number): [number, number] | null {
  const { coords, lengths, total } = line
  if (!coords.length) return null
  if (coords.length === 1 || progress <= 0 || total === 0) return coords[0]
  if (progress >= 1) return coords[coords.length - 1]
  const target = progress * total
  let lo = 1
  let hi = coords.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (lengths[mid] < target) lo = mid + 1
    else hi = mid
  }
  const span = lengths[lo] - lengths[lo - 1]
  const t = span === 0 ? 0 : (target - lengths[lo - 1]) / span
  return [coords[lo - 1][0] + (coords[lo][0] - coords[lo - 1][0]) * t, coords[lo - 1][1] + (coords[lo][1] - coords[lo - 1][1]) * t]
}
