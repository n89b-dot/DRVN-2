#!/usr/bin/env node
// Plan 2 item A0b: the browser suite runs in CI as parts side by side
// (e2e/parts.json). This is everything the workflow needs around that:
//
//   plan <part>              what this part must install and run, as step outputs
//   record <part> <dir>      write this part's result (ran, passed, passed first time)
//   merge <partsDir> <out>   judge the parts and merge their results into
//                            the files a single-job suite used to write
//   balance <playwright.xml>… even the split out by a run's measured times,
//                            moving as few spec files as it can
//
// There are two lanes (E2E_LANE). The release lane is every run that is not a
// pull request (a push to main, a manual run): the whole suite, and the rule
// the release gate has always had, now per part: every part must have run and
// passed on its first attempt. The pull-request lane is what a pull request
// waits for: it leaves out what the manifest's `pullRequest` names (the
// Firefox project, and the tests that only take pictures for review), a
// failed test is tried once more, and a part passes when its suite passed.
// Whatever a pull request leaves out still runs, first attempt only, on main
// before anything is deployed. In either lane a part that is missing, did not
// run, or failed makes the whole suite fail. The merged files keep their old
// names and shapes, so nothing that reads them (the release-gate record, the
// Intelligence OS) has to change.
//
// No dependencies: the merge job runs it without `npm ci`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MANIFEST_PATH = path.join(root, "e2e/parts.json");

/** @typedef {{ retries: number, withoutProjects: string[], withoutTitles: string }} PullRequestLane */
/** @typedef {{ operationsPart: string, parts: Record<string, Record<string, string[]>>, pullRequest?: PullRequestLane }} Manifest */

export const LANES = ["release", "pull-request"];

/** The lane this process runs in: E2E_LANE, or the release lane when it is unset. Any other value is an error, never a guess. */
export function laneOf(value = process.env.E2E_LANE) {
  const lane = value?.trim() || "release";
  if (!LANES.includes(lane)) throw new Error(`E2E_LANE must be one of ${LANES.join(", ")}, got "${value}".`);
  return lane;
}

/** Whether a pull request runs this project at all. */
export function pullRequestRunsProject(manifest, project) {
  return !(manifest.pullRequest?.withoutProjects ?? []).includes(project);
}

/**
 * Whether a pull request leaves this test out by its words: the manifest's
 * `withoutTitles`, read without regard to case against the spec file's name
 * and the test's titles, which is what Playwright's own filter reads.
 */
export function pullRequestSkipsTitle(manifest, file, title) {
  const pattern = manifest.pullRequest?.withoutTitles;
  return pattern ? new RegExp(pattern, "i").test(`${file} ${title}`) : false;
}

/** @returns {Manifest} */
export function readManifest(file = MANIFEST_PATH) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/**
 * What is wrong with a manifest, given the spec files on disk and the files
 * each project of the whole suite runs. Empty when every (project, file) the
 * whole suite runs is in exactly one part and no part names anything else.
 *
 * @param {Manifest} manifest
 * @param {Record<string, string[]>} whole project -> files, for the whole suite
 */
export function manifestProblems(manifest, whole) {
  const problems = [];
  const names = Object.keys(manifest.parts ?? {});
  if (!names.length) return ["the manifest has no parts"];
  if (!names.includes(manifest.operationsPart)) problems.push(`operationsPart "${manifest.operationsPart}" is not one of the parts (${names.join(", ")})`);
  const seen = new Map();
  for (const [part, projects] of Object.entries(manifest.parts)) {
    if (!Object.keys(projects).length) problems.push(`part ${part} runs nothing`);
    for (const [project, files] of Object.entries(projects)) {
      for (const file of files) {
        const key = `${project} ${file}`;
        if (seen.has(key)) problems.push(`${file} (${project}) is in part ${seen.get(key)} and in part ${part}: it would run twice`);
        else seen.set(key, part);
        if (!whole[project]?.includes(file)) problems.push(`part ${part} names ${file} for ${project}, which the whole suite does not run there`);
      }
    }
  }
  for (const [project, files] of Object.entries(whole)) {
    for (const file of files) {
      if (!seen.has(`${project} ${file}`)) problems.push(`${file} (${project}) is in no part: it would never run in CI. Add it to the lightest part in e2e/parts.json`);
    }
  }
  if (manifest.pullRequest) {
    const { retries, withoutProjects, withoutTitles } = manifest.pullRequest;
    if (!Number.isInteger(retries) || retries < 0 || retries > 1) problems.push("pullRequest.retries must be 0 or 1: a pull request tries a failed test once more at most");
    if (!Array.isArray(withoutProjects) || withoutProjects.includes("chromium")) problems.push("pullRequest.withoutProjects must be a list that does not name chromium");
    try {
      if (typeof withoutTitles !== "string" || !withoutTitles) throw new Error("empty");
      new RegExp(withoutTitles, "i");
    } catch {
      problems.push("pullRequest.withoutTitles must be a regular expression");
    }
    for (const [part, projects] of Object.entries(manifest.parts)) {
      if (Object.keys(projects).length && !Object.keys(projects).some((project) => pullRequestRunsProject(manifest, project))) problems.push(`part ${part} runs nothing on a pull request: every browser it has is one a pull request leaves out`);
    }
  }
  return problems;
}

