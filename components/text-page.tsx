import Link from "next/link"
import type { ReactNode } from "react"

export function TextPage({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <main className="h-dvh overflow-y-auto bg-[#F7F8F6] text-[#1a2420]">
      <div className={`mx-auto px-6 py-16 ${wide ? "max-w-3xl" : "max-w-xl"}`}>
        <p className="font-mono text-[11px] tracking-wide">
          <Link href="/" className="uppercase">
            Map
          </Link>
        </p>
        <h1 className="font-display mt-8 text-4xl tracking-tight">{title}</h1>
        <div className="mt-6 space-y-4 text-sm leading-6">{children}</div>
      </div>
    </main>
  )
}
