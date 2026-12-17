/* eslint-disable @next/next/no-img-element -- next/og draws a plain <img>. */
import type { CSSProperties, ReactNode } from "react";

import { OG_FONT_FAMILY } from "@/lib/fonts/og";

/**
 * The four share images (Tuner 7.3e, drawn in .progress/drawings/pictures/
 * share-*.png), as next/og elements: a part, a car, a member, and DRVN for
 * every page without its own. 1200 × 630, in the light theme's colours, in
 * Inter Tight when its files are there (src/lib/fonts/og). No address on any
 * of them, no capitals, nothing heavier than 600.
 *
 * The colours are DESIGN.md's light tokens, written out: next/og draws
 * without the stylesheet.
 */
export const SHARE_SIZE = { width: 1200, height: 630 };

const C = {
  canvas: "#ececea",
  canvas2: "#e0e0dd",
  ink: "#0b0b0b",
  ink3: "#636361",
  tone: "#858582",
  signal: "#ee3124",
  panel: "#0b0b0b",
  panelInk: "#f8f8f7",
  panelTone: "#8e8e8b",
  panelLine: "rgba(255, 255, 255, 0.16)",
};

/** The no-photo marks the app draws (src/components/ui/icons.tsx): "image" for a part, "garage" for a car. */
const MARK = {
  part: [
    "M10.7 5.9a9.6 9.6 0 0 1 1.3-.3c6-.7 9.5 6.4 9.5 6.4a17.4 17.4 0 0 1-3 3.8M6.5 6.5A17 17 0 0 0 2.5 12S6 18.4 12 18.4a9.3 9.3 0 0 0 5.3-1.7",
    "M9.95 9.95a2.9 2.9 0 0 0 4.1 4.1",
    "m3.5 3.5 17 17",
  ],
  car: ["M3 21V8l9-5 9 5v13M7 21v-7h10v7M7 14h10"],
} as const;

const FONT = OG_FONT_FAMILY;

/** Cut to `lines` lines: next/og keeps to a line count with lineClamp. */
function clamp(lines: number): CSSProperties {
  return { display: "block", lineClamp: lines, overflow: "hidden" } as CSSProperties;
}

function Wordmark({ ink = C.ink, size = 34 }: { ink?: string; size?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", fontSize: size, fontWeight: 600, letterSpacing: -1, color: ink }}>
      DRVN
      <div style={{ width: size * 0.24, height: size * 0.24, borderRadius: size, background: C.signal, marginLeft: 3, marginBottom: size * 0.08 }} />
    </div>
  );
}

/** The photo at the left, 4:3, or the grey block with the app's no-photo mark. */
function Photo({ src, mark }: { src: string | null; mark: keyof typeof MARK }) {
  const box: CSSProperties = { width: 640, height: 480, borderRadius: 24, overflow: "hidden", display: "flex", flexShrink: 0 };
  if (src) return <img src={src} alt="" width={640} height={480} style={{ ...box, objectFit: "cover" }} />;
  return (
    <div style={{ ...box, background: C.canvas2, alignItems: "center", justifyContent: "center" }}>
      <svg width="104" height="104" viewBox="0 0 24 24" fill="none" stroke={C.ink3} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {MARK[mark].map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </div>
  );
}

/** A photo at the left and the words beside it: the part and the car. */
function Beside({ photo, mark, children, foot }: { photo: string | null; mark: keyof typeof MARK; children: ReactNode; foot?: string }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 48, padding: "0 40px", background: C.canvas, fontFamily: FONT, color: C.ink }}>
      <Photo src={photo} mark={mark} />
      <div style={{ flex: 1, height: 480, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <Wordmark />
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {children}
          {foot ? <div style={{ display: "flex", fontSize: 22, color: C.ink3 }}>{foot}</div> : null}
        </div>
      </div>
    </div>
  );
}

const LABEL: CSSProperties = { display: "flex", fontSize: 24, fontWeight: 500, color: C.ink3 };
const TITLE: CSSProperties = { fontSize: 46, fontWeight: 600, lineHeight: 1.08, letterSpacing: -1 };

/** A part: its photo, For sale / Reserved / Sold, its name in two lines at most, its price (none once sold), its seller. */
export function PartShare({ title, label, price, seller, photo }: { title: string; label: string; price: string; seller: string | null; photo: string | null }) {
  return (
    <Beside photo={photo} mark="part" foot="The parts marketplace for modified cars.">
      <div style={LABEL}>{label}</div>
      <div style={{ ...TITLE, ...clamp(2) }}>{title}</div>
      {price ? <div style={{ display: "flex", fontSize: 64, fontWeight: 600, letterSpacing: -2 }}>{price}</div> : null}
      {seller ? <div style={{ display: "flex", fontSize: 24, color: C.ink3 }}>Sold by {seller}</div> : null}
    </Beside>
  );
}

