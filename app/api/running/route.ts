import { parseRegion } from "@/lib/catalog"
import { runningAt } from "@/lib/plan"

export function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const date = params.get("date") ?? ""
  const minute = Number(params.get("minute"))
  const region = parseRegion(params.get("region"))
  const span = Number(params.get("span") ?? 0)
  if (!Number.isFinite(span) || span < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(minute)) {
    return Response.json({ error: "bad" }, { status: 400 })
  }
  try {
    return Response.json({ coaches: runningAt(date, minute, region, span) })
  } catch (error) {
    const missing = error instanceof Error && error.message === "missing"
    return Response.json({ error: missing ? "missing" : "failed" }, { status: missing ? 503 : 500 })
  }
}
