// Plan 2 item A0b: the browser suite runs in CI as six parts side by side.
// What must stay true, and is proven here by running the real code:
//
//   1. The parts together run every test of the unsplit suite exactly once.
//      Playwright itself lists the unsplit suite and each part; the lists are
//      compared test by test (project, file, title, line).
//   2. Every part must have run and passed on its first attempt. A part that
//      is missing, skipped, cancelled or failed fails the suite, and the
//      release gate with it.
//   3. The merged results keep the names and shapes a single job wrote.
//   4. A pull request runs the pull-request lane: exactly the suite without
//      the Firefox project and without the tests that say "pictures", a
//      failed test tried once more. Every other run is the release lane, the
//      whole suite on its first attempt, and nothing of 1 to 3 changes there.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import yaml from "js-yaml";
import { afterAll, describe, expect, it } from "vitest";

import { FIXED_SECONDS, NEAR_EQUAL_SECONDS, findUnder, fixedSeconds, inventoryProblems, judgeParts, laneOf, manifestProblems, newestAttemptDir, mergeJUnit, mergeSummaries, planPart, proposeSplit, pullRequestRunsProject, pullRequestSkipsTitle, readManifest, rebalance, timedFromJUnit } from "../../scripts/ci-e2e-parts.mjs";

const root = path.resolve(__dirname, "../..");
const manifest = readManifest();
const PARTS = Object.keys(manifest.parts);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drvn-e2e-parts-"));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

type Listed = { key: string; project: string; file: string; title: string };

/**
 * What Playwright would run, from `playwright test --list`: the real config,
 * the real spec files, no browser and no server. The keys only have to be
 * present for the config and the specs to load; nothing is contacted.
 */
function list(part: string | null, lane?: string): { tests: Listed[]; status: number | null; stderr: string } {
  const env: Record<string, string | undefined> = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: "test",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
    E2E_TEST_PROJECT_REF: "local-drvn-remediation",
    PAYMENTS_MODE: "stub",
    SUPABASE_SECRET_KEY: "list-only",
    SUPABASE_SERVICE_ROLE_KEY: "list-only",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "list-only",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "list-only",
  };
  if (part !== null) env.E2E_PART = part;
  if (lane) env.E2E_LANE = lane;
  const run = spawnSync("npx", ["playwright", "test", "--list", "--reporter=json"], { cwd: root, env: env as NodeJS.ProcessEnv, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const tests: Listed[] = [];
  try {
    type Suite = { title: string; specs?: { title: string; file: string; line: number; tests: { projectName: string }[] }[]; suites?: Suite[] };
    const report = JSON.parse(run.stdout) as { suites: Suite[]; errors?: unknown[] };
    const walk = (suite: Suite, titles: string[]) => {
      for (const spec of suite.specs ?? []) {
        for (const test of spec.tests) {
          const title = [...titles, spec.title].join(" › ");
          tests.push({ project: test.projectName, file: spec.file, title, key: [test.projectName, spec.file, title, spec.line].join(" | ") });
        }
      }
      for (const child of suite.suites ?? []) walk(child, [...titles, child.title]);
    };
    for (const suite of report.suites) walk(suite, []);
    if (report.errors?.length) return { tests: [], status: 1, stderr: JSON.stringify(report.errors).slice(0, 400) };
  } catch {
    return { tests: [], status: run.status ?? 1, stderr: run.stderr.slice(-400) };
  }
  return { tests, status: run.status, stderr: run.stderr };
}

const filesByProject = (tests: Listed[]) => {
  const out: Record<string, string[]> = {};
  for (const test of tests) if (!(out[test.project] ??= []).includes(test.file)) out[test.project].push(test.file);
  return out;
};

describe("the six parts are the whole browser suite, each test once (plan 2 A0b)", () => {
  const whole = list(null);
  const parts = Object.fromEntries(PARTS.map((part) => [part, list(part)]));

  it("Playwright lists the unsplit suite and every part without error", () => {
    expect(whole.status, whole.stderr).toBe(0);
    expect(whole.tests.length).toBeGreaterThan(300);
    for (const part of PARTS) {
      expect(parts[part].status, `part ${part}: ${parts[part].stderr}`).toBe(0);
      expect(parts[part].tests.length, `part ${part} runs something`).toBeGreaterThan(0);
    }
  }, 120_000);

  it("no test is in two parts", () => {
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const part of PARTS) {
      for (const test of parts[part].tests) {
        if (seen.has(test.key)) twice.push(`${test.key} (parts ${seen.get(test.key)} and ${part})`);
        seen.set(test.key, part);
      }
    }
    expect(twice).toEqual([]);
  });

  it("every test of the unsplit suite is in a part, and no part runs anything else", () => {
    const inParts = new Set(PARTS.flatMap((part) => parts[part].tests.map((test) => test.key)));
    const wholeKeys = new Set(whole.tests.map((test) => test.key));
    expect(whole.tests.map((t) => t.key).filter((key) => !inParts.has(key)), "tests that would never run in CI").toEqual([]);
    expect([...inParts].filter((key) => !wholeKeys.has(key)), "tests only a part runs").toEqual([]);
    expect(PARTS.reduce((sum, part) => sum + parts[part].tests.length, 0)).toBe(whole.tests.length);
  });

  it("the manifest names every spec file the suite runs, per browser, exactly once", () => {
    expect(manifestProblems(manifest, filesByProject(whole.tests))).toEqual([]);
  });

  it("the same browsers run the same specs as before the split", () => {
    const projects = filesByProject(whole.tests);
    expect(Object.keys(projects).sort()).toEqual(["chromium", "firefox", "webkit"]);
    expect(projects.firefox.sort()).toEqual(["golden-path.spec.ts", "home-sentence.spec.ts", "movement.spec.ts", "page-fade.spec.ts", "phone-menu.spec.ts", "remediation-security.spec.ts"]);
    expect(projects.webkit.sort()).toEqual(["golden-path.spec.ts", "home-sentence.spec.ts", "movement.spec.ts", "page-fade.spec.ts", "phone-menu.spec.ts", "remediation-security.spec.ts"]);
    // chromium runs every spec file there is, bar the evidence capture the config leaves out.
    const onDisk = fs.readdirSync(path.join(root, "e2e")).filter((f) => f.endsWith(".spec.ts") && f !== "evidence.spec.ts").sort();
    expect(projects.chromium.sort()).toEqual(onDisk);
  });

  it("a part that does not exist is an error, not an empty run", () => {
    const bad = list("9");
    expect(bad.status).not.toBe(0);
    expect(bad.tests).toEqual([]);
  }, 60_000);

  describe("a pull request's lane", () => {
    // What the manifest says a pull request leaves out, applied to what Playwright listed for the release lane.
    const kept = (test: Listed) => pullRequestRunsProject(manifest, test.project) && !pullRequestSkipsTitle(manifest, test.file, test.title);

    it("the manifest says what a pull request leaves out and that it tries a failed test once more", () => {
      expect(manifest.pullRequest).toEqual({ retries: 1, withoutProjects: ["firefox"], withoutTitles: "\\bpictures\\b" });
    });

    it("Playwright, in that lane, lists exactly the suite without the Firefox project and without the picture tests", () => {
      const lane = list(null, "pull-request");
      expect(lane.status, lane.stderr).toBe(0);
      expect(lane.tests.map((t) => t.key).sort()).toEqual(whole.tests.filter(kept).map((t) => t.key).sort());
      // It leaves something out of each kind, and nothing of Chrome's or Safari's engine but pictures.
      const left = whole.tests.filter((t) => !kept(t));
      expect(left.filter((t) => t.project === "firefox").length).toBe(whole.tests.filter((t) => t.project === "firefox").length);
      expect(left.filter((t) => t.project === "chromium").length).toBeGreaterThan(20);
      for (const test of left.filter((t) => t.project !== "firefox")) expect(`${test.file} ${test.title}`, test.key).toMatch(/\bpictures\b/i);
      expect(lane.tests.some((t) => t.project === "webkit")).toBe(true);
    }, 120_000);

    it("every part still runs something on a pull request, and a part's own listing in that lane is its share of it", () => {
      for (const part of PARTS) expect(parts[part].tests.filter(kept).length, `part ${part}`).toBeGreaterThan(0);
      // One part listed for real in that lane: the one that holds Firefox, so its project is seen to be dropped.
      const withFirefox = PARTS.find((part) => "firefox" in manifest.parts[part])!;
      const listed = list(withFirefox, "pull-request");
      expect(listed.status, listed.stderr).toBe(0);
      expect(listed.tests.map((t) => t.key).sort()).toEqual(parts[withFirefox].tests.filter(kept).map((t) => t.key).sort());
    }, 120_000);

    it("a lane that does not exist is an error, not the whole suite by default", () => {
      expect(list(null, "nightly").status).not.toBe(0);
      expect(() => laneOf("nightly")).toThrow(/E2E_LANE must be one of release, pull-request/);
      expect(laneOf(undefined)).toBe("release");
      expect(laneOf("")).toBe("release");
      expect(laneOf("pull-request")).toBe("pull-request");
    }, 60_000);

    it("a picture test is told by its title or its file's name, whatever the case, and by nothing else", () => {
      expect(pullRequestSkipsTitle(manifest, "order-pictures.spec.ts", "one order, in each of its states")).toBe(true);
      expect(pullRequestSkipsTitle(manifest, "profile-page.spec.ts", "profile pictures: a visitor, the member")).toBe(true);
      expect(pullRequestSkipsTitle(manifest, "notifications-page.spec.ts", "Notifications (7.2d) › Pictures: the list")).toBe(true);
      expect(pullRequestSkipsTitle(manifest, "profile-page.spec.ts", "a visitor sees the member's cars")).toBe(false);
      expect(pullRequestSkipsTitle(manifest, "private-photos.spec.ts", "a private car's photo is refused to a visitor")).toBe(false);
      expect(pullRequestSkipsTitle({ ...manifest, pullRequest: undefined }, "order-pictures.spec.ts", "x")).toBe(false);
    });
  });
});

