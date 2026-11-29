import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import site from "@/lib/site.json";

// The link preview on X, Discord and Telegram, and the gallery thumbnail: the logo, the thesis and an uncut sheet of
// blank notes (unnumbered: an illustration of the product, never a claim about any sale's state).
export const alt = `${site.name}: ${site.thesis}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#0F2A24";
const PAPER = "#E8EEEA";
const RED = "#C8102E";

/** Bodoni Moda SemiBold (SIL Open Font License), bundled so the preview never falls back to another face. */
const bodoni = () => readFile(join(process.cwd(), "src/app/fonts/BodoniModa-SemiBold.ttf"));
/** Public Sans Regular (SIL Open Font License): the site's text face, for everything that isn't display. */
const publicSans = () => readFile(join(process.cwd(), "src/app/fonts/PublicSans-Regular.ttf"));

function Note({ w, h }: { w: number; h: number }) {
  return (
    <div style={{ position: "relative", display: "flex", width: w, height: h, background: PAPER, borderRadius: 3 }}>
      <div style={{ position: "absolute", left: 5, top: 5, right: 5, bottom: 5, border: `1.5px solid rgba(15,42,36,0.4)` }} />
    </div>
  );
}

export default async function Image() {
  const headline = "Never one unit too many.";
  const [font, sans] = await Promise.all([bodoni(), publicSans()]);
  const display = "Bodoni";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, background: INK, color: PAPER, fontFamily: "Public Sans" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ position: "relative", display: "flex", width: 70, height: 45, background: PAPER, borderRadius: 4 }}>
            <div style={{ position: "absolute", left: 6, top: 6, right: 6, bottom: 6, border: `2.5px solid rgba(15,42,36,0.45)` }} />
            <div style={{ position: "absolute", right: 12, bottom: 11, width: 19, height: 9, background: RED }} />
          </div>
          <div style={{ fontSize: 44, fontFamily: display, fontWeight: 600 }}>Dwindle</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 84, lineHeight: 1.02, fontFamily: display, fontWeight: 600 }}>{headline}</div>
          <div style={{ fontSize: 30, lineHeight: 1.3, color: "rgba(232,238,234,0.82)", maxWidth: 980 }}>
            One supply sells on two chains at once, and every losing bid comes back on its own chain.
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 6 }}>
            {Array.from({ length: 10 }, (_, i) => (
              <Note key={i} w={50} h={30} />
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 22, color: "rgba(232,238,234,0.75)" }}>
            <svg width="18" height="18" viewBox="0 0 1280 1280">
              <path fill="#0000FF" d="M0,101.12c0-34.64,0-51.95,6.53-65.28,6.25-12.76,16.56-23.07,29.32-29.32C49.17,0,66.48,0,101.12,0h1077.76c34.63,0,51.96,0,65.28,6.53,12.75,6.25,23.06,16.56,29.32,29.32,6.52,13.32,6.52,30.64,6.52,65.28v1077.76c0,34.63,0,51.96-6.52,65.28-6.26,12.75-16.57,23.06-29.32,29.32-13.32,6.52-30.65,6.52-65.28,6.52H101.12c-34.64,0-51.95,0-65.28-6.52-12.76-6.26-23.07-16.57-29.32-29.32-6.53-13.32-6.53-30.65-6.53-65.28V101.12Z" />
            </svg>
            Base Sepolia
            <div style={{ width: 6 }} />
            <svg width="20" height="20" viewBox="0 0 245 244">
              <path
                fill="#F50DB4"
                d="M244.729 119.679C178.601 119.679 125.051 66.0743 125.051 0H120.408V119.679H0.729492V124.321C66.8578 124.321 120.408 177.926 120.408 244H125.051V124.321H244.729V119.679Z"
              />
            </svg>
            Unichain Sepolia
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [
        { name: "Bodoni", data: font, weight: 600, style: "normal" },
        { name: "Public Sans", data: sans, weight: 400, style: "normal" },
      ] },
  );
}
