import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Governance: the recipe ratchet.
 *
 * Every Livesheet recipe listed here has a canonical React component. Feature
 * code may therefore only *lose* raw usages of these class tokens over time —
 * the checked-in baseline records how many hand-rolled usages remain, and this
 * test fails the moment a new one appears anywhere outside the component
 * implementations themselves.
 *
 * If this test failed on your change: compose from the component instead of
 * re-typing its markup (the map below says which). If you genuinely reduced
 * counts (a migration — thank you), refresh the baseline:
 *
 *   UPDATE_RECIPE_BASELINE=1 npx vitest run src/components/recipe-ratchet.test.ts
 *
 * Raising a number by hand is possible but is a reviewed, deliberate act.
 */

const RECIPE_COMPONENT: Record<string, string> = {
  btn: "Button / ButtonLink (buttonClass for a class string)",
  "btn--live": "Button variant=\"live\"",
  "btn--ghost": "Button variant=\"ghost\"",
  "btn--destructive": "Button variant=\"destructive\"",
  relbtn: "Button variant=\"quiet\"",
  field__label: "TextField / TextArea / Select / FormField",
  pagehead: "PageHead",
  tile__head: "TileHead",
  undrawn: "EmptyState / DangerPanel",
  undrawn__mark: "EmptyState mark",
  alert: "Alert",
  order: "ObjectRow (row container; order__* atoms inside custom children are fine)",
  thread: "MessageThread",
  msg: "Message",
  composer: "MessageComposer",
  composer__row: "MessageComposer",
  steps: "Stepper",
  bline: "DataRow",
  review__stars: "RatingStars",
  ghostrow: "SkeletonRows and friends",
  livedim: "LiveDim",
  toast: "Toast",
  microlabel: "SectionLabel",
  "microlabel--ink": "SectionLabel variant=\"heading\"",
  "microlabel--live": "SectionLabel variant=\"attention\" / AttentionText",
  jumplink: "TextLink / Disclosure / LinkCue",
  tile: "Block",
  "tile--deep": "Block quiet",
  "tile--hover": "Block href",
  chip: "Badge (tone) / StatusChip / ActiveFilterChip",
  "chip--ok": "Badge tone=\"ok\"",
  "chip--live": "Badge tone=\"live\"",
  "chip--warn": "Badge tone=\"warn\"",
  "chip--spent": "Badge tone=\"spent\"",
  "chip--danger": "Badge tone=\"danger\"",
  "chip--info": "Badge tone=\"info\"",
  "chip--ink": "Badge tone=\"emphasis\"",
  "chip--state": "Badge tone=\"neutral\"",
  "chip--x": "ActiveFilterChip",
  order__name: "RowTitle (or ObjectRow title)",
  order__meta: "RowMeta (or ObjectRow meta)",
  wrap: "PageFrame",
  "wrap--wide": "PageFrame width=\"wide\"",
  "wrap--medium": "PageFrame width=\"medium\"",
  "wrap--narrow": "PageFrame width=\"narrow\"",
  ctl: "TextField / Select / TextArea, or PlainInput / PlainSelect / PlainTextArea (they draw the field)",
  sq: "Checkbox / Radio, or PlainInput type=\"checkbox\" / \"radio\" (it draws the box)",
  field: "FormField / TextField / Select / TextArea / FieldGroup",
  "field--row": "FieldRow",
  field__hint: "FieldHint (or a field's hint)",
  field__err: "FieldError (or a field's error) / FormStatus",
  field__ok: "FieldSuccess",
  fbtn: "FilterLink / FilterButton / CurrentFilter",
  thumb__x: "PhotoAction",
  thumb__ctl: "PhotoActionBar",
  "thumb__ctl--second": "PhotoActionBar row=\"second\"",
  "relbtn--danger": "Button variant=\"quiet-destructive\"",
  filters: "FilterGroup",
  filters__label: "FilterGroup label / FilterLabel",
  "filters--stack": "FilterGroup stack",
  "filters--sub": "FilterGroup sub",
  "filters--scroll": "FilterGroup scroll",
  "filters--fit": "FilterGroup fit",
  n: "FilterLink / FilterButton count, or FilterCount",
  "n--live": "FilterCount live (or a chip's count with live)",
  thumbs: "PhotoGrid (photoGridClass)",
  "thumbs--edit": "PhotoGrid editing",
  "thumbs--cover": "PhotoGrid coverFirst",
  thumb: "PhotoTile (photoTileClass)",
  thumb__tag: "PhotoTag",
  /* Shared looks (Tuner row 1.3c). */
  "spec-note": "Note",
  rowlist: "RowList",
  deck: "Deck",
  "deck--two": 'Deck layout="split"',
  "deck--kpi": 'Deck layout="figures"',
  "deck--kpi-5": 'Deck layout="figures-five"',
  kv: "FactText",
  sheet: "DialogPanel",
  sheet__row: "SummaryLine",
  sheet__total: "SummaryLine total",
  sheet__actions: "DialogActions",
  "live-word": "PageHead mark (or TitleMark outside a page head)",
  "pagehead--task": "PageHead task",
  pagehead__sub: "PageHead sub (or PageSub)",
  sub: "PageHead sub (or PageSub)",
  "sub--keep": "PageHead keepSub (or PageSub keep)",
  "undrawn--hero": "EmptyState hero",
  "num-giant": 'MetricCard, or FactText size="giant"',
  "num-giant--blank": "MetricCard blank",
  "deck--main": "a piece from Tuner row 5.2 (The wall)",
  "deck--main--solo": "a piece from Tuner row 5.2 (The wall)",
  "deck--main__aside": "a piece from Tuner row 5.2 (The wall)",
  "deck--main__aside--first": "a piece from Tuner row 5.2 (The wall)",
  "deck--main__aside--rest": "a piece from Tuner row 5.2 (The wall)",
  "deck--main__feed": "a piece from Tuner row 5.2 (The wall)",
  "deck--main__feed--lead": "a piece from Tuner row 5.2 (The wall)",
  "deck--main__feeds": "a piece from Tuner row 5.2 (The wall)",
  "deck--main__rail": "a piece from Tuner row 5.2 (The wall)",
  "homesecs": "a piece from Tuner row 5.2 (The wall)",
  "pagehead--home": "a piece from Tuner row 5.2 (The wall)",
  "deck--aside": "a piece from Tuner row 6.2 (Garage)",
  "deck--aside--solo": "a piece from Tuner row 6.2 (Garage)",
  "deck--aside__inline": "a piece from Tuner row 6.2 (Garage)",
  "deck--aside__rail": "a piece from Tuner row 6.2 (Garage)",
  "pagehead--item": "a piece from Tuner row 6.1 (Marketplace and part)",
  "pagehead--landing": "a piece from Tuner row 6.5 (Front door)",
  /* Looks that belong to one page family. Each is held at its count on the
     day it was listed, so it can only go down; the row of the Tuner build
     plan named here takes it to zero with its page. */
  cattile: "a piece from Tuner row 6.1 (Marketplace and part)",
  "cattile--all": "a piece from Tuner row 6.1 (Marketplace and part)",
  "cattile--sub": "a piece from Tuner row 6.1 (Marketplace and part)",
  cattile__hint: "a piece from Tuner row 6.1 (Marketplace and part)",
  cattile__ico: "a piece from Tuner row 6.1 (Marketplace and part)",
  cattile__label: "a piece from Tuner row 6.1 (Marketplace and part)",
  "marketplace-grid": "a piece from Tuner row 6.1 (Marketplace and part)",
  "marketplace-breadcrumb": "a piece from Tuner row 6.1 (Marketplace and part)",
  finder: "a piece from Tuner row 6.1 (Marketplace and part)",
  finder__main: "a piece from Tuner row 6.1 (Marketplace and part)",
  "plate-undrawn": "a piece from Tuner row 6.2 (Garage)",
  "order--under": "a piece from Tuner row 6.2 (Garage)",
  order__img: "a piece from Tuner row 6.2 (Garage)",
  chatbox__pending: "a piece from Tuner row 6.4 (Messages)",
  chatbox__thumb: "a piece from Tuner row 6.4 (Messages)",
  chatbox__topic: "a piece from Tuner row 6.4 (Messages)",
  convhead__name: "a piece from Tuner row 6.4 (Messages)",
  msgsplit: "a piece from Tuner row 6.4 (Messages)",
  "msgsplit--inbox": "a piece from Tuner row 6.4 (Messages)",
  "msgsplit--thread": "a piece from Tuner row 6.4 (Messages)",
  msgsplit__back: "a piece from Tuner row 6.4 (Messages)",
  msgsplit__empty: "a piece from Tuner row 6.4 (Messages)",
  msgsplit__list: "a piece from Tuner row 6.4 (Messages)",
  msgsplit__pane: "a piece from Tuner row 6.4 (Messages)",
  nextaction: "a piece from Tuner row 7.1 (Buying and orders)",
  nextaction__what: "a piece from Tuner row 7.1 (Buying and orders)",
  ledger: "a piece from Tuner row 7.2 (My listings)",
  "ledger--expand": "a piece from Tuner row 7.2 (My listings)",
  ledger__acts: "a piece from Tuner row 7.2 (My listings)",
  ledger__detail: "a piece from Tuner row 7.2 (My listings)",
  ledger__figure: "a piece from Tuner row 7.2 (My listings)",
  ledger__manage: "a piece from Tuner row 7.2 (My listings)",
  ledger__num: "a piece from Tuner row 7.2 (My listings)",
  ledger__offershint: "a piece from Tuner row 7.2 (My listings)",
  ledger__part: "a piece from Tuner row 7.2 (My listings)",
  ledger__row: "a piece from Tuner row 7.2 (My listings)",
  ledger__sortbar: "a piece from Tuner row 7.2 (My listings)",
  ledger__sub: "a piece from Tuner row 7.2 (My listings)",
  ledger__th: "a piece from Tuner row 7.2 (My listings)",
  ledger__tharrow: "a piece from Tuner row 7.2 (My listings)",
  ledger__title: "a piece from Tuner row 7.2 (My listings)",
  ledger__toggle: "a piece from Tuner row 7.2 (My listings)",
  ledgeroffers: "a piece from Tuner row 7.2 (My listings)",
  ledgeroffers__line: "a piece from Tuner row 7.2 (My listings)",
  ledgeroffers__row: "a piece from Tuner row 7.2 (My listings)",
  jobrow: "a piece from Tuner row 7.3 (Admin and legal)",
  "person--stub": "a piece from Tuner row 7.3 (Admin and legal)",
  "status-plain": "a piece from Tuner row 7.3 (Admin and legal)",
  prose: "a piece from Tuner row 7.3 (Admin and legal)",
};

