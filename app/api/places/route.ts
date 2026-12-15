import { parseRegion, searchPlaces } from "@/lib/catalog"

export function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const query = params.get("q") ?? ""
  const region = parseRegion(params.get("region"))
  if (query.trim().length < 2) return Response.json([])
  try {
    return Response.json(searchPlaces(query, region))
  } catch (error) {
    const missing = error instanceof Error && error.message === "missing"
    return Response.json({ error: missing ? "missing" : "failed" }, { status: missing ? 503 : 500 })
  }
}
