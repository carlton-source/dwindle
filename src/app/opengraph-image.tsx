import { cacheLife } from "next/cache";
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

/** Bodoni Moda from Google Fonts, subset to the text drawn; undefined if the fetch fails (the default face is used). */
async function bodoni(text: string): Promise<ArrayBuffer | undefined> {
  "use cache";
  cacheLife("max");
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Bodoni+Moda:wght@600&text=${encodeURIComponent(text)}`)).text();
    const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : undefined;
  } catch {
    return undefined;
  }
}

function Note({ w, h }: { w: number; h: number }) {
  return (
    <div style={{ position: "relative", display: "flex", width: w, height: h, background: PAPER, borderRadius: 3 }}>
      <div style={{ position: "absolute", left: 5, top: 5, right: 5, bottom: 5, border: `1.5px solid rgba(15,42,36,0.4)` }} />
    </div>
  );
}

export default async function Image() {
  const headline = "Never one unit too many.";
  const font = await bodoni(`Dwindle${headline}`);
  const display = font ? "Bodoni" : undefined;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, background: INK, color: PAPER }}>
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
            <div style={{ width: 18, height: 18, background: "#0000FF", borderRadius: 2 }} />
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
    { ...size, fonts: font ? [{ name: "Bodoni", data: font, weight: 600, style: "normal" }] : undefined },
  );
}
