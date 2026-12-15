import { TextPage } from "@/components/text-page"
import { pageMeta } from "@/lib/site"

export const metadata = pageMeta(
  "Agents",
  "HTTP tools for the European and North American coach timetable. Search a city, plan a trip, and read a route. No fares and no live vehicles.",
  "/mcp",
)

export default function McpPage() {
  return (
    <TextPage title="Agents">
      <p>
        The same timetable the map uses is available over HTTP, so an agent can plan a trip without calling a maps product. Europe is the default. Pass <span className="font-mono">region=us</span> for North America, where the coaches are FlixBus and Greyhound. There are no fares and no live vehicles. The action spec is{" "}
        <a className="underline" href="/openapi.json">
          openapi.json
        </a>
        . Point a ChatGPT action at this site once it is deployed at{" "}
        <a className="underline" href="https://roadblind.vercel.app">
          roadblind.vercel.app
        </a>
        .
      </p>
      <ul className="space-y-2 font-mono text-[12px]">
        <li>GET /api/places?q=Berlin</li>
        <li>GET /api/places?q=Chicago&amp;region=us</li>
        <li>GET /api/routes?q=Paris&amp;mode=bus</li>
        <li>GET /api/routes — weekday frequency when q is omitted</li>
        <li>GET /api/route?id=N215</li>
        <li>GET /api/destinations?city=DE-berlin</li>
        <li>POST /api/plan — originId, destinationId, date, optional region</li>
        <li>GET /api/timetable?id=N215&amp;date=2026-12-15</li>
        <li>GET /api/running?date=2026-12-15&amp;minute=380</li>
      </ul>
      <p>A direct trip is one route that serves both cities in order. A change is two routes that share a city, with a wait of at least 20 minutes and at most 18 hours. The second coach can leave the next day.</p>
      <p>
        Cursor can also run the local stdio server with <span className="font-mono">npm run mcp</span>. Each tool takes an optional <span className="font-mono">region</span> of <span className="font-mono">eu</span> or <span className="font-mono">us</span>. If a place name exists in only one region, that region is used. <span className="font-mono">prepare_trip</span> takes a city, a country,{" "}
        <span className="font-mono">Zagreb to Sofia</span>, <span className="font-mono">New York to Chicago</span>, or a chain such as <span className="font-mono">Rome to Florence to Venice</span>, and with a date it returns the coach, the clock, and the duration.
      </p>
      <pre className="overflow-x-auto font-mono text-[11px] leading-5">{`{
  "mcpServers": {
    "europe-coach-map": {
      "command": "node",
      "args": ["mcp/server.mjs"],
      "cwd": "/Applications/vscode/gtfs"
    }
  }
}`}</pre>
    </TextPage>
  )
}