/** What one part must install in a lane, and whether it runs the recovery drills. */
export function planPart(manifest, part, lane = "release") {
  const projects = manifest.parts[part];
  if (!projects) throw new Error(`There is no part "${part}" in e2e/parts.json (parts: ${Object.keys(manifest.parts).join(", ")})`);
  const browsers = Object.keys(projects).filter((project) => lane !== "pull-request" || pullRequestRunsProject(manifest, project));
  if (!browsers.length) throw new Error(`Part ${part} has no browser to run in the ${lane} lane.`);
  return { browsers: browsers.join(" "), operations: manifest.operationsPart === String(part) };
}

/**
 * Judges the parts. `results` maps a part's name to what its `record` step
 * wrote, or to null when its result file is missing. In the release lane a
 * part must have passed on its first attempt; in the pull-request lane it
 * must have passed, and a test that needed its second try does not fail it.
 * A part that ran in another lane than the one being judged is refused.
 */
export function judgeParts(expected, results, lane = "release") {
  const problems = [];
  for (const part of expected) {
    const result = results[part];
    if (!result) problems.push(`part ${part}: no result (the job was skipped, cancelled, or never uploaded one)`);
    else if (String(result.part) !== String(part)) problems.push(`part ${part}: its result file says it is part ${result.part}`);
    else if ((result.lane ?? "release") !== lane) problems.push(`part ${part}: it ran in the ${result.lane ?? "release"} lane, and this is the ${lane} lane`);
    else if (result.ran !== true) problems.push(`part ${part}: the suite did not run`);
    else if (lane === "pull-request" ? result.passed !== true : result.first_attempt_passed !== true) problems.push(`part ${part}: the suite did not pass${lane === "pull-request" ? "" : " on its first attempt"}`);
  }
  for (const part of Object.keys(results)) if (!expected.includes(part)) problems.push(`part ${part}: not a part of this suite`);
  const all = expected.map((part) => results[part]);
  const passed = problems.length === 0;
  return {
    ran: all.every((r) => r?.ran === true),
    passed,
    // Never true by a retry: every part must say so of itself, in either lane.
    first_attempt_passed: passed && all.every((r) => r?.first_attempt_passed === true),
    problems,
  };
}

/**
 * The whole-suite rule a single part cannot hold: the suite has exactly the
 * named exclusions the release reporter allows (two importer tests that need
 * the production network guard), no more and no fewer. Each part's summary
 * says how many it saw skipped and how many the whole suite must have
 * (`e2e/release-reporter.ts`); the rule is held here, on the sum.
 * `summaries` maps a part's name to its browser release summary, or to null.
 */
