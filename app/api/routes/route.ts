import { frequentRoutes, parseRegion, searchRoutes } from "@/lib/catalog"
import type { Mode } from "@/lib/types"

export function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const query = params.get("q") ?? ""
  const mode = params.get("mode")
  const region = parseRegion(params.get("region"))
  const filter: Mode | undefined = mode === "bus" || mode === "train" ? mode : undefined
  try {
    if (query.trim().length < 2) return Response.json(frequentRoutes(24, region))
    return Response.json(searchRoutes(query, filter, region))
  } catch (error) {
    const missing = error instanceof Error && error.message === "missing"
    return Response.json({ error: missing ? "missing" : "failed" }, { status: missing ? 503 : 500 })
  }
}
