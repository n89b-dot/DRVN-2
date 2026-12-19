#!/usr/bin/env node
/**
 * Home's real page at volume, as signed-in members: the production build,
 * its own session check, layout, reads, card filling, photo signing and the
 * read-ahead route (docs/plans/2026-12-home-narrows-in-place.md, the second
 * benchmark). Throwaway databases only.
 *
 *   node scripts/perf/home-page.mjs build     # first, with the database stopped: both need the memory
 *   PARTS=2000000 bash scripts/perf/fresh-db.sh
 *   node scripts/perf/home-page.mjs           # PGPORT=55441, its PostgREST on the port after
 *   RUNS=15 CARS="1 6" FOLLOWS=150 LOAD=5 SIGN_MS=60 ...
 *   ONLY=load LOAD="5 20" node scripts/perf/home-page.mjs   # the last section alone
 *
 * A gateway stands where Supabase would (127.0.0.1:55446) and the app knows
 * no other address. It passes every read to the throwaway PostgREST and
 * notes when it began and ended. Three things it does itself:
 *  - the session: it publishes the key the app checks a member's token with,
 *    as the real project does, and swaps that token for one PostgREST takes;
 *  - photos: the seed's addresses are not ours, so nothing would be signed.
 *    In answers they become addresses in our own buckets, and Storage's
 *    signing call answers after SIGN_MS. So the number of signing calls and
 *    everything round them is real; how long Storage takes is SIGN_MS, said
 *    and not measured;
 *  - every limiter call is given a key of its own, so the limit's own read is
 *    made and never reached, by this run or the next. The readers of the last
 *    section are one member many times over: their limits are apart, their
 *    rows are the same.
 *
 * None of these are production times. The app, the gateway and the database
 * share one machine, so no read pays for a network; in production each call
 * in a chain adds a round trip. So the calls, and the longest chain of them
 * that did not overlap (the most that can have waited on one another), say
 * more than the milliseconds. It times the server's answer: no browser drawing
 * and no photo downloads. None of it is cold: the lines marked "first HTTP
 * sample" are the first of their kind, in one process and one database that
 * the calls before them have already warmed.
 *
 * It writes only to a database that is this machine's, is the throwaway one
 * (the image's own shim and the seed's first member are in it, looked for
 * before the first write) and is the one its PostgREST reads. Nothing in the
 * shell's environment reaches psql or the app but the path to programs.
 *
 * The members are made here and stay: homepage-<n>, with n cars of the n
 * commonest models; the one with six follows the FOLLOWS sellers with the
 * most parts for sale. Any answer from the database that is not a success,
 * any page without parts, and any read ahead that is refused, is missing a
 * wall or read one in part, stops the run there: it is never timed.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHmac, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PGPORT = process.env.PGPORT ?? "55441";
if (!["55441", "55443"].includes(PGPORT)) throw new Error("Throwaway database only: 55441 or 55443");
// fresh-db.sh puts a database's PostgREST on the port after its own.
const API = `http://127.0.0.1:${Number(PGPORT) + 1}`;
if (process.env.API && process.env.API !== API) throw new Error(`The database on ${PGPORT} has its PostgREST at ${API}, not ${process.env.API}`);
const CLEAN_ENV = Object.fromEntries(["PATH", "HOME", "TMPDIR", "LANG"].filter((name) => process.env[name]).map((name) => [name, process.env[name]]));
const RUNS = Number(process.env.RUNS ?? 15);
const CARS = (process.env.CARS ?? "1 6").split(/\s+/).map(Number);
const FOLLOWS = Number(process.env.FOLLOWS ?? 150);
const LOADS = (process.env.LOAD ?? "5").split(/\s+/).map(Number);
const ONLY_LOAD = process.env.ONLY === "load";
const SIGN_MS = Number(process.env.SIGN_MS ?? 60);
const GATE_PORT = 55446;
const APP_PORT = Number(process.env.APP_PORT ?? 3019);
const GATE = `http://127.0.0.1:${GATE_PORT}`;
const APP = `http://127.0.0.1:${APP_PORT}`;
const DIST = ".next-perf";
const REST_SECRET = "super-secret-jwt-token-with-at-least-32-characters-long"; // the throwaway PostgREST's own
const SERVICE = "sb_secret_throwaway";
const ANON = "sb_publishable_throwaway";

const APP_ENV = {
  ...CLEAN_ENV,
  NODE_ENV: "production",
  DRVN_NEXT_DIST_DIR: DIST,
  NEXT_PUBLIC_SUPABASE_URL: GATE,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ANON,
  SUPABASE_SECRET_KEY: SERVICE,
  NEXT_PUBLIC_SITE_URL: APP,
  PAYMENTS_MODE: "stub",
  PAYMENTS_ALLOW_STUB_IN_PRODUCTION: "true",
  HOME_READ_AHEAD: "on",
  NEXT_TELEMETRY_DISABLED: "1",
};
// Nothing of this machine's own may point the app anywhere else.
for (const name of [".env", ".env.local", ".env.production", ".env.production.local"])
  if (existsSync(path.join(ROOT, name))) throw new Error(`${name} is here: Next would read it. Run this in a worktree without one.`);

if (process.argv[2] === "build") {
  // Next adds the build folder to tsconfig.json. It is put back only if that
  // is all that changed: an edit made meanwhile is not lost.
  const config = path.join(ROOT, "tsconfig.json");
  const before = readFileSync(config);
  const built = spawnSync("npx", ["next", "build"], { cwd: ROOT, env: APP_ENV, stdio: "inherit" });
  const plain = (text) => {
    const json = JSON.parse(text);
    return JSON.stringify({ ...json, include: json.include?.filter((entry) => !entry.startsWith(`${DIST}/`)) });
  };
  const after = readFileSync(config);
  if (!after.equals(before)) {
    let same = false;
    try {
      same = plain(after) === plain(before);
    } catch {
      // Not plain JSON any more: someone's edit.
    }
    if (same) writeFileSync(config, before);
    else console.error("tsconfig.json was edited while this built: left as it is, with the build folder's lines in it.");
  }
  process.exit(built.status ?? 1);
}
if (!existsSync(path.join(ROOT, DIST, "BUILD_ID"))) throw new Error("Build first: node scripts/perf/home-page.mjs build");

const problems = [];
const fail = (what) => void (problems.includes(what) || problems.push(what));
/** The run stops at the first failure: what failed is never among the times. */
class Stopped extends Error {}
const stopIfFailed = () => {
  if (problems.length) throw new Stopped();
};