describe("a manifest that would drop or repeat a test is refused (plan 2 A0b)", () => {
  const whole = { chromium: ["a.spec.ts", "b.spec.ts", "c.spec.ts"], firefox: ["a.spec.ts"] };
  const good = { operationsPart: "1", parts: { "1": { chromium: ["a.spec.ts", "b.spec.ts"] }, "2": { chromium: ["c.spec.ts"], firefox: ["a.spec.ts"] } } };

  it("accepts a split that covers everything once", () => {
    expect(manifestProblems(good, whole)).toEqual([]);
  });

  it.each([
    ["a spec left out of every part", { ...good, parts: { ...good.parts, "2": { firefox: ["a.spec.ts"], chromium: [] as string[] } } }, /c\.spec\.ts \(chromium\) is in no part/],
    ["a spec in two parts", { ...good, parts: { ...good.parts, "2": { chromium: ["c.spec.ts", "a.spec.ts"], firefox: ["a.spec.ts"] } } }, /a\.spec\.ts \(chromium\) is in part 1 and in part 2/],
    ["a cross-browser run left out", { ...good, parts: { ...good.parts, "2": { chromium: ["c.spec.ts"] } } }, /a\.spec\.ts \(firefox\) is in no part/],
    ["a file the suite does not run", { ...good, parts: { ...good.parts, "1": { chromium: ["a.spec.ts", "b.spec.ts", "gone.spec.ts"] } } }, /gone\.spec\.ts/],
    ["a browser the suite does not run that file in", { ...good, parts: { ...good.parts, "1": { chromium: ["a.spec.ts", "b.spec.ts"], firefox: ["b.spec.ts"] } } }, /b\.spec\.ts for firefox/],
    ["an empty part", { ...good, parts: { ...good.parts, "3": {} } }, /part 3 runs nothing/],
    ["drills assigned to a part that does not exist", { ...good, operationsPart: "7" }, /operationsPart "7"/],
  ])("refuses %s", (_, changed, message) => {
    expect(manifestProblems(changed, whole).join("\n")).toMatch(message);
  });

  it("refuses a pull-request lane that would leave a part empty, try more than once more, drop Chrome, or name no pattern", () => {
    const lane = { retries: 1, withoutProjects: ["firefox"], withoutTitles: "\\bpictures\\b" };
    expect(manifestProblems({ ...good, pullRequest: lane }, whole)).toEqual([]);
    const firefoxAlone = { ...good, pullRequest: lane, parts: { "1": { chromium: ["a.spec.ts", "b.spec.ts", "c.spec.ts"] }, "2": { firefox: ["a.spec.ts"] } } };
    expect(manifestProblems(firefoxAlone, whole).join("\n")).toMatch(/part 2 runs nothing on a pull request/);
    expect(manifestProblems({ ...good, pullRequest: { ...lane, retries: 2 } }, whole).join("\n")).toMatch(/retries must be 0 or 1/);
    expect(manifestProblems({ ...good, pullRequest: { ...lane, withoutProjects: ["chromium"] } }, whole).join("\n")).toMatch(/does not name chromium/);
    for (const withoutTitles of ["", "(", 7 as unknown as string]) expect(manifestProblems({ ...good, pullRequest: { ...lane, withoutTitles } }, whole).join("\n")).toMatch(/withoutTitles must be a regular expression/);
  });

  it("the recovery drills run in exactly one part; Firefox is installed by one part and WebKit by two, and by none it is not needed in", () => {
    const plans = PARTS.map((part) => planPart(manifest, part));
    expect(plans.filter((plan) => plan.operations)).toHaveLength(1);
    for (const plan of plans) expect(plan.browsers.split(" ")).toContain("chromium");
    // A browser's files that a part holds stay together. WebKit's are in two parts: the Home sentence file is over half of its time.
    expect(plans.filter((plan) => plan.browsers.split(" ").includes("firefox"))).toHaveLength(1);
    expect(plans.filter((plan) => plan.browsers.split(" ").includes("webkit"))).toHaveLength(2);
    expect(() => planPart(manifest, "9")).toThrow(/no part "9"/);
    // On a pull request no part installs Firefox, and the drills stay where they are.
    const onPullRequest = PARTS.map((part) => planPart(manifest, part, "pull-request"));
    for (const plan of onPullRequest) expect(plan.browsers.split(" ")).not.toContain("firefox");
    expect(onPullRequest.map((plan) => plan.operations)).toEqual(plans.map((plan) => plan.operations));
    expect(onPullRequest.filter((plan) => plan.browsers.split(" ").includes("webkit"))).toHaveLength(2);
    expect(() => planPart({ operationsPart: "1", pullRequest: manifest.pullRequest, parts: { "1": { firefox: ["a.spec.ts"] } } }, "1", "pull-request")).toThrow(/no browser to run in the pull-request lane/);
  });
});

