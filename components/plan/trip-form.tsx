"use client"

import { ArrowDownUp, ChevronLeft, ChevronRight, X } from "lucide-react"
import { useMemo, useState } from "react"
import { Calendar } from "@/components/ui/calendar"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { formatWhen, parseDay, scoreMatch } from "@/lib/format"
import { shiftDay } from "@/lib/day"
import type { City } from "@/lib/types"

function CityField({
  label,
  placeholder,
  value,
  cities,
  autoOpen,
  onPick,
}: {
  label: string
  placeholder: string
  value: string | null
  cities: City[]
  autoOpen?: boolean
  onPick: (id: string) => void
}) {
  const [open, setOpen] = useState(Boolean(autoOpen))
  const [query, setQuery] = useState("")
  const matches = useMemo(
    () =>
      cities
        .flatMap((item) => {
          const score = scoreMatch(query, [item.name, ...item.aliases])
          return score === null ? [] : [{ item, score }]
        })
        .sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name))
        .slice(0, 10),
    [cities, query],
  )
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery("")
      }}
    >
      <PopoverTrigger className="flex h-9 w-full items-center gap-2 rounded-md border border-[#d5ddd6] bg-white px-2.5 text-left text-sm text-[#1a2420] outline-none focus-visible:ring-2 focus-visible:ring-[#1a2420]/30">
        <span className="w-9 shrink-0 font-mono text-[10px] tracking-wide text-[#5c675f] uppercase">{label}</span>
        {value ? <span className="truncate">{value}</span> : <span className="truncate text-[#8a948d]">{placeholder}</span>}
      </PopoverTrigger>
      <PopoverContent className="w-[var(--anchor-width)] min-w-64 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Type a city" value={query} onValueChange={setQuery} />
          <CommandList>
            {query.trim().length < 2 ? (
              <p className="px-3 py-3 text-sm text-muted-foreground">Type at least two letters.</p>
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

export function DateStepper({
  date,
  feedStart,
  feedEnd,
  onDate,
  compact,
}: {
  date: string
  feedStart: string
  feedEnd: string
  onDate: (iso: string) => void
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const before = shiftDay(date, -1)
  const after = shiftDay(date, 1)
  const arrow = "grid size-7 place-items-center rounded text-[#1a2420] hover:bg-[#e8ece8] disabled:opacity-30 disabled:hover:bg-transparent"
  return (
    <div className={`flex items-center ${compact ? "" : "h-9 rounded-md border border-[#d5ddd6] bg-white px-1"}`}>
      <button type="button" aria-label="Previous day" className={arrow} disabled={before < feedStart} onClick={() => onDate(before)}>
        <ChevronLeft className="size-4" />
      </button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className={`rounded px-2 font-mono text-[12px] text-[#1a2420] hover:bg-[#e8ece8] ${compact ? "" : "flex-1 py-1"}`}>
          {formatWhen(date)}
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="center">
          <Calendar
            mode="single"
            selected={parseDay(date)}
            defaultMonth={parseDay(date)}
            onSelect={(day) => {
              if (!day) return
              const iso = shiftDay(day, 0)
              onDate(iso)
              setOpen(false)
            }}
            disabled={{ before: parseDay(feedStart), after: parseDay(feedEnd) }}
          />
        </PopoverContent>
      </Popover>
      <button type="button" aria-label="Next day" className={arrow} disabled={after > feedEnd} onClick={() => onDate(after)}>
        <ChevronRight className="size-4" />
      </button>
    </div>
  )
}

export function TripForm({
  cities,
  origin,
  destination,
  date,
  feedStart,
  feedEnd,
  onOrigin,
  onDestination,
  onSwap,
  onDate,
  onClose,
}: {
  cities: City[]
  origin: string | null
  destination: string | null
  date: string
  feedStart: string
  feedEnd: string
  onOrigin: (id: string) => void
  onDestination: (id: string) => void
  onSwap: (() => void) | null
  onDate: (iso: string) => void
  onClose: () => void
}) {
  return (
    <section aria-label="Plan a trip" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="font-mono text-[11px] tracking-wide text-[#1a2420] uppercase">Plan a trip</h2>
        <button type="button" aria-label="Close trip planner" className="grid size-6 place-items-center rounded text-[#5c675f] hover:bg-[#e8ece8]" onClick={onClose}>
          <X className="size-3.5" />
        </button>
      </div>
      <div className="relative flex flex-col gap-1.5">
        <CityField label="From" placeholder="Where you leave from" value={origin} cities={cities} autoOpen={!origin} onPick={onOrigin} />
        <CityField key={origin ? "to-ready" : "to-waiting"} label="To" placeholder="Where you are going" value={destination} cities={cities} autoOpen={Boolean(origin) && !destination} onPick={onDestination} />
        <button
          type="button"
          aria-label="Swap from and to"
          disabled={!onSwap}
          onClick={() => onSwap?.()}
          className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full border border-[#d5ddd6] bg-[#F7F8F6] text-[#1a2420] hover:bg-[#e8ece8] disabled:opacity-40"
        >
          <ArrowDownUp className="size-3.5" />
        </button>
      </div>
      <DateStepper date={date} feedStart={feedStart} feedEnd={feedEnd} onDate={onDate} />
      {!origin || !destination ? (
        <p className="text-[12px] text-[#5c675f]">
          {!origin ? "Choose a city to leave from." : "Now choose where you are going."} Trips appear as soon as both are set.
        </p>
      ) : null}
    </section>
  )
}
