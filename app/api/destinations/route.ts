import { destinationsFor } from "@/lib/catalog"

export function GET(request: Request) {
  const city = new URL(request.url).searchParams.get("city") ?? ""
  const destinations = destinationsFor(city)
  if (!destinations) return Response.json({ error: "missing" }, { status: 404 })
  return Response.json(destinations)
}