const ROOT = resolve(__dirname, "..", "..");
const BASELINE_PATH = join(__dirname, "recipe-baseline.json");

/** Where feature code lives. Component implementations and the docs specimen
 *  board legitimately write these classes and are excluded. */
const SCAN_DIRS = ["src/app", "src/features", "src/components"];
const EXCLUDE = [
  "src/components/ui/",
  "src/components/commerce/",
  "src/components/livesheet.tsx",
  "src/app/(docs)/",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, item.name);
    if (item.isDirectory()) walk(full, out);
    else if (/\.tsx$/.test(item.name)) out.push(full);
  }
  return out;
}

/** All class tokens appearing in className attributes (and the
 *  `triggerClassName`-style props that pass one on): a plain string, a
 *  template literal, or the string literals inside an expression such as
 *  `className={cx("jumplink", active && "is-on")}`. */
function classTokens(source: string): string[] {
  const tokens: string[] = [];
  const push = (raw: string) =>
    tokens.push(...raw.replace(/\$\{[^}]*\}/g, " ").split(/\s+/).filter(Boolean));
  for (const match of source.matchAll(/[cC]lassName=\s*(?:"([^"]*)"|\{)/g)) {
    if (match[1] !== undefined) {
      push(match[1]);
      continue;
    }
    // Walk the braces of the expression and collect its string literals.
    let depth = 1;
    let i = (match.index ?? 0) + match[0].length;
    let expr = "";
    while (i < source.length && depth > 0) {
      const c = source[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      if (depth > 0) expr += c;
      i++;
    }
    for (const lit of expr.matchAll(/"([^"]*)"|`([^`]*)`|'([^']*)'/g)) push(lit[1] ?? lit[2] ?? lit[3] ?? "");
  }
  return tokens;
}

