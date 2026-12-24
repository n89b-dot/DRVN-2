#!/usr/bin/env node
// CI's "Production dependency advisories" step (RR-23, N410). It runs
// `npm audit --omit=dev` and fails on every high or critical advisory, as the
// bare command did, except the ones listed in EXCEPTIONS below.
//
// Why there is a list at all (Neil's ruling, 24 Dec 2026): cheerio 1.2.0 is the
// newest cheerio and it installs parse5 7 and domutils 3. The fixes exist only
// in parse5 8.1.1 and domutils 4.1.2, and no published cheerio-select runs on
// domutils 4, so neither an update nor an `overrides` entry can clear them
// (cheeriojs/cheerio#5852). All three are denial of service, in the listing
// importer, which reads one member-supplied page capped at 3 to 4 MB.
//
// An entry is as narrow as it can be made:
//   - it names one advisory in one package;
//   - it holds only while every installed copy of that package the audit
//     reports is reached, in production, through `through` and nothing else
//     (read from package-lock.json);
//   - it stops holding the day after `expires`;
//   - it fails the step once the advisory is no longer reported, so the entry
//     is deleted instead of lingering.
// Delete the entries, and this note, when cheerio publishes a release on the
// patched parsers. tests/ci/dependency-advisories.test.ts pins the list, so a
// new entry is a reviewed change to that test as well.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const EXCEPTIONS = [
  { id: 'GHSA-wp8c-jm64-5g84', package: 'parse5', through: 'cheerio', expires: '2027-01-31' },
  { id: 'GHSA-42h4-gpjh-8xhf', package: 'domutils', through: 'cheerio', expires: '2027-01-31' },
  { id: 'GHSA-67qx-9g9r-35qr', package: 'domutils', through: 'cheerio', expires: '2027-01-31' },
];

/** What the step asks npm: production dependencies only, as a report. */
export const AUDIT_ARGS = ['audit', '--omit=dev', '--json'];

