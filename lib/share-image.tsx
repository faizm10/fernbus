import { ImageResponse } from "next/og"

export const shareSize = { width: 1200, height: 630 }
export const shareContentType = "image/png"
export const shareAlt = "Roadblind, a map of the European coach and train timetable"

export function shareImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          background: "#e4eae3",
          color: "#1a2420",
          padding: "72px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignSelf: "flex-start",
            background: "#14120e",
            color: "#f0c14a",
            fontSize: 42,
            letterSpacing: 6,
            padding: "18px 22px",
          }}
        >
          ROADBLIND
        </div>
        <div style={{ display: "flex", marginTop: 36, fontSize: 64, lineHeight: 1.05 }}>European coach and train map</div>
        <div style={{ display: "flex", marginTop: 24, fontSize: 28, color: "#5c6b64" }}>
          Public FlixBus and FlixTrain timetable. Not an official Flix site.
        </div>
      </div>
    ),
    shareSize,
  )
}

export function markIcon(size: number) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#14120e",
          color: "#f0c14a",
          fontSize: Math.round(size * 0.62),
          letterSpacing: -1,
        }}
      >
        R
      </div>
    ),
    { width: size, height: size },
  )
}
