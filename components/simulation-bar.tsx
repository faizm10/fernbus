"use client"

import { Pause, Play, X } from "lucide-react"
import { DateStepper } from "@/components/plan/trip-form"
import { formatClock } from "@/lib/format"
import { FLIX_INK, GREYHOUND_INK, TRAIN_INK } from "@/lib/route-colors"
import type { Region } from "@/lib/types"

export const SPEEDS = [
  { label: "1×", perSecond: 2, title: "2 timetable minutes a second" },
  { label: "5×", perSecond: 10, title: "10 timetable minutes a second" },
  { label: "20×", perSecond: 40, title: "40 timetable minutes a second" },
] as const

export function SimulationBar({
  region,
  clockMin,
  maxMin,
  playing,
  speed,
  date,
  feedStart,
  feedEnd,
  count,
  watch,
  onPlay,
  onSeek,
  onSpeed,
  onDate,
  onStopWatching,
  onClose,
}: {
  region: Region
  clockMin: number
  maxMin: number
  playing: boolean
  speed: number
  date: string
  feedStart: string
  feedEnd: string
  count: number
  watch: { title: string; status: string } | null
  onPlay: () => void
  onSeek: (minute: number) => void
  onSpeed: (perSecond: number) => void
  onDate: (iso: string) => void
  onStopWatching: () => void
  onClose: () => void
}) {
  const ticks = maxMin > 1440 ? [0, 360, 720, 1080, 1440, 1800, 2160, 2520, 2880].filter((tick) => tick <= maxMin) : [0, 360, 720, 1080, 1440]
  const legend =
    region === "us"
      ? [
          { color: FLIX_INK, label: "FlixBus" },
          { color: GREYHOUND_INK, label: "Greyhound" },
        ]
      : [
          { color: FLIX_INK, label: "Bus" },
          { color: TRAIN_INK, label: "Train" },
        ]
  return (
    <section
      aria-label="Timetable simulation"
      className="pointer-events-auto absolute right-3 bottom-3 left-3 mx-auto flex max-w-2xl flex-col gap-2 rounded-lg border border-[#d5ddd6] bg-[#F7F8F6]/95 px-3 py-2.5 text-[#1a2420] shadow-sm backdrop-blur"
    >
      {watch ? (
        <div className="flex items-start justify-between gap-2 rounded-md bg-[#1a2420] px-2.5 py-1.5 text-[#F7F8F6]">
          <div className="min-w-0">
            <p className="truncate font-mono text-[11px] tracking-wide uppercase">
              <span className="mr-1.5 inline-block size-2 rounded-full bg-[#E6FF55] align-middle" />
              Watching {watch.title}
            </p>
            <p className="truncate text-[12px] text-[#d5ddd6]">{watch.status}</p>
          </div>
          <button type="button" className="shrink-0 font-mono text-[10px] uppercase underline" onClick={onStopWatching}>
            Whole network
          </button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <button
          type="button"
          onClick={onPlay}
          aria-label={playing ? "Pause" : "Play"}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-[#1a2420] text-[#F7F8F6] hover:bg-[#2c3a34]"
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4 translate-x-px" />}
        </button>
        <p className="font-mono text-xl tabular-nums" aria-live="off">
          {formatClock(Math.floor(clockMin))}
        </p>
        <DateStepper date={date} feedStart={feedStart} feedEnd={feedEnd} onDate={onDate} compact />
        <div role="radiogroup" aria-label="Speed" className="flex overflow-hidden rounded-md border border-[#d5ddd6] font-mono text-[11px]">
          {SPEEDS.map((item) => (
            <button
              key={item.label}
              type="button"
              role="radio"
              aria-checked={speed === item.perSecond}
              title={item.title}
              onClick={() => onSpeed(item.perSecond)}
              className={`px-2 py-1 ${speed === item.perSecond ? "bg-[#1a2420] text-[#F7F8F6]" : "hover:bg-[#e8ece8]"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Close simulation" className="ml-auto grid size-7 place-items-center rounded text-[#5c675f] hover:bg-[#e8ece8]" onClick={onClose}>
          <X className="size-4" />
        </button>
      </div>
      <div>
        <input
          type="range"
          min={0}
          max={maxMin - 1}
          step={1}
          value={Math.min(Math.floor(clockMin), maxMin - 1)}
          onChange={(event) => onSeek(Number(event.target.value))}
          aria-label="Time of day"
          aria-valuetext={formatClock(Math.floor(clockMin))}
          className="w-full accent-[#1a2420]"
        />
        <div className="relative h-3 font-mono text-[9px] text-[#5c675f]">
          {ticks.map((tick) => (
            <span key={tick} className="absolute -translate-x-1/2" style={{ left: `${(tick / maxMin) * 100}%` }}>
              {tick === maxMin ? "" : formatClock(tick).slice(0, 5)}
            </span>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-[#5c675f]">
        <span className="text-[#1a2420]">
          {count.toLocaleString("en-GB")} {count === 1 ? "coach" : "coaches"} on the road
        </span>
        {legend.map((item) => (
          <span key={item.label}>
            <span
              className="mr-1 inline-block size-2 rounded-full align-middle"
              style={{ background: item.color, boxShadow: "0 0 0 2px #E6FF55, 0 0 0 3px #1a2420" }}
            />
            {item.label}
          </span>
        ))}
        <span className="ml-auto">Scheduled positions, not live vehicles · Space to play or pause</span>
      </div>
    </section>
  )
}
