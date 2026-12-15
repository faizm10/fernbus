import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { execSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parse } from "csv-parse"
import { DatabaseSync } from "node:sqlite"
import { feature, iso1A2Code } from "@rapideditor/country-coder"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const regionArg = process.argv[2]
if (regionArg && regionArg !== "eu" && regionArg !== "us") {
  console.error("Usage: node scripts/build-network.mjs [eu|us]")
  process.exit(1)
}
const region = regionArg === "us" ? "us" : "eu"
const REGIONS = {
  eu: {
    zip: "gtfs_generic_eu.zip",
    extract: "gtfs",
    url: "https://gtfs.gis.flix.tech/gtfs_generic_eu.zip",
    db: path.join(ROOT, "data", "planner.sqlite"),
    buildDb: path.join(ROOT, "data", "planner.build.sqlite"),
    out: path.join(ROOT, "public", "data", "network.json"),
    cache: path.join(ROOT, "data", "route-cache.json"),
  },
  us: {
    zip: "gtfs_generic_us.zip",
    extract: "gtfs-us",
    url: "https://gtfs.gis.flix.tech/gtfs_generic_us.zip",
    db: path.join(ROOT, "data", "us", "planner.sqlite"),
    buildDb: path.join(ROOT, "data", "us", "planner.build.sqlite"),
    out: path.join(ROOT, "public", "data", "us", "network.json"),
    cache: path.join(ROOT, "data", "us", "route-cache.json"),
  },
}
const REGION = REGIONS[region]
const RAW = path.join(ROOT, "data", "raw")
const ZIP = path.join(RAW, REGION.zip)
const EXTRACT = path.join(RAW, REGION.extract)
const DB_PATH = REGION.db
const OUT = REGION.out
const FEED_URL = REGION.url

const ARTICLE = new Set(["a", "le", "la", "les", "los", "las", "el", "de", "du", "des", "da", "do", "dos", "das", "d"])
const ADJECTIVE = new Set(["bad", "saint", "sankt", "san", "sint", "den", "st", "sainte", "santa", "sao", "the", "new", "ceske", "ceska", "vila", "villa", "novo", "nova", "nowy", "nowa", "novi", "nove", "val", "valle", "ober", "unter", "porto", "gornja", "gornji", "donja", "donji", "velika", "veliki", "velke"])
const CONNECTOR = new Set(["sur", "sous", "de", "du", "d", "di", "da", "do", "am", "an", "ob", "upon", "der", "den", "dos", "das"])
const COMPASS = new Set(["nord", "sud", "south", "north", "west", "ost", "east", "midi", "est", "ouest", "central", "centraal", "centrale"])
const HYPHEN_TAIL = new Set(["nord", "sud", "midi", "est", "ouest", "west", "ost", "south", "north", "east", "centraal", "central", "sbb", "hbf", "hb", "zob"])
const SUFFIXES = [
  "international airport",
  "central bus station",
  "coach station",
  "bus station",
  "bus terminal",
  "fernbusterminal",
  "railway station",
  "train station",
  "busbahnhof",
  "hauptbahnhof",
  "autostazione",
  "flughafen",
  "aeroporto",
  "aeroport",
  "international",
  "bahnhof",
  "station",
  "terminal",
  "flixbus",
  "airport",
  "centraal",
  "centrale",
  "central",
  "dworzec",
  "zentrum",
  "sbb",
  "hbf",
  "bhf",
  "zob",
  "hb",
  "gare",
  "mda",
  "mas",
  "nord",
  "sud",
  "south",
  "north",
  "west",
  "ost",
  "east",
  "midi",
  "est",
  "ouest",
  "port authority",
  "greyhound",
  "transportation center",
  "transit center",
].sort((a, b) => b.length - a.length)

const US_CUT = new Set(["downtown", "midtown", "uptown", "union", "intermodal", "university", "airport", "intl", "int", "international", "regional", "bus", "greyhound", "flixbus", "amtrak", "transit", "garage", "plaza", "depot", "concourse", "arrivals", "terminal", "station", "stop", "center", "centre", "mall", "campus", "northbound", "southbound", "eastbound", "westbound", "metro", "metrolink", "ctr", "trans", "transfer", "hub", "lot", "ride", "facility", "welcome", "travel", "truck", "hall", "inn", "hotel", "casino", "building", "market", "sky", "harbor", "harbour", "pearson", "multimodal", "eastside", "golden", "centro", "tacoma", "visitors", "state", "transportation", "parking", "museum", "railroad", "old", "mass"])
const US_THIRD = new Set(["city", "beach", "falls", "springs", "rapids", "island", "rock", "junction", "marie", "prairie", "grace", "prussia", "alene", "moines", "lucie", "augustine", "christi", "tahoe", "worth", "bend", "haven", "view", "park", "pass", "fe", "cruz", "rouge", "arbor", "plains", "bay", "hill", "point"])
const US_STATE = new Set(["AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC", "AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"])
const US_LINK = new Set(["of", "de", "du", "d", "la", "le", "da", "do", "di", "st", "ste", "saint", "del"])

const CANON = {
  munich: "munchen",
  muenchen: "munchen",
  cologne: "koln",
  koeln: "koln",
  vienna: "wien",
  prague: "praha",
  warsaw: "warszawa",
  rome: "roma",
  milan: "milano",
  venice: "venezia",
  florence: "firenze",
  naples: "napoli",
  turin: "torino",
  genoa: "genova",
  lisbon: "lisboa",
  seville: "sevilla",
  brussels: "bruxelles",
  brussel: "bruxelles",
  antwerp: "antwerpen",
  ghent: "gent",
  "the-hague": "den-haag",
  hague: "den-haag",
  copenhagen: "kobenhavn",
  gothenburg: "goteborg",
  geneva: "geneve",
  zurich: "zurich",
  zuerich: "zurich",
  nuremberg: "nurnberg",
  nuernberg: "nurnberg",
  hanover: "hannover",
  bucharest: "bucuresti",
  bukarest: "bucuresti",
  belgrade: "beograd",
  athens: "athina",
  cracow: "krakow",
  krakau: "krakow",
  lisboa: "lisboa",
  lyon: "lyon",
  marseille: "marseille",
  cologne: "koln",
}

