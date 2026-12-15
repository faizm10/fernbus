import Link from "next/link"
import type { ReactNode } from "react"

export function TextPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-xl bg-[#F7F8F6] px-6 py-16 text-[#1a2420]">
      <p className="font-mono text-[11px] tracking-wide">
        <Link href="/" className="uppercase">
          Map
        </Link>
      </p>
      <h1 className="font-display mt-8 text-4xl tracking-tight">{title}</h1>
      <div className="mt-6 space-y-4 text-sm leading-6">{children}</div>
    </main>
  )
}
