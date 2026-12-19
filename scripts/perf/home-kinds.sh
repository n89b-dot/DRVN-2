#!/usr/bin/env bash
# Which kinds and part types have a part, for Home's bar to dim the rest:
# the candidate reads in home-kinds.sql, checked against the plain answer
# and timed through a real PostgREST. Throwaway databases only.
#
#   PARTS=2000000 bash scripts/perf/fresh-db.sh          # or a 2M database already made
#   bash scripts/perf/home-kinds.sh                      # PGPORT=55441, its PostgREST on the port after
#   DROP=1 bash scripts/perf/home-kinds.sh               # takes it all away again; DROP is 1 or not set
#   API= ...  same answers only, no timings (a database with no PostgREST)
#   BUILD=off ...  keeps the copy of the fit rows made by an earlier run
#
# The plain answer is the same rules grouped over every part of the wall, as
# the database's owner: slow, and right. Any candidate that differs fails the
# run, as does a capped walk that says a pair is empty without having looked.
# Timings are medians of RUNS (5), in ms, with the first HTTP call beside
# them. None is cold: the checks before have read the same pages. Every
# answer timed is checked against the plain one too; a wrong or refused one
# is not timed and fails the run. Run nothing else on the machine meanwhile.
#
# Before its first write it looks for what only a throwaway has (the shim for
# the bare image, the seed's first member), and it talks to this machine
# only: every Postgres setting in the shell's environment is dropped.
set -uo pipefail
PORT="${PGPORT:-55441}"
case "$PORT" in 55441|55443) ;; *) echo "Throwaway database only: 55441 or 55443" >&2; exit 1 ;; esac
PAIR="http://127.0.0.1:$((PORT + 1))" # fresh-db.sh puts a database's PostgREST on the port after its own
API="${API-$PAIR}"
case "$API" in ""|"$PAIR") ;; *) echo "The database on $PORT has its PostgREST at $PAIR, not $API" >&2; exit 1 ;; esac
case "${DROP-unset}" in unset|1) ;; *) echo "DROP is 1 or not set, not '$DROP'" >&2; exit 1 ;; esac
for name in $(env | sed -n 's/^\(PG[A-Z0-9_]*\)=.*/\1/p') DATABASE_URL; do unset "$name"; done
export PGPASSWORD=postgres
psql() { command psql -X -h 127.0.0.1 -p "$PORT" -U supabase_admin -d postgres "$@"; }
HERE="$(cd "$(dirname "$0")" && pwd)"
RUNS="${RUNS:-5}" CAPS="${CAPS:-500 2000 10000}" FOLLOWS="${FOLLOWS:-3 30 300}" ALL_CAP=100000000
SECRET=super-secret-jwt-token-with-at-least-32-characters-long
q() { psql -v ON_ERROR_STOP=1 -Atqc "$1"; }
# A real project's sign-in factors are enums; only supabase/tests/ci_shim.sql
# has them as text.
[ "$(q "select (select atttypid::regtype::text from pg_attribute where attrelid = to_regclass('auth.mfa_factors') and attname = 'factor_type') = 'text'
  and exists (select 1 from public.profiles where username = 'perf_user_1' and avatar_url = 'https://example.test/a/1.jpg')")" = t ] ||
  { echo "This is not a database scripts/perf/fresh-db.sh made: nothing was written." >&2; exit 1; }
MEMBER=$(q "select md5('home-kinds')::uuid") || exit 1

if [ "${DROP:-}" = 1 ]; then
  q "drop function if exists public.perf_kinds_all(text[], uuid[]), public.perf_kinds_sellers(uuid[]),
       public.perf_kinds_car_walk(text[], text, text, integer, integer), public.perf_kinds_car_probe(text[], text, text, integer);
     drop table if exists public.perf_fit_kinds;
     delete from public.profiles where id = '$MEMBER'; delete from auth.users where id = '$MEMBER';"
  exit
fi

psql -q -v build="${BUILD:-on}" -f "$HERE/home-kinds.sql" || exit 1
q "insert into auth.users(id, email) values ('$MEMBER', 'home-kinds@drvn.test') on conflict do nothing;
   insert into public.profiles(id, username) values ('$MEMBER', 'home_kinds') on conflict (id) do nothing" || exit 1

