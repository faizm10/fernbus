import { scoreMatch } from "./format.ts"
import type { City, Network } from "./types.ts"

export function bestCity(cities: City[], query: string) {
  let best: { city: City; score: number } | null = null
  for (const city of cities) {
    const score = scoreMatch(query, [city.name, ...city.aliases])
    if (score === null) continue
    if (!best || score < best.score || (score === best.score && city.name.length < best.city.name.length)) {
      best = { city, score }
    }
  }
  return best?.city ?? null
}

export function bestCountry(countries: Network["countries"], query: string) {
  let best: { country: Network["countries"][number]; score: number } | null = null
  for (const country of countries) {
    const score = scoreMatch(query, [country.name])
    if (score === null) continue
    if (!best || score < best.score || (score === best.score && country.name.length < best.country.name.length)) {
      best = { country, score }
    }
  }
  return best?.country ?? null
}

/** A city, a country, or neither. A country wins when its name is no longer than the city name, so Italy stays a country. */
export function matchSide(network: Network, query: string) {
  const city = bestCity(network.cities, query)
  const country = bestCountry(network.countries, query)
  const countryWins = Boolean(country && (!city || country.name.length <= city.name.length))
  return { city: city ?? null, country: country ?? null, countryWins }
}

export function planQuery(network: Network, query: string) {
  const parts = query.split(/\s+to\s+/i)
  if (parts.length !== 2) return null
  const from = matchSide(network, parts[0] ?? "")
  const to = matchSide(network, parts[1] ?? "")
  if (!from.countryWins && !to.countryWins && from.city && to.city && from.city.id !== to.city.id) {
    return { kind: "cities" as const, from: from.city, to: to.city }
  }
  if (!from.countryWins && to.countryWins && from.city && to.country) {
    return { kind: "country" as const, from: from.city, country: to.country }
  }
  if (from.countryWins && !to.countryWins && to.city && from.country) {
    return { kind: "country" as const, from: to.city, country: from.country }
  }
  return null
}
