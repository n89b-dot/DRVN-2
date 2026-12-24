import fs from "node:fs";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";
import { laneOf, laneRules, partProjects } from "./e2e/parts";
import { assertIsolatedTestTarget } from "./tests/support/test-target";

// Make the Supabase URL + service key visible to the test process (admin
// setup/cleanup in e2e/helpers.ts). Next loads these itself for the app; the
// Playwright process needs them too. Minimal parser — no dotenv dependency.
// Never overrides variables already set in the environment.
for (const file of [".env.test.local"]) {
  const envPath = path.join(__dirname, file);
  if (!fs.existsSync(envPath)) continue;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const [, key, raw] = match;
    if (process.env[key] !== undefined) continue;
    process.env[key] = raw.replace(/^(["'])(.*)\1$/, "$2");
  }
}

const projectRef = process.env.E2E_TEST_PROJECT_REF;
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef });
if (process.env.PAYMENTS_MODE !== "stub" || process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_")) {
  throw new Error("This browser suite requires explicit stub payments. Use the separate Stripe test integration suite for provider coverage.");
}
// Deterministic importer coverage in the production test build; no paid AI calls.
process.env.ANTHROPIC_API_KEY = "";
process.env.LISTING_IMPORT_AI_MODE = "stub";
process.env.LISTING_IMPORT_ALLOW_PRIVATE_HOSTS = "false";
process.env.LISTING_IMPORT_ALLOW_STUB_IN_PRODUCTION = "true";
process.env.EASYPOST_API_KEY = "";
process.env.SHIPPING_MODE = "stub";
process.env.SHIPPING_ALLOW_STUB_IN_PRODUCTION = "true";
process.env.FLAG_INTEGRATED_SHIPPING_V1 = "true";
// The agent beta is on in e2e (A3a): the Agent tab and "Let DRVN handle offers"
// render. The agent itself still acts only once a test lifts the kill switch.
process.env.AGENTS_BETA = "on";
process.env.EASYPOST_WEBHOOK_SECRET = "e2e-webhook-secret-isolated-test-only";
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const diagnosticRetries = process.env.E2E_DIAGNOSTIC_RETRIES
  ? Number(process.env.E2E_DIAGNOSTIC_RETRIES)
  : 0;
if (!Number.isInteger(diagnosticRetries) || diagnosticRetries < 0 || diagnosticRetries > 2) {
  throw new Error("E2E_DIAGNOSTIC_RETRIES must be an integer from 0 to 2.");
}
const diagnosticLane = diagnosticRetries > 0;
// The lane (e2e/parts.json, "pullRequest"). A pull request leaves out the
// Firefox project and the tests that only take pictures for review, and tries
// a failed test once more, so one unsteady test costs seconds and not a whole
// rerun. Every other run is the release lane: the whole suite, first attempt
// only. What a pull request leaves out is still run on main before a deploy.
const lane = laneOf();
const rules = laneRules(lane);

// Every project of the whole suite. chromium runs every spec; the other two
// run the three specs whose behaviour differs by browser.
const CROSS_BROWSER = /(?:golden-path|home-sentence|movement|page-fade|phone-menu|remediation-security)\.spec\.ts/;
const BROWSERS = {
  chromium: devices["Desktop Chrome"],
  firefox: devices["Desktop Firefox"],
  webkit: devices["Desktop Safari"],
} as const;
const WHOLE_SUITE = [
  { name: "chromium", use: { ...BROWSERS.chromium } },
  { name: "firefox", testMatch: CROSS_BROWSER, use: { ...BROWSERS.firefox } },
  { name: "webkit", testMatch: CROSS_BROWSER, use: { ...BROWSERS.webkit } },
];
// Plan 2 item A0b: CI runs the suite as parts side by side (E2E_PART=1…6,
// e2e/parts.json), each a list of whole spec files per project. Unset, as on a
// developer's machine, the suite is whole. tests/ci/e2e-parts.test.ts proves
// the parts together are exactly the whole suite, each test once.
const part = process.env.E2E_PART;
const projects = (part
  ? partProjects(part).map(({ name, files }) => {
      if (!(name in BROWSERS)) throw new Error(`e2e/parts.json names a project this config does not have: ${name}`);
      return { name, testMatch: files.map((file) => `**/${file}`), use: { ...BROWSERS[name as keyof typeof BROWSERS] } };
    })
  : WHOLE_SUITE
).filter(({ name }) => rules.runsProject(name));

export default defineConfig({
  testDir: "./e2e",
  // A diagnostic rerun must retain the original first-attempt artifacts.
  outputDir: diagnosticLane ? "test-results/diagnostic" : "test-results/release",
  testMatch: "**/*.spec.ts",
  testIgnore: process.env.EVIDENCE === "1" ? [] : ["**/evidence.spec.ts"],
  // The golden path is a sequence — later steps depend on earlier ones — so no
  // parallelism within a file.
  fullyParallel: false,
  workers: 1,
  // A release pass is first-attempt evidence. Retries are available only via
  // the explicitly labeled diagnostic lane and never replace its result. A
  // pull request is not a release pass: it tries a failed test once more, and
  // the reporter names every test that needed it.
  retries: diagnosticLane ? diagnosticRetries : rules.retries,
  grepInvert: rules.grepInvert,
  // JUnit beside the existing reporters gives the Intelligence OS a result per
  // test per commit (docs/ids.md). A diagnostic rerun writes its own file, so
  // it never stands in for the first attempt's results.
  reporter: process.env.CI
    ? diagnosticLane
      ? [["github"], ["list"], ["junit", { outputFile: "test-results/playwright-diagnostic.xml" }]]
      : [["github"], ["./e2e/release-reporter.ts"], ["junit", { outputFile: "test-results/playwright.xml" }]]
    : "list",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // The Livesheet reveal/live-button animations never fully settle, which
    // starves Playwright's stability check; the app honours the OS setting.
    contextOptions: { reducedMotion: "reduce" },
  },
  projects,
  webServer: {
    command: "npm run build && npm run start",
    url: baseURL,
    reuseExistingServer: false,
    timeout: process.env.CI ? 120_000 : 300_000,
    // In CI, keep the build's own output: Next prints a failed build to
    // stdout, and without this a webServer failure is a bare "exit code 1".
    stdout: process.env.CI ? "pipe" : "ignore",
  },
});