# The app's own kinds and part types, read from its taxonomy; `kind/` is the
# kind whatever the type. The seed has no part in some of them, so a whole
# walk never stops early: its worst case. SEEDED is only those it has.
PAIRS=$(node -e '
  const s = require("fs").readFileSync(process.argv[1], "utf8");
  let cat = null; const out = [];
  for (const m of s.matchAll(/^( {4}| {6}\{ )slug: "([a-z0-9-]+)"/gm)) { if (m[1].length === 4) { cat = m[2]; out.push(cat + "/"); } else out.push(cat + "/" + m[2]); }
  if (out.length < 30) { console.error("taxonomy.ts is not laid out as expected"); process.exit(1); }
  console.log(out.join(","));' "$HERE/../../src/lib/marketplace/taxonomy.ts") || exit 1
SEEDED=$(q "select string_agg(distinct x.pair, ',') from (select distinct category, subcategory from public.listings where status = 'active') l
  cross join lateral (values (l.category || '/'), (l.category || '/' || l.subcategory)) x(pair) where x.pair = any(string_to_array('$PAIRS', ','))")

TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
FAILED=0
LIVE="l.status = 'active' and l.seller_id <> '$MEMBER' and l.seller_id not in (select rls_internal.suspended_profile_ids())"
TO_PAIRS="select distinct x.pair from found f cross join lateral (values (f.category || '/'), (f.category || '/' || f.subcategory)) x(pair) where x.pair = any(string_to_array('$PAIRS', ',')) order by 1"
# As the member: their role and claims, under row security.
as_member() {
  psql -v ON_ERROR_STOP=1 -Atq <<SQL
begin; set local role authenticated; set local statement_timeout = '600s';
set local request.jwt.claims = '{"sub":"$MEMBER","role":"authenticated"}';
set local request.jwt.claim.sub = '$MEMBER';
$1;
commit;
SQL
}
# An answer ("pair t|f" a line, "-" for none) against the plain one.
judge() { # label truth-file answer
  local got="$3"
  echo "$got" | grep -v '^- ' | cut -d' ' -f1 | grep . | LC_ALL=C sort > "$TMP/got"
  LC_ALL=C sort "$2" > "$TMP/want"
  local extra missing; extra=$(comm -23 "$TMP/got" "$TMP/want" | grep -c .); missing=$(comm -13 "$TMP/got" "$TMP/want" | grep -c .)
  # Stopped early: pairs not seen are said to be unknown, never empty.
  if [ "$extra" != 0 ] || { [ "$missing" != 0 ] && ! echo "$got" | grep -q ' f'; }; then
    echo "  DIFFERS: $1 ($extra that are empty, $missing missed)" >&2; FAILED=1; return 1
  fi
}
check() { # label truth-file call
  local got; got=$(as_member "select coalesce(pair, '-') || ' ' || complete from $3") || { echo "  FAILED: $1" >&2; FAILED=1; return; }
  if judge "$1" "$2" "$got"; then printf '  same  %-58s %s lit of %s%s\n' "$1" "$(grep -c . "$TMP/got")" "$(echo "$PAIRS" | tr ',' '\n' | grep -c .)" "$(echo "$got" | grep -q ' f' && echo ', stopped early')"; fi
}
TOKEN=$(node -e 'const c=require("crypto");const b=s=>Buffer.from(JSON.stringify(s)).toString("base64url");const h=b({alg:"HS256",typ:"JWT"}),p=b({sub:process.argv[1],role:"authenticated",aud:"authenticated",exp:Math.floor(Date.now()/1e3)+86400});console.log(h+"."+p+"."+c.createHmac("sha256",process.argv[2]).update(h+"."+p).digest("base64url"))' "$MEMBER" "$SECRET")
ask() { curl -s -o "$TMP/r" -w "%{http_code} %{time_total}" --max-time 60 -X POST "$API/rpc/$1" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d "$2"; }
# The answer just timed, as judge reads it: only the kinds the app knows (the
# followed sellers' read gives every kind their parts have).
answered() { node -e '
  const known = new Set(process.argv[2].split(","));
  for (const row of JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")))
    if (row.pair === null || known.has(row.pair)) console.log((row.pair ?? "-") + " " + (row.complete ? "t" : "f"));' "$TMP/r" "$PAIRS"; }
time_it() { # label truth-file rpc body
  [ -n "$API" ] || return 0
  local out first="" ts=() r got
  for ((r = 0; r <= RUNS; r++)); do
    out=$(ask "$3" "$4")
    if [ "${out%% *}" != 200 ]; then echo "  FAILED: $1 over HTTP answered ${out%% *}: $(head -c 160 "$TMP/r")" >&2; FAILED=1; return; fi
    got=$(answered) || { echo "  FAILED: $1 over HTTP is not a list of kinds" >&2; FAILED=1; return; }
    judge "$1, over HTTP" "$2" "$got" || return
    if [ "$r" = 0 ]; then first=$(echo "${out##* } * 1000" | bc -l); else ts+=("$(echo "${out##* } * 1000" | bc -l)"); fi
  done
  printf '  %-58s %8.0f   (first HTTP call %.0f)\n' "$1" "$(printf '%s\n' "${ts[@]}" | sort -n | awk '{a[NR]=$1} END{print a[int((NR+1)/2)]}')" "$first"
}
arr() { echo "string_to_array('$1', ',')"; }
json() { echo "[\"${1//,/\",\"}\"]"; }
if [ -n "$API" ]; then # PostgREST knows the new functions
  for _ in $(seq 60); do [ "$(ask perf_kinds_sellers '{"p_sellers":[]}' | cut -d' ' -f1)" = 200 ] && break; sleep 1; done
  # One database behind both: a word just written here is read there.
  WORD="perf $(uuidgen)"
  q "update public.profiles set display_name = '$WORD' where id = '$MEMBER'"
  curl -s "$API/profiles?select=display_name&id=eq.$MEMBER" -H "Authorization: Bearer $TOKEN" | grep -qF "\"$WORD\"" ||
    { echo "The PostgREST at $API does not read the database on $PORT" >&2; exit 1; }
fi

echo; echo "All parts"
q "with found as (select distinct l.category, l.subcategory from public.listings l where $LIVE) $TO_PAIRS" > "$TMP/all"
check "a probe per pair" "$TMP/all" "public.perf_kinds_all($(arr "$PAIRS"))"
time_it "a probe per pair" "$TMP/all" perf_kinds_all "{\"p_pairs\":$(json "$PAIRS")}"

# The sellers followed: those with the most parts for sale, the hardest case
# for reading them all, and as many with few.
for n in $FOLLOWS; do
  for which in desc asc; do
    S=$(q "select string_agg(seller_id::text, ',') from (select l.seller_id from public.listings l where $LIVE group by 1 order by count(*) $which, 1 limit $n) s")
    label="$n sellers with the $([ $which = desc ] && echo most || echo fewest) parts"
    echo; echo "Following $label"
    q "with found as (select distinct l.category, l.subcategory from public.listings l where $LIVE and l.seller_id = any('{$S}'::uuid[])) $TO_PAIRS" > "$TMP/fol"
    check "their parts, grouped" "$TMP/fol" "public.perf_kinds_sellers('{$S}'::uuid[]) where pair = any($(arr "$PAIRS"))"
    check "a probe per pair" "$TMP/fol" "public.perf_kinds_all($(arr "$PAIRS"), '{$S}'::uuid[])"
    time_it "their parts, grouped" "$TMP/fol" perf_kinds_sellers "{\"p_sellers\":$(json "$S")}"
    time_it "a probe per pair" "$TMP/fol" perf_kinds_all "{\"p_pairs\":$(json "$PAIRS"),\"p_sellers\":$(json "$S")}"
  done
done

# The cars: the commonest model (its busiest year, an old year, no year), a
# middling one, the rarest with a part, and one nothing is listed for.
CARS=$(q "with f as materialized (select make_key, model_key, count(*) n from public.listing_vehicle_fit where model_key <> '' group by 1, 2),
  r as (select *, row_number() over (order by n desc, make_key, model_key) rk, count(*) over () total from f)
  select make_key || '|' || model_key || '|' || y || '|' || n from r cross join (values (2016), (1990), (0)) t(y)
  where rk = 1 or (y = 2016 and rk in (greatest(total / 2, 1), total)) order by rk, y desc")
CARS="$CARS
nomake|nomodel|2016|0"
while IFS='|' read -r make model year rows; do
  [ -n "$make" ] || continue
  echo; echo "Car: $make $model, year $year ($rows fit rows for the model)"
  YEARS=$([ "$year" = 0 ] && echo true || echo "v.years @> $year")
  q "with found as (select distinct l.category, l.subcategory from public.listing_vehicle_fit v join public.listings l on l.id = v.listing_id
      where v.make_key = '$make' and v.model_key = '$model' and $LIVE
        and case when v.via = 'stated' then $YEARS else not v.stated_also and v.car_public
          and (v.car_owner_id = v.seller_id or v.car_owner_id not in (select rls_internal.suspended_profile_ids())) end) $TO_PAIRS" > "$TMP/car"
  C="'$make', '$model', $year"; J="\"p_make\":\"$make\",\"p_model\":\"$model\",\"p_year\":$year"
  check "a probe per pair, kinds on the fit rows" "$TMP/car" "public.perf_kinds_car_probe($(arr "$PAIRS"), $C)"
  for cap in $CAPS $ALL_CAP; do
    name=$([ "$cap" = $ALL_CAP ] && echo "all its parts" || echo "at most $cap parts")
    check "walk, $name" "$TMP/car" "public.perf_kinds_car_walk($(arr "$PAIRS"), $C, $cap)"
  done
  time_it "a probe per pair, kinds on the fit rows" "$TMP/car" perf_kinds_car_probe "{\"p_pairs\":$(json "$PAIRS"),$J}"
  for cap in $CAPS; do
    time_it "walk, at most $cap parts" "$TMP/car" perf_kinds_car_walk "{\"p_pairs\":$(json "$PAIRS"),$J,\"p_cap\":$cap}"
    [ -n "$SEEDED" ] && time_it "walk, at most $cap parts, can stop once all are seen" "$TMP/car" perf_kinds_car_walk "{\"p_pairs\":$(json "$SEEDED"),$J,\"p_cap\":$cap}"
  done
done <<< "$CARS"

echo
[ "$FAILED" = 0 ] || { echo "One or more reads failed or differed: the run does not count." >&2; exit 1; }
echo "Every candidate gave the plain answer. DROP=1 takes the candidates away."
