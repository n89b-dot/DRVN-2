/**
 * The one email template (7.3d): every order email, the saved-search digest
 * and the four sign-in emails are drawn by it.
 *
 * The wordmark with its red dot; a block on the canvas grey; the statement
 * in two tones (bold and grey, as far as mail apps allow); the email's own
 * lines; one black button; "— DRVN"; and under the block a footer saying why
 * the reader got it. Dark where the mail app honours `prefers-color-scheme`.
 *
 * Built from tables and inline styles, because that is what mail apps read;
 * the `<style>` block only adds the phone and dark rules on top. Colours are
 * the tokens written in (palette.ts). Every word passed in is escaped here,
 * so a caller hands over plain text, never HTML.
 */
import { MAIL_DARK, MAIL_FONT, MAIL_LIGHT } from "./palette";

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** A piece of the statement: ink, or the grey second tone. */
export type MailWords = { text: string; tone?: boolean };
export type MailLink = { label: string; href: string };
/** A line of a receipt: what, and how much. The last line of a list is usually the total. */
export type MailRow = { label: string; value: string; strong?: boolean };
/** A part in a list: its photo (a stable public address, or none), its name, its price. */
export type MailPart = { title: string; price: string | null; href: string; photo: string | null };

export type MailBlock =
  | { p: string }
  | { small: string }
  | { button: MailLink }
  | { rows: MailRow[] }
  | { parts: MailPart[] }
  | { ask: { title: string; text: string } }
  /** Only where the template is filled in by someone else (Supabase Auth): kept when `when` is set there. */
  | { when: string; blocks: MailBlock[] };

export type MailContent = {
  /** The document's title: the email's subject. */
  subject: string;
  /** The line a mail app shows beside the subject; hidden in the email itself. */
  preview?: string;
  statement: MailWords[];
  blocks: MailBlock[];
  /** Why the reader got it: words and links. */
  footer: (string | MailLink)[];
};

const L = MAIL_LIGHT;
const D = MAIL_DARK;

const STYLE = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
body { margin: 0; padding: 0; -webkit-text-size-adjust: 100%; }
@media (max-width: 600px) {
  .x-outer { padding: 12px 0 32px !important; }
  .x-block { border-radius: 0 !important; padding: 24px 20px !important; }
  .x-foot { padding: 16px 20px 0 !important; }
  .x-h { font-size: 24px !important; }
}
@media (prefers-color-scheme: dark) {
  .x-canvas { background-color: ${D["canvas-2"]} !important; }
  .x-block { background-color: ${D.raised} !important; color: ${D.ink} !important; }
  .x-ink { color: ${D.ink} !important; }
  .x-ink2 { color: ${D["ink-2"]} !important; }
  .x-ink3 { color: ${D["ink-3"]} !important; }
  .x-tone { color: ${D.tone} !important; }
  .x-dot { background-color: ${D.signal} !important; }
  .x-btn { background-color: ${D.ink} !important; color: ${D["on-ink"]} !important; }
  .x-ask { background-color: ${D["canvas-2"]} !important; }
  .x-photo { background-color: ${D["canvas-3"]} !important; }
  .x-hair { border-color: ${D.hair} !important; }
}`;

const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
const P = `margin:0 0 12px;font-size:16px;line-height:1.5;color:${L.ink};`;

function words(parts: MailWords[]): string {
  return parts
    .map((part) => (part.tone
      ? `<span class="x-tone" style="color:${L.tone};">${escapeHtml(part.text)}</span>`
      : `<span class="x-ink" style="color:${L.ink};">${escapeHtml(part.text)}</span>`))
    .join("");
}

function button({ label, href }: MailLink): string {
  return [
    `<table ${TABLE} style="margin:12px 0 8px;"><tr>`,
    `<td class="x-btn" style="border-radius:999px;background-color:${L.ink};">`,
    `<a class="x-btn" href="${escapeHtml(href)}" style="display:inline-block;padding:14px 24px;border-radius:999px;background-color:${L.ink};color:${L["on-ink"]};font-family:${MAIL_FONT};font-size:16px;font-weight:600;line-height:1.25;text-decoration:none;">${escapeHtml(label)}</a>`,
    "</td></tr></table>",
  ].join("");
}

function rows(list: MailRow[]): string {
  const cells = list.map((row, i) => {
    const last = i === list.length - 1;
    const rule = last ? "" : `border-bottom:1px solid ${L.hair};`;
    const weight = row.strong ? "font-weight:600;" : "";
    return [
      "<tr>",
      `<td class="x-ink x-hair" style="padding:10px 0;${rule}font-size:15px;line-height:1.4;color:${L.ink};${weight}">${escapeHtml(row.label)}</td>`,
      `<td class="x-ink x-hair" align="right" style="padding:10px 0 10px 16px;${rule}font-size:15px;line-height:1.4;color:${L.ink};${weight}white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(row.value)}</td>`,
      "</tr>",
    ].join("");
  });
  return `<table ${TABLE} width="100%" style="margin:4px 0 12px;border-collapse:collapse;">${cells.join("")}</table>`;
}

