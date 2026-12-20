#!/usr/bin/env bash
# Which kinds and part types have a part, for Home's bar to dim the rest: the
# three reads of migration 20261228090000, checked against the plain answer
# and timed through a real PostgREST. Throwaway databases only.
#
#   PARTS=2000000 bash scripts/perf/fresh-db.sh          # or a 2M database already made
#   bash scripts/perf/home-kinds.sh                      # PGPORT=55441, its PostgREST on the port after
#   DROP=1 bash scripts/perf/home-kinds.sh               # takes its member away again; DROP is 1 or not set
#   API= ...  same answers only, no timings (a database with no PostgREST)
#
# A database made before that migration is given it here.
#
# The plain answer is the same rules grouped over every part of the wall, as
# the database's owner: slow, and right. A read that differs fails the run, as
# does a walk that stopped early and says it is complete. Timings are medians
# of RUNS (15), in ms, with the slowest and the first HTTP call beside them.
# None is cold: the checks before have read the same pages. Every answer timed
# is checked against the plain one too; a wrong or refused one is not timed
# and fails the run. Run nothing else on the machine meanwhile.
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
RUNS="${RUNS:-15}" CAPS="${CAPS:-2000 5000 10000}" FOLLOWS="${FOLLOWS:-3 30 300}"
SECRET=super-secret-jwt-token-with-at-least-32-characters-long
q() { psql -v ON_ERROR_STOP=1 -Atqc "$1"; }
# A real project's sign-in factors are enums; only supabase/tests/ci_shim.sql
# has them as text.
[ "$(q "select (select atttypid::regtype::text from pg_attribute where attrelid = to_regclass('auth.mfa_factors') and attname = 'factor_type') = 'text'
  and exists (select 1 from public.profiles where username = 'perf_user_1' and avatar_url = 'https://example.test/a/1.jpg')")" = t ] ||
  { echo "This is not a database scripts/perf/fresh-db.sh made: nothing was written." >&2; exit 1; }
MEMBER=$(q "select md5('home-kinds')::uuid") || exit 1


if [ "${DROP:-}" = 1 ]; then
  q "delete from public.profiles where id = '$MEMBER'; delete from auth.users where id = '$MEMBER'"
  exit
fi

if [ "$(q "select to_regprocedure('public.home_car_kinds(text[],bigint,bigint,integer,integer)') is null")" = t ]; then
  psql -q -v ON_ERROR_STOP=1 -1 -f "$HERE/../../supabase/migrations/20261228090000_home_kinds_present.sql" || exit 1
  q "notify pgrst, 'reload schema'"
fi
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