describe("every part must have run and passed first time (plan 2 A0b)", () => {
  const ok = (part: string) => ({ part, sha: "abc", ran: true, first_attempt_passed: true });
  const all = () => Object.fromEntries(PARTS.map((part) => [part, ok(part)])) as Record<string, ReturnType<typeof ok> | null>;

  it("six parts that ran and passed are a passing suite", () => {
    expect(judgeParts(PARTS, all())).toEqual({ ran: true, passed: true, first_attempt_passed: true, problems: [] });
  });

  it.each([
    ["a part with no result (skipped, cancelled, never uploaded)", (r: ReturnType<typeof all>) => { r["3"] = null; }, /part 3: no result/],
    ["a part whose suite did not run", (r: ReturnType<typeof all>) => { r["2"] = { ...ok("2"), ran: false, first_attempt_passed: false }; }, /part 2: the suite did not run/],
    ["a part that failed its first attempt", (r: ReturnType<typeof all>) => { r["4"] = { ...ok("4"), first_attempt_passed: false }; }, /part 4: the suite did not pass on its first attempt/],
    ["a part that passed only by a second try (a pull request's result handed to the release lane)", (r: ReturnType<typeof all>) => { r["4"] = { ...ok("4"), lane: "pull-request", passed: true, retried: 1, first_attempt_passed: false } as ReturnType<typeof ok>; }, /part 4: it ran in the pull-request lane, and this is the release lane/],
    ["a part that says it passed but not that it passed first time", (r: ReturnType<typeof all>) => { r["4"] = { ...ok("4"), passed: true, first_attempt_passed: false } as ReturnType<typeof ok>; }, /part 4: the suite did not pass on its first attempt/],
    ["one part's result standing in for another", (r: ReturnType<typeof all>) => { r["2"] = ok("1"); }, /part 2: its result file says it is part 1/],
    ["a part nobody asked for", (r: ReturnType<typeof all>) => { r["9"] = ok("9"); }, /part 9: not a part of this suite/],
  ])("refuses %s", (_, change, message) => {
    const results = all();
    change(results);
    const verdict = judgeParts(PARTS, results);
    expect(verdict.first_attempt_passed).toBe(false);
    expect(verdict.problems.join("\n")).toMatch(message);
  });

  it("values that only look true do not count", () => {
    const results = all();
    results["1"] = { ...ok("1"), first_attempt_passed: "true" as unknown as boolean };
    expect(judgeParts(PARTS, results).first_attempt_passed).toBe(false);
  });
});

describe("on a pull request every part must have run and passed; a second try is said, not failed", () => {
  const ok = (part: string, retried = 0) => ({ part, sha: "abc", lane: "pull-request", ran: true, passed: true, retried, first_attempt_passed: retried === 0 });
  const all = () => Object.fromEntries(PARTS.map((part) => [part, ok(part)])) as Record<string, Partial<ReturnType<typeof ok>> | null>;

  it("six parts that passed first time pass, and say so", () => {
    expect(judgeParts(PARTS, all(), "pull-request")).toEqual({ ran: true, passed: true, first_attempt_passed: true, problems: [] });
  });

  it("a part where a test needed its second try passes, and the suite does not say it passed first time", () => {
    const results = all();
    results["3"] = ok("3", 1);
    expect(judgeParts(PARTS, results, "pull-request")).toEqual({ ran: true, passed: true, first_attempt_passed: false, problems: [] });
  });

  it.each([
    ["a part that failed after its second try", (r: ReturnType<typeof all>) => { r["2"] = { ...ok("2"), passed: false, first_attempt_passed: false }; }, /part 2: the suite did not pass$/m],
    ["a part with no result", (r: ReturnType<typeof all>) => { r["5"] = null; }, /part 5: no result/],
    ["a part whose suite did not run", (r: ReturnType<typeof all>) => { r["1"] = { ...ok("1"), ran: false, passed: false, first_attempt_passed: false }; }, /part 1: the suite did not run/],
    ["a release-lane part handed to a pull request's judgement", (r: ReturnType<typeof all>) => { r["6"] = { part: "6", sha: "abc", ran: true, first_attempt_passed: true }; }, /part 6: it ran in the release lane, and this is the pull-request lane/],
    ["a part that only looks passed", (r: ReturnType<typeof all>) => { r["4"] = { ...ok("4"), passed: "true" as unknown as boolean }; }, /part 4: the suite did not pass$/m],
  ])("refuses %s", (_, change, message) => {
    const results = all();
    change(results);
    const verdict = judgeParts(PARTS, results, "pull-request");
    expect(verdict.passed).toBe(false);
    expect(verdict.first_attempt_passed).toBe(false);
    expect(verdict.problems.join("\n")).toMatch(message);
  });
});