const ALIASES = {
  munchen: ["munich", "muenchen"],
  koln: ["cologne", "koeln"],
  wien: ["vienna"],
  praha: ["prague"],
  warszawa: ["warsaw"],
  roma: ["rome"],
  milano: ["milan"],
  venezia: ["venice"],
  firenze: ["florence"],
  napoli: ["naples"],
  torino: ["turin"],
  genova: ["genoa"],
  lisboa: ["lisbon"],
  sevilla: ["seville"],
  bruxelles: ["brussels", "brussel"],
  antwerpen: ["antwerp"],
  gent: ["ghent"],
  "den-haag": ["the hague", "hague"],
  kobenhavn: ["copenhagen"],
  goteborg: ["gothenburg"],
  geneve: ["geneva"],
  zurich: ["zurich", "zuerich"],
  nurnberg: ["nuremberg", "nuernberg"],
  hannover: ["hanover"],
  bucuresti: ["bucharest", "bukarest"],
  beograd: ["belgrade"],
  athina: ["athens"],
  krakow: ["cracow", "krakau"],
  "frankfurt-am-main": ["frankfurt", "frankfurt am main"],
  "frankfurt-oder": ["frankfurt oder", "frankfurt (oder)"],
  gdansk: ["danzig"],
  wroclaw: ["breslau"],
  ljubljana: ["ljubljana"],
  bratislava: ["bratislava"],
  budapest: ["budapest"],
  sofia: ["sofia"],
  zagreb: ["zagreb"],
  stockholm: ["stockholm"],
  oslo: ["oslo"],
  helsinki: ["helsinki"],
  tallinn: ["tallinn"],
  riga: ["riga"],
  vilnius: ["vilnius"],
  dublin: ["dublin"],
  edinburgh: ["edinburgh"],
  london: ["london"],
  manchester: ["manchester"],
  basel: ["basle"],
  bern: ["berne"],
  lyon: ["lyons"],
  marseille: ["marseilles"],
  toulouse: ["toulouse"],
  bordeaux: ["bordeaux"],
  strasbourg: ["strasbourg"],
  nice: ["nice"],
  nantes: ["nantes"],
  lille: ["lille"],
  madrid: ["madrid"],
  barcelona: ["barcelona"],
  valencia: ["valencia"],
  bilbao: ["bilbao"],
  malaga: ["malaga"],
  porto: ["oporto"],
  bologna: ["bologna"],
  amsterdam: ["amsterdam"],
  rotterdam: ["rotterdam"],
  utrecht: ["utrecht"],
  eindhoven: ["eindhoven"],
  berlin: ["berlin"],
  hamburg: ["hamburg"],
  leipzig: ["leipzig"],
  dresden: ["dresden"],
  stuttgart: ["stuttgart"],
  dortmund: ["dortmund"],
  essen: ["essen"],
  bremen: ["bremen"],
  dusseldorf: ["dusseldorf"],
  poznan: ["poznan"],
  katowice: ["katowice"],
  lodz: ["lodz"],
  thessaloniki: ["salonica"],
  "cluj-napoca": ["cluj", "cluj napoca"],
  luxembourg: ["luxembourg"],
}

function fold(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
}

function germanFold(value) {
  return fold(value.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss"))
}

function slug(value) {
  const base = fold(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  if (region === "us") return base
  return CANON[base] || base
}

function km(aLat, aLon, bLat, bLon) {
  const r = 6371
  const dLat = ((bLat - aLat) * Math.PI) / 180
  const dLon = ((bLon - aLon) * Math.PI) / 180
  const la1 = (aLat * Math.PI) / 180
  const la2 = (bLat * Math.PI) / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)))
}

function round5(n) {
  return Math.round(n * 1e5) / 1e5
}

function parseClock(value) {
  if (!value) return null
  const [h, m] = value.split(":")
  const hour = Number(h)
  const minute = Number(m)
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null
  return hour * 60 + minute
}

