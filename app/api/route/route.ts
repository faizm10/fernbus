import { parseRegion, routeDetail } from "@/lib/catalog"

export function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const id = params.get("id") ?? ""
  const region = parseRegion(params.get("region"))
  try {
    const route = routeDetail(id, region)
    if (!route) return Response.json({ error: "missing" }, { status: 404 })
    return Response.json(route)
  } catch (error) {
    const missing = error instanceof Error && error.message === "missing"
    return Response.json({ error: missing ? "missing" : "failed" }, { status: missing ? 503 : 500 })
  }
}
