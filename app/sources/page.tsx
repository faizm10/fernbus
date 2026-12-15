import { TextPage } from "@/components/text-page"
import { pageMeta, siteName, siteUrl } from "@/lib/site"

export const metadata = pageMeta(
  "Sources",
  "The European and North American coach timetables come from the public FlixMobility Tech GmbH GTFS feeds, under the Open Database License. Not an official Flix or Greyhound site.",
  "/sources",
)

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  name: "Sources",
  url: `${siteUrl}/sources`,
  isPartOf: { "@type": "WebSite", name: siteName, url: siteUrl },
  citation: ["https://gtfs.gis.flix.tech/gtfs_generic_eu.zip", "https://gtfs.gis.flix.tech/gtfs_generic_us.zip"],
  license: "https://opendatacommons.org/licenses/odbl/1.0/",
}

export default function SourcesPage() {
  return (
    <TextPage title="Sources">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <p>
        The timetables are the public feeds published by FlixMobility Tech GmbH. Europe is{" "}
        <a className="underline" href="https://gtfs.gis.flix.tech/gtfs_generic_eu.zip">
          gtfs_generic_eu.zip
        </a>
        . North America is{" "}
        <a className="underline" href="https://gtfs.gis.flix.tech/gtfs_generic_us.zip">
          gtfs_generic_us.zip
        </a>
        , and it includes FlixBus and Greyhound. The Great Britain archive is not included.
      </p>
      <p>
        Both feeds are under the{" "}
        <a className="underline" href="https://opendatacommons.org/licenses/odbl/1.0/">
          Open Database License
        </a>
        . This is not an official Flix or Greyhound site. The feeds have no fares and no live vehicles.
      </p>
      <p>
        The basemap is Mapbox Light. Where the published shape leaves a stop-to-stop gap, Mapbox Directions driving fills that gap only.
      </p>
      <p>
        The map is <a className="underline" href="https://roadblind.vercel.app">roadblind.vercel.app</a>. The source is{" "}
        <a className="underline" href="https://github.com/faizm10/roadblind">
          github.com/faizm10/roadblind
        </a>
        .
      </p>
    </TextPage>
  )
}