function ymdToIso(ymd) {
  if (!ymd || ymd.length < 8) return null
  return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`
}

function isoToUtc(iso) {
  const [y, m, d] = iso.split("-").map(Number)
  return Date.UTC(y, m - 1, d)
}

function utcToIso(ms) {
  return new Date(ms).toISOString().slice(0, 10)
}

function norm(row) {
  const out = {}
  for (const [key, value] of Object.entries(row)) {
    out[key.trim().toLowerCase()] = typeof value === "string" ? value.trim() : value
  }
  return out
}

function namedPlace(display, stemSlug) {
  return { display, slug: stemSlug, cleaned: display }
}

function usToken(value) {
  return fold(value).replace(/\./g, "")
}

function usCityTokens(tokens) {
  const words = tokens.filter((word) => /[a-z0-9]/i.test(word))
  if (!words.length) return tokens.slice(0, 1)
  const lead = usToken(words[0])
  if ((lead === "downtown" || lead === "midtown" || lead === "uptown") && words.length > 1) words.shift()
  if (lead === "city" && usToken(words[1] || "") === "of") words.splice(0, 2)
  const cut = words.findIndex((word, index) => {
    if (index === 0) return false
    const token = usToken(word)
    if (token === "station" && index === 1 && usToken(words[0]) === "college") return false
    return US_CUT.has(token) || /\d/.test(word)
  })
  const kept = cut > 0 ? words.slice(0, cut) : words.slice()
  const compassAt = kept.findIndex((word, index) => index > 0 && COMPASS.has(usToken(word)))
  if (compassAt > 0) kept.splice(compassAt)
  const last = kept[kept.length - 1]
  if (kept.length > 1 && /^[A-Z]{2}$/.test(last) && US_STATE.has(last)) kept.pop()
  const head = usToken(kept[0] || "")
  if ((head === "queens" || head === "brooklyn" || head === "bronx") && kept.length > 1) return [kept[0]]
  if (kept.length >= 3) {
    const first = usToken(kept[0])
    const second = usToken(kept[1])
    const third = usToken(kept[2])
    const saintly = first === "san" || first === "santa" || first === "santo" || first === "saint"
    if (US_LINK.has(second) || ARTICLE.has(second) || US_THIRD.has(third) || saintly) {
      let end = 3
      while (end < kept.length && end < 6) {
        const prev = usToken(kept[end - 1])
        if (US_LINK.has(prev) || ARTICLE.has(prev)) end += 1
        else break
      }
      return kept.slice(0, end)
    }
    return kept.slice(0, 2)
  }
  return kept
}

function usStem(base) {
  const flat = fold(base).replace(/[.]/g, "").replace(/\s+/g, " ")
  if (/^(nyc|new york)\b/.test(flat)) return namedPlace("New York", "new-york")
  if (flat === "la" || flat.startsWith("los angeles")) return namedPlace("Los Angeles", "los-angeles")
  if (flat === "sf" || flat.startsWith("san francisco")) return namedPlace("San Francisco", "san-francisco")
  if (flat === "dc" || flat.startsWith("washington dc")) return namedPlace("Washington", "washington")
  if (flat.startsWith("phoenix glendale")) return namedPlace("Glendale", "glendale")
  if (flat.startsWith("boston manchester")) return namedPlace("Manchester", "manchester")
  const tokens = base.split(/\s+/).filter(Boolean)
  if (!tokens.length) return namedPlace(base, slug(base))
  const display = usCityTokens(tokens).join(" ")
  const stemSlug = slug(display)
  if (stemSlug === "nyc" || stemSlug === "new-york-city") return namedPlace("New York", "new-york")
  if (stemSlug === "la" || stemSlug === "l-a") return namedPlace("Los Angeles", "los-angeles")
  if (stemSlug === "sf" || stemSlug === "s-f") return namedPlace("San Francisco", "san-francisco")
  if (stemSlug === "dc" || stemSlug === "d-c" || stemSlug === "washington-dc" || stemSlug === "washington-d-c") {
    return namedPlace("Washington", "washington")
  }
  return namedPlace(display, stemSlug || slug(base))
}

function cityStem(name) {
  const raw = name.trim()
  if (/frankfurt/i.test(raw) && /oder/i.test(raw)) {
    return { display: "Frankfurt (Oder)", slug: "frankfurt-oder", cleaned: "Frankfurt (Oder)" }
  }
  if (/frankfurt/i.test(raw) && /main/i.test(raw)) {
    return { display: "Frankfurt am Main", slug: "frankfurt-am-main", cleaned: "Frankfurt am Main" }
  }

  let qual = ""
  const paren = raw.match(/\(([^)]+)\)/)
  if (paren && /^(main|oder|saale|westfalen)$/i.test(paren[1].trim())) {
    qual = paren[1].trim()
  }

  let base = raw.replace(/\([^)]*\)/g, " ").replace(/[,/|].*$/, " ").replace(/\s+/g, " ").trim()
  if (region === "us") {
    base = base.replace(/\bFt\.?\b/g, "Fort").replace(/\bpark\s*(&|and)\s*ride\b/ig, " ").replace(/\s+/g, " ").trim()
    if (fold(base) === "college station") return namedPlace("College Station", "college-station")
  }
  const hyphen = base.match(/^([A-Za-zÀ-ÿ'’]+)-([A-Za-zÀ-ÿ'’]+)$/)
  if (hyphen && HYPHEN_TAIL.has(fold(hyphen[2]))) base = hyphen[1]

  let lower = fold(base)
  let guard = 0
  while (guard++ < 6) {
    const hit = SUFFIXES.find((suffix) => lower.endsWith(` ${suffix}`) || lower === suffix)
    if (!hit) break
    const next = base.slice(0, base.length - hit.length).trim()
    if (region === "us" && hit === "station" && fold(next) === "college") break
    const nextLower = fold(next)
    if (!next || next.length < 3 || COMPASS.has(nextLower)) break
    base = next
    lower = nextLower
  }

  if (region === "us") return usStem(base)

  const tokens = base.split(/\s+/).filter(Boolean)
  if (!tokens.length) return { display: raw, slug: slug(raw), cleaned: raw }
  let count = 1
  const first = fold(tokens[0]).replace(/\./g, "")
  if ((ARTICLE.has(first) || ADJECTIVE.has(first)) && tokens.length > 1) {
    count = Math.min(tokens.length, 3)
    const second = fold(tokens[1] || "")
    const third = fold(tokens[2] || "")
    if (CONNECTOR.has(second) || CONNECTOR.has(third)) count = Math.min(tokens.length, 4)
  }
  if (first === "aix" && tokens.length >= 3) count = 3
  if (first === "cluj" && tokens[1] && fold(tokens[1]).startsWith("napoca")) count = 2
  if ((first === "ceske" || first === "ceska") && tokens[1]) count = 2
  const display = tokens.slice(0, count).join(" ")
  const stemSlug = slug(`${display}${qual ? ` ${qual}` : ""}`)
  const label = qual && !/frankfurt/i.test(display) ? `${display} (${qual})` : display
  return { display: label, slug: stemSlug || slug(raw), cleaned: base }
}

function perpSq(point, start, end) {
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const len = dx * dx + dy * dy
  if (len === 0) {
    const px = point[0] - start[0]
    const py = point[1] - start[1]
    return px * px + py * py
  }
  let t = ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / len
  t = Math.max(0, Math.min(1, t))
  const px = point[0] - (start[0] + t * dx)
  const py = point[1] - (start[1] + t * dy)
  return px * px + py * py
}

function simplify(points, epsilon) {
  if (points.length < 3) return points
  const limit = epsilon * epsilon
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [start, end] = stack.pop()
    let max = 0
    let index = -1
    for (let i = start + 1; i < end; i++) {
      const dist = perpSq(points[i], points[start], points[end])
      if (dist > max) {
        max = dist
        index = i
      }
    }
    if (index !== -1 && max > limit) {
      keep[index] = 1
      stack.push([start, index], [index, end])
    }
  }
  const out = []
  for (let i = 0; i < points.length; i++) if (keep[i]) out.push(points[i])
  return out
}

function simplifyCap(points) {
  let epsilon = 0.002
  let out = simplify(points, epsilon)
  while (out.length > 320 && epsilon < 0.02) {
    epsilon *= 1.6
    out = simplify(points, epsilon)
  }
  if (out.length > 480) {
    const step = Math.ceil(out.length / 480)
    out = out.filter((_, index) => index % step === 0 || index === out.length - 1)
  }
  return out.map(([lon, lat]) => [round5(lon), round5(lat)])
}

function mapboxToken() {
  if (process.env.NEXT_PUBLIC_MAPBOX_TOKEN) return process.env.NEXT_PUBLIC_MAPBOX_TOKEN.trim()
  const file = path.join(ROOT, ".env.local")
  if (!existsSync(file)) return ""
  const match = readFileSync(file, "utf8").match(/^NEXT_PUBLIC_MAPBOX_TOKEN=(.*)$/m)
  return match ? match[1].trim().replace(/^["']|["']$/g, "") : ""
}

function nearestIndex(coords, lon, lat, maxKm) {
  let best = -1
  let bestD = maxKm
  const stride = coords.length > 900 ? 5 : 1
  for (let i = 0; i < coords.length; i += stride) {
    const d = km(lat, lon, coords[i][1], coords[i][0])
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  if (best < 0) return -1
  const from = Math.max(0, best - stride)
  const to = Math.min(coords.length - 1, best + stride)
  for (let i = from; i <= to; i++) {
    const d = km(lat, lon, coords[i][1], coords[i][0])
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

function orderedHits(coords, stops) {
  let cursor = 0
  let hits = 0
  const index = []
  for (const [lon, lat] of stops) {
    let best = -1
    let bestD = 2.5
    const stride = coords.length > 900 ? 5 : 1
    for (let i = cursor; i < coords.length; i += stride) {
      const d = km(lat, lon, coords[i][1], coords[i][0])
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    if (best >= 0) {
      const from = Math.max(cursor, best - stride)
      const to = Math.min(coords.length - 1, best + stride)
      for (let i = from; i <= to; i++) {
        const d = km(lat, lon, coords[i][1], coords[i][0])
        if (d < bestD) {
          bestD = d
          best = i
        }
      }
    }
    index.push(best)
    if (best >= 0) {
      hits += 1
      cursor = best
    }
  }
  return { hits, index }
}

function tracePieces(shape, stops) {
  const located = shape?.length ? stops.map(([lon, lat]) => nearestIndex(shape, lon, lat, 2.5)) : stops.map(() => -1)
  const pieces = []
  let i = 0
  while (i < stops.length - 1) {
    const a = located[i]
    const b = located[i + 1]
    if (shape && a >= 0 && b > a) {
      const slice = shape.slice(a, b + 1)
      const prev = pieces[pieces.length - 1]
      if (prev?.kind === "line") prev.coords.push(...slice.slice(1))
      else pieces.push({ kind: "line", coords: slice.slice() })
      i += 1
      continue
    }
    const gap = [stops[i]]
    i += 1
    while (i < stops.length - 1 && !(located[i] >= 0 && located[i + 1] > located[i])) {
      gap.push(stops[i])
      i += 1
    }
    gap.push(stops[i])
    pieces.push({ kind: "gap", coords: gap })
  }
  return pieces
}

function breakChords(coords, maxKm) {
  const pieces = []
  let i = 0
  while (i < coords.length - 1) {
    const hop = km(coords[i][1], coords[i][0], coords[i + 1][1], coords[i + 1][0])
    if (hop <= maxKm) {
      const run = [coords[i]]
      while (i < coords.length - 1 && km(coords[i][1], coords[i][0], coords[i + 1][1], coords[i + 1][0]) <= maxKm) {
        i += 1
        run.push(coords[i])
      }
      pieces.push({ kind: "line", coords: run })
      continue
    }
    const gap = [coords[i]]
    while (i < coords.length - 1 && km(coords[i][1], coords[i][0], coords[i + 1][1], coords[i + 1][0]) > maxKm) {
      i += 1
      gap.push(coords[i])
    }
    pieces.push({ kind: "gap", coords: gap })
  }
  return pieces
}

function dedupeLine(coords) {
  const out = []
  for (const point of coords) {
    const prev = out[out.length - 1]
    if (prev && prev[0] === point[0] && prev[1] === point[1]) continue
    out.push(point)
  }
  return out
}

async function drivingLeg(token, cache, waypoints) {
  const key = waypoints.map(([lon, lat]) => `${lon.toFixed(4)},${lat.toFixed(4)}`).join(";")
  if (cache[key]) return cache[key]
  const line = []
  for (let start = 0; start < waypoints.length - 1; ) {
    const end = Math.min(waypoints.length, start + 24)
    const slice = waypoints.slice(start, end)
    const path = slice.map(([lon, lat]) => `${lon},${lat}`).join(";")
    const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${path}?alternatives=false&geometries=geojson&overview=full&access_token=${token}`
    let body = null
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch(url)
      if (response.ok) {
        body = await response.json()
        break
      }
      if (response.status !== 429) break
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)))
    }
    const coords = body?.routes?.[0]?.geometry?.coordinates
    if (!coords?.length) return null
    if (line.length) coords.shift()
    line.push(...coords.map(([lon, lat]) => [round5(lon), round5(lat)]))
    if (end === waypoints.length) break
    start = end - 1
  }
  cache[key] = line
  return line
}