describe("the two named exclusions are counted across the parts (plan 2 A0b)", () => {
  // What e2e/release-reporter.ts writes in a part: how many named exclusions it saw, and how many the whole suite must have.
  const summary = (part: string, excluded = 0, exclusionsRequired: unknown = 2) => ({ candidate: "abc", part, exclusionsRequired, playwrightStatus: "passed", releaseStatus: "passed", counts: { selected: 5, expected: 5 - excluded, flaky: 0, excluded, unexpected: 0 } });
  const all = (where: Record<string, number> = { "3": 2 }) => Object.fromEntries(PARTS.map((part) => [part, summary(part, where[part] ?? 0)])) as Record<string, ReturnType<typeof summary> | null>;

  it("both in one part, or one in each of two, is the whole suite's two", () => {
    expect(inventoryProblems(PARTS, all())).toEqual([]);
    expect(inventoryProblems(PARTS, all({ "1": 1, "4": 1 }))).toEqual([]);
  });

  it.each([
    ["one of the two gone (deleted, renamed, or no longer skipped)", all({ "3": 1 }), /must have exactly 2; the parts have 1 \(part 1: 0, part 2: 0, part 3: 1, part 4: 0, part 5: 0, part 6: 0\)/],
    ["both gone", all({}), /must have exactly 2; the parts have 0/],
    ["the same two counted in two parts", all({ "2": 2, "3": 2 }), /must have exactly 2; the parts have 4/],
  ])("refuses %s", (_, summaries, message) => {
    expect(inventoryProblems(PARTS, summaries).join("\n")).toMatch(message);
  });

  it("refuses a part with no summary, one part's summary standing in for another, and a whole-suite summary", () => {
    const missing = all(); missing["2"] = null;
    expect(inventoryProblems(PARTS, missing)).toEqual(["part 2: no browser release summary"]);
    const swapped = all(); swapped["2"] = summary("3", 2);
    expect(inventoryProblems(PARTS, swapped).join("\n")).toMatch(/part 2: its browser release summary says it is part 3/);
    const whole = all(); delete (whole["1"] as { part?: string }).part;
    expect(inventoryProblems(PARTS, whole).join("\n")).toMatch(/part 1: its browser release summary says it is part of no part/);
  });

  it("refuses parts that disagree on, or do not say, how many the whole suite must have", () => {
    const disagree = all(); disagree["4"] = summary("4", 0, 0);
    expect(inventoryProblems(PARTS, disagree).join("\n")).toMatch(/the parts disagree .*part 3: 2, part 4: 0/);
    for (const bad of [null, "2", -1, 1.5]) {
      const silent = all(); silent["1"] = summary("1", 0, bad);
      expect(inventoryProblems(PARTS, silent).join("\n")).toMatch(/part 1: its summary does not say how many named exclusions the whole suite must have/);
    }
    // A requirement of zero everywhere cannot hide two skipped tests either.
    expect(inventoryProblems(PARTS, Object.fromEntries(PARTS.map((part) => [part, summary(part, part === "3" ? 2 : 0, 0)]))).join("\n")).toMatch(/must have exactly 0; the parts have 2/);
    expect(inventoryProblems([], {})).toEqual(["no part wrote a browser release summary"]);
  });
});

