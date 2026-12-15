import { TextPage } from "@/components/text-page"
import { pageMeta } from "@/lib/site"

export const metadata = pageMeta(
  "Privacy",
  "Roadblind has no account and saves no trips. The timetable query stays on this server. Mapbox receives the basemap requests.",
  "/privacy",
)

export default function PrivacyPage() {
  return (
    <TextPage title="Privacy">
      <p>There is no account and no saved trip. A search stays in the page until you leave or clear it.</p>
      <p>The timetable query runs on this server. It reads the published schedule and returns times, not a price and not a vehicle position.</p>
      <p>Mapbox receives the requests that draw the basemap. This site does not set its own cookies and does not run a separate analytics tag.</p>
    </TextPage>
  )
}
