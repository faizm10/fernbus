import type { Metadata } from "next"

export const siteUrl = "https://roadblind.vercel.app"
export const siteName = "Roadblind"
export const siteTitle = "Roadblind — European coach and train map"
export const siteDescription =
  "Map of the public European FlixBus and FlixTrain timetable. Search a city, see where the coaches run, and read the schedule. Not an official Flix site."

export function pageMeta(title: string, description: string, path: string): Metadata {
  const full = `${title} — ${siteName}`
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: full,
      description,
      url: path,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Roadblind, a map of the European coach and train timetable" }],
    },
    twitter: { card: "summary_large_image", title: full, description },
  }
}
