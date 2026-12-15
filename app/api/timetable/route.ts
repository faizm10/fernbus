import { routeTimetable } from "@/lib/plan"

export function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const id = params.get("id") ?? ""
  const date = params.get("date") ?? ""
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: "bad" }, { status: 400 })
  }
  try {
    return Response.json(routeTimetable(id, date))
  } catch (error) {
    const missing = error instanceof Error && error.message === "missing"
    return Response.json({ error: missing ? "missing" : "failed" }, { status: missing ? 503 : 500 })
  }
}