export function inventoryProblems(expected, summaries) {
  const problems = [];
  const present = [];
  for (const part of expected) {
    const summary = summaries[part];
    if (!summary) problems.push(`part ${part}: no browser release summary`);
    else if (String(summary.part) !== String(part)) problems.push(`part ${part}: its browser release summary says it is part ${summary.part ?? "of no part (a whole-suite run)"}`);
    else if (!Number.isInteger(summary.exclusionsRequired) || summary.exclusionsRequired < 0) problems.push(`part ${part}: its summary does not say how many named exclusions the whole suite must have`);
    else if (!Number.isInteger(summary.counts?.excluded) || summary.counts.excluded < 0) problems.push(`part ${part}: its summary does not say how many named exclusions it saw`);
    else present.push([part, summary]);
  }
  if (problems.length || present.length === 0) return problems.length ? problems : ["no part wrote a browser release summary"];
  const required = new Set(present.map(([, summary]) => summary.exclusionsRequired));
  if (required.size !== 1) return [`the parts disagree on how many named exclusions the whole suite must have (${present.map(([part, s]) => `part ${part}: ${s.exclusionsRequired}`).join(", ")})`];
  const [need] = required;
  const seen = present.reduce((sum, [, summary]) => sum + summary.counts.excluded, 0);
  if (seen !== need) problems.push(`named exclusions: the whole suite must have exactly ${need}; the parts have ${seen} (${present.map(([part, s]) => `part ${part}: ${s.counts.excluded}`).join(", ")})`);
  return problems;
}

const attribute = (tag, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];

/**
 * One JUnit file from several: every `<testsuite>` of every input, under one
 * `<testsuites>` whose counts are the sums. Playwright writes one testsuite
 * per spec file and project, so the result has the shape of an unsplit run.
 */
export function mergeJUnit(documents) {
  const suites = [];
  const totals = { tests: 0, failures: 0, skipped: 0, errors: 0, time: 0 };
  for (const xml of documents) {
    for (const match of xml.matchAll(/<testsuite\b[^>]*?(?:\/>|>[\s\S]*?<\/testsuite>)/g)) {
      suites.push(match[0]);
      const open = /<testsuite\b[^>]*>/.exec(match[0])[0];
      for (const key of Object.keys(totals)) totals[key] += Number(attribute(open, key) ?? 0);
    }
  }
  const head = `<testsuites id="" name="" tests="${totals.tests}" failures="${totals.failures}" skipped="${totals.skipped}" errors="${totals.errors}" time="${totals.time}">`;
  return `${head}\n${suites.join("\n")}\n</testsuites>\n`;
}

/** The browser release summary of the whole suite from the parts' summaries. */
export function mergeSummaries(summaries, candidate, lane = "release") {
  const counts = { selected: 0, expected: 0, flaky: 0, excluded: 0, unexpected: 0 };
  for (const summary of summaries) for (const key of Object.keys(counts)) counts[key] += Number(summary?.counts?.[key] ?? 0);
  const all = (field) => (summaries.length > 0 && summaries.every((s) => s?.[field] === "passed") ? "passed" : "failed");
  // A release summary keeps the shape it has always had; only a pull request's says which lane it is.
  return { candidate, playwrightStatus: all("playwrightStatus"), releaseStatus: all("releaseStatus"), counts, parts: summaries.length, ...(lane === "release" ? {} : { lane }) };
}

/**
 * Seconds a part spends beyond its tests, measured on CI run 51656346351: the
 * recovery drills (Typesense and the drills themselves), and each browser a
 * part runs besides chromium (installing it, and starting it).
 */
export const FIXED_SECONDS = { operations: 31, browser: 27 };

/** A rebalance stops once the heaviest and lightest parts are this close: two runs of one part differ by more. */
export const NEAR_EQUAL_SECONDS = 30;

/** The fixed seconds of one part of a manifest in a lane: the drills if it runs them, and each browser besides chromium that the lane runs. */
export function fixedSeconds(manifest, part, lane = "release") {
  const browsers = Object.keys(manifest.parts[part] ?? {}).filter((project) => project !== "chromium" && (lane !== "pull-request" || pullRequestRunsProject(manifest, project))).length;
  return (manifest.operationsPart === String(part) ? FIXED_SECONDS.operations : 0) + browsers * FIXED_SECONDS.browser;
}

/**
 * Evens parts out in place by moving as little as it can. Each step moves one
 * unit from a heavier part to a lighter one: the move that evens the parts
 * most, which between the heaviest and the lightest is the unit nearest half
 * the gap. It stops when the heaviest and lightest are within `tolerance`
 * seconds, or when no move would help. Everything else stays where it was,
 * beside the neighbours it has passed with. `bins` are `{ part, seconds,
 * units }`, where `seconds` already counts the part's units and its fixed
 * cost. Returns the moves it made.
 */
