import { frequentRoutes, searchRoutes } from "@/lib/catalog"
import type { Mode } from "@/lib/types"

export function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const query = params.get("q") ?? ""
  const mode = params.get("mode")
  const filter: Mode | undefined = mode === "bus" || mode === "train" ? mode : undefined
  if (query.trim().length < 2) return Response.json(frequentRoutes(24))
  return Response.json(searchRoutes(query, filter))
}
