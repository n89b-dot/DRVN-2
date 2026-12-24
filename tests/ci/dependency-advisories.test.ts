// Readiness N410 / B1 (plan N2, OS-W01, fixed by #65): next, undici and zod
// were inside published high and critical advisories. Two things keep that
// fixed: CI's verify job fails on any high or critical production advisory,
// and the lockfile resolves the patched versions. This pins both, so a
// workflow edit that drops the audit or a lockfile downgrade fails `npm test`
// offline, before CI's own audit runs.
//
// Since 24 Dec 2026 the step runs scripts/check-dependency-advisories.mjs,
// which is the same audit with a dated list of three advisories that cheerio
// 1.2.0 cannot yet be moved off (the script's header has the reasons). The
// second half of this file pins that list and what it may let through.
import fs from "node:fs";
import path from "node:path";

import yaml from "js-yaml";
import { describe, expect, it } from "vitest";

import { AUDIT_ARGS, EXCEPTIONS, checkAdvisories, reachedThrough } from "../../scripts/check-dependency-advisories.mjs";

type Step = { name?: string; run?: string };
type Workflow = { jobs: Record<string, { needs?: string[]; steps?: Step[] }> };

const root = path.resolve(__dirname, "../..");
const ci = yaml.load(fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8")) as Workflow;
const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8")) as {
  packages: Record<string, { version?: string; dev?: boolean }>;
};

/** Is `version` at least `floor`? Plain x.y.z only; a prerelease never counts as patched. */
function atLeast(version: string, floor: string): boolean {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return false;
  const a = version.split(".").map(Number);
  const b = floor.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

describe("production dependency advisories (N410, B1)", () => {
  it("verify fails on any high or critical production advisory, and release-gate needs verify", () => {
    const audit = (ci.jobs.verify?.steps ?? []).find((s) => s.name === "Production dependency advisories");
    expect(audit?.run).toBe("node scripts/check-dependency-advisories.mjs");
    expect(AUDIT_ARGS).toEqual(["audit", "--omit=dev", "--json"]);
    expect(ci.jobs["release-gate"]?.needs).toContain("verify");
  });

  // The releases #65 installed and the remediation plan (A5) holds as the
  // floor: next 16.4.3, undici 8.12.3, zod 4.6.7.
  it.each([
    ["next", "16.4.3"],
    ["undici", "8.12.3"],
    ["zod", "4.6.7"],
  ])("the lockfile resolves %s at or above %s", (name, floor) => {
    const version = lock.packages[`node_modules/${name}`]?.version ?? "";
    expect(atLeast(version, floor), `${name} ${version}`).toBe(true);
  });

  it("compares versions numerically, not as strings", () => {
    expect(atLeast("16.10.0", "16.4.1")).toBe(true);
    expect(atLeast("16.4.0", "16.4.1")).toBe(false);
    expect(atLeast("8.12.1", "8.12.2")).toBe(false);
    expect(atLeast("4.6.6-beta.1", "4.6.6")).toBe(false);
  });
});

describe("N714: package.json declares the patched ranges for undici and zod too (work review #144)", () => {
  // The same floors the lockfile test above names. A declared range below
  // them lets a fresh install (no lockfile, or a regenerated one) resolve a
  // release inside the advisory.
  it.each([
    ["undici", "8.12.3"],
    ["zod", "4.6.7"],
  ])("%s's declared range starts at or above %s, and the lockfile's root agrees", (name, floor) => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { dependencies: Record<string, string> };
    const declared = pkg.dependencies[name];
    expect(declared).toMatch(/^\^\d+\.\d+\.\d+$/);
    expect(atLeast(declared.slice(1), floor), `${name} ${declared}`).toBe(true);
    const lockRoot = (lock.packages[""] as { dependencies?: Record<string, string> }).dependencies;
    expect(lockRoot?.[name]).toBe(declared);
  });
});