export function rebalance(bins, tolerance = NEAR_EQUAL_SECONDS) {
  const moves = [];
  for (;;) {
    const all = bins.map((bin) => bin.seconds);
    if (Math.max(...all) - Math.min(...all) <= tolerance) return moves;
    let best = null;
    for (const from of bins) {
      for (const to of bins) {
        const gap = from.seconds - to.seconds;
        for (const unit of from.units) {
          // Moving `unit` narrows this pair's gap only when it is smaller than the gap; by how much is unit × (gap − unit).
          const gain = unit.seconds * (gap - unit.seconds);
          if (gain > 0 && (!best || gain > best.gain)) best = { gain, unit, from, to };
        }
      }
    }
    if (!best) return moves;
    const { unit, from, to } = best;
    from.units.splice(from.units.indexOf(unit), 1);
    to.units.push(unit);
    from.seconds -= unit.seconds;
    to.seconds += unit.seconds;
    moves.push({ unit, from: from.part, to: to.part });
  }
}

/**
 * A manifest's split evened out by a run's measured times, into `count` parts
 * (more than the manifest has starts the new ones empty). The manifest says
 * which spec files exist; `timed` (project, file, seconds, one per testsuite
 * of the run's JUnit) only says how long each took. What moves is a chromium
 * spec file, or the files of another browser that a part holds: they stay
 * together, so a browser is installed by as few parts as hold it today. The
 * recovery drills stay in the part that has them.
 *
 * A manifest with a pull-request lane is evened out twice. First by what a
 * pull request runs (`timed[].pullRequest`, the seconds left once its skipped
 * tests are taken out): that is the wait people sit through. Then, moving
 * only what a pull request does not run at all (a browser it leaves out, a
 * spec file of nothing but skipped tests), by the whole suite, so the run on
 * main is even too without disturbing the first.
 */
