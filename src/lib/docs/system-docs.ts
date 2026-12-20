import { NOTIFICATION_KINDS } from "@/lib/notifications/kinds";

/**
 * Generated blocks for the systems documentation — same governance as the
 * component registry: the typed modules are the source of truth, the
 * markdown is derived (npm run docs:systems, guarded by system-docs.test.ts).
 */

export const KINDS_BEGIN = "<!-- BEGIN GENERATED: notification-kinds (npm run docs:systems) -->";
export const KINDS_END = "<!-- END GENERATED: notification-kinds -->";

export function renderNotificationKindsMarkdown(): string {
  const lines = [
    KINDS_BEGIN,
    "",
    "Source of truth: `src/lib/notifications/kinds.ts`.",
    "",
    "| Kind | Section | Preference | Written by | What it means |",
    "| --- | --- | --- | --- | --- |",
    ...NOTIFICATION_KINDS.map(
      (kind) =>
        `| \`${kind.kind}\` | ${kind.section} | ${kind.pref ? `\`${kind.pref}\`` : "always shown"} | ${kind.source === "trigger" ? "DB trigger" : "app (deliver.ts)"} | ${kind.description} |`,
    ),
    "",
    KINDS_END,
  ];
  return lines.join("\n");
}

export function spliceBlock(doc: string, begin: string, end: string, block: string): string {
  const from = doc.indexOf(begin);
  const to = doc.indexOf(end);
  if (from === -1 || to === -1) throw new Error(`missing generated-block markers ${begin}`);
  return doc.slice(0, from) + block + doc.slice(to + end.length);
}
