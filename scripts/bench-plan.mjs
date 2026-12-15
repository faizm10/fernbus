import { performance } from "node:perf_hooks"

const pairs = [
  ["IT-roma", "TR-istanbul", "2026-12-15"],
  ["GB-london", "FR-paris", "2026-12-15"],
  ["PT-lisboa", "DE-berlin", "2026-12-15"],
  ["TR-istanbul", "FR-paris", "2026-12-15"],
]

const { planJourney } = await import("../lib/plan.ts")

// Warm load
planJourney(pairs[0][0], pairs[0][1], pairs[0][2])

for (const [origin, dest, date] of pairs) {
  const start = performance.now()
  const result = planJourney(origin, dest, date)
  const ms = Math.round(performance.now() - start)
  const kinds = result.trips.reduce((acc, trip) => {
    acc[trip.kind] = (acc[trip.kind] ?? 0) + 1
    return acc
  }, /** @type {Record<string, number>} */ ({}))
  console.log(`${origin} → ${dest} (${date}): ${ms}ms, ${result.trips.length} trips`, kinds, result.nextDate ? `next ${result.nextDate}` : "")
}