// ── The members ────────────────────────────────────────────────────────────
const psql = (sql) =>
  execFileSync("psql", ["-X", "-h", "127.0.0.1", "-p", PGPORT, "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atqc", sql], {
    encoding: "utf8",
    env: { ...CLEAN_ENV, PGPASSWORD: "postgres" },
  }).trim();
// A real project's sign-in factors are enums; only this repo's shim for the
// bare image (supabase/tests/ci_shim.sql) has them as text. And the seed.
const marked = psql(`select (select atttypid::regtype::text from pg_attribute where attrelid = to_regclass('auth.mfa_factors') and attname = 'factor_type') = 'text'
  and exists (select 1 from public.profiles where username = 'perf_user_1' and avatar_url = 'https://example.test/a/1.jpg')`);
if (marked !== "t") throw new Error("This is not a database scripts/perf/fresh-db.sh made: nothing was written.");
const members = CARS.map((n) => {
  if (!(n >= 1 && n <= 6)) throw new Error("CARS: between 1 and 6, what the band offers");
  const id = psql(`select md5('homepage:${n}')::uuid`);
  psql(`do $$ begin
    if exists (select 1 from public.cars where owner_id = '${id}') then return; end if;
    insert into auth.users(id, email) values ('${id}', 'homepage-${n}@drvn.test') on conflict do nothing;
    insert into public.profiles(id, username) values ('${id}', 'homepage_${n}') on conflict (id) do update set username = excluded.username;
    insert into public.cars(owner_id, slug, make, model, year, is_public, catalog_make_id, catalog_model_id, created_at)
    select '${id}', 'homepage-${n}-' || p.rank, p.make, p.model, p.year, true, m.id, mo.id, now() - p.rank * interval '1 day'
    from (select make, model, mode() within group (order by year) as year, row_number() over (order by count(*) desc, make, model) rank
          from public.cars group by make, model) p
    join public.catalog_makes m on m.name = p.make join public.catalog_models mo on mo.make_id = m.id and mo.name = p.model
    where p.rank <= ${n};
  end $$`);
  if (n === 6)
    psql(`insert into public.follows(follower_id, target_type, target_id)
      select '${id}', 'profile', seller_id from (select seller_id from public.listings where status = 'active' and seller_id <> '${id}'
      group by 1 order by count(*) desc, 1 limit ${FOLLOWS}) s on conflict do nothing`);
  const slugs = psql(`select slug from public.cars where owner_id = '${id}' order by created_at desc`).split("\n");
  const follows = Number(psql(`select count(*) from public.follows where follower_id = '${id}' and target_type = 'profile'`));
  if (slugs.length !== n) throw new Error(`homepage-${n} has ${slugs.length} cars`);
  return { n, id, slugs, follows, label: `${n} car${n > 1 ? "s" : ""}${follows ? `, follows ${follows}` : ""}`, cars: psql(`select string_agg(year || ' ' || make || ' ' || model, ', ' order by created_at desc) from public.cars where owner_id = '${id}'`) };
});

