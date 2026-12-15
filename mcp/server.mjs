import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { z } from "zod"
import { prepareTrip, presentJourney, presentTimetable } from "../lib/ask.ts"
import { destinationsFor, resolveRegion, routeDetail, searchPlaces, searchRoutes } from "../lib/catalog.ts"
import { runningAt } from "../lib/plan.ts"

function text(value) {
  return { content: [{ type: "text", text: JSON.stringify(value) }] }
}

const regionField = z.enum(["eu", "us"]).optional()

const server = new McpServer({ name: "europe-coach-map", version: "0.1.0" })

server.registerTool(
  "search_places",
  {
    description:
      "Find cities by name in the Europe or North America timetable. Optional region eu or us. If the name exists in only one region, that region is used. No fares.",
    inputSchema: { query: z.string(), region: regionField },
  },
  async ({ query, region }) => {
    try {
      return text(searchPlaces(query, resolveRegion(region, [query], "place")))
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

server.registerTool(
  "search_routes",
  {
    description:
      "Find coach and train routes by name. Optional region eu or us. A route name that exists in only one region selects that region. Europe keeps bus and train. North America routes are FlixBus or Greyhound, both buses.",
    inputSchema: { query: z.string(), mode: z.enum(["bus", "train"]).optional(), region: regionField },
  },
  async ({ query, mode, region }) => {
    try {
      return text(searchRoutes(query, mode, resolveRegion(region, [query], "route")))
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

server.registerTool(
  "prepare_trip",
  {
    description:
      "Prepare a trip from the timetable. Pass a city, a country, 'Zagreb to Sofia', 'New York to Chicago', 'Chicago to Canada', 'Istanbul to Italy', 'Rome to Florence to Venice', or stops in order. Optional region eu or us; a place name that exists in only one region selects that region. Add date YYYY-MM-DD for clock times and duration, and mode bus or train. A country lists every coach from the city that calls there. No fares and no live vehicles.",
    inputSchema: {
      query: z.string().optional(),
      stops: z.array(z.string()).optional(),
      date: z.string().optional(),
      mode: z.enum(["bus", "train"]).optional(),
      region: regionField,
    },
  },
  async (input) => {
    try {
      return text(prepareTrip(input))
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

server.registerTool(
  "plan_trip",
  {
    description:
      "One city pair on a date. Direct coaches first, then one change of 20 minutes to 18 hours, including a coach that leaves the next day. Returns clock times and duration. Optional mode bus or train. Optional region eu or us; city ids that exist in only one region select that region. No fares and no live vehicles.",
    inputSchema: {
      originId: z.string(),
      destinationId: z.string(),
      date: z.string(),
      mode: z.enum(["bus", "train"]).optional(),
      region: regionField,
    },
  },
  async ({ originId, destinationId, date, mode, region }) => {
    if (originId === destinationId) return text({ error: "same" })
    try {
      return text(presentJourney(originId, destinationId, date, mode, resolveRegion(region, [originId, destinationId], "id")))
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

server.registerTool(
  "route_timetable",
  {
    description:
      "Every departure of one route on a date, with the clock at each city. Optional region eu or us; a route id that exists in only one region selects that region. No fares and no live vehicles.",
    inputSchema: { routeId: z.string(), date: z.string(), region: regionField },
  },
  async ({ routeId, date, region }) => {
    try {
      return text(presentTimetable(routeId, date, resolveRegion(region, [routeId], "id")))
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

server.registerTool(
  "route_detail",
  {
    description: "Ordered stops and weekday trips for one route. Optional region eu or us. A route id found in only one region selects that region.",
    inputSchema: { routeId: z.string(), region: regionField },
  },
  async ({ routeId, region }) => {
    try {
      const route = routeDetail(routeId, resolveRegion(region, [routeId], "id"))
      return text(route ?? { error: "missing" })
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

server.registerTool(
  "destinations_from",
  {
    description: "Cities you can reach from one city, most frequent route first. Optional region eu or us. A city id found in only one region selects that region. No fares.",
    inputSchema: { cityId: z.string(), region: regionField },
  },
  async ({ cityId, region }) => {
    try {
      const destinations = destinationsFor(cityId, resolveRegion(region, [cityId], "id"))
      return text(destinations ?? { error: "missing" })
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

server.registerTool(
  "running_on_timetable",
  {
    description:
      "Coaches the timetable places between cities at a clock minute. Optional region eu or us, default Europe. Not a live vehicle and not a fare.",
    inputSchema: { date: z.string(), minute: z.number().int(), region: regionField },
  },
  async ({ date, minute, region }) => {
    try {
      return text({ coaches: runningAt(date, minute, region === "us" ? "us" : "eu") })
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

const transport = new StdioServerTransport()
await server.connect(transport)
