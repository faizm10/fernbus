"use client"

import { useState } from "react"
import { DestinationBlind } from "@/components/destination-blind"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { formatClock, formatDuration, formatWhen, modeLabel, parseDay, scoreMatch, toIso } from "@/lib/format"
import type { City, PlanTrip } from "@/lib/types"

function CityField({
  label,
  city,
  cities,
  onPick,
}: {
  label: string
  city: City | null
  cities: City[]
  onPick: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const matches = cities
    .flatMap((item) => {
      const score = scoreMatch(query, [item.name, ...item.aliases])
      return score === null ? [] : [{ item, score }]
    })
    .sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name))
    .slice(0, 12)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="flex h-9 w-full items-center rounded-lg border border-border bg-background px-3 text-left text-sm">
        {city ? (
          <span>
            {city.name} · {city.country}
          </span>
        ) : (
          <span className="text-muted-foreground">{label}</span>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="City" value={query} onValueChange={setQuery} />
          <CommandList>
            {query.trim().length < 2 ? (
              <p className="px-3 py-4 text-sm text-muted-foreground">Type a city.</p>
            ) : matches.length === 0 ? (
              <CommandEmpty>No city with that name.</CommandEmpty>
            ) : (
              <CommandGroup>
                {matches.map(({ item }) => (
                  <CommandItem
                    key={item.id}
                    value={item.id}
                    onSelect={() => {
                      onPick(item.id)
                      setOpen(false)
                      setQuery("")
                    }}
                  >
                    <span>{item.name}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{item.country}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export function PlanPanel({
  cities,
  origin,
  destination,
  date,
  feedStart,
  feedEnd,
  trips,
  nextDate,
  selectedTripId,
  status,
  sameCity,
  onOrigin,
  onDestination,
  onDate,
  onShow,
  onSelect,
  onJump,
}: {
  cities: City[]
  origin: City | null
  destination: City | null
  date: string
  feedStart: string
  feedEnd: string
  trips: PlanTrip[] | null
  nextDate: string | null
  selectedTripId: string | null
  status: "idle" | "loading" | "ready" | "missing" | "failed"
  sameCity: boolean
  onOrigin: (id: string) => void
  onDestination: (id: string) => void
  onDate: (iso: string) => void
  onShow: () => void
  onSelect: (id: string) => void
  onJump: (iso: string) => void
}) {
  const [calendarOpen, setCalendarOpen] = useState(false)
  const selected = parseDay(date)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-2 p-3">
        <CityField label="From" city={origin} cities={cities} onPick={onOrigin} />
        <CityField label="To" city={destination} cities={cities} onPick={onDestination} />
        <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
          <PopoverTrigger className="flex h-9 w-full items-center rounded-lg border border-border bg-background px-3 text-left font-clock text-sm">
            {formatWhen(date)}
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={selected}
              defaultMonth={selected}
              onSelect={(day) => {
                if (!day) return
                onDate(toIso(day))
                setCalendarOpen(false)
              }}
              disabled={{ before: parseDay(feedStart), after: parseDay(feedEnd) }}
            />
          </PopoverContent>
        </Popover>
        <Button className="w-full" disabled={!origin || !destination || sameCity || status === "loading"} onClick={onShow}>
          {status === "loading" ? "Looking up trips…" : "Show trips"}
        </Button>
        {sameCity ? <p className="text-sm text-muted-foreground">Choose two different cities.</p> : null}
        {status === "missing" ? (
          <p className="text-sm">The timetable is not built yet. Run npm run build:data, then try again.</p>
        ) : null}
        {status === "failed" ? <p className="text-sm">The timetable could not be read.</p> : null}
      </div>
      <Separator />
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-2 p-3">
          {trips ? <p className="text-xs tracking-wide text-muted-foreground uppercase">Trips</p> : null}
          {trips && trips.length === 0 ? (
            <div className="text-sm">
              <p>No coach or train runs that day.</p>
              {nextDate ? (
                <button type="button" className="mt-2 underline" onClick={() => onJump(nextDate)}>
                  Next trip is {formatWhen(nextDate)}.
                </button>
              ) : null}
            </div>
          ) : null}
          {trips?.map((trip) => (
            <button
              key={trip.id}
              type="button"
              onClick={() => onSelect(trip.id)}
              aria-pressed={trip.id === selectedTripId}
              className={`rounded-lg border p-2 text-left ${trip.id === selectedTripId ? "border-[#1F6B3A]" : "border-transparent bg-secondary/60"}`}
            >
              <DestinationBlind text={`${trip.legs[0].from} — ${trip.legs[trip.legs.length - 1].to}`} time={formatClock(trip.depMin)} />
              <div className="mt-2 flex flex-col gap-1">
                {trip.legs.map((leg, index) => (
                  <p key={`${trip.id}-${index}`} className="font-clock text-xs">
                    {formatClock(leg.depMin)}–{formatClock(leg.arrMin)} · {modeLabel(leg.mode)} · {leg.from} – {leg.to}
                  </p>
                ))}
                <p className="text-xs text-muted-foreground">
                  {formatDuration(trip.arrMin - trip.depMin)}
                  {trip.kind === "direct"
                    ? ` · ${trip.legs[0].calls === 0 ? "No intermediate stops" : trip.legs[0].calls === 1 ? "1 stop" : `${trip.legs[0].calls} stops`}`
                    : ` · Change at ${trip.via} · ${trip.waitMin} min`}
                </p>
              </div>
            </button>
          ))}
        </div>
      </ScrollArea>
    </div>
  )
}