function findGtfsDir(root) {
  if (!existsSync(root)) return null
  const stack = [root]
  while (stack.length) {
    const dir = stack.pop()
    const entries = readdirSync(dir, { withFileTypes: true })
    if (entries.some((entry) => entry.isFile() && entry.name.toLowerCase() === "routes.txt")) return dir
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name !== "__MACOSX") stack.push(path.join(dir, entry.name))
    }
  }
  return null
}

function resolveFile(dir, name) {
  const hit = readdirSync(dir).find((file) => file.toLowerCase() === name.toLowerCase())
  return hit ? path.join(dir, hit) : null
}

function streamRows(file) {
  return createReadStream(file).pipe(parse({
    columns: true,
    skip_empty_lines: true,
    bom: true,
    relax_column_count: true,
    relax_quotes: true,
    trim: true,
  }))
}

async function download() {
  mkdirSync(RAW, { recursive: true })
  if (!existsSync(ZIP) || statSync(ZIP).size < 1_000_000) {
    console.log("downloading", FEED_URL)
    const response = await fetch(FEED_URL, { headers: { "User-Agent": "europe-coach-map/0.1" } })
    if (!response.ok || !response.body) throw new Error(`Download failed (${response.status})`)
    await pipeline(Readable.fromWeb(response.body), createWriteStream(ZIP))
  } else {
    console.log("using cached zip")
  }
  if (!findGtfsDir(EXTRACT)) {
    mkdirSync(EXTRACT, { recursive: true })
    console.log("unzipping")
    execSync(`unzip -o -q ${JSON.stringify(ZIP)} -d ${JSON.stringify(EXTRACT)}`, { stdio: "inherit" })
  }
  const dir = findGtfsDir(EXTRACT)
  if (!dir) throw new Error("routes.txt was not in the FlixBus zip")
  return dir
}

function agencyKey(name) {
  const folded = fold(name)
  if (folded.includes("greyhound")) return "greyhound"
  if (folded.includes("flix")) return "flix"
  return ""
}

function modeOf(routeType, label, agency = "") {
  if (agency === "greyhound") return "bus"
  if (region === "us" && agency === "flix") return "bus"
  const type = Number(routeType)
  if (type === 2 || (type >= 100 && type < 200)) return "train"
  if (/train|rail/i.test(label) && type !== 3) return "train"
  return "bus"
}

function setBit(bits, index) {
  if (index < 0 || index >> 3 >= bits.length) return
  bits[index >> 3] |= 1 << (index & 7)
}

function hasBit(bits, index) {
  if (index < 0 || index >> 3 >= bits.length) return false
  return (bits[index >> 3] & (1 << (index & 7))) !== 0
}

function median(values) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