function parts(list: MailPart[]): string {
  return `<div style="margin:0 0 16px;">${list
    .map((part) => {
      const photo = part.photo
        ? `<a href="${escapeHtml(part.href)}" style="text-decoration:none;"><img src="${escapeHtml(part.photo)}" width="96" height="72" alt="${escapeHtml(part.title)}" style="display:block;width:96px;height:72px;border:0;border-radius:12px;object-fit:cover;"></a>`
        : `<div class="x-photo" style="width:96px;height:72px;border-radius:12px;background-color:${L["canvas-3"]};"></div>`;
      const price = part.price ? `<div class="x-ink2" style="margin-top:2px;font-size:14px;line-height:1.4;color:${L["ink-2"]};font-variant-numeric:tabular-nums;">${escapeHtml(part.price)}</div>` : "";
      return [
        `<table ${TABLE} width="100%" class="x-hair" style="border-bottom:1px solid ${L.hair};"><tr>`,
        `<td width="96" style="width:96px;padding:12px 16px 12px 0;vertical-align:middle;">${photo}</td>`,
        `<td style="padding:12px 0;vertical-align:middle;">`,
        `<a class="x-ink" href="${escapeHtml(part.href)}" style="color:${L.ink};text-decoration:none;font-size:16px;font-weight:600;line-height:1.3;">${escapeHtml(part.title)}</a>${price}`,
        "</td></tr></table>",
      ].join("");
    })
    .join("")}</div>`;
}

function block(item: MailBlock): string {
  if ("p" in item) return `<p class="x-ink" style="${P}">${escapeHtml(item.p)}</p>`;
  if ("small" in item) return `<p class="x-ink3" style="margin:16px 0 0;font-size:13px;line-height:1.5;color:${L["ink-3"]};">${escapeHtml(item.small)}</p>`;
  if ("button" in item) return button(item.button);
  if ("rows" in item) return rows(item.rows);
  if ("parts" in item) return parts(item.parts);
  if ("ask" in item) {
    return [
      `<div class="x-ask" style="margin:8px 0 16px;padding:16px;border-radius:16px;background-color:${L["canvas-2"]};">`,
      `<p class="x-ink" style="margin:0 0 4px;font-size:16px;font-weight:600;line-height:1.4;color:${L.ink};">${escapeHtml(item.ask.title)}</p>`,
      `<p class="x-ink2" style="margin:0;font-size:15px;line-height:1.5;color:${L["ink-2"]};">${escapeHtml(item.ask.text)}</p>`,
      "</div>",
    ].join("");
  }
  return `{{ if ${item.when} }}${item.blocks.map(block).join("\n")}{{ end }}`;
}

function footer(items: MailContent["footer"]): string {
  return items
    .map((item) => (typeof item === "string"
      ? escapeHtml(item)
      : `<a class="x-ink2" href="${escapeHtml(item.href)}" style="color:${L["ink-2"]};text-decoration:underline;">${escapeHtml(item.label)}</a>`))
    .join("");
}

/** The whole email as one HTML document. */
export function mailHtml(content: MailContent): string {
  const preview = content.preview
    ? `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(content.preview)}</div>`
    : "";
  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light dark">',
    '<meta name="supported-color-schemes" content="light dark">',
    `<title>${escapeHtml(content.subject)}</title>`,
    `<style>${STYLE}\n</style>`,
    "</head>",
    `<body class="x-canvas" style="margin:0;padding:0;background-color:${L["canvas-2"]};">`,
    preview,
    `<table ${TABLE} width="100%" class="x-canvas" style="background-color:${L["canvas-2"]};"><tr>`,
    `<td align="center" class="x-outer" style="padding:24px 12px 48px;">`,
    `<table ${TABLE} width="100%" style="max-width:560px;">`,
    `<tr><td class="x-block" style="padding:32px;border-radius:24px;background-color:${L.raised};color:${L.ink};font-family:${MAIL_FONT};text-align:left;">`,
    `<div class="x-ink" style="margin:0 0 32px;font-size:20px;font-weight:700;letter-spacing:-0.02em;line-height:1;color:${L.ink};">DRVN<span class="x-dot" style="display:inline-block;width:6px;height:6px;margin-left:2px;border-radius:3px;background-color:${L.signal};"></span></div>`,
    `<h1 class="x-h" style="margin:0 0 16px;font-size:28px;font-weight:600;letter-spacing:-0.03em;line-height:1.1;">${words(content.statement)}</h1>`,
    ...content.blocks.map(block),
    `<p class="x-ink" style="margin:24px 0 0;font-size:16px;line-height:1.5;color:${L.ink};">— DRVN</p>`,
    "</td></tr>",
    `<tr><td class="x-foot x-ink3" style="padding:16px 32px 0;font-family:${MAIL_FONT};font-size:13px;line-height:1.5;color:${L["ink-3"]};text-align:left;">${footer(content.footer)}</td></tr>`,
    "</table>",
    "</td></tr></table>",
    "</body>",
    "</html>",
  ].join("\n");
}

/** "Sold: Intake manifold" as the statement: the words up to the colon in ink, the rest grey. A subject with no colon is all ink. */
export function statementOf(subject: string): MailWords[] {
  const at = subject.indexOf(": ");
  if (at < 0) return [{ text: subject }];
  return [{ text: subject.slice(0, at + 1) }, { text: ` ${subject.slice(at + 2)}`, tone: true }];
}