function currentCounts(): Record<string, number> {
  const counts = Object.fromEntries(Object.keys(RECIPE_COMPONENT).map((k) => [k, 0]));
  for (const dir of SCAN_DIRS) {
    for (const file of walk(join(ROOT, dir))) {
      const rel = relative(ROOT, file).replaceAll("\\", "/");
      if (EXCLUDE.some((prefix) => rel.startsWith(prefix))) continue;
      if (rel.includes(".test.")) continue;
      for (const token of classTokens(readFileSync(file, "utf8"))) {
        if (token in counts) counts[token] += 1;
      }
    }
  }
  return counts;
}

describe("recipe ratchet", () => {
  it("raw recipe markup in feature code never grows", () => {
    const counts = currentCounts();

    if (process.env.UPDATE_RECIPE_BASELINE) {
      writeFileSync(BASELINE_PATH, JSON.stringify(counts, null, 2) + "\n");
      return;
    }

    const baseline: Record<string, number> = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
    const regressions: string[] = [];
    const improvements: string[] = [];
    for (const [token, count] of Object.entries(counts)) {
      const allowed = baseline[token] ?? 0;
      if (count > allowed) {
        regressions.push(
          `.${token}: ${count} raw usages (baseline ${allowed}) — compose from ${RECIPE_COMPONENT[token]} instead`,
        );
      } else if (count < allowed) {
        improvements.push(token);
      }
    }

    expect(
      regressions,
      "New hand-rolled Livesheet recipe markup. Use the canonical component (see src/components/registry.ts); a deliberate exception means updating src/components/recipe-baseline.json in the same reviewed change.",
    ).toEqual([]);

    // A migration happened. The change that made the code better passes; the
    // nightly run (DRVN_NIGHTLY_CHECKS=1, .github/workflows/nightly-checks.yml)
    // is what insists the baseline comes down, so the ratchet keeps its teeth
    // without failing the cleanup itself.
    const lower =
      "Counts dropped below baseline (nice). Run UPDATE_RECIPE_BASELINE=1 npx vitest run src/components/recipe-ratchet.test.ts to lock in the lower numbers.";
    if (process.env.DRVN_NIGHTLY_CHECKS === "1") expect(improvements, lower).toEqual([]);
    else if (improvements.length) console.warn(`[recipe-ratchet] ${lower} (${improvements.join("; ")})`);
  });
});