export function proposeSplit(manifest, timed, count = Object.keys(manifest.parts).length) {
  const current = Object.keys(manifest.parts);
  if (!Number.isInteger(count) || count < current.length) throw new Error(`The split has ${current.length} parts; a rebalance can keep that number or add to it, not ${count}.`);
  const lanes = Boolean(manifest.pullRequest);
  const timeOf = new Map(timed.map((u) => [`${u.project} ${u.file}`, u]));
  const unmeasured = [];
  const measure = (project, file) => {
    const found = timeOf.get(`${project} ${file}`);
    if (!found) unmeasured.push(`${file} (${project})`);
    const seconds = found?.seconds ?? 0;
    // What a pull request runs of it: nothing of a browser it leaves out, and otherwise what the results say (all of it when they do not).
    const pullRequest = !lanes ? seconds : pullRequestRunsProject(manifest, project) ? Math.min(seconds, found?.pullRequest ?? seconds) : 0;
    return { seconds, pullRequest };
  };
  const sum = (list, key) => list.reduce((total, item) => total + item[key], 0);
  const held = Array.from({ length: count }, (_, i) => {
    const part = String(i + 1);
    const units = Object.entries(manifest.parts[part] ?? {}).flatMap(([project, files]) => {
      const tests = files.map((file) => ({ file, ...measure(project, file) }));
      if (project === "chromium") return tests.map((t) => ({ project, files: [t.file], tests: t.seconds, pullRequestTests: t.pullRequest, browser: 0 }));
      return [{ project, files, tests: sum(tests, "seconds"), pullRequestTests: sum(tests, "pullRequest"), browser: FIXED_SECONDS.browser }];
    });
    return { part, fixed: manifest.operationsPart === part ? FIXED_SECONDS.operations : 0, units };
  });
  // One pass of the rebalance over the units `movable` picks, each weighing `weigh(unit)`; a part's other units only add to its weight.
  const pass = (movable, weigh) => {
    const bins = held.map((bin) => ({
      part: bin.part,
      seconds: bin.fixed + bin.units.reduce((total, unit) => total + weigh(unit), 0),
      units: bin.units.filter(movable).map((unit) => ({ unit, seconds: weigh(unit) })),
    }));
    const moves = rebalance(bins);
    for (const { unit: moved, from, to } of moves) {
      const source = held.find((bin) => bin.part === from);
      source.units.splice(source.units.indexOf(moved.unit), 1);
      held.find((bin) => bin.part === to).units.push(moved.unit);
    }
    return moves.map(({ unit: moved, from, to }) => ({ project: moved.unit.project, files: moved.unit.files, seconds: Math.round(moved.unit.tests), from, to }));
  };
  const runsOnPullRequest = (unit) => unit.pullRequestTests > 0 || (unit.tests === 0 && pullRequestRunsProject(manifest, unit.project));
  const releaseWeight = (unit) => unit.tests + unit.browser;
  const pullRequestWeight = (unit) => (pullRequestRunsProject(manifest, unit.project) ? unit.pullRequestTests + unit.browser : 0);
  const moved = lanes
    ? [...pass(runsOnPullRequest, pullRequestWeight), ...pass((unit) => !runsOnPullRequest(unit), releaseWeight)]
    : pass(() => true, releaseWeight);
  const parts = Object.fromEntries(held.map((bin) => {
    /** @type {Record<string, string[]>} */
    const projects = {};
    // chromium first, then the other browsers by name; files by name.
    for (const unit of [...bin.units].sort((x, y) => Number(x.project !== "chromium") - Number(y.project !== "chromium") || x.project.localeCompare(y.project))) (projects[unit.project] ??= []).push(...unit.files);
    for (const files of Object.values(projects)) files.sort();
    return [bin.part, projects];
  }));
  const perPart = (value) => Object.fromEntries(held.map((bin) => [bin.part, Math.round(value(bin))]));
  const release = {
    seconds: perPart((bin) => sum(bin.units, "tests")),
    withFixedCosts: perPart((bin) => bin.fixed + bin.units.reduce((total, unit) => total + releaseWeight(unit), 0)),
  };
  const pullRequest = {
    seconds: perPart((bin) => sum(bin.units, "pullRequestTests")),
    withFixedCosts: perPart((bin) => bin.fixed + bin.units.reduce((total, unit) => total + pullRequestWeight(unit), 0)),
  };
  return {
    // Each part's tests alone (what `measured.seconds` records) and with its fixed costs, in the lane the split is
    // evened out for first: a pull request's when the manifest has that lane, the whole suite's when it does not.
    ...(lanes ? pullRequest : release),
    ...(lanes ? { release } : {}),
    moved,
    unmeasured,
    parts,
  };
}

/**
 * How long each spec file of a run took, per browser, from its JUnit: the
 * whole file, and what is left of it on a pull request once the tests that
 * lane skips by their titles are taken out.
 */
export function timedFromJUnit(xml, manifest) {
  const decode = (text) => text.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const timed = [];
  for (const match of xml.matchAll(/<testsuite\b[^>]*?(?:\/>|>[\s\S]*?<\/testsuite>)/g)) {
    const open = /<testsuite\b[^>]*>/.exec(match[0])[0];
    const file = attribute(open, "name");
    const seconds = Number(attribute(open, "time") ?? 0);
    let skipped = 0;
    for (const test of match[0].matchAll(/<testcase\b[^>]*>/g)) {
      if (pullRequestSkipsTitle(manifest, file, decode(attribute(test[0], "name") ?? ""))) skipped += Number(attribute(test[0], "time") ?? 0);
    }
    timed.push({ project: attribute(open, "hostname"), file, seconds, pullRequest: Math.max(0, seconds - skipped) });
  }
  return timed;
}

