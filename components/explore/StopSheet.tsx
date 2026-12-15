"use client"

import { ChevronLeft } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { modeLabel } from "@/lib/format"
import type { NetworkIndex } from "@/lib/network"
import type { Stop } from "@/lib/types"

export function StopSheet({
  stop,
  index,
  onBack,
  onSelectRoute,
}: {
  stop: Stop
  index: NetworkIndex
  onBack: () => void
  onSelectRoute: (id: string) => void
}) {
  const city = index.cities.get(stop.cityId)
  const routes = index.routesByStop.get(stop.id) ?? []

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-3 pt-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft />
          Back
        </Button>
      </div>
      <div className="px-4 pt-2 pb-3">
        <h2 className="font-display text-2xl leading-none tracking-wide uppercase">{stop.name}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{city ? `${city.name} · ${city.country}` : "Stop"}</p>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 px-2 pb-4">
          {routes.length === 0 ? (
            <p className="px-2 text-sm text-muted-foreground">No route in this timetable calls here.</p>
          ) : (
            routes.map((route) => (
              <button
                key={route.id}
                type="button"
                onClick={() => onSelectRoute(route.id)}
                className="flex items-center justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-secondary"
              >
                <span className="text-sm">{route.name}</span>
                <Badge variant="outline">{modeLabel(route.mode)}</Badge>
              </button>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