describe("the merged results keep their old names and shapes (plan 2 A0b)", () => {
  const junit = (suites: string, tests: number, failures = 0) => `<testsuites id="" name="" tests="${tests}" failures="${failures}" skipped="0" errors="0" time="1.5">\n${suites}\n</testsuites>`;
  const suite = (name: string, project: string, tests: number, failures = 0) =>
    `<testsuite name="${name}" timestamp="t" hostname="${project}" tests="${tests}" failures="${failures}" skipped="0" time="2.5" errors="0">\n<testcase name="x" classname="${name}" time="1"></testcase>\n</testsuite>`;

  it("JUnit: every testsuite of every part under one root whose counts are the sums", () => {
    const merged = mergeJUnit([junit(suite("a.spec.ts", "chromium", 3), 3), junit([suite("b.spec.ts", "chromium", 2, 1), suite("a.spec.ts", "firefox", 3)].join("\n"), 5, 1)]);
    expect(merged).toMatch(/^<testsuites id="" name="" tests="8" failures="1" skipped="0" errors="0" time="7.5">/);
    expect(merged.match(/<testsuite name=/g)).toHaveLength(3);
    expect(merged.match(/<testcase /g)).toHaveLength(3);
    expect(merged.trimEnd().endsWith("</testsuites>")).toBe(true);
  });

  it("browser summary: counts are summed; passed only when every part passed", () => {
    const part = (expected: number, unexpected = 0, status = "passed") => ({ candidate: "abc", playwrightStatus: status, releaseStatus: status, counts: { selected: expected + unexpected, expected, flaky: 0, excluded: 0, unexpected } });
    expect(mergeSummaries([part(10), part(20), part(30), part(40)], "abc")).toEqual({
      candidate: "abc", playwrightStatus: "passed", releaseStatus: "passed", parts: 4,
      counts: { selected: 100, expected: 100, flaky: 0, excluded: 0, unexpected: 0 },
    });
    expect(mergeSummaries([part(10), part(19, 1, "failed")], "abc")).toMatchObject({ releaseStatus: "failed", counts: { selected: 30, unexpected: 1 } });
    expect(mergeSummaries([], "abc")).toMatchObject({ releaseStatus: "failed", counts: { selected: 0 } });
    // A pull request's merged summary says its lane and counts the second tries; a release summary never has the key.
    const retried = { ...part(9), counts: { selected: 10, expected: 9, flaky: 1, excluded: 0, unexpected: 0 } };
    expect(mergeSummaries([part(10), retried], "abc", "pull-request")).toEqual({
      candidate: "abc", playwrightStatus: "passed", releaseStatus: "passed", parts: 2, lane: "pull-request",
      counts: { selected: 20, expected: 19, flaky: 1, excluded: 0, unexpected: 0 },
    });
  });

  /** Lays out what the part jobs upload, runs the real merge command, and returns what it wrote. */
  function merge(name: string, shape: (part: string) => { result?: object | null; flat?: boolean; summary?: boolean; excluded?: number; flaky?: number }, lane?: string, extra?: (partsDir: string) => void) {
    const partsDir = path.join(tmp, name, "parts");
    const out = path.join(tmp, name, "out");
    const outputs = path.join(tmp, name, "outputs");
    for (const part of PARTS) {
      const { flaky = 0, result = lane ? { part, sha: "abc", lane, ran: true, passed: true, retried: flaky, first_attempt_passed: flaky === 0 } : { part, sha: "abc", ran: true, first_attempt_passed: true }, flat = false, summary = true, excluded = part === "3" ? 2 : 0 } = shape(part);
      if (result === null) continue;
      const dir = path.join(partsDir, `e2e-part-${part}-abc`);
      // A part that wrote only its result file is uploaded with that file at the artifact's root.
      const resultDir = flat ? dir : path.join(dir, "e2e-part");
      fs.mkdirSync(resultDir, { recursive: true });
      fs.writeFileSync(path.join(resultDir, "part.json"), JSON.stringify(result));
      if (flat) continue;
      fs.mkdirSync(path.join(dir, "test-results/design"), { recursive: true });
      fs.mkdirSync(path.join(dir, "release-results"), { recursive: true });
      fs.writeFileSync(path.join(dir, "test-results/playwright.xml"), junit(suite(`part${part}.spec.ts`, "chromium", 2), 2));
      fs.writeFileSync(path.join(dir, `test-results/design/shot-${part}.png`), part);
      if (part === manifest.operationsPart) fs.writeFileSync(path.join(dir, "test-results/operations.xml"), "<testsuites><testsuite name=\"drills\"></testsuite></testsuites>");
      if (summary) fs.writeFileSync(path.join(dir, "release-results/browser-release-abc.json"), JSON.stringify({ candidate: "abc", part, exclusionsRequired: 2, playwrightStatus: "passed", releaseStatus: "passed", counts: { selected: 2 + excluded, expected: 2 - flaky, flaky, excluded, unexpected: 0 } }));
    }
    fs.mkdirSync(partsDir, { recursive: true });
    extra?.(partsDir);
    const run = spawnSync("node", [path.join(root, "scripts/ci-e2e-parts.mjs"), "merge", partsDir, out], {
      encoding: "utf8",
      env: { NODE_ENV: "test", PATH: process.env.PATH, GITHUB_SHA: "abc", GITHUB_OUTPUT: outputs, ...(lane ? { E2E_LANE: lane } : {}) } as NodeJS.ProcessEnv,
    });
    const read = (file: string) => (fs.existsSync(path.join(out, file)) ? fs.readFileSync(path.join(out, file), "utf8") : null);
    return { status: run.status, stdout: run.stdout, outputs: fs.existsSync(outputs) ? fs.readFileSync(outputs, "utf8") : "", read, out };
  }

  it("six good parts: exit 0, every output true, and the three old artifacts' files are written", () => {
    const merged = merge("good", () => ({}));
    expect(merged.status).toBe(0);
    expect(merged.outputs).toBe("ran=true\nfirst_attempt_passed=true\npassed=true\n");
    expect(merged.read("test-results/playwright.xml")).toMatch(/^<testsuites id="" name="" tests="12"/);
    expect(merged.read("test-results/operations.xml")).toContain("drills");
    expect(JSON.parse(merged.read("release-results/browser-release-abc.json")!)).toEqual({ candidate: "abc", playwrightStatus: "passed", releaseStatus: "passed", parts: 6, counts: { selected: 14, expected: 12, flaky: 0, excluded: 2, unexpected: 0 } });
    expect(fs.readdirSync(path.join(merged.out, "test-results/design")).sort()).toEqual(PARTS.map((part) => `shot-${part}.png`));
  });

  it("a part that failed: exit 1, first_attempt_passed=false, and the results are still written", () => {
    const merged = merge("failed", (part) => (part === "2" ? { result: { part, sha: "abc", ran: true, first_attempt_passed: false } } : {}));
    expect(merged.status).toBe(1);
    expect(merged.outputs).toBe("ran=true\nfirst_attempt_passed=false\npassed=false\n");
    expect(merged.stdout).toContain("::error title=Browser suite::part 2: the suite did not pass on its first attempt");
    expect(merged.read("test-results/playwright.xml")).toMatch(/tests="12"/);
  });

  it("a pull request where one test needed its second try: exit 0, passed, not first time, and it is said", () => {
    const merged = merge("retried", (part) => (part === "4" ? { flaky: 1 } : {}), "pull-request");
    expect(merged.status).toBe(0);
    expect(merged.outputs).toBe("ran=true\nfirst_attempt_passed=false\npassed=true\n");
    expect(merged.stdout).toContain("::warning title=Browser suite::1 test passed only on the second try.");
    expect(JSON.parse(merged.read("release-results/browser-release-abc.json")!)).toEqual({ candidate: "abc", playwrightStatus: "passed", releaseStatus: "passed", parts: 6, lane: "pull-request", counts: { selected: 14, expected: 11, flaky: 1, excluded: 2, unexpected: 0 } });
  });

  it("a pull request with nothing retried: every output true; one whose part failed after its second try: exit 1", () => {
    expect(merge("pr-good", () => ({}), "pull-request").outputs).toBe("ran=true\nfirst_attempt_passed=true\npassed=true\n");
    const failed = merge("pr-failed", (part) => (part === "2" ? { result: { part, sha: "abc", lane: "pull-request", ran: true, passed: false, retried: null, first_attempt_passed: false } } : {}), "pull-request");
    expect(failed.status).toBe(1);
    expect(failed.outputs).toBe("ran=true\nfirst_attempt_passed=false\npassed=false\n");
  });

  it("parts of one lane judged as the other are refused: a pull request's retried pass can never stand as a release pass", () => {
    const merged = merge("wrong-lane", (part) => (part === "4" ? { flaky: 1 } : {}), "pull-request");
    expect(merged.status).toBe(0);
    // The same uploads, judged with no lane named (the release lane).
    const again = spawnSync("node", [path.join(root, "scripts/ci-e2e-parts.mjs"), "merge", path.join(tmp, "wrong-lane/parts"), path.join(tmp, "wrong-lane/out2")], { encoding: "utf8", env: { NODE_ENV: "test", PATH: process.env.PATH, GITHUB_SHA: "abc" } as NodeJS.ProcessEnv });
    expect(again.status).toBe(1);
    expect(again.stdout).toContain("it ran in the pull-request lane, and this is the release lane");
  });

  it("every part green but a named exclusion missing from the whole suite: exit 1, and the summary says failed", () => {
    const merged = merge("inventory", (part) => (part === "3" ? { excluded: 1 } : {}));
    expect(merged.status).toBe(1);
    expect(merged.outputs).toBe("ran=true\nfirst_attempt_passed=false\npassed=false\n");
    expect(merged.stdout).toContain("::error title=Browser suite::named exclusions: the whole suite must have exactly 2; the parts have 1");
    expect(JSON.parse(merged.read("release-results/browser-release-abc.json")!)).toMatchObject({ releaseStatus: "failed", counts: { excluded: 1 } });
  });

  it("every part green but one wrote no browser summary: exit 1", () => {
    const merged = merge("no-summary", (part) => (part === "2" ? { summary: false } : {}));
    expect(merged.status).toBe(1);
    expect(merged.outputs).toBe("ran=true\nfirst_attempt_passed=false\npassed=false\n");
    expect(merged.stdout).toContain("part 2: no browser release summary");
  });

  it("a part that was skipped or cancelled (nothing uploaded): exit 1, and neither output is true", () => {
    const merged = merge("missing", (part) => (part === "3" ? { result: null } : {}));
    expect(merged.status).toBe(1);
    expect(merged.outputs).toBe("ran=false\nfirst_attempt_passed=false\npassed=false\n");
    expect(merged.stdout).toContain("part 3: no result");
    expect(JSON.parse(merged.read("release-results/browser-release-abc.json")!)).toMatchObject({ releaseStatus: "failed", parts: 5 });
  });

  it("a part that died before the suite ran still has its result read, wherever the upload put the file", () => {
    const merged = merge("flat", (part) => (part === "1" ? { result: { part, sha: "abc", ran: false, first_attempt_passed: false }, flat: true } : {}));
    expect(merged.status).toBe(1);
    expect(merged.stdout).toContain("part 1: the suite did not run");
    expect(merged.stdout).not.toContain("part 1: no result");
    expect(findUnder(path.join(tmp, "flat/parts/e2e-part-1-abc"), "part.json")).toMatch(/e2e-part-1-abc\/part\.json$/);
  });

  it("a part run again is judged by its newest attempt, and its first attempt's files are left out of the merge", () => {
    // Attempt 1 of part 5 died before the suite ran; "Re-run failed jobs" ran it again and it passed.
    const merged = merge("rerun", (part) => (part === "5" ? { result: { part, sha: "abc", ran: false, first_attempt_passed: false }, flat: true } : {}), undefined, (partsDir) => {
      const again = path.join(partsDir, "e2e-part-5-abc-attempt-2");
      fs.mkdirSync(path.join(again, "e2e-part"), { recursive: true });
      fs.mkdirSync(path.join(again, "test-results"), { recursive: true });
      fs.mkdirSync(path.join(again, "release-results"), { recursive: true });
      fs.writeFileSync(path.join(again, "e2e-part/part.json"), JSON.stringify({ part: "5", sha: "abc", ran: true, first_attempt_passed: true }));
      fs.writeFileSync(path.join(again, "test-results/playwright.xml"), junit(suite("part5.spec.ts", "chromium", 2), 2));
      fs.writeFileSync(path.join(again, "release-results/browser-release-abc.json"), JSON.stringify({ candidate: "abc", part: "5", exclusionsRequired: 2, playwrightStatus: "passed", releaseStatus: "passed", counts: { selected: 2, expected: 2, flaky: 0, excluded: 0, unexpected: 0 } }));
      // A stray folder that only looks like an attempt is not one.
      fs.mkdirSync(path.join(partsDir, "e2e-part-5-abc-attempt-x"), { recursive: true });
    });
    expect(merged.stdout).not.toContain("part 5");
    expect(merged.status).toBe(0);
    expect(merged.outputs).toBe("ran=true\nfirst_attempt_passed=true\npassed=true\n");
    expect(merged.read("test-results/playwright.xml")).toMatch(/tests="12"/);
    expect(JSON.parse(merged.read("release-results/browser-release-abc.json")!)).toMatchObject({ releaseStatus: "passed", parts: 6 });
    const parts = path.join(tmp, "rerun/parts");
    expect(newestAttemptDir(parts, "5", "abc")).toBe(path.join(parts, "e2e-part-5-abc-attempt-2"));
    expect(newestAttemptDir(parts, "4", "abc")).toBe(path.join(parts, "e2e-part-4-abc"));
    // The newest wins whatever order they are listed in, and part 1 is not part 10's.
    fs.mkdirSync(path.join(parts, "e2e-part-5-abc-attempt-10"));
    fs.mkdirSync(path.join(parts, "e2e-part-50-abc-attempt-11"));
    expect(newestAttemptDir(parts, "5", "abc")).toBe(path.join(parts, "e2e-part-5-abc-attempt-10"));
    expect(newestAttemptDir(path.join(tmp, "nowhere"), "5", "abc")).toBe(path.join(tmp, "nowhere", "e2e-part-5-abc"));
  });

  it("a later attempt that failed is the one judged, not the earlier pass", () => {
    const merged = merge("rerun-red", () => ({}), undefined, (partsDir) => {
      const again = path.join(partsDir, "e2e-part-2-abc-attempt-2");
      fs.mkdirSync(again, { recursive: true });
      fs.writeFileSync(path.join(again, "part.json"), JSON.stringify({ part: "2", sha: "abc", ran: true, first_attempt_passed: false }));
    });
    expect(merged.status).toBe(1);
    expect(merged.stdout).toContain("part 2: the suite did not pass on its first attempt");
  });

  it("no parts at all (every job skipped): exit 1", () => {
    expect(merge("none", () => ({ result: null })).status).toBe(1);
  });
});