const b64 = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 86_400;
const restToken = (claims) => {
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ exp, ...claims })}`;
  return `${body}.${createHmac("sha256", REST_SECRET).update(body).digest("base64url")}`;
};
// A word just written through psql must be there through PostgREST: one
// database behind both.
{
  const word = `perf ${randomUUID()}`;
  psql(`update public.profiles set display_name = '${word}' where id = '${members[0].id}'`);
  const token = restToken({ role: "service_role" });
  const got = await fetch(`${API}/profiles?select=display_name&id=eq.${members[0].id}`, { headers: { authorization: `Bearer ${token}` } });
  const rows = got.ok ? await got.json() : [];
  if (rows[0]?.display_name !== word) throw new Error(`The PostgREST at ${API} does not read the database on ${PGPORT}`);
}

// ── The gateway ────────────────────────────────────────────────────────────
const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...keys.publicKey.export({ format: "jwk" }), kid: "throwaway", alg: "ES256", use: "sig", key_ops: ["verify"] };
const swaps = new Map([[SERVICE, restToken({ role: "service_role" })]]);
for (const member of members) {
  const claims = { sub: member.id, role: "authenticated", aud: "authenticated", exp, iat: exp - 86_400, iss: `${GATE}/auth/v1`, session_id: randomUUID(), aal: "aal1" };
  const body = `${b64({ alg: "ES256", typ: "JWT", kid: "throwaway" })}.${b64(claims)}`;
  const token = `${body}.${sign("sha256", Buffer.from(body), { key: keys.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  swaps.set(token, restToken({ sub: member.id, role: "authenticated", aud: "authenticated" }));
  const session = { access_token: token, refresh_token: "none", token_type: "bearer", expires_in: 86_400, expires_at: exp, user: { id: member.id, aud: "authenticated", role: "authenticated" } };
  const value = `base64-${b64(session)}`;
  const parts = value.match(/.{1,3000}/g);
  member.cookie = parts.length === 1 ? `sb-127-auth-token=${value}` : parts.map((part, i) => `sb-127-auth-token.${i}=${part}`).join("; ");
}

/** The seed's photo addresses, as ones in our buckets and in their owner's
 *  folder. `salt` makes every photo one never signed before. */
let salt = "warm";
const LOOSE = "00000000-0000-4000-8000-000000000000";
const photos = (value, owner) => {
  if (Array.isArray(value)) return value.map((item) => photos(item, owner));
  if (value && typeof value === "object") {
    const own = value.owner_id ?? value.seller_id ?? owner;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, photos(item, own)]));
  }
  const seed = typeof value === "string" && /^https:\/\/example\.test\/([cl])\/([\w-]+\.jpg)$/.exec(value);
  return seed ? `${GATE}/storage/v1/object/public/${seed[1] === "c" ? "car-images" : "listing-images"}/${owner ?? LOOSE}/perf-${salt}/${seed[2]}` : value;
};

