// OS-PR33 (R33): scripts/ci-supabase-start.sh bounds every `supabase start`
// attempt so a stall becomes a retry, and never hides the failure a retry
// recovered from. Driven end to end with stub `npx` and `docker` binaries on
// PATH, so no Docker or network is touched.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = path.resolve(__dirname, "../../scripts/ci-supabase-start.sh");

// Each `start` call takes the next behaviour from STUB_PLAN:
//   ok   → exit 0      fail → exit 1      hang → sleep until killed
//   tree → like npx over the CLI: this process waits on a child that ignores
//          TERM; this process itself dies on TERM, the child does not
//   orphan → fails at once (exit 1) but leaves behind a child that ignores TERM
// Every call is logged, and hanging processes record their pids so the test
// can prove they were really killed. Every start or stop first records any
// earlier hung process still alive, so a straggler that survives into the
// cleanup or the next attempt is caught at that moment, not only at the end.
const npxStub = `#!/usr/bin/env bash
echo "$*" >> "$STUB_DIR/calls.log"
if [ -f "$STUB_DIR/hung.pids" ]; then
  while read -r p; do
    if kill -0 "$p" 2>/dev/null; then echo "$p during: $*" >> "$STUB_DIR/leaked.log"; fi
  done < "$STUB_DIR/hung.pids"
fi
case "$*" in
  *" start "*)
    n=$(grep -c ' start ' "$STUB_DIR/calls.log")
    behaviour=$(echo "$STUB_PLAN" | cut -d, -f"$n")
    case "$behaviour" in
      ok) exit 0 ;;
      fail) echo "stub start failed" >&2; exit 1 ;;
      hang) echo $$ >> "$STUB_DIR/hung.pids"; exec sleep 60 ;;
      orphan)
        bash -c 'trap "" TERM; echo $$ >> "$STUB_DIR/hung.pids"; while :; do sleep 1; done' >/dev/null 2>&1 &
        # Exit only once the child has recorded its pid.
        until [ -s "$STUB_DIR/hung.pids" ]; do sleep 0.1; done
        echo "stub start failed, child left running" >&2
        exit 1
        ;;
      tree)
        echo $$ >> "$STUB_DIR/hung.pids"
        bash -c 'trap "" TERM; echo $$ >> "$STUB_DIR/hung.pids"; while :; do sleep 1; done' &
        wait
        ;;
    esac
    ;;
esac
exit 0
`;
// STUB_DOCKER=hang models a wedged Docker daemon: \`docker ps\` never answers.
const dockerStub = `#!/usr/bin/env bash
if [ "\${STUB_DOCKER:-}" = hang ]; then
  echo $$ >> "$STUB_DIR/docker.pids"
  exec sleep 60
fi
echo "drvn_db  Exited (1)  supabase/postgres"
`;

// The OS is whatever STUB_UNAME says (Darwin unless a case says Linux), so the
// Linux-only port steps run, stubbed, on a Mac and never touch the runner's
// own kernel settings in CI. \`sudo\` logs what it was asked to run:
// STUB_SYSCTL=fail makes the reservation fail; \`sudo ss\` answers a few
// sockets, or never answers with STUB_SS=hang.
const unameStub = `#!/usr/bin/env bash
echo "\${STUB_UNAME:-Darwin}"
`;
const sudoStub = `#!/usr/bin/env bash
echo "$*" >> "$STUB_DIR/sudo.log"
case "$*" in
  *sysctl*) [ "\${STUB_SYSCTL:-}" = fail ] && { echo "sysctl: permission denied" >&2; exit 1; }; exit 0 ;;
  *" ss "*)
    if [ "\${STUB_SS:-}" = hang ]; then echo $$ >> "$STUB_DIR/ss.pids"; exec sleep 60; fi
    echo "State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process"
    echo "ESTAB  0      0      10.1.0.4:54322      140.82.112.3:443  users:((\\"node\\",pid=4242,fd=21))"
    echo "ESTAB  0      0      10.1.0.4:41000      140.82.112.3:443  users:((\\"curl\\",pid=77,fd=3))"
    echo "LISTEN 0      0      0.0.0.0:543220      0.0.0.0:*         users:((\\"other\\",pid=9,fd=3))"
    ;;
esac
exit 0
`;

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-supabase-start-"));
  fs.writeFileSync(path.join(dir, "npx"), npxStub, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "docker"), dockerStub, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "uname"), unameStub, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "sudo"), sudoStub, { mode: 0o755 });
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function run(plan: string, env: Record<string, string> = {}) {
  const summary = path.join(dir, "summary.md");
  const result = spawnSync("bash", [script, "logflare,vector"], {
    encoding: "utf8",
    timeout: 30_000,
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      STUB_DIR: dir,
      STUB_PLAN: plan,
      GITHUB_STEP_SUMMARY: summary,
      SUPABASE_START_TIMEOUT: "2",
      SUPABASE_START_BACKOFF: "0",
      SUPABASE_START_GRACE: "1",
      ...env,
    },
  });
  const calls = fs.existsSync(path.join(dir, "calls.log"))
    ? fs.readFileSync(path.join(dir, "calls.log"), "utf8").trim().split("\n")
    : [];
  return {
    code: result.status,
    out: `${result.stdout}${result.stderr}`,
    starts: calls.filter((c) => c.includes(" start ")),
    stops: calls.filter((c) => c.includes(" stop ")),
    leaked: readLines("leaked.log"),
    summary: fs.existsSync(summary) ? fs.readFileSync(summary, "utf8") : "",
    sudo: readLines("sudo.log"),
  };
}