TMP=$(mktemp -d) || exit 1 # a few small files, left for the system to clear
FAILED=0
LIVE="l.status = 'active' and l.seller_id not in (select rls_internal.suspended_profile_ids())"
TO_PAIRS="select distinct x.pair from found f cross join lateral (values (f.category || '/'), (f.category || '/' || f.subcategory)) x(pair) where x.pair = any(string_to_array('$PAIRS', ',')) order by 1"
# As the role asking: theirs and their claims, under row security.
as_role() { # role sql
  psql -v ON_ERROR_STOP=1 -Atq <<SQL
begin; set local role $1; set local statement_timeout = '600s';
set local request.jwt.claims = '{"sub":"$MEMBER","role":"$1"}';
set local request.jwt.claim.sub = '$MEMBER';
$2;
commit;
SQL
}
# An answer ({"kinds":[…],"complete":…}) against the plain one, of what was
# asked about: kinds a line in $TMP/got, whether it was complete in $TMP/whole.
judge() { # label truth-file asked answer
  node -e '
    const row = JSON.parse(process.argv[1]), asked = new Set(process.argv[2].split(","));
    const { kinds, complete } = Array.isArray(row) && typeof row[0] !== "object" ? { kinds: row, complete: true } : Array.isArray(row) ? row[0] ?? { kinds: [], complete: true } : row;
    const fs = require("fs");
    fs.writeFileSync(process.argv[3] + "/got", kinds.filter((k) => asked.has(k)).sort().map((k) => k + "\n").join(""));
    const truth = fs.readFileSync(process.argv[4], "utf8").split("\n").filter((k) => asked.has(k));
    const extra = kinds.filter((k) => asked.has(k) && !truth.includes(k)), missed = truth.filter((k) => !kinds.includes(k));
    fs.writeFileSync(process.argv[3] + "/whole", complete ? "" : `, stopped early, ${missed.length} with a part not seen`);
    // Stopped early: kinds not seen are said to be unknown, never empty.
    if (extra.length || (complete && missed.length)) { console.error(`  DIFFERS: ${process.argv[5]} (${extra.length} that are empty, ${missed.length} missed)`); process.exit(1); }
  ' "$4" "$3" "$TMP" "$2" "$1" || { FAILED=1; return 1; }
}
check() { # label truth-file asked role call
  local got; got=$(as_role "$4" "$5") || { echo "  FAILED: $1" >&2; FAILED=1; return; }
  judge "$1" "$2" "$3" "$got" && printf '  same  %-52s %s lit of %s%s\n' "$1" "$(grep -c . "$TMP/got")" "$(echo "$3" | tr ',' '\n' | grep -c .)" "$(cat "$TMP/whole")"
}
token_for() { node -e 'const c=require("crypto");const b=s=>Buffer.from(JSON.stringify(s)).toString("base64url");const h=b({alg:"HS256",typ:"JWT"}),p=b({sub:process.argv[1],role:process.argv[3],aud:"authenticated",exp:Math.floor(Date.now()/1e3)+86400});console.log(h+"."+p+"."+c.createHmac("sha256",process.argv[2]).update(h+"."+p).digest("base64url"))' "$MEMBER" "$SECRET" "$1"; }
ask() { curl -s -o "$TMP/r" -w "%{http_code} %{time_total}" --max-time 60 -X POST "$API/rpc/$2" -H "Authorization: Bearer $1" -H "Content-Type: application/json" -d "$3"; }
time_it() { # label truth-file asked role rpc body
  [ -n "$API" ] || return 0
  local out first="" ts=() r token
  token=$(token_for "$4")
  for ((r = 0; r <= RUNS; r++)); do
    out=$(ask "$token" "$5" "$6")
    if [ "${out%% *}" != 200 ]; then echo "  FAILED: $1 over HTTP answered ${out%% *}: $(head -c 160 "$TMP/r")" >&2; FAILED=1; return; fi
    judge "$1, over HTTP" "$2" "$3" "$(cat "$TMP/r")" || return
    if [ "$r" = 0 ]; then first=$(echo "${out##* } * 1000" | bc -l); else ts+=("$(echo "${out##* } * 1000" | bc -l)"); fi
  done
  printf '  %-58s %8.0f ms   (slowest %.0f, first HTTP call %.0f)\n' "$1" "$(printf '%s\n' "${ts[@]}" | sort -n | awk '{a[NR]=$1} END{print a[int((NR+1)/2)]}')" "$(printf '%s\n' "${ts[@]}" | sort -n | tail -1)" "$first"
}
arr() { echo "string_to_array('$1', ',')"; }
json() { echo "[\"${1//,/\",\"}\"]"; }
if [ -n "$API" ]; then # PostgREST knows the new functions
  MINE=$(token_for authenticated)
  for _ in $(seq 60); do [ "$(ask "$MINE" home_seller_kinds '{"p_sellers":[]}' | cut -d' ' -f1)" = 200 ] && break; sleep 1; done
  # One database behind both: a word just written here is read there.
  WORD="perf $(uuidgen)"
  q "update public.profiles set display_name = '$WORD' where id = '$MEMBER'"
  curl -s "$API/profiles?select=display_name&id=eq.$MEMBER" -H "Authorization: Bearer $MINE" | grep -qF "\"$WORD\"" ||
    { echo "The PostgREST at $API does not read the database on $PORT" >&2; exit 1; }
fi

echo; echo "All parts, signed out: the app's shared copy"
q "with found as (select distinct l.category, l.subcategory from public.listings l where $LIVE) $TO_PAIRS" > "$TMP/all"
check "the shop" "$TMP/all" "$PAIRS" anon "select json_build_object('kinds', public.home_shop_kinds($(arr "$PAIRS")), 'complete', true)"
time_it "the shop" "$TMP/all" "$PAIRS" anon home_shop_kinds "{\"p_kinds\":$(json "$PAIRS")}"
# What the app asks a car's walk about: only what the shop has.
SHOP=$(paste -sd, "$TMP/all")
[ -n "$SHOP" ] || { echo "No part is for sale here" >&2; exit 1; }

# The sellers followed: those with the most parts for sale, the hardest case,
# and as many with few. The app sends at most 300.
for n in $FOLLOWS; do
  for which in desc asc; do
    S=$(q "select string_agg(seller_id::text, ',') from (select l.seller_id from public.listings l where $LIVE group by 1 order by count(*) $which, 1 limit $n) s")
    label="$n sellers with the $([ $which = desc ] && echo most || echo fewest) parts"
    q "with found as (select distinct l.category, l.subcategory from public.listings l where $LIVE and l.seller_id = any('{$S}'::uuid[])) $TO_PAIRS" > "$TMP/fol"
    echo; echo "Following"
    check "$label" "$TMP/fol" "$PAIRS" authenticated "select json_build_object('kinds', public.home_seller_kinds('{$S}'::uuid[]), 'complete', true)"
    time_it "$label" "$TMP/fol" "$PAIRS" authenticated home_seller_kinds "{\"p_sellers\":$(json "$S")}"
  done
done

# The cars the catalogue knows: the commonest model (its busiest year, an old
# year, no year), a middling one, the rarest with a part, and one with none.
CARS=$(q "with f as materialized (select make_key, model_key, count(*) n from public.listing_vehicle_fit where model_key <> '' group by 1, 2),
  c as (select m.id mk, mo.id mo, m.name || ' ' || mo.name as name, lower(m.name) make_key, lower(mo.name) model_key, coalesce(f.n, 0) n
    from public.catalog_makes m join public.catalog_models mo on mo.make_id = m.id left join f on f.make_key = lower(m.name) and f.model_key = lower(mo.name)),
  r as (select *, row_number() over (order by n desc, mk, mo) rk, count(*) filter (where n > 0) over () total from c)
  select mk || '|' || mo || '|' || name || '|' || make_key || '|' || model_key || '|' || y || '|' || n from r cross join (values (2016), (1990), (0)) t(y)
  where rk = 1 or (y = 2016 and rk in (greatest(total / 2, 1), total, total + 1)) order by rk, y desc")
[ -n "$CARS" ] || { echo "The catalogue has no car a part fits" >&2; exit 1; }
while IFS='|' read -r mk mo name make model year rows; do
  echo; echo "Car: $name, $([ "$year" = 0 ] && echo no year || echo "$year") ($rows fit rows for the model)"
  YEARS=$([ "$year" = 0 ] && echo true || echo "v.years @> $year")
  q "with found as (select distinct l.category, l.subcategory from public.listing_vehicle_fit v join public.listings l on l.id = v.listing_id
      where v.make_key = \$k\$$make\$k\$ and v.model_key = \$k\$$model\$k\$ and $LIVE
        and case when v.via = 'stated' then $YEARS else not v.stated_also and v.car_public
          and (v.car_owner_id = v.seller_id or v.car_owner_id not in (select rls_internal.suspended_profile_ids())) end) $TO_PAIRS" > "$TMP/car"
  for cap in $CAPS; do
    for asked in "$SHOP" "$PAIRS"; do
      what="at most $cap rows, $([ "$asked" = "$SHOP" ] && echo "what the shop has" || echo "every kind there is")"
      [ "$asked" = "$PAIRS" ] && [ "$SHOP" = "$(echo "$PAIRS" | tr ',' '\n' | LC_ALL=C sort | paste -sd, -)" ] && continue
      check "$what" "$TMP/car" "$asked" authenticated "select row_to_json(k) from public.home_car_kinds($(arr "$asked"), $mk, $mo, $year, $cap) k"
      time_it "$what" "$TMP/car" "$asked" authenticated home_car_kinds "{\"p_kinds\":$(json "$asked"),\"p_make\":$mk,\"p_model\":$mo,\"p_year\":$year,\"p_rows\":$cap}"
    done
  done
done <<< "$CARS"

echo
[ "$FAILED" = 0 ] || { echo "One or more reads failed or differed: the run does not count." >&2; exit 1; }
echo "Every read gave the plain answer. DROP=1 takes the member away."
