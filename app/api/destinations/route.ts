import { destinationsFor, parseRegion } from "@/lib/catalog"

export function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const city = params.get("city") ?? ""
  const region = parseRegion(params.get("region"))
  try {
    const destinations = destinationsFor(city, region)
    if (!destinations) return Response.json({ error: "missing" }, { status: 404 })
    return Response.json(destinations)
  } catch (error) {
    const missing = error instanceof Error && error.message === "missing"
    return Response.json({ error: missing ? "missing" : "failed" }, { status: missing ? 503 : 500 })
  }
}