describe("the split is by measured time (plan 2 A0b)", () => {
  const unit = (seconds: number, name = `s${seconds}`) => ({ name, seconds });
  const bin = (part: string, fixed: number, seconds: number[]) => ({ part, seconds: fixed + seconds.reduce((a, b) => a + b, 0), units: seconds.map((s) => unit(s)) });

  it("evens the parts out by moving from the heavier to the lighter, the unit nearest half the gap first", () => {
    const bins = [bin("1", 0, [300, 200, 100, 60, 40]), bin("2", 0, [50, 50])];
    const moves = rebalance(bins, 30);
    // 700 against 100: the 300 goes first (half the gap), then nothing else is needed.
    expect(moves.map((move) => [move.unit.seconds, move.from, move.to])).toEqual([[300, "1", "2"]]);
    expect(bins.map((b) => b.seconds)).toEqual([400, 400]);
    expect(bins.flatMap((b) => b.units)).toHaveLength(7);
  });

  it("moves nothing when the parts are already near-equal, and nothing that would not help", () => {
    const even = [bin("1", 0, [100, 100]), bin("2", 0, [90, 90])];
    expect(rebalance(even, 30)).toEqual([]);
    // One unit bigger than the gap: moving it would only swap which part is heavy.
    const stuck = [bin("1", 0, [500]), bin("2", 0, [100])];
    expect(rebalance(stuck, 30)).toEqual([]);
    expect(stuck.map((b) => b.seconds)).toEqual([500, 100]);
  });

  it("counts a part's fixed cost, and fills a new part from the others", () => {
    const bins = [bin("1", 40, [60, 50, 50]), bin("2", 0, [100, 100]), bin("3", 0, [])];
    rebalance(bins, 30);
    // 200 (40 of it fixed), 200 and 0 become 150, 150 and 100: no unit left is smaller than the gap of 50.
    expect(bins.map((b) => b.seconds)).toEqual([150, 150, 100]);
    expect(bins.map((b) => b.units.map((u) => u.seconds))).toEqual([[60, 50], [100, 50], [100]]);
  });

  describe("a proposed split", () => {
    const heavy = {
      operationsPart: "1",
      parts: {
        "1": { chromium: ["a.spec.ts", "b.spec.ts"] },
        "2": { chromium: ["c.spec.ts", "d.spec.ts", "e.spec.ts", "f.spec.ts"], firefox: ["a.spec.ts", "c.spec.ts"], webkit: ["a.spec.ts", "c.spec.ts"] },
      },
    };
    const timed = [
      ...["a", "b", "c", "d", "e", "f"].map((name) => ({ project: "chromium", file: `${name}.spec.ts`, seconds: 100 })),
      ...["firefox", "webkit"].flatMap((project) => ["a", "c"].map((name) => ({ project, file: `${name}.spec.ts`, seconds: 80 }))),
    ];
    const whole = { chromium: ["a", "b", "c", "d", "e", "f"].map((name) => `${name}.spec.ts`), firefox: ["a.spec.ts", "c.spec.ts"], webkit: ["a.spec.ts", "c.spec.ts"] };

    it("still names every spec file of every browser exactly once", () => {
      for (const count of [2, 3, 4]) {
        const proposal = proposeSplit(heavy, timed, count);
        expect(Object.keys(proposal.parts)).toHaveLength(count);
        // An emptied or never-filled part would be refused by the manifest check; none is left so here.
        expect(manifestProblems({ operationsPart: "1", parts: proposal.parts }, whole)).toEqual([]);
      }
    });

    it("keeps each cross-browser project whole, and lets the two sit in different parts", () => {
      // Each browser's two files take 300 seconds here, too much for one part to take both.
      const proposal = proposeSplit(heavy, timed.map((u) => (u.project === "chromium" ? u : { ...u, seconds: 150 })), 3);
      const holders = (browser: string) => Object.entries(proposal.parts).filter(([, projects]) => browser in projects);
      for (const browser of ["firefox", "webkit"]) {
        expect(holders(browser), browser).toHaveLength(1);
        expect(holders(browser)[0][1][browser]).toEqual(["a.spec.ts", "c.spec.ts"]);
      }
      expect(holders("firefox")[0][0]).not.toBe(holders("webkit")[0][0]);
    });

    it("reports each part's tests alone and with its fixed costs, and what it moved", () => {
      const proposal = proposeSplit(heavy, timed, 2);
      const next = { operationsPart: "1", parts: proposal.parts };
      for (const part of ["1", "2"]) expect(proposal.withFixedCosts[part]).toBe(proposal.seconds[part] + fixedSeconds(next, part));
      expect(Object.values(proposal.seconds).reduce((a, b) => a + b, 0)).toBe(920);
      expect(proposal.moved.length).toBeGreaterThan(0);
      expect(proposal.moved.every((move) => move.from === "2" && move.to === "1")).toBe(true);
    });

    it("takes what exists from the manifest, not from the results", () => {
      // A spec with no time (added since the run) stays where it is, counted as 0; a result for a spec that is gone is ignored.
      const proposal = proposeSplit(heavy, [...timed.filter((u) => !(u.project === "chromium" && u.file === "b.spec.ts")), { project: "chromium", file: "gone.spec.ts", seconds: 500 }], 2);
      expect(proposal.unmeasured).toEqual(["b.spec.ts (chromium)"]);
      expect(proposal.parts["1"].chromium).toContain("b.spec.ts");
      expect(JSON.stringify(proposal.parts)).not.toContain("gone.spec.ts");
      expect(manifestProblems({ operationsPart: "1", parts: proposal.parts }, whole)).toEqual([]);
    });

    it("refuses fewer parts than there are", () => {
      expect(() => proposeSplit(heavy, timed, 1)).toThrow(/can keep that number or add to it, not 1/);
    });
  });

  it("the committed split is near-equal for a pull request on the run it was measured from, fixed costs counted", () => {
    const measured = (manifest as unknown as { measured: { run: number; seconds: Record<string, number>; release: Record<string, number> } }).measured;
    expect(Object.keys(measured.seconds)).toEqual(PARTS);
    expect(Object.keys(measured.release)).toEqual(PARTS);
    // The drills and each browser besides chromium cost a part time its tests do not show; a pull request does not install Firefox.
    expect(FIXED_SECONDS).toEqual({ operations: 31, browser: 27 });
    const seconds = PARTS.map((part) => measured.seconds[part] + fixedSeconds(manifest, part, "pull-request"));
    expect(Math.max(...seconds) - Math.min(...seconds)).toBeLessThanOrEqual(NEAR_EQUAL_SECONDS);
    // A pull request runs less of every part than the whole suite does, never more.
    for (const part of PARTS) expect(measured.seconds[part], `part ${part}`).toBeLessThanOrEqual(measured.release[part]);
    const withFirefox = PARTS.find((part) => "firefox" in manifest.parts[part])!;
    expect(fixedSeconds(manifest, withFirefox) - fixedSeconds(manifest, withFirefox, "pull-request")).toBe(FIXED_SECONDS.browser);
  });

  describe("a manifest with a pull-request lane is evened out for it first", () => {
    const lane = { retries: 1, withoutProjects: ["firefox"], withoutTitles: "\\bpictures\\b" };
    const lopsided = {
      operationsPart: "1",
      pullRequest: lane,
      parts: {
        "1": { chromium: ["a.spec.ts", "b.spec.ts", "c.spec.ts", "d.spec.ts", "x-pictures.spec.ts", "y-pictures.spec.ts"], firefox: ["a.spec.ts"] },
        "2": { chromium: ["e.spec.ts"] },
      },
    };
    const timed = [
      ...["a", "b", "c", "d", "e"].map((name) => ({ project: "chromium", file: `${name}.spec.ts`, seconds: 100, pullRequest: 100 })),
      ...["x", "y"].map((name) => ({ project: "chromium", file: `${name}-pictures.spec.ts`, seconds: 150, pullRequest: 0 })),
      { project: "firefox", file: "a.spec.ts", seconds: 200, pullRequest: 200 },
    ];
    const whole = { chromium: [...["a", "b", "c", "d", "e"].map((n) => `${n}.spec.ts`), "x-pictures.spec.ts", "y-pictures.spec.ts"], firefox: ["a.spec.ts"] };

    it("what a pull request runs is evened out, and what it does not run is then placed to even out the whole suite", () => {
      const proposal = proposeSplit(lopsided, timed, 2);
      expect(manifestProblems({ operationsPart: "1", pullRequest: lane, parts: proposal.parts }, whole)).toEqual([]);
      // 500 seconds of tests a pull request runs: 200 and 300, as near as whole files allow with the drills in part 1.
      expect(Object.values(proposal.seconds).sort()).toEqual([200, 300]);
      // Firefox counts for nothing on a pull request, whatever the results say of it.
      expect(Object.values(proposal.seconds).reduce((a, b) => a + b, 0)).toBe(500);
      // The whole suite is 1,000 seconds of tests; the picture files and Firefox moved to even it out.
      expect(Object.values(proposal.release!.seconds).reduce((a, b) => a + b, 0)).toBe(1000);
      const [low, high] = Object.values(proposal.release!.withFixedCosts).sort((x, y) => x - y);
      expect(high - low).toBeLessThan(200);
      // No part is left with only what a pull request skips.
      for (const projects of Object.values(proposal.parts)) expect(Object.keys(projects)).toContain("chromium");
    });

    it("reads from a run's JUnit how long each file takes, and how long without its picture tests", () => {
      const xml = `<testsuites><testsuite name="profile-page.spec.ts" hostname="chromium" tests="2" time="250">
<testcase name="profile pictures: a visitor &amp; the member" classname="profile-page.spec.ts" time="209"></testcase>
<testcase name="a visitor sees the cars" classname="profile-page.spec.ts" time="41"></testcase>
</testsuite>
<testsuite name="order-pictures.spec.ts" hostname="chromium" tests="1" time="58"><testcase name="one order, in each of its states" classname="order-pictures.spec.ts" time="58"></testcase></testsuite>
<testsuite name="golden-path.spec.ts" hostname="firefox" tests="1" time="18"><testcase name="buy a part" classname="golden-path.spec.ts" time="18"></testcase></testsuite></testsuites>`;
      expect(timedFromJUnit(xml, { ...lopsided })).toEqual([
        { project: "chromium", file: "profile-page.spec.ts", seconds: 250, pullRequest: 41 },
        { project: "chromium", file: "order-pictures.spec.ts", seconds: 58, pullRequest: 0 },
        // The file's own time: that a pull request leaves the browser out is the split's to know, from the manifest.
        { project: "firefox", file: "golden-path.spec.ts", seconds: 18, pullRequest: 18 },
      ]);
      // With no pull-request lane in the manifest nothing is skipped.
      expect(timedFromJUnit(xml, { operationsPart: "1", parts: {} }).map((t) => t.pullRequest)).toEqual([250, 58, 18]);
    });
  });
});

