"use client"

import { useMemo, useState } from "react"
import { Bus, TrainFront } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { modeLabel, scoreMatch } from "@/lib/format"
import type { NetworkIndex } from "@/lib/network"
import type { Network, VehicleFilter } from "@/lib/types"

export function ExplorePanel({
  network,
  index,
  vehicle,
  country,
  focusCityId,
  onVehicle,
  onCountry,
  onCity,
  onRoute,
}: {
  network: Network
  index: NetworkIndex
  vehicle: VehicleFilter
  country: string | null
  focusCityId: string | null
  onVehicle: (value: VehicleFilter) => void
  onCountry: (code: string | null) => void
  onCity: (id: string | null) => void
  onRoute: (id: string) => void
}) {
  const [query, setQuery] = useState("")
  const city = focusCityId ? index.cities.get(focusCityId) : null
  const hits = useMemo(() => {
    const cities = network.cities
      .flatMap((item) => {
        const score = scoreMatch(query, [item.name, ...item.aliases])
        return score === null ? [] : [{ item, score }]
      })
      .sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name))
      .slice(0, 8)
    const routes = network.routes
      .flatMap((item) => {
        const score = scoreMatch(query, [item.name])
        return score === null ? [] : [{ item, score }]
      })
      .sort((a, b) => a.score - b.score || b.item.weekdayTrips - a.item.weekdayTrips)
      .slice(0, 10)
    return { cities, routes }
  }, [network, query])
  const countries = useMemo(() => {
    const counts = new Map<string, number>()
    for (const route of network.routes) {
      for (const code of route.cc.split(",")) {
        if (!code) continue
        counts.set(code, (counts.get(code) || 0) + 1)
      }
    }
    return network.countries
      .map((item) => ({ ...item, count: counts.get(item.code) || 0 }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count)
  }, [network])

  const cityRoutes = (city ? index.routesByCity.get(city.id) ?? [] : []).filter((route) => {
    if (vehicle !== "all" && route.mode !== vehicle) return false
    if (country && !route.cc.split(",").includes(country)) return false
    return true
  })
  const searching = query.trim().length >= 2

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-3 p-3">
        <Tabs value={vehicle} onValueChange={(value) => onVehicle(value as VehicleFilter)}>
          <TabsList className="w-full">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="bus">
              <Bus />
              Bus
            </TabsTrigger>
            <TabsTrigger value="train">
              <TrainFront />
              Train
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex gap-1 overflow-x-auto pb-1">
          <Button size="xs" variant={country ? "outline" : "default"} onClick={() => onCountry(null)}>
            All countries
          </Button>
          {countries.map((item) => (
            <Button
              key={item.code}
              size="xs"
              variant={country === item.code ? "default" : "outline"}
              onClick={() => onCountry(country === item.code ? null : item.code)}
            >
              {item.name.replace(/^Kingdom of (the )?/, "")}
            </Button>
          ))}
        </div>
        {city ? (
          <button
            type="button"
            onClick={() => onCity(null)}
            className="flex items-center justify-between rounded-md border border-border px-2 py-1 text-left text-sm"
          >
            <span>
              {city.name} · {city.country}
            </span>
            <span className="text-muted-foreground">Clear</span>
          </button>
        ) : null}
        <Command className="bg-transparent p-0" shouldFilter={false}>
          <CommandInput placeholder="City or route" value={query} onValueChange={setQuery} />
          {searching ? (
            <CommandList>
              <CommandEmpty>No city or route matches that.</CommandEmpty>
              {hits.cities.length > 0 ? (
                <CommandGroup heading="Cities">
                  {hits.cities.map(({ item }) => (
                    <CommandItem
                      key={item.id}
                      value={item.id}
                      onSelect={() => {
                        onCity(item.id)
                        setQuery("")
                      }}
                    >
                      <span>{item.name}</span>
                      <span className="ml-auto text-xs text-muted-foreground">{item.country}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
              {hits.routes.length > 0 ? (
                <CommandGroup heading="Routes">
                  {hits.routes.map(({ item }) => (
                    <CommandItem
                      key={item.id}
                      value={item.id}
                      onSelect={() => {
                        onRoute(item.id)
                        setQuery("")
                      }}
                    >
                      <span className="truncate">{item.name}</span>
                      <Badge variant="outline" className="ml-auto">
                        {modeLabel(item.mode)}
                      </Badge>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
            </CommandList>
          ) : (
            <p className="px-2 pt-3 text-sm text-muted-foreground">Type a city or a route name.</p>
          )}
        </Command>
      </div>
      <Separator />
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 p-2">
          <p className="px-2 pt-1 text-xs tracking-wide text-muted-foreground uppercase">
            {city ? `Routes through ${city.name}` : "Often running"}
          </p>
          {(city ? cityRoutes : index.often.filter((route) => vehicle === "all" || route.mode === vehicle)).map((route) => (
            <button
              key={route.id}
              type="button"
              onClick={() => onRoute(route.id)}
              className="flex items-center justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-secondary"
            >
              <span className="text-sm">{route.name}</span>
              <span className="shrink-0 font-clock text-xs text-muted-foreground">
                {route.weekdayTrips > 0 ? `${route.weekdayTrips}/day` : modeLabel(route.mode)}
              </span>
            </button>
          ))}
          {city && cityRoutes.length === 0 ? (
            <p className="px-2 py-2 text-sm text-muted-foreground">No line through this city matches the filters.</p>
          ) : null}
        </div>
      </ScrollArea>
    </div>
  )
}
