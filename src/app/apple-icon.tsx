import { ImageResponse } from "next/og";

// The home-screen icon: one banknote on intaglio ink, its serial block in numbering-machine red (as src/app/icon.svg).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0F2A24" }}>
        <div style={{ position: "relative", display: "flex", width: 136, height: 84, background: "#E8EEEA", borderRadius: 4 }}>
          <div style={{ position: "absolute", left: 11, top: 11, right: 11, bottom: 11, border: "3px solid rgba(15,42,36,0.45)" }} />
          <div style={{ position: "absolute", right: 20, bottom: 19, width: 40, height: 19, background: "#C8102E" }} />
        </div>
      </div>
    ),
    size,
  );
}
