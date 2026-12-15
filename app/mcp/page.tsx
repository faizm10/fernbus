import type { ReactNode } from "react"
import { CopyBlock } from "@/components/copy-block"
import { TextPage } from "@/components/text-page"
import { pageMeta, siteUrl } from "@/lib/site"

export const metadata = pageMeta(
  "Agents",
  "HTTP tools and MCP config for the European and North American coach timetable. Search a city, plan a trip, and read a route. No fares and no live vehicles.",
  "/mcp",
)

const repoPath = "/path/to/roadblind"
const openApiUrl = `${siteUrl}/openapi.json`

const cursorConfig = `{
  "mcpServers": {
    "europe-coach-map": {
      "command": "node",
      "args": ["mcp/server.mjs"],
      "cwd": "${repoPath}"
    }
  }
}`

const claudeDesktopConfig = `{
  "mcpServers": {
    "europe-coach-map": {
      "command": "node",
      "args": ["${repoPath}/mcp/server.mjs"]
    }
  }
}`

const claudeCodeCommand = `claude mcp add europe-coach-map -- node ${repoPath}/mcp/server.mjs`

const vscodeConfig = `{
  "servers": {
    "europe-coach-map": {
      "type": "stdio",
      "command": "node",
      "args": ["${repoPath}/mcp/server.mjs"]
    }
  }
}`

const windsurfConfig = `{
  "mcpServers": {
    "europe-coach-map": {
      "command": "node",
      "args": ["${repoPath}/mcp/server.mjs"]
    }
  }
}`

const chatGptActions = `Schema URL
${openApiUrl}

Server URL
${siteUrl}`

const curlPlan = `curl -s ${siteUrl}/api/places?q=Berlin

curl -s -X POST ${siteUrl}/api/plan \\
  -H 'content-type: application/json' \\
  -d '{"originId":"DE-berlin","destinationId":"FR-paris","date":"2026-12-15"}'`

const http = [
  ["GET", "/api/places?q=Berlin", "A city name. Add region=us for Chicago. Europe is the default."],
  ["GET", "/api/places?q=Chicago&region=us", "The same search on the North America timetable."],
  ["GET", "/api/routes?q=Paris&mode=bus", "A route name. mode is bus or train. Omit q for weekday frequency."],
  ["GET", "/api/route?id=N215", "One route: stops, mode, and how often it runs."],
  ["GET", "/api/destinations?city=DE-berlin", "Cities reached from one city, most frequent route first."],
  ["POST", "/api/plan", "Body: originId, destinationId, date, and an optional region."],
  ["GET", "/api/timetable?id=N215&date=2026-12-15", "The clock at each city for one route on that date."],
  ["GET", "/api/running?date=2026-12-15&minute=380", "Where a trip is scheduled at that minute. Not a live vehicle."],
] as const

const tools = [
  ["prepare_trip", "A city, a country, Zagreb to Sofia, New York to Chicago, or Rome to Florence to Venice. With a date, the coach, the clock, and the duration."],
  ["search_places", "A city name."],
  ["search_routes", "A route name. Optional mode bus or train."],
  ["plan_trip", "Origin city id, destination city id, and a date. Optional mode."],
  ["route_timetable", "A route id and a date. The clock at each city."],
  ["route_detail", "A route id. Stops and weekday trips."],
  ["destinations_from", "A city id. The other cities on its routes."],
  ["running_on_timetable", "A date and a minute. A scheduled position, not a live vehicle."],
] as const

function Section({ title, children, lead }: { title: string; children: ReactNode; lead?: string }) {
  return (
    <section className="mt-12">
      <h2 className="font-mono text-[11px] tracking-wide text-[#5c675f] uppercase">{title}</h2>
      {lead ? <p className="mt-2 text-sm leading-6 text-[#5c6b64]">{lead}</p> : null}
      <div className="mt-3 border-t border-[#d5ddd6]">{children}</div>
    </section>
  )
}

