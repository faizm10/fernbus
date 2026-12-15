import Link from "next/link"
import { TextPage } from "@/components/text-page"
import { frequentRoutes } from "@/lib/catalog"
import { modeLabel } from "@/lib/format"

export default function RoutesPage() {
  const routes = frequentRoutes(40)
  return (
    <TextPage title="Routes">
      <p>These are the routes that run most often on a weekday. The feed does not include passenger counts.</p>
      <ul className="space-y-1">
        {routes.map((route) => (
          <li key={route.id}>
            <Link href={`/?route=${encodeURIComponent(route.id)}`} className="font-mono text-[12px]">
              {route.name} · {route.weekdayTrips}/day · {modeLabel(route.mode)}
            </Link>
          </li>
        ))}
      </ul>
    </TextPage>
  )
}