/** The words' column beside the photo (1200 − 2 × 40 − 640 − 48), and the
 *  height the car's name may take under the wordmark and its label. */
const BESIDE_WIDTH = 432;
const NAME_HEIGHT = 340;

/**
 * The largest size at which a car's whole name fits beside its photo. A car
 * is its full name, so the card never cuts it: a long one is set smaller.
 * Lines are counted by wrapping whole words at an Inter Tight semibold
 * letter's average width.
 */
export function carNameSize(name: string): number {
  const words = name.trim().split(/\s+/);
  for (const size of [52, 46, 40, 34, 30, 26]) {
    const perLine = Math.floor(BESIDE_WIDTH / (size * 0.56));
    let lines = 1;
    let used = 0;
    for (const word of words) {
      const need = used ? used + 1 + word.length : word.length;
      if (need <= perLine) used = need;
      else {
        lines += Math.ceil(word.length / perLine);
        used = word.length % perLine || perLine;
      }
    }
    if (lines * size * 1.08 <= NAME_HEIGHT) return size;
  }
  return 26;
}

/** A car: the member's own photo, and its whole year make model beside it, set to fit. */
export function CarShare({ title, photo }: { title: string; photo: string | null }) {
  return (
    <Beside photo={photo} mark="car">
      <div style={LABEL}>On DRVN</div>
      {/* Sized so the whole name fits; the clamp only guards a name past any real one. */}
      <div style={{ ...TITLE, fontSize: carNameSize(title), ...clamp(12) }}>{title}</div>
    </Beside>
  );
}

/** A member: their photo or initials, their name and handle, and their cars by year make model. */
export function ProfileShare({ name, handle, initials, avatar, cars }: { name: string; handle: string; initials: string; avatar: string | null; cars: string[] }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 64px 80px", background: C.canvas, fontFamily: FONT, color: C.ink }}>
      <Wordmark />
      <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
        {avatar ? (
          <img src={avatar} alt="" width={220} height={220} style={{ width: 220, height: 220, borderRadius: 220, objectFit: "cover" }} />
        ) : (
          <div style={{ width: 220, height: 220, borderRadius: 220, background: C.canvas2, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 88, fontWeight: 600, letterSpacing: -3, color: C.ink3 }}>
            {initials}
          </div>
        )}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ ...TITLE, fontSize: 52, ...clamp(1) }}>{name}</div>
          <div style={{ display: "flex", fontSize: 26, color: C.ink3 }}>{handle}</div>
          {cars.length ? (
            // Two lines at most: the first car in ink, the rest in the second tone.
            // A long first car wraps over both lines and ends "…", never cut
            // mid-word. Each later car stays whole: one that doesn't fit on
            // the second line drops to a third, which is hidden.
            <div style={{ display: "flex", flexWrap: "wrap", fontSize: 30, lineHeight: 1.25, maxHeight: 76, overflow: "hidden", fontWeight: 600, letterSpacing: -0.5, marginTop: 12 }}>
              {cars.map((car, index) =>
                index === 0 ? (
                  <span key={`${car}-${index}`} style={{ color: C.ink, maxWidth: "100%", marginRight: 10, ...clamp(2) }}>
                    {car}
                  </span>
                ) : (
                  <span
                    key={`${car}-${index}`}
                    style={{ color: C.tone, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%", marginRight: 10 }}
                  >
                    {`· ${car}`}
                  </span>
                )
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** "The **parts marketplace** for modified cars.", a word at a time: the bold words lit. */
const STATEMENT: [string, boolean][] = [
  ["The", false],
  ["parts", true],
  ["marketplace", true],
  ["for", false],
  ["modified", false],
  ["cars.", false],
];

/** DRVN, for every page without its own: the Panel, the statement, the needle. */
export function DrvnShare() {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "72px 72px 40px", background: C.panel, fontFamily: FONT }}>
      <Wordmark ink={C.panelInk} />
      <div style={{ display: "flex", flexDirection: "column", gap: 56 }}>
        <div style={{ display: "flex", flexWrap: "wrap", fontSize: 96, fontWeight: 600, lineHeight: 1.02, letterSpacing: -3, maxWidth: 1000 }}>
          {STATEMENT.map(([word, lit], index) => (
            <span key={index} style={{ color: lit ? C.panelInk : C.panelTone, marginRight: 24 }}>
              {word}
            </span>
          ))}
        </div>
        {/* The needle: a row of fine ticks, one of them red. */}
        <div style={{ display: "flex", justifyContent: "space-between", height: 18 }}>
          {Array.from({ length: 52 }, (_, index) => (
            <div key={index} style={{ width: index === 15 ? 2 : 1, height: index === 15 ? 30 : 18, marginTop: index === 15 ? -12 : 0, background: index === 15 ? C.signal : C.panelLine }} />
          ))}
        </div>
      </div>
    </div>
  );
}
