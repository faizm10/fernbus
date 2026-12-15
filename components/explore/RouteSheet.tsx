"use client"

import { ChevronLeft } from "lucide-react"
import { DestinationBlind } from "@/components/destination-blind"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { formatClock, modeLabel } from "@/lib/format"
import type { NetworkIndex } from "@/lib/network"
import type { RouteRec } from "@/lib/types"

export function RouteSheet({
  route,
  index,
  selectedStopId,
  onBack,
  onSelectStop,
}: {
  route: RouteRec
  index: NetworkIndex
  selectedStopId: string | null
  onBack: () => void
  onSelectStop: (id: string) => void
}) {
  const countries = route.cc
    .split(",")
    .filter(Boolean)
    .map((code) => code)
    .join(" · ")

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 px-3 pt-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft />
          Routes
        </Button>
      </div>
      <div className="flex flex-col gap-3 px-3 pt-2">
        <DestinationBlind text={route.name} />
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            style={route.mode === "train" ? { backgroundColor: "#8C3A12", color: "#F7F8F6" } : undefined}
          >
            {modeLabel(route.mode)}
          </Badge>
          {countries ? <span className="text-xs text-muted-foreground">{countries}</span> : null}
        </div>
        <p className="text-sm text-foreground">
          {route.weekdayTrips > 0
            ? `${route.weekdayTrips} ${route.weekdayTrips === 1 ? "trip" : "trips"} on a weekday`
            : "Does not run on weekdays in this timetable."}
          {route.weekdayTrips === 0 && route.weekendTrips > 0 ? " It runs on weekends." : ""}
        </p>
        {route.firstMin != null && route.lastMin != null ? (
          <p className="font-clock text-sm">
            {formatClock(route.firstMin)} – {formatClock(route.lastMin)}
          </p>
        ) : null}
      </div>
      <Separator className="mt-3" />
      <ScrollArea className="min-h-0 flex-1">
        <ol className="px-3 py-3">
          {route.stops.map((stopId, position) => {
            const stop = index.stops.get(stopId)
            const city = stop ? index.cities.get(stop.cityId) : null
            if (!stop) return null
            const selected = stop.id === selectedStopId
            return (
              <li key={`${stop.id}-${position}`}>
                <button
                  type="button"
                  onClick={() => onSelectStop(stop.id)}
                  className={`grid w-full grid-cols-[16px_1fr] gap-3 rounded-md text-left ${selected ? "bg-secondary" : "hover:bg-secondary/70"}`}
                >
                  <span className="relative flex justify-center">
                    <span className={`z-10 mt-1.5 size-2 rounded-full ${route.mode === "train" ? "bg-[#8C3A12]" : "bg-[#1F6B3A]"}`} />
                    {position < route.stops.length - 1 ? (
                      <span className="absolute top-3 bottom-0 w-px bg-[#D5DDD6]" />
                    ) : null}
                  </span>
                  <span className="pb-3">
                    <span className="block text-sm">{stop.name}</span>
                    {city ? <span className="text-xs text-muted-foreground">{city.name}</span> : null}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </ScrollArea>
    </div>
  )
}