/** What each read is for. */
const part = (name) => {
  if (name.startsWith("auth")) return "session";
  if (name === "rpc/consume_rate_limit") return "limit";
  if (name === "rpc/marketplace_page" || name === "listings by seller") return "parts";
  if (name === "rpc/marketplace_count") return "count";
  if (name === "listing_fitments") return "fit evidence";
  if (name === "saves" || name === "likes") return "marks";
  if (name.startsWith("storage") || name.startsWith("rpc/photo_")) return "signing";
  if (name === "cars by owner" || name === "follows" || name === "profiles by id") return "cars and follows";
  return HYDRATE.has(name) ? "cards" : "the page's frame";
};
/** Filled from a read ahead, which has no frame: whatever else it reads is for its cards. */
const HYDRATE = new Set();
const nameOf = (url) => {
  const at = new URL(url, GATE);
  const name = at.pathname.replace(/^\/rest\/v1\//, "").replace(/^\/(auth|storage)\/v1\//, "$1/");
  const has = (column) => at.searchParams.get(column) ?? "";
  if (name.startsWith("storage/object/sign")) return "storage/sign";
  if (name === "listings" && has("seller_id").startsWith("in.")) return "listings by seller";
  if (name === "cars" && has("owner_id")) return "cars by owner";
  if (name === "profiles" && has("id").startsWith("eq.")) return "profiles by id";
  return name;
};

let log = [];
const upstream = new http.Agent({ keepAlive: true, maxSockets: 100 });
const gateway = http.createServer((req, res) => {
  const entry = { name: nameOf(req.url), start: performance.now(), end: null, status: 0, bytes: 0 };
  log.push(entry);
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    const body = Buffer.concat(chunks).toString();
    const answer = (status, type, text, headers = {}) => {
      entry.end = performance.now();
      entry.status = status;
      entry.bytes = Buffer.byteLength(text);
      res.writeHead(status, { ...(type ? { "content-type": type } : {}), ...headers });
      res.end(text);
    };
    if (req.url.startsWith("/auth/v1/.well-known/jwks.json")) return answer(200, "application/json", JSON.stringify({ keys: [jwk] }));
    if (req.url.startsWith("/storage/v1/object/sign/")) {
      const bucket = req.url.split("?")[0].split("/")[5];
      const signed = JSON.parse(body).paths.map((p) => ({ path: p, error: null, signedURL: `/object/sign/${bucket}/${p}?token=${b64({ p })}` }));
      return void setTimeout(() => answer(200, "application/json", JSON.stringify(signed)), SIGN_MS);
    }
    if (!req.url.startsWith("/rest/v1/")) {
      fail(`the app asked for ${req.url.split("?")[0]}, which nothing here answers`);
      return answer(404, "application/json", "{}");
    }
    const bearer = (req.headers.authorization ?? "").replace(/^Bearer /i, "");
    const headers = { ...req.headers, host: new URL(API).host };
    for (const name of ["apikey", "accept-encoding", "content-length", "connection", "authorization", "transfer-encoding"]) delete headers[name];
    if (swaps.has(bearer)) headers.authorization = `Bearer ${swaps.get(bearer)}`;
    const sent = entry.name === "rpc/consume_rate_limit" ? JSON.stringify({ ...JSON.parse(body), p_key: `${JSON.parse(body).p_key}:perf-${randomUUID()}` }) : body;
    if (sent) headers["content-length"] = String(Buffer.byteLength(sent));
    const asked = http.request(`${API}${req.url.slice("/rest/v1".length)}`, { method: req.method, headers, agent: upstream }, (got) => {
      const back = [];
      got.on("data", (chunk) => back.push(chunk));
      got.on("end", () => {
        let text = Buffer.concat(back).toString();
        if (got.statusCode >= 400) fail(`${entry.name} answered ${got.statusCode}: ${text.slice(0, 160)}`);
        if (text.includes("https://example.test/")) text = JSON.stringify(photos(JSON.parse(text)));
        const keep = Object.fromEntries(["content-range", "content-profile", "preference-applied"].filter((h) => got.headers[h]).map((h) => [h, got.headers[h]]));
        answer(got.statusCode, got.headers["content-type"], text, keep);
      });
    });
    asked.on("error", (error) => {
      fail(`${entry.name}: ${error.message}`);
      answer(502, "application/json", "{}");
    });
    asked.end(sent);
  });
});

