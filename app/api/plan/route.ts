import { parseRegion } from "@/lib/catalog"
import { planJourney } from "@/lib/plan"

export async function POST(request: Request) {
  let body: { originId?: string; destinationId?: string; date?: string; region?: string }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "bad" }, { status: 400 })
  }

  if (!body.originId || !body.destinationId || !body.date) {
    return Response.json({ error: "bad" }, { status: 400 })
  }
  if (body.originId === body.destinationId) {
    return Response.json({ error: "same" }, { status: 400 })
  }

  const region = parseRegion(body.region ?? new URL(request.url).searchParams.get("region"))
  try {
    return Response.json(planJourney(body.originId, body.destinationId, body.date, region))
  } catch (error) {
    const missing = error instanceof Error && error.message === "missing"
    return Response.json({ error: missing ? "missing" : "failed" }, { status: missing ? 503 : 500 })
  }
}
