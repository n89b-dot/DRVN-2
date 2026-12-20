import { describe, expect, it } from "vitest";

import { mailHtml } from "./layout";

/** An email keeps the app's spacing: 4, 8, 12, 16, 20, 24, then steps of 8 (round 9, residue). */
const ON_SCALE = (px: number) => px === 0 || [4, 12, 20].includes(px) || px % 8 === 0;

describe("the email's spacing", () => {
  it("every padding and margin is on the app's scale", () => {
    const html = mailHtml({
      subject: "Your part sold",
      preview: "Paid to you in two days",
      statement: [{ text: "Your part " }, { text: "sold.", tone: true }],
      blocks: [
        { p: "Kaito bought it." },
        { rows: [{ label: "Part", value: "$120.00" }, { label: "You get", value: "$108.00", strong: true }] },
        { button: { label: "See the order", href: "https://drvn.test/orders/1" } },
        { parts: [{ title: "Coilovers", price: "$900.00", href: "https://drvn.test/listings/1", photo: null }] },
        { ask: { title: "Questions?", text: "Reply to this email." } },
        { small: "Sent because you sell on DRVN." },
      ],
      footer: ["DRVN", { label: "Settings", href: "https://drvn.test/settings" }],
    });
    // The wordmark's dot sits 2px after the N: an optical adjustment, as in the app's wordmark.
    const body = html.replace(/<span class="x-dot"[^>]*>/, "");
    const off = [...body.matchAll(/(?:padding|margin)(?:-[a-z]+)?:\s*([^;"!]+)/g)]
      .flatMap((m) => [...m[1].matchAll(/(\d+(?:\.\d+)?)px/g)].map((n) => Number(n[1])))
      .filter((px) => !ON_SCALE(px));
    expect(off).toEqual([]);
  });
});