const BLOCKING = new Set(['high', 'critical']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (value) => typeof value === 'string' && DAY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/**
 * The direct production dependencies through which an installed package is
 * reached, by walking package-lock.json the way Node resolves a dependency
 * (nearest node_modules first). Dev dependencies are not walked: the audit
 * this serves leaves them out. Empty when nothing in production reaches it.
 */
export function reachedThrough(lock, nodePath) {
  const packages = lock?.packages ?? {};
  const root = packages[''] ?? {};
  const resolve = (from, name) => {
    let base = from;
    for (;;) {
      const candidate = `${base ? `${base}/` : ''}node_modules/${name}`;
      const entry = packages[candidate];
      if (entry) return entry.link && typeof entry.resolved === 'string' ? entry.resolved : candidate;
      if (!base) return null;
      const cut = base.lastIndexOf('/node_modules/');
      base = cut === -1 ? '' : base.slice(0, cut);
    }
  };
  const through = [];
  for (const direct of Object.keys({ ...root.dependencies, ...root.optionalDependencies })) {
    const start = resolve('', direct);
    const seen = new Set(start ? [start] : []);
    const queue = [...seen];
    while (queue.length > 0 && !seen.has(nodePath)) {
      const at = queue.pop();
      const entry = packages[at] ?? {};
      for (const name of Object.keys({ ...entry.dependencies, ...entry.optionalDependencies, ...entry.peerDependencies })) {
        const next = resolve(at, name);
        if (next && !seen.has(next)) { seen.add(next); queue.push(next); }
      }
    }
    if (seen.has(nodePath)) through.push(direct);
  }
  return through.sort();
}

/** The advisories a report holds, one per advisory and package, whatever their severity. */
function advisoriesIn(report) {
  const found = new Map();
  for (const [name, vulnerable] of Object.entries(report.vulnerabilities)) {
    for (const via of Array.isArray(vulnerable?.via) ? vulnerable.via : []) {
      if (!via || typeof via !== 'object') continue; // a string names another package in the report
      const url = typeof via.url === 'string' ? via.url : '';
      const id = url.match(/GHSA(?:-[0-9a-z]{4}){3}/i)?.[0] ?? (url || String(via.source ?? 'unknown'));
      const pkg = typeof via.name === 'string' ? via.name : name;
      found.set(`${id} ${pkg}`, {
        id,
        package: pkg,
        severity: String(via.severity ?? vulnerable.severity ?? 'unknown'),
        title: typeof via.title === 'string' ? via.title : '',
        nodes: Array.isArray(vulnerable.nodes) ? vulnerable.nodes : [],
      });
    }
  }
  return [...found.values()];
}

/**
 * Judge an `npm audit --omit=dev --json` report against the exception list.
 * `today` is a UTC day, YYYY-MM-DD. Returns the reasons the step fails
 * (none means it passes) and the advisories an exception let through.
 */
export function checkAdvisories(report, lock, today, exceptions = EXCEPTIONS) {
  const problems = [];
  const excepted = [];
  const counts = report?.metadata?.vulnerabilities;
  if (report?.auditReportVersion !== 2 || !report.vulnerabilities || typeof report.vulnerabilities !== 'object' || !counts || !isDay(today)) {
    return { problems: ['npm audit did not return a report this script can read, so nothing was checked'], excepted };
  }
  for (const e of exceptions) {
    if (!e || typeof e.id !== 'string' || typeof e.package !== 'string' || typeof e.through !== 'string' || !isDay(e.expires)) {
      problems.push(`an exception is missing its advisory, package, "through" or a YYYY-MM-DD expiry: ${JSON.stringify(e)}`);
    }
  }

  const blocking = advisoriesIn(report).filter((a) => BLOCKING.has(a.severity));
  if (blocking.length === 0 && (counts.high ?? 0) + (counts.critical ?? 0) > 0) {
    problems.push('npm audit counts high or critical packages but lists no advisory for them, so nothing was checked');
  }
  for (const a of blocking) {
    const what = `${a.severity}: ${a.package} ${a.id}${a.title ? ` (${a.title})` : ''}`;
    const e = exceptions.find((x) => x?.id === a.id && x?.package === a.package);
    if (!e || !isDay(e.expires) || typeof e.through !== 'string') { problems.push(what); continue; }
    if (today > e.expires) { problems.push(`${what}: its exception ran out on ${e.expires}`); continue; }
    if (a.nodes.length === 0) { problems.push(`${what}: the report names no installed copy to check`); continue; }
    const elsewhere = a.nodes
      .map((node) => ({ node, through: reachedThrough(lock, node) }))
      .filter((n) => n.through.length !== 1 || n.through[0] !== e.through);
    if (elsewhere.length > 0) {
      for (const n of elsewhere) {
        problems.push(`${what}: excepted only through ${e.through}, but ${n.node} is reached through ${n.through.length > 0 ? n.through.join(', ') : 'no production dependency in package-lock.json'}`);
      }
      continue;
    }
    excepted.push({ ...a, through: e.through, expires: e.expires });
  }
  for (const e of exceptions) {
    if (typeof e?.id === 'string' && !blocking.some((a) => a.id === e.id && a.package === e.package)) {
      problems.push(`${e.package} ${e.id} is no longer reported as high or critical: delete its entry from EXCEPTIONS in scripts/check-dependency-advisories.mjs`);
    }
  }
  return { problems, excepted };
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const audit = spawnSync('npm', AUDIT_ARGS, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  let report = null;
  try { report = JSON.parse(audit.stdout); } catch { /* judged unreadable below */ }
  let lock = null;
  try { lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8')); } catch { /* every exception then fails its reach check */ }
  const today = new Date().toISOString().slice(0, 10);
  const { problems, excepted } = checkAdvisories(report, lock, today);

  const counts = report?.metadata?.vulnerabilities;
  if (counts) console.log(`npm ${AUDIT_ARGS.join(' ')}: ${counts.critical ?? 0} critical, ${counts.high ?? 0} high, ${counts.moderate ?? 0} moderate, ${counts.low ?? 0} low (packages)`);
  for (const a of excepted) {
    const daysLeft = Math.round((Date.parse(`${a.expires}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
    console.log(`Excepted until ${a.expires} (${daysLeft} days left), through ${a.through} only: ${a.severity} ${a.package} ${a.id}`);
  }
  if (problems.length === 0) {
    console.log(excepted.length > 0 ? 'No other high or critical production advisory.' : 'No high or critical production advisory.');
    return 0;
  }
  console.error('Production dependency advisories that fail this step:');
  for (const p of problems) console.error(`  - ${p}`);
  if (!counts && audit.stderr) console.error(audit.stderr.trim().slice(0, 2000));
  console.error('Run `npm audit --omit=dev` for the full report.');
  return 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main());
