import { searchPlaces } from "@/lib/catalog"

export function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q") ?? ""
  if (query.trim().length < 2) return Response.json([])
  return Response.json(searchPlaces(query))
}
