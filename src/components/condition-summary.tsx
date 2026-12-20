import type { Json } from "@/lib/database.types";
import { checklistRows, gradeLabel, gradeMeaning, type ChecklistAnswer } from "@/lib/marketplace/grading";
import { conditionLabel } from "@/lib/marketplace/taxonomy";
import { Badge, type BadgeTone, Note, SectionLabel } from "@/components/ui";

/**
 * The shape written into order_items.condition_snapshot by the 0024 trigger
 * (jsonb_strip_nulls, so any of these keys may simply be absent) — also the
 * shape a listing's own condition fields collapse into for the admin
 * purchased-vs-current comparison. Loosely typed against `Json` because
 * that's what both callers actually hold.
 */
export type ConditionSnapshot = {
  condition?: string | null;
  grade?: string | null;
  checklist?: Json | null;
  compatibility_notes?: string | null;
} | null;

/** Title-cases a raw checklist key ("no_leaks" → "No leaks") — the fallback
 *  label when the category catalog needed to resolve the real question text
 *  (checklistRows) isn't available, e.g. the listing behind an order was
 *  hard-deleted and only the frozen snapshot survives. */
function humanizeKey(key: string): string {
  const words = key.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const KNOWN_ANSWERS: ChecklistAnswer[] = ["yes", "no", "unknown"];

function rawChecklistRows(stored: Json | null | undefined): { key: string; label: string; answer: ChecklistAnswer }[] {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return [];
  return Object.entries(stored as Record<string, unknown>).flatMap(([key, value]) =>
    KNOWN_ANSWERS.includes(value as ChecklistAnswer)
      ? [{ key, label: humanizeKey(key), answer: value as ChecklistAnswer }]
      : []
  );
}

function answerTone(answer: ChecklistAnswer): BadgeTone {
  if (answer === "yes") return "ok";
  if (answer === "no") return "spent";
  return "muted";
}

/**
 * Renders a condition snapshot — grade, condition, per-question checklist,
 * compatibility notes — in the Livesheet style shared by the listing detail
 * page, the buyer/seller order page, and the admin order comparison.
 *
 * Pass `category`/`subcategory` when known (current listing, or an order
 * item whose listing still exists) so the checklist renders the catalog's
 * real question text via checklistRows(); without them this falls back to
 * humanized raw keys so a snapshot from a deleted listing still reads.
 */
function summaryRows(snapshot: NonNullable<ConditionSnapshot>, category?: string | null, subcategory?: string | null) {
  return category
    ? checklistRows(category, subcategory ?? null, snapshot.checklist ?? null)
    : rawChecklistRows(snapshot.checklist);
}

/** Whether ConditionSummary draws anything for this snapshot: a grade, a
 *  condition, a checklist answer or notes. A heading over it can ask first,
 *  so an empty snapshot leaves no heading with nothing under it. */
export function conditionSummaryDraws(
  snapshot: ConditionSnapshot | null | undefined,
  category?: string | null,
  subcategory?: string | null,
): boolean {
  if (!snapshot) return false;
  return (
    Boolean(snapshot.grade) ||
    Boolean(snapshot.condition) ||
    summaryRows(snapshot, category, subcategory).length > 0 ||
    Boolean(snapshot.compatibility_notes)
  );
}

export function ConditionSummary({
  snapshot,
  category,
  subcategory,
  label = "Condition",
  note,
}: {
  snapshot: ConditionSnapshot;
  category?: string | null;
  subcategory?: string | null;
  label?: string;
  note?: string;
}) {
  if (!snapshot || !conditionSummaryDraws(snapshot, category, subcategory)) return null;
  const rows = summaryRows(snapshot, category, subcategory);

  return (
    <div>
      <SectionLabel variant="heading">{label}</SectionLabel>
      {(snapshot.grade || snapshot.condition) && (
        <p className="mt-2 text-body">
          {snapshot.grade && <Badge tone="ok">{gradeLabel(snapshot.grade)}</Badge>}{" "}
          {snapshot.grade && <span className="text-ink-3">{gradeMeaning(snapshot.grade)}</span>}
          {!snapshot.grade && snapshot.condition && (
            <Badge tone="muted">{conditionLabel(snapshot.condition)}</Badge>
          )}
          {snapshot.grade && snapshot.condition && (
            <span className="text-ink-3"> · {conditionLabel(snapshot.condition)}</span>
          )}
        </p>
      )}
      {rows.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.key} className="flex items-baseline justify-between gap-3 text-label">
              <span>{row.label}</span>
              <Badge tone={answerTone(row.answer)}>
                {row.answer === "unknown" ? "Not sure" : row.answer}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {snapshot.compatibility_notes && (
        <Note className="mt-2">{snapshot.compatibility_notes}</Note>
      )}
      {note && <Note className="mt-2">{note}</Note>}
    </div>
  );
}

/** True when two condition snapshots materially disagree — grade or any
 *  checklist answer differs. Used by the admin purchased-vs-current
 *  comparison to flag a listing edited since the sale. Compatibility notes
 *  and free-text condition are informational, not "material" on their own. */
export function conditionMaterialDiff(a: ConditionSnapshot, b: ConditionSnapshot): boolean {
  if (!a || !b) return false;
  if ((a.grade ?? null) !== (b.grade ?? null)) return true;
  const aChecklist = (a.checklist ?? {}) as Record<string, unknown>;
  const bChecklist = (b.checklist ?? {}) as Record<string, unknown>;
  const keys = new Set([...Object.keys(aChecklist), ...Object.keys(bChecklist)]);
  for (const key of keys) {
    if (aChecklist[key] !== bChecklist[key]) return true;
  }
  return false;
}
