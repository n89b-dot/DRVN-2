/**
 * The words of the saved-search digest (N78), in the one email template
 * (./layout.ts, 7.3d). Pure: src/lib/saved-search-digests.ts claims a digest,
 * looks up its photos and calls this.
 *
 * The digest's content was frozen when it was admitted, so every retry says
 * the same parts at the same prices; only the photos are looked up at send.
 */
import type { EmailMessage } from "@/lib/email/send";
import { money } from "@/lib/format";
import { listingHref } from "@/lib/marketplace/state";

import { mailHtml, type MailBlock } from "./layout";

export type DigestContent = {
  search_name: string;
  href: string;
  match_count: number;
  /** The frozen items: `{ id, title, price_cents }` each. */
  items: unknown;
};

type Item = { id: string; title: string; price_cents: number | null };

function readItems(value: unknown): Item[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const { id, title, price_cents } = item as Record<string, unknown>;
    if (typeof id !== "string" || typeof title !== "string") return [];
    return [{ id, title, price_cents: typeof price_cents === "number" ? price_cents : null }];
  });
}

/** The listing ids a digest names, for its photos. */
export function digestItemIds(items: unknown): string[] {
  return readItems(items).map((item) => item.id);
}

/**
 * One digest as an email. `photos`: each part's photo by listing id, a
 * stable public address (saved-search-digests.ts, digestPhotos); a part
 * without one shows the grey space a photo loads into. The plain text has
 * no photos.
 */
export function renderDigest(
  digest: DigestContent,
  origin: string,
  photos: ReadonlyMap<string, string> = new Map(),
): Omit<EmailMessage, "to" | "idempotencyKey"> {
  const items = readItems(digest.items);
  const name = digest.search_name;
  const subject = digest.match_count === 1 && items[0]
    ? `New match for ${name}: ${items[0].title}`
    : `${digest.match_count} new parts match ${name}`;
  const lines = items.map((item) => ({
    id: item.id,
    title: item.title,
    price: item.price_cents === null ? null : money.format(item.price_cents / 100),
    url: origin + listingHref(item.id),
  }));
  const more = digest.match_count - items.length;
  const all = origin + digest.href;
  const settings = `${origin}/settings/notifications`;
  const saved = `${origin}/saved`;
  const footer = "You get at most one email a day for each saved search with alerts on.";

  const text = [
    `New parts matching ${name} since our last email:`,
    "",
    ...lines.map((line) => `- ${line.title}${line.price ? ` (${line.price})` : ""}\n  ${line.url}`),
    ...(more > 0 ? ["", `And ${more} more.`] : []),
    "",
    `See them all: ${all}`,
    "",
    footer,
    `Stop these emails: ${settings}`,
    `Turn off alerts for this search: ${saved}`,
  ].join("\n");

  const blocks: MailBlock[] = [
    { parts: lines.map((line) => ({ title: line.title, price: line.price, href: line.url, photo: photos.get(line.id) ?? null })) },
    ...(more > 0 ? [{ p: `And ${more} more.` }] : []),
    { button: { label: "See them all", href: all } },
    { small: footer },
  ];
  const html = mailHtml({
    subject,
    preview: lines.map((line) => line.title).join(" · "),
    statement: [{ text: "New parts matching ", tone: true }, { text: name }, { text: " since our last email:", tone: true }],
    blocks,
    footer: [{ label: "Stop these emails", href: settings }, " · ", { label: "Turn off alerts for this search", href: saved }],
  });

  return { subject, text, html };
}