async function main() {
  console.log("region", region)
  const dir = await download()
  const file = (name) => {
    const found = resolveFile(dir, name)
    if (!found) throw new Error(`Missing ${name}`)
    return found
  }
  const optional = (name) => resolveFile(dir, name)

  const agencies = new Map()
  const agencyFile = optional("agency.txt")
  if (agencyFile) {
    for await (const row of streamRows(agencyFile)) {
      const rec = norm(row)
      agencies.set(rec.agency_id || "", rec.agency_name || "")
    }
  }

  const routes = new Map()
  for await (const row of streamRows(file("routes.txt"))) {
    const rec = norm(row)
    const agencyName = agencies.get(rec.agency_id || "") || ""
    const agency = agencyKey(`${rec.agency_id || ""} ${agencyName}`)
    const name = (rec.route_long_name || rec.route_short_name || rec.route_id).replace(/\s+/g, " ")
    routes.set(rec.route_id, {
      id: rec.route_id,
      name,
      mode: modeOf(rec.route_type, `${agencyName} ${name}`, agency),
      agency,
    })
  }
  console.log("routes", routes.size)
  if (region === "us") {
    const tally = { flix: 0, greyhound: 0, other: 0 }
    for (const route of routes.values()) {
      if (route.agency === "flix" || route.agency === "greyhound") tally[route.agency] += 1
      else {
        tally.other += 1
        console.warn("unknown agency", route.id, route.agency)
      }
      if (route.agency === "greyhound" && route.mode !== "bus") console.warn("greyhound marked", route.mode, route.id)
    }
    console.log("agencies", tally)
  }

  const countryNames = new Map()
  const stops = new Map()
  let samples = 0
  console.log("sample stops:")
  for await (const row of streamRows(file("stops.txt"))) {
    const rec = norm(row)
    const lat = Number(rec.stop_lat)
    const lon = Number(rec.stop_lon)
    if (!rec.stop_id || Number.isNaN(lat) || Number.isNaN(lon)) continue
    const code = iso1A2Code([lon, lat]) || "XX"
    if (!countryNames.has(code)) {
      const named = code === "XX" ? null : feature(code)
      const official = named?.properties?.nameEn || (code === "XX" ? "Unknown" : code)
      countryNames.set(code, official.replace(/^Kingdom of (the )?/, ""))
    }
    const stem = cityStem(rec.stop_name || rec.stop_id)
    stops.set(rec.stop_id, {
      id: rec.stop_id,
      name: rec.stop_name || rec.stop_id,
      lat,
      lon,
      country: code,
      stem,
    })
    if (samples < 12) {
      console.log(" ", rec.stop_name, "=>", stem.display)
      samples++
    }
  }
  console.log("stops", stops.size)

  const groups = new Map()
  for (const stop of stops.values()) {
    const key = `${stop.country}:${stop.stem.slug || slug(stop.name)}`
    const list = groups.get(key) || []
    list.push(stop)
    groups.set(key, list)
  }

  const cities = []
  const stopCity = new Map()
  for (const [key, members] of groups) {
    const [country, stemSlug] = key.split(":")
    const pieces = splitIfWide(members)
    pieces.forEach((piece, index) => {
      const id = index === 0 ? `${country}-${stemSlug}` : `${country}-${stemSlug}-${index + 1}`
      const names = new Map()
      let lat = 0
      let lon = 0
      for (const stop of piece) {
        names.set(stop.stem.cleaned || stop.stem.display, (names.get(stop.stem.cleaned || stop.stem.display) || 0) + 1)
        lat += stop.lat
        lon += stop.lon
        stopCity.set(stop.id, id)
      }
      const display = region === "us"
        ? usPlaceLabel(piece)
        : placeLabel(piece, [...names.entries()].sort((a, b) => b[1] - a[1]))
      const alias = new Set(ALIASES[stemSlug] || [])
      if (region === "us") {
        const extras = {
          "new-york": ["nyc", "new york city"],
          "los-angeles": ["la"],
          "san-francisco": ["sf"],
          washington: ["dc", "washington dc"],
        }[stemSlug] || []
        const nearDc = km(lat / piece.length, lon / piece.length, 38.9072, -77.0369) < 40
        for (const extra of extras) {
          if (stemSlug === "washington" && !nearDc) continue
          alias.add(extra)
        }
      }
      alias.add(fold(display))
      alias.add(germanFold(display))
      const hyphen = display.split("-")[0]
      if (hyphen && hyphen !== display) alias.add(fold(hyphen))
      alias.delete(display.toLowerCase())
      cities.push({
        id,
        name: display,
        country,
        lat: round5(lat / piece.length),
        lon: round5(lon / piece.length),
        aliases: [...alias].filter(Boolean),
      })
    })
  }
  console.log("cities", cities.length)
  const cityById = new Map(cities.map((city) => [city.id, city]))
  const top = [...groups.entries()]
    .map(([key, members]) => ({ key, n: members.length, name: members[0].stem.display }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 15)
  console.log("largest city clusters", top.map((item) => `${item.name}:${item.n}`).join(", "))

  const trips = new Map()
  for await (const row of streamRows(file("trips.txt"))) {
    const rec = norm(row)
    if (!rec.trip_id || !routes.has(rec.route_id)) continue
    trips.set(rec.trip_id, {
      routeId: rec.route_id,
      serviceId: rec.service_id || "",
      shapeId: rec.shape_id || "",
    })
  }
  console.log("trips", trips.size)

  let feedStart = null
  let feedEnd = null
  let publisher = "FlixMobility Tech GmbH"
  const info = optional("feed_info.txt")
  if (info) {
    for await (const row of streamRows(info)) {
      const rec = norm(row)
      feedStart = ymdToIso(rec.feed_start_date) || feedStart
      feedEnd = ymdToIso(rec.feed_end_date) || feedEnd
      publisher = rec.feed_publisher_name || publisher
      break
    }
  }

  const calendars = new Map()
  const calendarFile = optional("calendar.txt")
  if (calendarFile) {
    for await (const row of streamRows(calendarFile)) {
      const rec = norm(row)
      const start = ymdToIso(rec.start_date)
      const end = ymdToIso(rec.end_date)
      if (!rec.service_id || !start || !end) continue
      calendars.set(rec.service_id, {
        days: [rec.monday, rec.tuesday, rec.wednesday, rec.thursday, rec.friday, rec.saturday, rec.sunday].map((flag) => flag === "1"),
        start,
        end,
      })
      if (!feedStart || start < feedStart) feedStart = start
      if (!feedEnd || end > feedEnd) feedEnd = end
    }
  }

  const exceptions = new Map()
  const datesFile = optional("calendar_dates.txt")
  if (datesFile) {
    for await (const row of streamRows(datesFile)) {
      const rec = norm(row)
      const iso = ymdToIso(rec.date)
      if (!rec.service_id || !iso) continue
      const list = exceptions.get(rec.service_id) || []
      list.push({ iso, add: rec.exception_type === "1" })
      exceptions.set(rec.service_id, list)
      if (!feedStart || iso < feedStart) feedStart = iso
      if (!feedEnd || iso > feedEnd) feedEnd = iso
    }
  }
  if (!feedStart || !feedEnd) throw new Error("The feed has no service dates")
  const span = Math.round((isoToUtc(feedEnd) - isoToUtc(feedStart)) / 86400000)
  if (span < 0 || span > 420) throw new Error(`Unexpected feed window ${feedStart} to ${feedEnd}`)
  const dayCount = span + 1
  console.log("feed", feedStart, feedEnd, publisher)

  const serviceIds = new Set([...calendars.keys(), ...exceptions.keys()])
  const services = new Map()
  const serviceWeekdays = new Map()
  const serviceWeekends = new Map()
  const startMs = isoToUtc(feedStart)
  const startDow = new Date(startMs).getUTCDay()
  for (const serviceId of serviceIds) {
    const bits = new Uint8Array(Math.ceil(dayCount / 8))
    const calendar = calendars.get(serviceId)
    if (calendar) {
      const from = Math.max(0, Math.round((isoToUtc(calendar.start) - startMs) / 86400000))
      const to = Math.min(dayCount - 1, Math.round((isoToUtc(calendar.end) - startMs) / 86400000))
      for (let index = from; index <= to; index++) {
        const dow = (startDow + index) % 7
        const mondayIndex = dow === 0 ? 6 : dow - 1
        if (calendar.days[mondayIndex]) setBit(bits, index)
      }
    }
    for (const exception of exceptions.get(serviceId) || []) {
      const index = Math.round((isoToUtc(exception.iso) - startMs) / 86400000)
      if (index < 0 || index >= dayCount) continue
      if (exception.add) setBit(bits, index)
      else if (index >> 3 < bits.length) bits[index >> 3] &= ~(1 << (index & 7))
    }
    services.set(serviceId, bits)
    const weekdays = []
    const weekends = []
    for (let index = 0; index < dayCount; index++) {
      if (!hasBit(bits, index)) continue
      const dow = (startDow + index) % 7
      if (dow >= 1 && dow <= 5) weekdays.push(index)
      else weekends.push(index)
    }
    if (weekdays.length) serviceWeekdays.set(serviceId, weekdays)
    if (weekends.length) serviceWeekends.set(serviceId, weekends)
  }
  console.log("services", services.size)

  const shapeLen = new Map()
  const shapesFile = optional("shapes.txt")
  if (shapesFile) {
    let seen = 0
    for await (const row of streamRows(shapesFile)) {
      const rec = norm(row)
      const lat = Number(rec.shape_pt_lat)
      const lon = Number(rec.shape_pt_lon)
      if (!rec.shape_id || Number.isNaN(lat) || Number.isNaN(lon)) continue
      const stat = shapeLen.get(rec.shape_id) || { len: 0, lat, lon, n: 0 }
      if (stat.n > 0) stat.len += km(stat.lat, stat.lon, lat, lon)
      stat.lat = lat
      stat.lon = lon
      stat.n++
      shapeLen.set(rec.shape_id, stat)
      if (++seen % 1_000_000 === 0) console.log(" shape points", seen)
    }
    console.log("shapes", shapeLen.size)
  }

  const shapeToRoute = new Map()
  for (const trip of trips.values()) {
    if (trip.shapeId) shapeToRoute.set(trip.shapeId, trip.routeId)
  }

  const buildDb = REGION.buildDb
  mkdirSync(path.dirname(buildDb), { recursive: true })
  rmSync(buildDb, { force: true })
  const db = new DatabaseSync(buildDb)
  db.exec("PRAGMA journal_mode = OFF")
  db.exec("PRAGMA synchronous = OFF")
  db.exec("PRAGMA temp_store = MEMORY")
  db.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE routes (id TEXT PRIMARY KEY, name TEXT, mode TEXT);
    CREATE TABLE cities (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE services (service_id TEXT PRIMARY KEY, bits BLOB);
    CREATE TABLE trips (id INTEGER PRIMARY KEY, route_id TEXT, service_id TEXT);
    CREATE TABLE calls (
      trip_id INTEGER,
      seq INTEGER,
      city_id TEXT,
      arr_min INTEGER,
      dep_min INTEGER
    );
    CREATE TABLE legs (
      trip_id INTEGER,
      route_id TEXT,
      service_id TEXT,
      from_city TEXT,
      to_city TEXT,
      dep_min INTEGER,
      arr_min INTEGER
    );
    CREATE TABLE raw_times (
      trip_id TEXT,
      seq INTEGER,
      stop_id TEXT,
      arr INTEGER,
      dep INTEGER
    );
  `)
  const insertRoute = db.prepare("INSERT INTO routes (id, name, mode) VALUES (?, ?, ?)")
  const insertCity = db.prepare("INSERT INTO cities (id, name) VALUES (?, ?)")
  const insertService = db.prepare("INSERT INTO services (service_id, bits) VALUES (?, ?)")
  const insertRaw = db.prepare("INSERT INTO raw_times (trip_id, seq, stop_id, arr, dep) VALUES (?, ?, ?, ?, ?)")
  db.exec("BEGIN")
  for (const route of routes.values()) insertRoute.run(route.id, route.name, route.mode)
  for (const city of cities) insertCity.run(city.id, city.name)
  for (const [serviceId, bits] of services) insertService.run(serviceId, bits)
  db.exec("COMMIT")

  let rawCount = 0
  db.exec("BEGIN")
  for await (const row of streamRows(file("stop_times.txt"))) {
    const rec = norm(row)
    if (!trips.has(rec.trip_id) || !stopCity.has(rec.stop_id)) continue
    const arr = parseClock(rec.arrival_time)
    const dep = parseClock(rec.departure_time)
    if (arr == null && dep == null) continue
    insertRaw.run(rec.trip_id, Number(rec.stop_sequence || 0), rec.stop_id, arr ?? dep, dep ?? arr)
    if (++rawCount % 250000 === 0) {
      db.exec("COMMIT")
      db.exec("BEGIN")
      console.log(" stop_times", rawCount)
    }
  }
  db.exec("COMMIT")
  console.log("stop_times", rawCount)
  db.exec("CREATE INDEX idx_raw_trip ON raw_times(trip_id, seq)")

  const insertTrip = db.prepare("INSERT INTO trips (id, route_id, service_id) VALUES (?, ?, ?)")
  const insertCall = db.prepare("INSERT INTO calls (trip_id, seq, city_id, arr_min, dep_min) VALUES (?, ?, ?, ?, ?)")
  const insertLeg = db.prepare("INSERT INTO legs (trip_id, route_id, service_id, from_city, to_city, dep_min, arr_min) VALUES (?, ?, ?, ?, ?, ?, ?)")
  const bestStops = new Map()
  const routeStats = new Map()
  let tripSeq = 0
  let currentId = null
  let currentStops = []
  let currentTimes = []

  const flush = () => {
    if (!currentId) return
    const meta = trips.get(currentId)
    currentId = null
    if (!meta) return
    const previous = bestStops.get(meta.routeId)
    if (!previous || currentStops.length > previous.length) bestStops.set(meta.routeId, currentStops.slice())

    const calls = []
    for (const time of currentTimes) {
      const cityId = stopCity.get(time.stopId)
      if (!cityId) continue
      const prev = calls[calls.length - 1]
      if (prev && prev.cityId === cityId) {
        prev.dep = time.dep
      } else {
        calls.push({ cityId, arr: time.arr, dep: time.dep })
      }
    }
    if (calls.length < 2) return
    const id = ++tripSeq
    insertTrip.run(id, meta.routeId, meta.serviceId)
    calls.forEach((call, index) => insertCall.run(id, index, call.cityId, call.arr, call.dep))
    for (let index = 0; index < calls.length - 1; index++) {
      const from = calls[index]
      const to = calls[index + 1]
      if (to.arr <= from.dep) continue
      insertLeg.run(id, meta.routeId, meta.serviceId, from.cityId, to.cityId, from.dep, to.arr)
    }
    const bump = (table, kind) => {
      const days = table.get(meta.serviceId)
      if (!days) return
      const stat = routeStats.get(meta.routeId) || { weekday: new Map(), weekend: new Map(), first: null, last: null, firstWeekend: null, lastWeekend: null }
      const dep = calls[0].dep
      if (kind === "weekday") {
        stat.first = stat.first == null ? dep : Math.min(stat.first, dep)
        stat.last = stat.last == null ? dep : Math.max(stat.last, dep)
        for (const day of days) stat.weekday.set(day, (stat.weekday.get(day) || 0) + 1)
      } else {
        stat.firstWeekend = stat.firstWeekend == null ? dep : Math.min(stat.firstWeekend, dep)
        stat.lastWeekend = stat.lastWeekend == null ? dep : Math.max(stat.lastWeekend, dep)
        for (const day of days) stat.weekend.set(day, (stat.weekend.get(day) || 0) + 1)
      }
      routeStats.set(meta.routeId, stat)
    }
    bump(serviceWeekdays, "weekday")
    bump(serviceWeekends, "weekend")
  }

  db.exec("BEGIN")
  for (const row of db.prepare("SELECT trip_id, seq, stop_id, arr, dep FROM raw_times ORDER BY trip_id, seq").iterate()) {
    if (row.trip_id !== currentId) {
      flush()
      currentId = row.trip_id
      currentStops = []
      currentTimes = []
      if (tripSeq > 0 && tripSeq % 20000 === 0) console.log(" packed trips", tripSeq)
    }
    currentStops.push(row.stop_id)
    currentTimes.push({ stopId: row.stop_id, arr: row.arr, dep: row.dep })
  }
  flush()
  db.exec("COMMIT")
  console.log("packed trips", tripSeq)

  db.exec("DROP TABLE raw_times")
  db.exec("CREATE INDEX idx_calls_city ON calls(city_id, trip_id, seq)")
  db.exec("CREATE INDEX idx_trips_service ON trips(service_id)")
  db.exec("CREATE INDEX idx_legs_dep ON legs(dep_min, arr_min, service_id)")
  const insertMeta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)")
  insertMeta.run("start", feedStart)
  insertMeta.run("end", feedEnd)
  insertMeta.run("publisher", publisher)
  db.exec("VACUUM")
  db.close()
  rmSync(DB_PATH, { force: true })
  for (const suffix of ["-wal", "-shm"]) rmSync(DB_PATH + suffix, { force: true })
  renameSync(buildDb, DB_PATH)
  console.log("planner ready")

  const routeStops = new Map()
  for (const [routeId, stopIds] of bestStops) {
    const coords = []
    for (const stopId of stopIds) {
      const stop = stops.get(stopId)
      if (stop) coords.push([round5(stop.lon), round5(stop.lat)])
    }
    if (coords.length >= 2) routeStops.set(routeId, coords)
  }

  const chosen = new Map()
  if (shapesFile) {
    let currentId = null
    let current = []
    const finish = () => {
      if (!currentId || current.length < 2) return
      const routeId = shapeToRoute.get(currentId)
      const stopLine = routeStops.get(routeId)
      if (!routeId || !stopLine) return
      current.sort((a, b) => a[0] - b[0])
      let coords = current.map((point) => [point[1], point[2]])
      if (coords.length > 4500) {
        const step = Math.ceil(coords.length / 4000)
        coords = coords.filter((_, index) => index % step === 0 || index === coords.length - 1)
      }
      let hits = orderedHits(coords, stopLine)
      let oriented = coords
      if (hits.hits < stopLine.length) {
        const reversed = orderedHits([...coords].reverse(), stopLine)
        if (reversed.hits > hits.hits) {
          hits = reversed
          oriented = [...coords].reverse()
        }
      }
      const length = shapeLen.get(currentId)?.len || 0
      const previous = chosen.get(routeId)
      if (!previous || hits.hits > previous.hits || (hits.hits === previous.hits && length > previous.length)) {
        chosen.set(routeId, { hits: hits.hits, length, coords: simplifyCap(oriented) })
      }
    }
    for await (const row of streamRows(shapesFile)) {
      const rec = norm(row)
      if (!shapeToRoute.has(rec.shape_id)) continue
      if (rec.shape_id !== currentId) {
        finish()
        currentId = rec.shape_id
        current = []
      }
      const lat = Number(rec.shape_pt_lat)
      const lon = Number(rec.shape_pt_lon)
      if (Number.isNaN(lat) || Number.isNaN(lon)) continue
      current.push([Number(rec.shape_pt_sequence || 0), lon, lat])
      if (current.length > 8000) {
        const compact = []
        for (let i = 0; i < current.length; i += 2) compact.push(current[i])
        const last = current[current.length - 1]
        if (compact[compact.length - 1] !== last) compact.push(last)
        current = compact
      }
    }
    finish()
  }
  console.log("traced routes", chosen.size)

  const token = mapboxToken()
  if (!token) {
    console.error("Mapbox token missing. Set NEXT_PUBLIC_MAPBOX_TOKEN in .env.local.")
    process.exit(1)
  }
  const cacheFile = REGION.cache
  mkdirSync(path.dirname(cacheFile), { recursive: true })
  const routeCache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {}
  let gaps = 0
  let fetched = 0
  const roadShapes = new Map()
  for (const [routeId, stopLine] of routeStops) {
    const pieces = tracePieces(chosen.get(routeId)?.coords, stopLine)
    const needsRoad = pieces.some((piece) => piece.kind === "gap")
    if (needsRoad && !token) {
      console.error("Mapbox token missing. Set NEXT_PUBLIC_MAPBOX_TOKEN in .env.local.")
      process.exit(1)
    }
    const line = []
    let failed = false
    for (const piece of pieces) {
      if (piece.kind === "line") {
        line.push(...piece.coords)
        continue
      }
      gaps += 1
      if (gaps % 25 === 0) console.log(" gaps", gaps)
      const before = routeCache[piece.coords.map(([lon, lat]) => `${lon.toFixed(4)},${lat.toFixed(4)}`).join(";")]
      const driven = before || (await drivingLeg(token, routeCache, piece.coords))
      if (!before && driven) fetched += 1
      if (!driven || driven.length < 2) {
        failed = true
        break
      }
      line.push(...driven)
    }
    let shape = dedupeLine(line)
    if (!failed && shape.length >= 2) {
      const refined = []
      for (const piece of breakChords(shape, 18)) {
        if (piece.kind === "line") {
          refined.push(...piece.coords)
          continue
        }
        gaps += 1
        if (gaps % 25 === 0) console.log(" gaps", gaps)
        const key = piece.coords.map(([lon, lat]) => `${lon.toFixed(4)},${lat.toFixed(4)}`).join(";")
        const before = routeCache[key]
        const driven = before || (await drivingLeg(token, routeCache, piece.coords))
        if (!before && driven) fetched += 1
        if (!driven || driven.length < 2) {
          failed = true
          break
        }
        refined.push(...driven)
      }
      shape = failed ? [] : simplifyCap(dedupeLine(refined))
    }
    if (!failed && shape.length >= 2) roadShapes.set(routeId, shape)
  }
  if (fetched) writeFileSync(cacheFile, JSON.stringify(routeCache))
  console.log("road gaps", gaps, "fetched", fetched, "drawn", roadShapes.size)

  const networkRoutes = []

  for (const route of routes.values()) {
    const stopIds = bestStops.get(route.id) || []
    if (stopIds.length < 2) continue
    const cityIds = []
    for (const stopId of stopIds) {
      const cityId = stopCity.get(stopId)
      if (!cityId) continue
      if (cityIds[cityIds.length - 1] !== cityId) cityIds.push(cityId)
    }
    const shape = roadShapes.get(route.id)
    if (!shape || shape.length < 2) continue
    let minLon = Infinity
    let minLat = Infinity
    let maxLon = -Infinity
    let maxLat = -Infinity
    for (const [lon, lat] of shape) {
      minLon = Math.min(minLon, lon)
      minLat = Math.min(minLat, lat)
      maxLon = Math.max(maxLon, lon)
      maxLat = Math.max(maxLat, lat)
    }
    const countries = []
    for (const cityId of cityIds) {
      const country = cityById.get(cityId)?.country
      if (country && !countries.includes(country)) countries.push(country)
    }
    const stat = routeStats.get(route.id)
    const weekdayTrips = median([...(stat?.weekday.values() || [])])
    const weekendTrips = median([...(stat?.weekend.values() || [])])
    networkRoutes.push({
      id: route.id,
      name: route.name,
      mode: route.mode,
      ...(region === "us" ? { agency: route.agency } : {}),
      cc: countries.join(","),
      cities: cityIds,
      stops: stopIds,
      shape,
      bbox: [round5(minLon), round5(minLat), round5(maxLon), round5(maxLat)],
      weekdayTrips,
      weekendTrips,
      firstMin: weekdayTrips ? stat.first : stat?.firstWeekend ?? null,
      lastMin: weekdayTrips ? stat.last : stat?.lastWeekend ?? null,
    })
  }

  const usedCountries = new Set()
  const usedCities = new Set()
  const usedStops = new Set()
  for (const route of networkRoutes) {
    for (const code of route.cc.split(",")) if (code) usedCountries.add(code)
    for (const cityId of route.cities) usedCities.add(cityId)
    for (const stopId of route.stops) usedStops.add(stopId)
  }
  const network = {
    feed: { start: feedStart, end: feedEnd, publisher },
    countries: [...usedCountries]
      .map((code) => ({ code, name: countryNames.get(code) || code }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    cities: cities
      .filter((city) => usedCities.has(city.id))
      .sort((a, b) => a.name.localeCompare(b.name)),
    stops: [...stops.values()]
      .filter((stop) => usedStops.has(stop.id))
      .map((stop) => ({
        id: stop.id,
        name: stop.name,
        cityId: stopCity.get(stop.id),
        lat: round5(stop.lat),
        lon: round5(stop.lon),
      })),
    routes: networkRoutes,
  }

  mkdirSync(path.dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(network))
  const jsonMb = (statSync(OUT).size / 1024 / 1024).toFixed(1)
  const dbMb = (statSync(DB_PATH).size / 1024 / 1024).toFixed(1)
  console.log(`wrote network.json ${jsonMb} MB, planner.sqlite ${dbMb} MB, ${network.routes.length} routes, ${network.cities.length} cities`)
}

const FACILITY_WORDS = new Set(["airport", "terminal", "station", "central", "bus", "flixbus", "flixtrain", "coach", "motorway", "eastbound", "westbound", "northbound", "southbound", "viale", "anello", "street", "plaza", "piazza", "avenue", "tollgate", "waypoint", "stand"])

function usPlaceLabel(piece) {
  const counts = new Map()
  for (const stop of piece) counts.set(stop.stem.display, (counts.get(stop.stem.display) || 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
}

function placeLabel(piece, ranked) {
  const base = sharedPlaceName(ranked)
  const parens = piece.map((stop) => {
    const match = stop.name.match(/\(([^)]+)\)/)
    return match ? fold(match[1]) : ""
  })
  if (!parens.length || parens.some((text) => !text)) return base
  const words = parens[0].split(/[^a-z0-9]+/).filter((word) => word.length > 4 && !FACILITY_WORDS.has(word))
  const shared = words.find((word) => parens.every((text) => text.includes(word)))
  if (!shared || fold(base).includes(shared)) return base
  return `${base} ${shared.charAt(0).toUpperCase()}${shared.slice(1)}`
}

function sharedPlaceName(ranked) {
  const tokenized = ranked.map(([name]) => name.split(/\s+/).filter(Boolean))
  if (!tokenized.length || !tokenized[0].length) return "Stop"
  let count = tokenized[0].length
  for (const tokens of tokenized) {
    let index = 0
    while (index < count && index < tokens.length && fold(tokens[index]) === fold(tokenized[0][index])) index++
    count = index
  }
  if (count < 1) return tokenized[0][0]
  return tokenized[0].slice(0, count).join(" ")
}

function splitIfWide(members) {
  if (members.length < 2) return [members]
  const lat = members.reduce((sum, stop) => sum + stop.lat, 0) / members.length
  const lon = members.reduce((sum, stop) => sum + stop.lon, 0) / members.length
  const far = members.some((stop) => km(lat, lon, stop.lat, stop.lon) > 50)
  if (!far) return [members]
  const remaining = [...members]
  const clusters = []
  while (remaining.length) {
    const seed = remaining.shift()
    const group = [seed]
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (km(seed.lat, seed.lon, remaining[i].lat, remaining[i].lon) <= 25) {
        group.push(remaining.splice(i, 1)[0])
      }
    }
    clusters.push(group)
  }
  clusters.sort((a, b) => b.length - a.length)
  if (clusters.length > 1) {
    console.log(" split", members[0].stem.display, clusters.map((group) => group.length).join("+"))
  }
  return clusters
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