describe("package.json declares the patched Next.js range (N714)", () => {
  it("next's declared range starts at the installed major.minor.patch floor, so a fresh install can't resolve a vulnerable release", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { dependencies: Record<string, string> };
    const declared = pkg.dependencies.next;
    expect(declared).toMatch(/^\^\d+\.\d+\.\d+$/);
    expect(atLeast(declared.slice(1), "16.4.3"), declared).toBe(true);
    const lockRoot = (lock.packages[""] as { dependencies?: Record<string, string> }).dependencies;
    expect(lockRoot?.next).toBe(declared);
  });
});

// ---------------------------------------------------------------------------
// The dated exception list. Reports and lockfiles below are cut down to the
// fields `npm audit --json` (report version 2) and package-lock.json (version
// 3) really carry, in the shape main had on 24 Dec 2026.
// ---------------------------------------------------------------------------

type Severity = "low" | "moderate" | "high" | "critical";
type Advisory = { source: number; name: string; dependency: string; title: string; url: string; severity: Severity; range: string };
type Vulnerable = { name: string; severity: Severity; isDirect: boolean; via: (Advisory | string)[]; effects: string[]; range: string; nodes: string[] };

const advisory = (id: string, name: string, severity: Severity = "high"): Advisory => ({
  source: 1,
  name,
  dependency: name,
  title: `${name} advisory`,
  url: `https://github.com/advisories/${id}`,
  severity,
  range: "*",
});

const rank: Severity[] = ["low", "moderate", "high", "critical"];
function vulnerable(name: string, via: (Advisory | string)[], nodes = [`node_modules/${name}`], severity?: Severity): Vulnerable {
  const own = via.filter((v): v is Advisory => typeof v !== "string").map((v) => v.severity);
  const worst = severity ?? own.sort((a, b) => rank.indexOf(b) - rank.indexOf(a))[0] ?? "high";
  return { name, severity: worst, isDirect: false, via, effects: [], range: "*", nodes };
}

function report(...packages: Vulnerable[]) {
  const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: packages.length };
  for (const p of packages) counts[p.severity] += 1;
  return {
    auditReportVersion: 2,
    vulnerabilities: Object.fromEntries(packages.map((p) => [p.name, p])),
    metadata: { vulnerabilities: counts },
  };
}

// What cheerio 1.2.0 brings in: parse5 7 and domutils 3, each with its named
// advisories, and cheerio itself marked high only because it depends on them.
const PARSE5 = vulnerable("parse5", [advisory("GHSA-wp8c-jm64-5g84", "parse5")]);
const DOMUTILS = vulnerable("domutils", [
  advisory("GHSA-42h4-gpjh-8xhf", "domutils"),
  advisory("GHSA-67qx-9g9r-35qr", "domutils"),
  advisory("GHSA-qx47-vpjg-465w", "domutils", "moderate"),
]);
const CHEERIO = vulnerable("cheerio", ["domutils", "parse5"], ["node_modules/cheerio"], "high");
const CSS_WHAT = vulnerable("css-what", [advisory("GHSA-4x64-245j-54h4", "css-what", "moderate")]);
const today = () => report(CHEERIO, CSS_WHAT, DOMUTILS, PARSE5);

// cheerio is the only production dependency that reaches the root parse5 and
// domutils; jsdom carries its own, patched, parse5.
const LOCK = {
  lockfileVersion: 3,
  packages: {
    "": { dependencies: { cheerio: "^1.2.0", jsdom: "^29.1.1", undici: "^8.12.3" }, devDependencies: { vitest: "^4.1.10" } },
    "node_modules/cheerio": { version: "1.2.0", dependencies: { "cheerio-select": "^2.1.0", domutils: "^3.2.2", parse5: "^7.3.0" } },
    "node_modules/cheerio-select": { version: "2.1.0", dependencies: { "css-what": "^6.1.0", domutils: "^3.0.1" } },
    "node_modules/css-what": { version: "6.2.2" },
    "node_modules/domutils": { version: "3.2.2" },
    "node_modules/parse5": { version: "7.3.0" },
    "node_modules/jsdom": { version: "29.1.1", dependencies: { parse5: "^8.0.1" } },
    "node_modules/jsdom/node_modules/parse5": { version: "8.1.1" },
    "node_modules/undici": { version: "8.12.3" },
    "node_modules/vitest": { version: "4.1.10", dev: true, dependencies: { parse5: "^7.0.0" } },
  },
};

