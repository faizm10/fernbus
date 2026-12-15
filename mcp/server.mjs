import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { z } from "zod"
import { prepareTrip, presentJourney, presentTimetable } from "../lib/ask.ts"
import { destinationsFor, routeDetail, searchPlaces, searchRoutes } from "../lib/catalog.ts"
import { runningAt } from "../lib/plan.ts"

function text(value) {
  return { content: [{ type: "text", text: JSON.stringify(value) }] }
}

const server = new McpServer({ name: "europe-coach-map", version: "0.1.0" })

server.registerTool(
  "search_places",
  {
    description: "Find cities in the Flix Europe timetable by name. No fares.",
    inputSchema: { query: z.string() },
  },
  async ({ query }) => text(searchPlaces(query)),
)

server.registerTool(
  "search_routes",
  {
    description: "Find coach and train routes by name.",
    inputSchema: { query: z.string(), mode: z.enum(["bus", "train"]).optional() },
  },
  async ({ query, mode }) => text(searchRoutes(query, mode)),
)

server.registerTool(
  "prepare_trip",
  {
    description:
      "Prepare a trip from the timetable. Pass a city, a country, 'Zagreb to Sofia', 'Istanbul to Italy', 'Rome to Florence to Venice', or stops in order. Add date YYYY-MM-DD for clock times and duration, and mode bus or train. A country lists every coach from the city that calls there. No fares and no live vehicles.",
    inputSchema: {
      query: z.string().optional(),
      stops: z.array(z.string()).optional(),
      date: z.string().optional(),
      mode: z.enum(["bus", "train"]).optional(),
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
      "One city pair on a date. Direct coaches first, then one change of 20 minutes to 18 hours, including a coach that leaves the next day. Returns clock times and duration. Optional mode bus or train. No fares and no live vehicles.",
    inputSchema: {
      originId: z.string(),
      destinationId: z.string(),
      date: z.string(),
      mode: z.enum(["bus", "train"]).optional(),
    },
  },
  async ({ originId, destinationId, date, mode }) => {
    if (originId === destinationId) return text({ error: "same" })
    try {
      return text(presentJourney(originId, destinationId, date, mode))
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

server.registerTool(
  "route_timetable",
  {
    description: "Every departure of one route on a date, with the clock at each city. No fares and no live vehicles.",
    inputSchema: { routeId: z.string(), date: z.string() },
  },
  async ({ routeId, date }) => {
    try {
      return text(presentTimetable(routeId, date))
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

server.registerTool(
  "route_detail",
  {
    description: "Ordered stops and weekday trips for one route.",
    inputSchema: { routeId: z.string() },
  },
  async ({ routeId }) => {
    const route = routeDetail(routeId)
    return text(route ?? { error: "missing" })
  },
)

server.registerTool(
  "destinations_from",
  {
    description: "Cities you can reach from one city, most frequent route first. No fares.",
    inputSchema: { cityId: z.string() },
  },
  async ({ cityId }) => {
    const destinations = destinationsFor(cityId)
    return text(destinations ?? { error: "missing" })
  },
)

server.registerTool(
  "running_on_timetable",
  {
    description: "Coaches the timetable places between cities at a clock minute. Not a live vehicle and not a fare.",
    inputSchema: { date: z.string(), minute: z.number().int() },
  },
  async ({ date, minute }) => {
    try {
      return text({ coaches: runningAt(date, minute) })
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed"
      return text({ error: message === "missing" ? "missing" : "failed" })
    }
  },
)

const transport = new StdioServerTransport()
await server.connect(transport)