function output(values) {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  console.log(lines.join("\n"));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join("\n")}\n`);
}

/**
 * The first file (or directory) called `name` anywhere under `dir`, or null.
 * An uploaded artifact is rooted at the common folder of the files that
 * existed, so the same file sits at a different depth when a part failed
 * before writing the others.
 */
/**
 * The folder of a part's results from its newest attempt. A part that is run
 * again ("Re-run failed jobs") uploads under its name with `-attempt-<n>`
 * after it, so both attempts are fetched and the judge reads the later one.
 * Under one name the fetch gave whichever copy it pleased: on 24 December
 * 2026 a part passed on its second attempt and was judged by its first
 * ("the suite did not run").
 */
export function newestAttemptDir(partsDir, part, sha) {
  const base = `e2e-part-${part}-${sha}`;
  let best = { attempt: 1, dir: path.join(partsDir, base) };
  if (!fs.existsSync(partsDir)) return best.dir;
  for (const entry of fs.readdirSync(partsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith(`${base}-attempt-`)) continue;
    const attempt = Number(entry.name.slice(`${base}-attempt-`.length));
    if (Number.isInteger(attempt) && attempt > best.attempt) best = { attempt, dir: path.join(partsDir, entry.name) };
  }
  return best.dir;
}

export function findUnder(dir, name, wantDirectory = false) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name));
  for (const entry of entries) if (entry.name === name && entry.isDirectory() === wantDirectory) return path.join(dir, entry.name);
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = findUnder(path.join(dir, entry.name), name, wantDirectory);
    if (found) return found;
  }
  return null;
}

const readUnder = (dir, name) => {
  const file = findUnder(dir, name);
  return file ? fs.readFileSync(file, "utf8") : null;
};

function copyTree(from, to) {
  if (!fs.existsSync(from)) return;
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(source, target);
    else {
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(source, target);
    }
  }
}

function main() {
  const [command, a, b] = process.argv.slice(2);
  const manifest = readManifest();
  const sha = process.env.GITHUB_SHA ?? "local";

  const lane = laneOf();

  if (command === "plan" && a) {
    const plan = planPart(manifest, a, lane);
    output({ browsers: plan.browsers, operations: plan.operations, lane });
    return;
  }

  if (command === "record" && a && b) {
    fs.mkdirSync(b, { recursive: true });
    // The required step sets this flag only when the suite passed.
    const passed = process.env.FIRST_ATTEMPT_PASSED === "true";
    // How many tests needed their second try, from this part's own browser summary. Only a pull request has
    // second tries; with no summary to read, nothing is assumed to have passed first time.
    let retried = null;
    if (lane === "pull-request") {
      const summary = path.join(process.env.RELEASE_SUMMARY_DIR ?? "release-results", `browser-release-${sha}.json`);
      const flaky = fs.existsSync(summary) ? JSON.parse(fs.readFileSync(summary, "utf8")).counts?.flaky : undefined;
      if (Number.isInteger(flaky) && flaky >= 0) retried = flaky;
    }
    const result = { part: String(a), sha, lane, ran: process.env.RAN === "true", passed, retried, first_attempt_passed: lane === "pull-request" ? passed && retried === 0 : passed };
    fs.writeFileSync(path.join(b, "part.json"), `${JSON.stringify(result, null, 2)}\n`);
    console.log(JSON.stringify(result));
    return;
  }

  if (command === "merge" && a && b) {
    const expected = Object.keys(manifest.parts);
    const dirOf = (part) => newestAttemptDir(a, part, sha);
    const results = Object.fromEntries(expected.map((part) => {
      const text = readUnder(dirOf(part), "part.json");
      return [part, text ? JSON.parse(text) : null];
    }));
    const verdict = judgeParts(expected, results, lane);

    // The merged files are written whatever the verdict: a red run keeps its results too.
    const junit = (name) => expected.map((part) => readUnder(dirOf(part), name)).filter(Boolean);
    fs.mkdirSync(path.join(b, "test-results"), { recursive: true });
    fs.mkdirSync(path.join(b, "release-results"), { recursive: true });
    if (junit("playwright.xml").length) fs.writeFileSync(path.join(b, "test-results/playwright.xml"), mergeJUnit(junit("playwright.xml")));
    if (junit("playwright-diagnostic.xml").length) fs.writeFileSync(path.join(b, "test-results/playwright-diagnostic.xml"), mergeJUnit(junit("playwright-diagnostic.xml")));
    const operations = readUnder(dirOf(manifest.operationsPart), "operations.xml");
    if (operations) fs.writeFileSync(path.join(b, "test-results/operations.xml"), operations);
    const byPart = Object.fromEntries(expected.map((part) => {
      const text = readUnder(dirOf(part), `browser-release-${sha}.json`);
      return [part, text ? JSON.parse(text) : null];
    }));
    const summaries = Object.values(byPart).filter(Boolean);
    const summary = mergeSummaries(summaries, sha, lane);
    // Judged only when every part ran: a part that did not is already a problem above.
    const inventory = verdict.ran ? inventoryProblems(expected, byPart) : [];
    if (summaries.length !== expected.length || inventory.length) summary.releaseStatus = "failed";
    fs.writeFileSync(path.join(b, "release-results", `browser-release-${sha}.json`), `${JSON.stringify(summary, null, 2)}\n`);
    for (const part of expected) {
      const design = findUnder(dirOf(part), "design", true);
      if (design) copyTree(design, path.join(b, "test-results/design"));
    }

    const problems = [...verdict.problems, ...inventory];
    output({ ran: verdict.ran, first_attempt_passed: verdict.first_attempt_passed && problems.length === 0, passed: verdict.passed && problems.length === 0 });
    console.log(`Browser suite, ${lane} lane, across ${expected.length} parts: ${summary.counts.selected} tests, ${summary.counts.expected} expected, ${summary.counts.unexpected} unexpected, ${summary.counts.flaky} flaky.`);
    // A test that passed only on its second try does not fail a pull request, and is never passed over in silence.
    if (lane === "pull-request" && summary.counts.flaky > 0) console.log(`::warning title=Browser suite::${summary.counts.flaky} test${summary.counts.flaky === 1 ? "" : "s"} passed only on the second try. Each is named in its part's log. The run on main allows no second try.`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      const said = (value) => (value ? "yes" : "no");
      const row = (part) => `| ${part} | ${results[part] ? said(results[part].ran) : "missing"} | ${said(lane === "pull-request" ? results[part]?.passed : results[part]?.first_attempt_passed)} | ${said(results[part]?.first_attempt_passed)} |`;
      const lanes = lane === "pull-request" ? "Pull-request lane: a failed test is tried once more; the Firefox project and the picture tests are left to the run on main." : "Release lane: the whole suite, first attempt only.";
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Browser suite, ${expected.length} parts\n\n${lanes}\n\n| Part | Ran | Passed | Passed first time |\n|---|---|---|---|\n${expected.map(row).join("\n")}\n\n${summary.counts.selected} tests in all, ${summary.counts.flaky} of them on the second try.\n`);
    }
    if (problems.length) {
      for (const problem of problems) console.log(`::error title=Browser suite::${problem}`);
      process.exit(1);
    }
    return;
  }

  if (command === "balance" && a) {
    // balance <playwright.xml>… [--parts=N] [--write --run=<CI run id>]
    const rest = process.argv.slice(3);
    const flag = (name) => rest.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1];
    const files = rest.filter((arg) => !arg.startsWith("--"));
    const timed = files.flatMap((file) => timedFromJUnit(fs.readFileSync(file, "utf8"), manifest));
    const proposal = proposeSplit(manifest, timed, flag("parts") ? Number(flag("parts")) : undefined);
    for (const name of proposal.unmeasured) console.error(`No time for ${name} in these results: counted as 0 seconds and left where it is.`);
    if (!rest.includes("--write")) {
      console.log(JSON.stringify(proposal, null, 2));
      return;
    }
    if (!/^\d+$/.test(flag("run") ?? "")) {
      console.error("--write needs --run=<the id of the CI run the results came from>");
      process.exit(2);
    }
    // The manifest's own words (description, operationsPart) are kept; only the times and the split change.
    const next = { ...JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")), measured: { run: Number(flag("run")), seconds: proposal.seconds, ...(proposal.release ? { release: proposal.release.seconds } : {}) }, parts: proposal.parts };
    fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(next, null, 2)}\n`);
    for (const move of proposal.moved) console.log(`part ${move.from} -> part ${move.to}: ${move.project === "chromium" ? move.files[0] : `the ${move.project} project (${move.files.length} files)`}, ${move.seconds}s`);
    console.log(`Wrote e2e/parts.json. Seconds a part, fixed costs included: ${JSON.stringify(proposal.withFixedCosts)}${proposal.release ? `; the whole suite on main: ${JSON.stringify(proposal.release.withFixedCosts)}` : ""}`);
    return;
  }

  console.error("usage: ci-e2e-parts.mjs plan <part> | record <part> <dir> | merge <partsDir> <outDir> | balance <playwright.xml>… [--parts=N] [--write --run=<id>]");
  process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