const DAY = "2026-12-24";
const ids = (result: { excepted: { id: string }[] }) => result.excepted.map((a) => a.id).sort();

describe("the dated exceptions to the production advisory step (N410)", () => {
  it("the list is the three cheerio advisories and nothing else, each ending 31 Jan 2027", () => {
    // A new entry, a later date or a wider "through" is a ruling, not a tidy-up.
    expect(EXCEPTIONS).toEqual([
      { id: "GHSA-wp8c-jm64-5g84", package: "parse5", through: "cheerio", expires: "2027-01-31" },
      { id: "GHSA-42h4-gpjh-8xhf", package: "domutils", through: "cheerio", expires: "2027-01-31" },
      { id: "GHSA-67qx-9g9r-35qr", package: "domutils", through: "cheerio", expires: "2027-01-31" },
    ]);
  });

  it("a listed advisory passes while it is reached only through cheerio and the date has not passed", () => {
    const result = checkAdvisories(today(), LOCK, DAY);
    expect(result.problems).toEqual([]);
    expect(ids(result)).toEqual(["GHSA-42h4-gpjh-8xhf", "GHSA-67qx-9g9r-35qr", "GHSA-wp8c-jm64-5g84"]);
    // The last day it holds is the expiry day itself.
    expect(checkAdvisories(today(), LOCK, "2027-01-31").problems).toEqual([]);
  });

  it.each(["high", "critical"] as const)("an unlisted %s advisory fails, beside the listed ones", (severity) => {
    const result = checkAdvisories(report(...Object.values(today().vulnerabilities), vulnerable("undici", [advisory("GHSA-aaaa-bbbb-cccc", "undici", severity)])), LOCK, DAY);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain(`${severity}: undici GHSA-aaaa-bbbb-cccc`);
  });

  it("an unlisted advisory in a listed package fails: the exception is the advisory, not the package", () => {
    const domutils = vulnerable("domutils", [...DOMUTILS.via, advisory("GHSA-dddd-eeee-ffff", "domutils")]);
    const result = checkAdvisories(report(CHEERIO, domutils, PARSE5), LOCK, DAY);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("domutils GHSA-dddd-eeee-ffff");
  });

  it("a listed advisory past its date fails", () => {
    const result = checkAdvisories(today(), LOCK, "2027-02-01");
    expect(result.excepted).toEqual([]);
    expect(result.problems).toHaveLength(3);
    for (const p of result.problems) expect(p).toContain("its exception ran out on 2027-01-31");
  });

  it("a listed advisory fails when another production dependency reaches the vulnerable copy", () => {
    // jsdom's own parse5 inside the advisory, as on main before this change.
    const parse5 = vulnerable("parse5", PARSE5.via, ["node_modules/jsdom/node_modules/parse5", "node_modules/parse5"]);
    const nested = checkAdvisories(report(CHEERIO, DOMUTILS, parse5), LOCK, DAY);
    expect(nested.problems).toHaveLength(1);
    expect(nested.problems[0]).toContain("node_modules/jsdom/node_modules/parse5 is reached through jsdom");
    expect(ids(nested)).toEqual(["GHSA-42h4-gpjh-8xhf", "GHSA-67qx-9g9r-35qr"]);

    // One hoisted copy shared by cheerio and a second production dependency.
    const shared = structuredClone(LOCK);
    shared.packages["node_modules/undici"] = { version: "8.12.3", dependencies: { parse5: "^7.0.0" } } as (typeof LOCK.packages)["node_modules/undici"];
    const hoisted = checkAdvisories(today(), shared, DAY);
    expect(hoisted.problems).toHaveLength(1);
    expect(hoisted.problems[0]).toContain("node_modules/parse5 is reached through cheerio, undici");

    // The app importing the package itself is not "through cheerio" either.
    const direct = structuredClone(LOCK);
    (direct.packages[""].dependencies as Record<string, string>).domutils = "^3.2.2";
    expect(checkAdvisories(today(), direct, DAY).problems).toHaveLength(2);

    // No lockfile to read: nothing can be shown to be cheerio's alone.
    expect(checkAdvisories(today(), null, DAY).problems).toHaveLength(3);
  });

  it("a listed advisory that is no longer reported fails, so its entry is deleted", () => {
    const result = checkAdvisories(report(CHEERIO, DOMUTILS), LOCK, DAY);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("parse5 GHSA-wp8c-jm64-5g84 is no longer reported");
    // Downgraded to moderate counts as no longer needing the exception.
    const downgraded = vulnerable("parse5", [advisory("GHSA-wp8c-jm64-5g84", "parse5", "moderate")]);
    expect(checkAdvisories(report(CHEERIO, DOMUTILS, downgraded), LOCK, DAY).problems).toHaveLength(1);
  });

  it("moderate and low advisories do not fail the step, as with --audit-level=high", () => {
    const result = checkAdvisories(report(CSS_WHAT, vulnerable("semver", [advisory("GHSA-rfgr-cjwv-66j6", "semver", "low")])), LOCK, DAY, []);
    expect(result).toEqual({ problems: [], excepted: [] });
    expect(checkAdvisories(report(), LOCK, DAY, [])).toEqual({ problems: [], excepted: [] });
  });

  it("a report it cannot read fails instead of passing", () => {
    for (const unreadable of [null, undefined, {}, { error: { code: "ENOTFOUND" } }, { auditReportVersion: 2, vulnerabilities: {} }, { ...today(), auditReportVersion: 3 }]) {
      expect(checkAdvisories(unreadable, LOCK, DAY, []).problems).toHaveLength(1);
    }
    expect(checkAdvisories(today(), LOCK, "24 Dec 2026").problems).toHaveLength(1);
    // Counted as high, but with no advisory to judge.
    const hollow = report(vulnerable("cheerio", ["domutils"], ["node_modules/cheerio"], "high"));
    expect(checkAdvisories(hollow, LOCK, DAY, []).problems).toEqual([expect.stringContaining("lists no advisory")]);
  });

  it("an exception without a real expiry date excepts nothing", () => {
    const undated = EXCEPTIONS.map((e) => ({ ...e, expires: "2027-13-45" }));
    const result = checkAdvisories(today(), LOCK, DAY, undated);
    expect(result.excepted).toEqual([]);
    expect(result.problems.filter((p) => p.startsWith("high: "))).toHaveLength(3);
  });

  it("reads who reaches a package from the lockfile, nearest node_modules first, production only", () => {
    expect(reachedThrough(LOCK, "node_modules/parse5")).toEqual(["cheerio"]);
    expect(reachedThrough(LOCK, "node_modules/css-what")).toEqual(["cheerio"]);
    expect(reachedThrough(LOCK, "node_modules/jsdom/node_modules/parse5")).toEqual(["jsdom"]);
    expect(reachedThrough(LOCK, "node_modules/cheerio")).toEqual(["cheerio"]);
    // vitest is a dev dependency, so its use of parse5 does not count.
    expect(reachedThrough(LOCK, "node_modules/vitest")).toEqual([]);
    expect(reachedThrough(LOCK, "node_modules/not-installed")).toEqual([]);
  });

  it("in this repo's lockfile, parse5 and domutils inside the advisories are cheerio's alone", () => {
    for (const name of ["parse5", "domutils"]) {
      expect(reachedThrough(lock, `node_modules/${name}`), name).toEqual(["cheerio"]);
    }
    // Every other production copy of parse5 is at or above the patched 8.1.1.
    const copies = Object.keys(lock.packages).filter((key) => key.endsWith("node_modules/parse5"));
    expect(copies.length).toBeGreaterThan(1);
    for (const key of copies) {
      const through = reachedThrough(lock, key);
      if (through.length === 0 || (through.length === 1 && through[0] === "cheerio")) continue;
      expect(atLeast(lock.packages[key].version ?? "", "8.1.1"), `${key} ${lock.packages[key].version}`).toBe(true);
    }
  });
});