describe("the workflow runs the parts and judges them (plan 2 A0b)", () => {
  type Step = { id?: string; name?: string; if?: string; run?: string; uses?: string; env?: Record<string, string>; with?: Record<string, unknown> };
  type Job = { name?: string; if?: string; needs?: string[]; outputs?: Record<string, string>; env?: Record<string, string>; strategy?: { "fail-fast"?: boolean; matrix?: { part?: number[] } }; steps: Step[] };
  const ci = yaml.load(fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8")) as { jobs: Record<string, Job> };
  const parts = ci.jobs["e2e-parts"];
  const judge = ci.jobs.e2e;
  const step = (job: Job, name: string) => job.steps.find((s) => s.name === name)!;

  it("one job per part in the manifest, none cancelled when another fails", () => {
    expect(parts.strategy?.matrix?.part?.map(String)).toEqual(PARTS);
    expect(parts.strategy?.["fail-fast"]).toBe(false);
    expect(parts.env?.E2E_PART).toBe("${{ matrix.part }}");
    // The lane is the event's: only a pull request gets the pull-request lane, and the job that judges is told the same.
    expect(parts.env?.E2E_LANE).toBe("${{ github.event_name == 'pull_request' && 'pull-request' || 'release' }}");
    expect(judge.env?.E2E_LANE).toBe(parts.env?.E2E_LANE);
    expect(parts.needs).toEqual(["changes"]);
    expect(parts.if).toBe("needs.changes.outputs.docs_only != 'true'");
  });

  it("each part has its own stack and build, and only the planned part runs the drills", () => {
    expect(step(parts, "Start isolated Supabase with captured email").if).toBeUndefined();
    expect(step(parts, "Required browser regression suite").if).toBeUndefined();
    for (const name of ["Start isolated Typesense", "Storage, deletion and search recovery drills"]) {
      expect(step(parts, name).if, name).toBe("steps.plan.outputs.operations == 'true'");
    }
    expect(step(parts, "Plan this part").run).toBe('node scripts/ci-e2e-parts.mjs plan "$E2E_PART"');
    expect(step(parts, "Install this part's browsers").env).toEqual({ BROWSERS: "${{ steps.plan.outputs.browsers }}" });
  });

  it("each part records its result on every outcome and uploads it under its own name", () => {
    const record = step(parts, "Record this part's result");
    expect(record.if).toBe("always()");
    expect(record.env).toEqual({ RAN: "${{ steps.executed.outputs.ran }}", FIRST_ATTEMPT_PASSED: "${{ steps.executed.outputs.first_attempt_passed }}" });
    const upload = step(parts, "Retain this part's results");
    expect(upload.if).toBe("always()");
    // The first attempt's name is the one it has always had; a later attempt's says which attempt it is.
    expect(upload.with).toMatchObject({ name: "e2e-part-${{ matrix.part }}-${{ github.sha }}${{ github.run_attempt != 1 && format('-attempt-{0}', github.run_attempt) || '' }}", "if-no-files-found": "error" });
  });

  it("the judging job runs when a part has failed, not on a documents-only change, and owns the gate's two outputs", () => {
    expect(judge.needs).toEqual(["changes", "e2e-parts"]);
    expect(judge.if).toBe("${{ !cancelled() && needs.changes.result == 'success' && needs.changes.outputs.docs_only != 'true' }}");
    expect(judge.outputs).toEqual({ ran: "${{ steps.merge.outputs.ran }}", first_attempt_passed: "${{ steps.merge.outputs.first_attempt_passed }}", passed: "${{ steps.merge.outputs.passed }}" });
    expect(step(judge, "Fetch every part's results").with).toMatchObject({ pattern: "e2e-part-*-${{ github.sha }}*" });
    expect(step(judge, "Judge the parts and merge their results")).toMatchObject({ id: "merge", run: 'node scripts/ci-e2e-parts.mjs merge "$PARTS_DIR" .' });
  });

  it("the three artifacts readers know keep their names", () => {
    const names = judge.steps.map((s) => s.with?.name).filter(Boolean);
    expect(names).toEqual(["browser-release-summary-${{ github.sha }}", "test-results-${{ github.sha }}-e2e", "design-screenshots-${{ github.sha }}"]);
  });

  it("the gate reads the parts' own result as well as the judgement", () => {
    const gate = ci.jobs["release-gate"];
    expect(gate.needs).toEqual(expect.arrayContaining(["e2e-parts", "e2e"]));
    expect(gate.steps[0].env).toMatchObject({ E2E_PARTS: "${{ needs.e2e-parts.result }}", E2E: "${{ needs.e2e.result }}" });
  });

  it("the gate wants a first-attempt pass everywhere but on a pull request, where it wants a pass", () => {
    const gate = ci.jobs["release-gate"];
    expect(gate.steps[0].env).toMatchObject({ E2E_FIRST_ATTEMPT: "${{ needs.e2e.outputs.first_attempt_passed }}", E2E_PASSED: "${{ needs.e2e.outputs.passed }}" });
    expect(gate.steps[0].run).toMatch(/if \[ "\$EVENT" = pull_request \]; then\n\s+require "e2e passed \(pull request: a failed test is tried once more\)" "\$E2E_PASSED" true\n\s+else\n\s+require "e2e first attempt passed \(diagnostic retries never count\)" "\$E2E_FIRST_ATTEMPT" true\n\s+fi/);
  });
});
