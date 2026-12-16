<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Coach map

A map of the public European and North American coach timetable: FlixBus, FlixTrain, and Greyhound. Not an official Flix or Greyhound site. The page is the map until a city, a route, or a trip is chosen. That opens a sidebar with the destination blind, the timetable, and the trips. On a narrow window the sidebar docks to the bottom. Search, Plan, and Run stay on the map.

## Data

Two public feeds from FlixMobility Tech GmbH, both under the Open Database License (https://opendatacommons.org/licenses/odbl/1.0/). The Great Britain zip is out of scope. The feeds have no fares, so the UI and the MCP tools never show a price or a live vehicle. This is not an official Flix or Greyhound site.

- Europe, the default: `https://gtfs.gis.flix.tech/gtfs_generic_eu.zip` → `public/data/network.json` and `data/planner.sqlite`
- North America: `https://gtfs.gis.flix.tech/gtfs_generic_us.zip` → `public/data/us/network.json` and `data/us/planner.sqlite`

Each North America route has `agency` set to `flix` or `greyhound`. Both are mode `bus`. Europe routes may omit `agency`; a missing agency keeps the bus and train behavior.

`npm run build:data` writes the network file (cities, stops, and one road-following shape per route) and the planner database (calendars, trip times, and city-to-city legs). `/api/plan`, `/api/running`, and the MCP server query the database for the requested region.

The published GTFS shape is the route. Mapbox Directions `driving` fills only a stop-to-stop gap the trace does not cover. Those responses are cached in gitignored `data/route-cache.json`. The build does not draw a straight line between stops. It reads `NEXT_PUBLIC_MAPBOX_TOKEN` from `.env.local` and stops if the token is missing. The same token is the Mapbox light basemap (`mapbox://styles/mapbox/light-v11`).

```
NEXT_PUBLIC_MAPBOX_TOKEN=pk.your-token
```

Then `npm run build:data` and `npm run dev`.

Credit stays on the map: schedule from FlixMobility Tech GmbH, data under the Open Database License (https://opendatacommons.org/licenses/odbl/1.0/), not an official Flix or Greyhound site. Mapbox attribution stays on the map control.

## Planner

City to its stops. A direct trip is one route that serves both cities in order on the chosen date. A change is two routes that share a city, with a wait of at least 20 minutes and at most 18 hours. The second coach can leave the next day. Direct trips come first. One change maximum. The feed window is in that region's `network.json` under `feed`. An empty day returns the next date within 21 days that has a trip, when one exists.

## Map

Europe opens at [10.5, 50.2]. North America fits the network, around [-98, 39]. Resting FlixBus lines are `#1F6B3A`. Resting Greyhound lines are `#1B4F8A`. Resting train lines are `#8C3A12`. A selection keeps that color and adds a hairline `#E6FF55` casing. A control beside Search switches Europe and North America and loads that region's network. `⌘K` opens the palette. Type a city, a route, `Berlin to Paris`, or `New York to Chicago`. Plan a trip opens a From, To, and date form in the sidebar; a trip appears as soon as both cities are set, and changing the date asks again. A focused city or stop offers Trips from here and Trips to here. `Esc` clears the selection. In Europe, `B` and `T` filter bus and train. In North America, `F` and `G` filter FlixBus and Greyhound. A focused city lists the other cities on its routes. Simulate the day plays the timetable clock in a bar at the bottom of the map: play and pause (Space), a time slider, the date, speeds of 2, 10, and 40 timetable minutes a second, and a count of coaches on the road. Each coach is a mode-colored dot with a `#E6FF55` ring, drawn above the route so it stays visible on the trace; the dots stay put on pause, and closing the bar or `Esc` clears them. A selected trip can be watched: the clock starts just before it leaves, its dot is larger, and the bar says where it is. `/api/running` takes an optional `span` so a coach that leaves inside the fetched window is not missed. The feed has no passenger counts, so `/routes` ranks by weekday trips.

Footer links: `/sources`, `/privacy`, `/routes`, `/mcp`. The public site is `https://fernbus.vercel.app`.

## MCP

`npm run mcp` starts a stdio server at `mcp/server.mjs`. It uses the same queries as the HTTP routes. Each tool takes an optional `region` of `eu` or `us`. If a place name exists in only one region, that region is used. Otherwise the default is Europe. Tools:

- `prepare_trip` — a city, a country, `Zagreb to Sofia`, `Istanbul to Italy`, or an ordered list of stops. Optional date and mode `bus` or `train`. Clock times and duration when a date is set
- `search_places` — city name
- `search_routes` — route name, optional mode `bus` or `train`
- `plan_trip` — origin city id, destination city id, date `YYYY-MM-DD`, optional mode
- `route_timetable` — route id and date, the clock at each city
- `route_detail` — route id
- `destinations_from` — city id
- `running_on_timetable` — date and minute, scheduled position, not a live vehicle

HTTP, also described in `public/openapi.json`:

- `GET /api/places?q=&region=`
- `GET /api/routes?q=&mode=&region=` — weekday frequency when `q` is omitted
- `GET /api/route?id=&region=`
- `GET /api/destinations?city=&region=`
- `POST /api/plan` — optional `region` on the body
- `GET /api/timetable?id=&date=&region=`
- `GET /api/running?date=&minute=&region=`

Cursor config:

```json
{
  "mcpServers": {
    "europe-coach-map": {
      "command": "node",
      "args": ["mcp/server.mjs"],
      "cwd": "/Applications/vscode/gtfs"
    }
  }
}
```

## Commit message

Use this if a repository is opened for this work. Do not commit unless asked.

```
Follow the real coach trace and take the panels off the map.

Straight lines between stops read as a diagram. The published GTFS shape is the route, Mapbox fills only the gaps, and the page is the map: a command palette, one line of type, and the same search for agents.
```
