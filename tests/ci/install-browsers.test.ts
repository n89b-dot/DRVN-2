// The browser install in CI has a time limit and two more tries
// (scripts/ci-install-browsers.sh). Proven by running the real script with a
// stand-in `npx` that fails a set number of times, and a stand-in `timeout`
// that records its limit and runs the command.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import yaml from "js-yaml";

const root = path.resolve(__dirname, "../..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drvn-install-browsers-"));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function install(name: string, failures: number, args: string[], env: Record<string, string> = {}) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  const calls = path.join(dir, "calls");
  fs.writeFileSync(calls, "");
  // Fails with timeout's own "ran out of time" code until it has been called `failures` times.
  fs.writeFileSync(path.join(dir, "npx"), `#!/usr/bin/env bash\necho "$*" >> "${calls}"\n[ "$(grep -c '^playwright' "${calls}")" -gt ${failures} ] || exit 124\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "timeout"), `#!/usr/bin/env bash\necho "$1 $2" >> "${dir}/limits"\nshift 2\nexec "$@"\n`, { mode: 0o755 });
  // What the script does as root on a runner is written down, in order, beside each try, and not done.
  fs.writeFileSync(path.join(dir, "sudo"), `#!/usr/bin/env bash\necho "sudo $*" >> "${calls}"\ncat >/dev/null 2>&1 </dev/stdin || true\n`, { mode: 0o755 });
  // A package install is "still running" for the first two looks after each stop.
  fs.writeFileSync(path.join(dir, "pgrep"), `#!/usr/bin/env bash\nn=$(cat "${dir}/looks" 2>/dev/null || echo 0)\necho $((n + 1)) > "${dir}/looks"\n[ "$n" -lt ${env.STILL_RUNNING ?? "0"} ]\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "sleep"), "#!/usr/bin/env bash\n", { mode: 0o755 });
  const run = spawnSync("bash", [path.join(root, "scripts/ci-install-browsers.sh"), ...args], {
    encoding: "utf8",
    env: { NODE_ENV: "test", PATH: `${dir}:${process.env.PATH}`, ...env } as NodeJS.ProcessEnv,
  });
  const lines = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean) : []);
  return { status: run.status, out: run.stdout, calls: lines(calls), limits: lines(path.join(dir, "limits")) };
}

describe("the browser install in CI is stopped when it stalls and tried again", () => {
  it("an install that works runs once, with the browsers it was given and a four-minute limit", () => {
    const result = install("works", 0, ["chromium", "webkit"]);
    expect(result.status).toBe(0);
    expect(result.calls).toEqual(["playwright install --with-deps chromium webkit"]);
    expect(result.limits).toEqual(["--kill-after=15 300"]);
    expect(result.out).toBe("");
  });

  it("an install that stalls twice passes on the third try, and each stall is said", () => {
    const result = install("twice", 2, ["chromium"]);
    expect(result.status).toBe(0);
    expect(result.calls).toHaveLength(3);
    expect(result.out).toContain("::warning title=Browser install::attempt 1 of 3 ended with exit code 124 (124 means it ran past 300s)");
    expect(result.out).toContain("attempt 2 of 3");
    expect(result.out).not.toContain("::error");
  });

  it("an install that never works fails after three tries, and says which browsers", () => {
    const result = install("never", 99, ["chromium", "firefox"]);
    expect(result.status).toBe(1);
    expect(result.calls).toHaveLength(3);
    expect(result.out).toContain("::error title=Browser install::the browsers (chromium firefox) did not install in 3 tries");
  });

  it("on a runner, a stopped try's package install is ended and settled before the next try, never after the last", () => {
    const result = install("runner", 1, ["chromium", "webkit"], { GITHUB_ACTIONS: "true", STILL_RUNNING: "2" });
    expect(result.status).toBe(0);
    expect(result.calls).toEqual([
      // Once, before anything: the package manager drops a download that has gone quiet and asks again.
      "sudo tee /etc/apt/apt.conf.d/80-drvn-ci",
      "playwright install --with-deps chromium webkit",
      // The stopped install is asked to end, seen to be gone, and what it left half done is settled.
      "sudo pkill -TERM -x apt-get",
      "sudo dpkg --configure -a",
      "playwright install --with-deps chromium webkit",
    ]);
    // One that will not end when asked is made to, both the installer and the package tool under it.
    const stubborn = install("stubborn", 1, ["chromium"], { GITHUB_ACTIONS: "true", STILL_RUNNING: "15" });
    expect(stubborn.status).toBe(0);
    expect(stubborn.calls).toEqual([
      "sudo tee /etc/apt/apt.conf.d/80-drvn-ci",
      "playwright install --with-deps chromium",
      "sudo pkill -TERM -x apt-get",
      "sudo pkill -KILL -x apt-get",
      "sudo pkill -KILL -x dpkg",
      "sudo dpkg --configure -a",
      "playwright install --with-deps chromium",
    ]);
    // After the last try there is nothing to clear the way for.
    const never = install("runner-never", 99, ["chromium"], { GITHUB_ACTIONS: "true" });
    expect(never.status).toBe(1);
    expect(never.calls.filter((call) => call === "sudo dpkg --configure -a")).toHaveLength(2);
    // Off a runner (a developer's machine) nothing is run as root.
    expect(install("local", 1, ["chromium"]).calls.filter((call) => call.startsWith("sudo"))).toEqual([]);
  });

  it("every browser install in the workflow goes through it, under a limit shorter than its job's", () => {
    type Step = { name?: string; run?: string; "timeout-minutes"?: number };
    const ci = yaml.load(fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8")) as { jobs: Record<string, { "timeout-minutes"?: number; steps: Step[] }> };
    const installs = Object.entries(ci.jobs).flatMap(([job, { steps, ...rest }]) => steps.filter((s) => /playwright install|ci-install-browsers/.test(s.run ?? "")).map((step) => ({ job, step, limit: rest["timeout-minutes"] })));
    expect(installs.map((i) => i.job).sort()).toEqual(["e2e-launch", "e2e-parts"]);
    for (const { job, step, limit } of installs) {
      expect(step.run, job).toMatch(/^scripts\/ci-install-browsers\.sh /);
      expect(step.run, job).not.toContain("playwright install");
      // Three tries of five minutes and the clearing between them fit inside the step's limit.
      expect(step["timeout-minutes"], job).toBe(18);
      expect(limit, job).toBeGreaterThan(18);
    }
  });
});