// ── Asking the app ─────────────────────────────────────────────────────────
/** One request: when its first part was here, when all of it was, and its size. */
function ask(member, method, where, { body, headers = {}, signal } = {}) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const req = http.request(`${APP}${where}`, { method, signal, headers: { cookie: member.cookie, host: `127.0.0.1:${APP_PORT}`, ...headers } }, (res) => {
      let parts = null;
      let text = "";
      let bytes = 0;
      res.on("data", (chunk) => {
        bytes += chunk.length;
        if (!headers["accept-encoding"]) text += chunk;
        // A page drawn has the parts' links; a tap's answer has the cards as data.
        if (parts === null && text.includes(headers.rsc ? '"viewer_saved"' : 'href="/listings/')) parts = performance.now() - start;
      });
      res.on("end", () => resolve({ status: res.statusCode, location: res.headers.location, text, bytes, parts, all: performance.now() - start }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end(body);
  });
}
const RSC = { rsc: "1", "next-url": "/home" };
async function page(member, where, headers) {
  let got = await ask(member, "GET", where, { headers });
  // Next may answer a navigation with the same address and its own mark on it.
  if (got.status === 307 && got.location?.includes("_rsc")) got = await ask(member, "GET", got.location.replace(APP, ""), { headers });
  if (got.status !== 200 || (!headers?.["accept-encoding"] && got.parts === null)) fail(`${where} as ${member.label} answered ${got.status}${got.location ? ` to ${got.location}` : ""} with ${got.parts === null ? "no" : "its"} parts`);
  return got;
}
async function ahead(member, { signal, headers } = {}) {
  const got = await ask(member, "POST", "/api/home/wall", { signal, body: JSON.stringify({ mode: "ahead", drawn: "all" }), headers: { "content-type": "application/json", origin: APP, ...headers } });
  if (headers?.["accept-encoding"]) {
    if (got.status !== 200) fail(`read ahead as ${member.label}, compressed, answered ${got.status}`);
    return got;
  }
  const walls = got.status === 200 ? JSON.parse(got.text).walls : null;
  const want = member.n + (member.follows ? 1 : 0);
  if (walls?.length !== want) fail(`read ahead as ${member.label} answered ${got.status} with ${walls?.length ?? "no"} walls, not ${want}`);
  else if (walls.some((wall) => !wall.complete || !wall.cards.length)) fail(`read ahead as ${member.label}: a wall is empty or read in part`);
  return { ...got, walls, cards: walls?.reduce((sum, wall) => sum + wall.cards.length, 0) ?? 0 };
}

// ── Counting ───────────────────────────────────────────────────────────────
const sorted = (values) => [...values].sort((a, b) => a - b);
const median = (values) => sorted(values)[Math.floor((values.length - 1) / 2)];
const ms = (values) => `${median(values).toFixed(0).padStart(6)} ms   (${sorted(values)[0].toFixed(0)} to ${sorted(values).at(-1).toFixed(0)})`;
const line = (label, text) => console.log(`  ${label.padEnd(52)} ${text}`);
/** One request's reads: for each purpose, how many, and for how long at least one was out. */
function tally(entries) {
  const out = new Map();
  for (const entry of entries) {
    const key = part(entry.name);
    const at = out.get(key) ?? { count: 0, busy: 0, to: 0, names: new Map() };
    at.count += 1;
    // In the order they began: only what no earlier one covered is added.
    at.busy += Math.max(0, entry.end - Math.max(entry.start, at.to));
    at.to = Math.max(at.to, entry.end);
    at.names.set(entry.name, (at.names.get(entry.name) ?? 0) + 1);
    out.set(key, at);
  }
  return out;
}
/** The most calls that can have waited on one another: the longest run of
 *  them in which each began after the last had ended. */
function chain(entries) {
  let length = 0;
  let free = -Infinity;
  for (const entry of [...entries].sort((a, b) => a.end - b.end)) {
    if (entry.start < free) continue;
    length += 1;
    free = entry.end;
  }
  return length;
}
const calls = (results) => `${median(results.map((r) => r.reads.length))} calls, at most ${median(results.map((r) => chain(r.reads)))} in a row`;
const SIGNED = `(signing stands in at ${SIGN_MS} ms)`;
function shares(tallies) {
  const purposes = [...new Set(tallies.flatMap((t) => [...t.keys()]))];
  for (const key of purposes) {
    const had = tallies.map((t) => t.get(key)).filter(Boolean);
    const names = [...had.at(-1).names].map(([name, n]) => (n > 1 ? `${name} x${n}` : name)).join(", ");
    line(`    ${key}: ${median(had.map((h) => h.count))} calls`, `${ms(had.map((h) => h.busy))}   ${names}`);
  }
}
/** No read is still out: the next measurement starts on a quiet database. */
async function quiet() {
  while (log.some((entry) => entry.end === null)) await new Promise((resolve) => setTimeout(resolve, 20));
}
async function alone(times, work) {
  const results = [];
  for (let i = 0; i < times; i += 1) {
    await quiet();
    log = [];
    const got = await work(i);
    await quiet();
    stopIfFailed();
    results.push({ ...got, reads: log });
  }
  return results;
}

// ── The run ────────────────────────────────────────────────────────────────
await new Promise((resolve, reject) => gateway.once("error", reject).listen(GATE_PORT, "127.0.0.1", resolve));
const app = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(APP_PORT)], { cwd: ROOT, env: APP_ENV, stdio: ["ignore", "pipe", "pipe"] });
let said = "";
app.stdout.on("data", (chunk) => (said += chunk));
app.stderr.on("data", (chunk) => (said += chunk));
let over = false;
app.once("exit", (code) => {
  if (over) return;
  console.error(`The app stopped (${code}):\n${said}`);
  process.exit(1);
});
try {
  const until = Date.now() + 60_000;
  while (!said.includes("Ready")) {
    if (Date.now() > until) throw new Error(`The app did not start:\n${said}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  console.log(`Home's real page. ${RUNS} runs each: the middle one (least to most). Storage's signing stands in at ${SIGN_MS} ms.`);
  console.log(`Parts for sale: ${psql("select reltuples::bigint from pg_class where oid = 'public.listings'::regclass")} listings, about.`);
  console.log("One machine, no network between app and database, warm throughout; the server's answer only, nothing drawn.");
  // The first of each, one sample. Not cold: each warms the next.
  for (const member of ONLY_LOAD ? [] : members) {
    const [open] = await alone(1, () => page(member, "/home"));
    line(`first HTTP sample: first wall, ${member.label}`, `${open.parts.toFixed(0).padStart(6)} ms   ${SIGNED}`);
    const [read] = await alone(1, () => ahead(member));
    line(`first HTTP sample: read ahead, ${member.label}`, `${read.all.toFixed(0).padStart(6)} ms   ${SIGNED}`);
  }
  // Nothing else is measured until everything has run once.
  for (const member of members) {
    await page(member, "/home");
    for (const slug of member.slugs) await page(member, `/home?whose=car:${slug}`, RSC);
    log = [];
    await ahead(member);
    await quiet();
    for (const entry of log) if (part(entry.name) === "the page's frame") HYDRATE.add(entry.name);
  }
  stopIfFailed();

  for (const member of ONLY_LOAD ? [] : members) {
    const other = members.find((m) => m !== member) ?? member;
    const car = `/home?whose=car:${member.slugs[0]}`;
    console.log(`\n${member.label}: ${member.cars}`);

    const first = await alone(RUNS, () => page(member, "/home"));
    line("first wall: its parts here", ms(first.map((r) => r.parts)));
    line("first wall: all of the page", ms(first.map((r) => r.all)));
    line("first wall: calls", calls(first));
    shares(first.map((r) => tally(r.reads)));
    const fresh = await alone(RUNS, (i) => ((salt = `${Date.now().toString(36)}-${i}`), page(member, "/home")));
    salt = "warm";
    line("first wall, every photo signed for the first time", `${ms(fresh.map((r) => r.parts))}   ${SIGNED}; ${calls(fresh)}`);
    // Read ahead runs after the first wall is drawn, so a member's own never
    // meets it; another member's can.
    const beside = await alone(RUNS, async () => {
      const others = ahead(other);
      const got = await page(member, "/home");
      await others;
      return got;
    });
    line("first wall, while another member's read ahead runs", ms(beside.map((r) => r.parts)));

    const reads = await alone(RUNS, () => ahead(member));
    line(`read ahead: ${reads[0].walls?.length} walls, ${reads[0].cards} cards`, ms(reads.map((r) => r.all)));
    line("read ahead: calls", calls(reads));
    shares(reads.map((r) => tally(r.reads)));
    const cold = await alone(RUNS, (i) => ((salt = `${Date.now().toString(36)}-${i}`), ahead(member)));
    salt = "warm";
    line("read ahead, every photo signed for the first time", `${ms(cold.map((r) => r.all))}   ${SIGNED}; ${calls(cold)}`);
    shares(cold.map((r) => tally(r.reads)).map((t) => new Map([...t].filter(([key]) => key === "signing"))));
    const gz = { "accept-encoding": "gzip" };
    line("its size", `${((await ahead(member, { headers: gz })).bytes / 1024).toFixed(0)} KB compressed; first wall ${((await page(member, "/home", gz)).bytes / 1024).toFixed(0)} KB`);

    // A tap: the page's own request for a car's wall. In turn, so the
    // machine's mood is the same for each.
    const tapped = [];
    const taps = { alone: [], "as it gives up a read ahead just begun": [], "as it gives up one half way": [], "beside one that runs on (another tab)": [] };
    const half = median(reads.map((r) => r.all)) / 2;
    for (let i = 0; i < RUNS; i += 1) {
      for (const [how, wait] of [["alone", null], ["as it gives up a read ahead just begun", 5], ["as it gives up one half way", half], ["beside one that runs on (another tab)", 5]]) {
        const [tap] = await alone(1, async () => {
          const giveUp = new AbortController();
          const going = wait === null ? null : ahead(member, { signal: giveUp.signal }).catch(() => null);
          if (wait !== null) await new Promise((resolve) => setTimeout(resolve, wait));
          if (how.startsWith("as")) giveUp.abort();
          const got = await page(member, car, RSC);
          taps[how].push(got.all);
          await going;
          return got;
        });
        if (how === "alone") tapped.push(tap);
      }
    }
    line("tap on a car: calls", calls(tapped));
    for (const [how, times] of Object.entries(taps)) line(`tap on a car, ${how}`, ms(times));
  }

  // Many at once: that many read aheads kept going, and one member opening
  // Home and tapping a car through it. The bystander is the first member.
  const busiest = members.at(-1);
  for (const load of LOADS) {
    console.log(`\n${load} read aheads kept going (${busiest.label}):`);
    let going = true;
    const times = [];
    const loops = Array.from({ length: load }, async () => {
      while (going && !problems.length) {
        const { all } = await ahead(busiest);
        if (!problems.length) times.push(all);
      }
    });
    const opened = [];
    const tapped = [];
    try {
      for (let i = 0; i < RUNS; i += 1) {
        opened.push((await page(members[0], "/home")).parts);
        tapped.push((await page(members[0], `/home?whose=car:${members[0].slugs[0]}`, RSC)).all);
        stopIfFailed();
      }
    } finally {
      going = false;
      await Promise.allSettled(loops);
    }
    stopIfFailed();
    line(`first wall (${members[0].label})`, ms(opened));
    line(`tap on a car (${members[0].label})`, ms(tapped));
    line(`each read ahead (${times.length} of them)`, ms(times));
  }
} catch (error) {
  if (!(error instanceof Stopped)) fail(String(error?.stack ?? error));
} finally {
  over = true;
  app.kill();
  gateway.close();
  upstream.destroy();
  // The stand-in links and the limiter's counts this run left.
  psql("delete from private.photo_signatures where path like '%/perf-%'");
  psql("delete from public.rate_limits where key like '%:perf-%'");
}
if (/\[home\]|\[photos\]|⨯|Error:/.test(said)) fail(`the app reported an error:\n${said.slice(-1500)}`);
if (problems.length) {
  console.error(`\nThe measurement does not count:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
process.exit(0);
