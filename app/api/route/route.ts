import { routeDetail } from "@/lib/catalog"

export function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? ""
  const route = routeDetail(id)
  if (!route) return Response.json({ error: "missing" }, { status: 404 })
  return Response.json(route)
}
