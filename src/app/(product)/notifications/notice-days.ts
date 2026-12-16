import { timeSaid } from "@/lib/format";
import { dayKeyIn } from "@/lib/viewer-timezone";

export type NoticeDay = "Today" | "Yesterday" | "Earlier";

/**
 * The list's groups, Today · Yesterday · Earlier, in the reader's own days,
 * each with its time said: a clock time today and yesterday ("2:02 PM",
 * never a weekday), the date before that ("9 Dec", with the year once it
 * isn't this one). Rows keep their order; a group with none is left out.
 */
export function noticeDays<T extends { created_at: string }>(
  rows: T[],
  now: Date,
  timeZone: string,
): { label: NoticeDay; rows: { row: T; when: string }[] }[] {
  const today = dayKeyIn(now.toISOString(), timeZone);
  const yesterday = dayKeyIn(new Date(now.getTime() - 86_400_000).toISOString(), timeZone);
  const groups: Record<NoticeDay, { row: T; when: string }[]> = { Today: [], Yesterday: [], Earlier: [] };
  for (const row of rows) {
    const day = dayKeyIn(row.created_at, timeZone);
    const label: NoticeDay = day === today ? "Today" : day === yesterday ? "Yesterday" : "Earlier";
    const when =
      label === "Earlier"
        ? new Date(row.created_at).toLocaleDateString("en-GB", {
            timeZone,
            day: "numeric",
            month: "short",
            ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
          })
        : timeSaid(row.created_at, timeZone);
    groups[label].push({ row, when });
  }
  return (["Today", "Yesterday", "Earlier"] as const).filter((label) => groups[label].length).map((label) => ({ label, rows: groups[label] }));
}
