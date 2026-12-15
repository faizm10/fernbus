import { MapApp } from "@/components/map-app"
import { siteDescription, siteName, siteUrl } from "@/lib/site"

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      name: siteName,
      url: siteUrl,
      description: siteDescription,
    },
    {
      "@type": "WebApplication",
      name: siteName,
      url: siteUrl,
      applicationCategory: "TravelApplication",
      operatingSystem: "Web",
      isAccessibleForFree: true,
      description: siteDescription,
    },
  ],
}

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <h1 className="sr-only">Roadblind, a map of European coach and train timetables</h1>
      <MapApp />
    </>
  )
}