function HttpRow({ method, path, detail }: { method: string; path: string; detail: string }) {
  return (
    <div className="grid gap-1 border-b border-[#d5ddd6] py-3 sm:grid-cols-[4.25rem_1fr] sm:gap-x-6">
      <p className="font-mono text-[11px] tracking-wide" style={{ color: method === "POST" ? "#8C3A12" : "#1F6B3A" }}>
        {method}
      </p>
      <div className="min-w-0">
        <p className="font-mono text-[12px] leading-5">{path}</p>
        <p className="mt-1 text-sm leading-6 text-[#5c6b64]">{detail}</p>
      </div>
    </div>
  )
}

function ToolRow({ name, detail }: { name: string; detail: string }) {
  return (
    <div className="border-b border-[#d5ddd6] py-3 sm:grid sm:grid-cols-[11rem_1fr] sm:gap-x-6">
      <p className="font-mono text-[12px]">{name}</p>
      <p className="mt-1 text-sm leading-6 text-[#5c6b64] sm:mt-0">{detail}</p>
    </div>
  )
}

export default function McpPage() {
  return (
    <TextPage title="Agents" wide>
      <p>
        The same timetable the map uses is available over HTTP and as a local MCP server. Europe is the default. Pass{" "}
        <span className="font-mono">region=us</span> for North America, where the coaches are FlixBus and Greyhound. There
        are no fares and no live vehicles.
      </p>
      <p>
        Clone{" "}
        <a className="underline" href="https://github.com/faizm10/roadblind">
          github.com/faizm10/roadblind
        </a>
        , run <span className="font-mono">npm install</span> and <span className="font-mono">npm run build:data</span>, then
        point an agent at <span className="font-mono">mcp/server.mjs</span>. Or skip the clone and call the live HTTP API
        with the OpenAPI schema at{" "}
        <a className="underline" href="/openapi.json">
          openapi.json
        </a>
        .
      </p>

      <Section
        title="Connect"
        lead={`Replace ${repoPath} with your checkout. npm run mcp starts the same stdio server.`}
      >
        <CopyBlock
          label="Cursor"
          hint="Paste into Cursor Settings → MCP, or ~/.cursor/mcp.json."
          code={cursorConfig}
        />
        <CopyBlock
          label="Claude Desktop"
          hint="Paste into claude_desktop_config.json, then restart Claude."
          code={claudeDesktopConfig}
        />
        <CopyBlock label="Claude Code" hint="Run once in a terminal that has the Claude CLI." code={claudeCodeCommand} />
        <CopyBlock
          label="VS Code / Copilot"
          hint="Paste into .vscode/mcp.json in the repo, or your user MCP settings."
          code={vscodeConfig}
        />
        <CopyBlock
          label="Windsurf"
          hint="Paste into the Cascade MCP config, then reload."
          code={windsurfConfig}
        />
        <CopyBlock
          label="ChatGPT Actions"
          hint="Custom GPT → Actions → Import from URL. Authentication none."
          code={chatGptActions}
        />
        <CopyBlock label="curl" hint="Smoke-test the live API without an MCP client." code={curlPlan} />
      </Section>

      <Section title="Tools" lead="Each tool takes an optional region of eu or us. A place name that exists in only one region selects that region.">
        {tools.map((tool) => (
          <ToolRow key={tool[0]} name={tool[0]} detail={tool[1]} />
        ))}
      </Section>

      <Section title="HTTP" lead="Same queries as the MCP tools. Point any HTTP-capable agent at the OpenAPI file.">
        {http.map((row) => (
          <HttpRow key={row[1]} method={row[0]} path={row[1]} detail={row[2]} />
        ))}
      </Section>

      <p className="mt-10 text-[#5c6b64]">
        A direct trip is one route that serves both cities in order. A change is two routes that share a city, with a wait of
        at least 20 minutes and at most 18 hours. The second coach can leave the next day.
      </p>
    </TextPage>
  )
}
