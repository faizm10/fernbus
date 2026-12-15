"use client"

import { useMemo, useState } from "react"
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { scoreMatch } from "@/lib/format"
import { planQuery } from "@/lib/match"
import type { City, Network, RouteRec } from "@/lib/types"

export function SearchPalette({
  open,
  network,
  hint = "City, route, or Berlin to Paris",
  onOpenChange,
  onCity,
  onRoute,
  onPlan,
  onCountry,
}: {
  open: boolean
  network: Network
  hint?: string
  onOpenChange: (open: boolean) => void
  onCity: (id: string) => void
  onRoute: (id: string) => void
  onPlan: (originId: string, destinationId: string) => void
  onCountry: (originId: string, countryCode: string) => void
}) {
  const [query, setQuery] = useState("")
  const plan = useMemo(() => planQuery(network, query), [network, query])

  const hits = useMemo(() => {
    if (plan) return { cities: [] as City[], routes: [] as RouteRec[] }
    const cities = network.cities
      .flatMap((item) => {
        const score = scoreMatch(query, [item.name, ...item.aliases])
        return score === null ? [] : [{ item, score }]
      })
      .sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name))
      .slice(0, 6)
      .map((row) => row.item)
    const routes = network.routes
      .flatMap((item) => {
        const score = scoreMatch(query, [item.name])
        return score === null ? [] : [{ item, score }]
      })
      .sort((a, b) => a.score - b.score || b.item.weekdayTrips - a.item.weekdayTrips)
      .slice(0, 8)
      .map((row) => row.item)
    return { cities, routes }
  }, [network, query, plan])

  const searching = query.trim().length >= 2

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) setQuery("")
      }}
      title="Search"
      description={hint}
      showCloseButton={false}
      className="border border-[#D5DDD6] bg-[#F7F8F6] shadow-none sm:max-w-md"
    >
      <Command shouldFilter={false} className="bg-transparent">
        <CommandInput placeholder={hint} value={query} onValueChange={setQuery} />
        <CommandList>
          {!searching ? <p className="px-3 py-4 text-sm text-muted-foreground">Type a city or a route name.</p> : null}
          {searching && !plan && hits.cities.length === 0 && hits.routes.length === 0 ? (
            <CommandEmpty>No city or route matches that.</CommandEmpty>
          ) : null}
          {plan?.kind === "cities" ? (
            <CommandGroup>
              <CommandItem
                value={`${plan.from.id}-${plan.to.id}`}
                onSelect={() => {
                  onPlan(plan.from.id, plan.to.id)
                  onOpenChange(false)
                  setQuery("")
                }}
              >
                {plan.from.name} to {plan.to.name}
              </CommandItem>
            </CommandGroup>
          ) : null}
          {plan?.kind === "country" ? (
            <CommandGroup>
              <CommandItem
                value={`${plan.from.id}-${plan.country.code}`}
                onSelect={() => {
                  onCountry(plan.from.id, plan.country.code)
                  onOpenChange(false)
                  setQuery("")
                }}
              >
                {plan.from.name} to {plan.country.name}
              </CommandItem>
            </CommandGroup>
          ) : null}
          {hits.cities.length > 0 ? (
            <CommandGroup heading="Cities">
              {hits.cities.map((city) => (
                <CommandItem
                  key={city.id}
                  value={city.id}
                  onSelect={() => {
                    onCity(city.id)
                    onOpenChange(false)
                    setQuery("")
                  }}
                >
                  <span>{city.name}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{city.country}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
          {hits.routes.length > 0 ? (
            <CommandGroup heading="Routes">
              {hits.routes.map((route) => (
                <CommandItem
                  key={route.id}
                  value={route.id}
                  onSelect={() => {
                    onRoute(route.id)
                    onOpenChange(false)
                    setQuery("")
                  }}
                >
                  <span className="truncate">{route.name}</span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {route.agency === "greyhound" ? "Greyhound" : route.agency === "flix" ? "FlixBus" : route.mode === "train" ? "Train" : "Bus"}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
