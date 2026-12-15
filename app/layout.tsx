import type { Metadata } from "next"
import { Barlow_Condensed, IBM_Plex_Mono, Schibsted_Grotesk } from "next/font/google"
import { TooltipProvider } from "@/components/ui/tooltip"
import "./globals.css"

const sans = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-schibsted",
})

const display = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-barlow",
})

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex",
})

export const metadata: Metadata = {
  title: "Europe coach map",
  description: "FlixBus and FlixTrain schedules across Europe, drawn from the public GTFS feed.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  )
}