function readLines(file: string): string[] {
  const full = path.join(dir, file);
  return fs.existsSync(full) ? fs.readFileSync(full, "utf8").trim().split("\n").filter(Boolean) : [];
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// Each case blocks on a real bash run (spawnSync, itself capped at 30s). The
// same cap here keeps a briefly paused or loaded machine from failing a case
// on vitest's 5s default while the script is still behaving correctly.
describe("ci-supabase-start.sh", { timeout: 30_000 }, () => {
  it("starts once, quietly, when the first attempt succeeds", () => {
    const r = run("ok");
    expect(r.code).toBe(0);
    expect(r.starts).toHaveLength(1);
    expect(r.starts[0]).toContain("supabase@2.116.0 start -x logflare,vector");
    expect(r.stops).toHaveLength(0);
    expect(r.out).not.toContain("::warning::");
    expect(r.summary).toBe("");
  });

  it("retries a failed first attempt and keeps that failure visible", () => {
    const r = run("fail,ok");
    expect(r.code).toBe(0);
    expect(r.starts).toHaveLength(2);
    expect(r.stops).toHaveLength(1);
    expect(r.out).toContain("::warning::supabase start attempt 1 of 3 exited 1");
    expect(r.out).toContain("stub start failed");
    expect(r.out).toContain(
      "::warning::supabase start succeeded on attempt 2 of 3 after earlier failures: attempt 1 exited 1;"
    );
    expect(r.summary).toContain("Supabase start needed a retry");
    expect(r.summary).toContain("attempt 1 exited 1");
  });

  it("kills a stalled attempt at its limit and retries instead of hanging", () => {
    const started = Date.now();
    const r = run("hang,ok");
    expect(r.code).toBe(0);
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(r.starts).toHaveLength(2);
    expect(r.out).toContain("attempt 1 finished in");
    expect(r.out).toContain("with exit 124");
    expect(r.out).toContain("::warning::supabase start attempt 1 of 3 exceeded 2s and was killed");
    expect(r.summary).toContain("attempt 1 exceeded 2s and was killed");
    const hung = fs.readFileSync(path.join(dir, "hung.pids"), "utf8").trim().split("\n").map(Number);
    expect(hung).toHaveLength(1);
    expect(alive(hung[0])).toBe(false);
    expect(r.leaked).toEqual([]);
  });

  it("kills the whole process tree, including a child that ignores TERM, before cleanup and retry", () => {
    const r = run("tree,ok");
    expect(r.code).toBe(0);
    expect(r.starts).toHaveLength(2);
    expect(r.out).toContain("with exit 124");
    expect(r.out).toContain("::warning::supabase start attempt 1 of 3 exceeded 2s and was killed");
    const hung = readLines("hung.pids").map(Number);
    // The npx stand-in and its TERM-ignoring child.
    expect(hung).toHaveLength(2);
    for (const pid of hung) expect(alive(pid), `pid ${pid}`).toBe(false);
    // Neither was still running when `supabase stop` or attempt 2 began.
    expect(r.leaked).toEqual([]);
  });

  it("reaps a TERM-ignoring child left by a leader that failed on its own, before cleanup and retry", () => {
    const r = run("orphan,ok");
    expect(r.code).toBe(0);
    expect(r.starts).toHaveLength(2);
    // Not a timeout: the leader exited 1 by itself.
    expect(r.out).toContain("::warning::supabase start attempt 1 of 3 exited 1");
    expect(r.out).not.toContain("exceeded");
    const hung = readLines("hung.pids").map(Number);
    expect(hung).toHaveLength(1);
    expect(alive(hung[0]), `pid ${hung[0]}`).toBe(false);
    expect(r.leaked).toEqual([]);
  });

  it("bounds diagnostics against a wedged Docker daemon and still cleans up and retries", () => {
    const started = Date.now();
    const r = run("fail,ok", { STUB_DOCKER: "hang", SUPABASE_START_DIAG_TIMEOUT: "1" });
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(r.code).toBe(0);
    expect(r.out).toContain("::warning::docker ps did not answer within 1s; continuing to cleanup");
    expect(r.stops).toHaveLength(1);
    expect(r.starts).toHaveLength(2);
    const docker = readLines("docker.pids").map(Number);
    expect(docker).toHaveLength(1);
    expect(alive(docker[0])).toBe(false);
  });

  it("fails the step with every attempt named when no attempt succeeds", () => {
    const r = run("hang,fail", { SUPABASE_START_ATTEMPTS: "2" });
    expect(r.code).toBe(1);
    expect(r.starts).toHaveLength(2);
    expect(r.stops).toHaveLength(2);
    expect(r.out).toContain(
      "::error::supabase start failed after 2 attempts: attempt 1 exceeded 2s and was killed; attempt 2 exited 1;"
    );
    expect(r.summary).toBe("");
  });

  describe("the stack's ports on Linux (#345: address already in use)", () => {
    const linux = { STUB_UNAME: "Linux" };

    it("reserves the config's ports from outgoing connections before the first attempt", () => {
      const config = path.join(dir, "config.toml");
      fs.writeFileSync(config, ["[api]", "port = 54321", "[db]", "port = 54322", "shadow_port = 54320", "# port = 54399", "[edge_runtime]", "inspector_port = 8083", ""].join("\n"));
      const r = run("ok", { ...linux, SUPABASE_START_CONFIG: config });
      expect(r.code).toBe(0);
      // Only the ports inside the outgoing range, sorted; a commented line and 8083 are not.
      expect(r.sudo).toEqual([expect.stringMatching(/^-n sysctl -w net\.ipv4\.ip_local_reserved_ports=(.*,)?54320,54321,54322$/)]);
      expect(r.out.indexOf("reserved the stack's ports")).toBeLessThan(r.out.indexOf("attempt 1 of 3"));
      expect(r.out).not.toContain("::warning::");
    });

    it("reads the real supabase/config.toml by default", () => {
      const r = run("ok", linux);
      const reserved = r.sudo[0] ?? "";
      for (const port of ["54322", "54324"]) expect(reserved).toContain(port);
      expect(reserved).not.toContain("8083");
    });

    it("warns and starts anyway when the reservation fails", () => {
      const r = run("ok", { ...linux, STUB_SYSCTL: "fail" });
      expect(r.code).toBe(0);
      expect(r.out).toContain("::warning::could not reserve the stack's ports");
      expect(r.starts).toHaveLength(1);
    });

    it("prints who holds the stack's ports after a failed attempt, and only those sockets", () => {
      const r = run("fail,ok", linux);
      expect(r.code).toBe(0);
      expect(r.out).toContain("who holds the stack's ports after failed attempt 1");
      expect(r.out).toContain('10.1.0.4:54322');
      expect(r.out).toContain("pid=4242");
      expect(r.out).not.toContain("pid=77");
      expect(r.out).not.toContain("543220");
      expect(r.sudo.filter((c) => c.startsWith("-n ss "))).toHaveLength(1);
    });

    it("bounds the socket listing and still cleans up and retries", () => {
      const started = Date.now();
      const r = run("fail,ok", { ...linux, STUB_SS: "hang", SUPABASE_START_DIAG_TIMEOUT: "1" });
      expect(Date.now() - started).toBeLessThan(15_000);
      expect(r.code).toBe(0);
      expect(r.out).toContain("::warning::ss did not answer within 1s; continuing to cleanup");
      expect(r.stops).toHaveLength(1);
      expect(r.starts).toHaveLength(2);
      for (const pid of readLines("ss.pids").map(Number)) expect(alive(pid)).toBe(false);
    });

    it("does neither on macOS", () => {
      const r = run("fail,ok");
      expect(r.code).toBe(0);
      expect(r.sudo).toEqual([]);
      expect(r.out).not.toContain("who holds");
    });
  });
});
