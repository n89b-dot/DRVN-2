#!/usr/bin/env bash
# Home's wall (Tuner 5.2a, migration 20261216100000) at volume: the reads
# the wall makes, as a signed-in member with a garage, through a real
# PostgREST (times) and as the member's own database role (plans).
#
#   PARTS=2000000 bash scripts/perf/fresh-db.sh
#   API=http://127.0.0.1:55442 bash scripts/perf/wall-plans.sh
#
# Plans are of the query marketplace_query_sql writes, run as the member
# with row security on; times are medians of RUNS (default 3) after a warm
# up. OUT=<file> also writes "label<TAB>status<TAB>median ms". Throwaway
# databases only.
set -uo pipefail
API="${API:?Set API to the throwaway PostgREST, e.g. http://127.0.0.1:55442}"
case "$API" in http://127.0.0.1:5544[0-9]|http://localhost:5544[0-9]) ;; *) echo "Throwaway PostgREST only" >&2; exit 1 ;; esac
export PGPASSWORD="${PGPASSWORD:-postgres}" PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-55441}" PGUSER="${PGUSER:-supabase_admin}" PGDATABASE="${PGDATABASE:-postgres}"
case "$PGPORT" in 55441|55443|55445) ;; *) echo "Throwaway database only" >&2; exit 1 ;; esac
SECRET="${JWT_SECRET:-super-secret-jwt-token-with-at-least-32-characters-long}"
RUNS="${RUNS:-3}"
OUT="${OUT:-/dev/null}"
PLANS="${PLANS:-1}"
: > "$OUT"
q() { psql -Atqc "$1"; }

# A member with two or three cars, one of them the most common make and model
# (api-timings.sh's member), and the catalogue ids of that car.
MEMBER=$(q "select owner_id from public.cars group by owner_id having count(*) between 2 and 3 and bool_or(make = 'Make1' and model = 'Model1') order by owner_id limit 1")
CAR=$(q "select m.id || '-' || mo.id || ' ' || coalesce(c.year, 0) from public.cars c join public.catalog_makes m on m.name = c.make join public.catalog_models mo on mo.make_id = m.id and mo.name = c.model where c.owner_id = '$MEMBER' and c.make = 'Make1' and c.model = 'Model1' limit 1")
VEHICLE="${CAR% *}"; VYEAR="${CAR#* }"
# The seller with the most parts for sale: leaving them out is the costliest case.
BIG_SELLER=$(q "select seller_id from public.listings where status = 'active' group by 1 order by count(*) desc limit 1")
OWN=$(q "select count(*) from public.listings where status = 'active' and seller_id = '$MEMBER'")
echo "member $MEMBER: garage $(q "select string_agg(coalesce(year::text, '?') || ' ' || make || ' ' || model, ', ') from public.cars where owner_id = '$MEMBER'"), $OWN parts of their own for sale"
echo "one car: vehicle $VEHICLE, year $VYEAR. biggest seller: $(q "select count(*) from public.listings where status = 'active' and seller_id = '$BIG_SELLER'") parts"
echo "PostgREST's functions named marketplace_page: $(curl -s "$API/" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(Object.keys(j.paths).filter(p=>/^\/rpc\/marketplace_(page|count)$/.test(p)).map(p=>p+" ("+(j.paths[p].post.parameters[0].schema?.properties?Object.keys(j.paths[p].post.parameters[0].schema.properties).length:0)+" args)").join(", "))})' 2>/dev/null || echo unread)"

TOKEN=$(node -e 'const c=require("crypto");const b=s=>Buffer.from(JSON.stringify(s)).toString("base64url");const h=b({alg:"HS256",typ:"JWT"}),p=b({sub:process.argv[1],role:"authenticated",aud:"authenticated",exp:Math.floor(Date.now()/1e3)+86400});console.log(h+"."+p+"."+c.createHmac("sha256",process.argv[2]).update(h+"."+p).digest("base64url"))' "$MEMBER" "$SECRET")

one() { # path body -> "status seconds"
  curl -s -o /dev/null -w "%{http_code} %{time_total}" --max-time "${MAX_TIME:-60}" -X POST "$API$1" \
    -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d "$2"
}
t() { # label path json
  local label="$1" status times=() out i
  one "$2" "$3" >/dev/null
  for ((i = 0; i < RUNS; i++)); do
    out=$(one "$2" "$3"); status="${out%% *}"
    times+=("$(echo "${out##* } * 1000" | bc -l)")
  done
  local median; median=$(printf '%s\n' "${times[@]}" | sort -n | awk '{a[NR]=$1} END {printf "%.0f", a[int((NR+1)/2)]}')
  printf '%-64s %s %7s ms\n' "$label" "$status" "$median"
  printf '%s\t%s\t%s\n' "$label" "$status" "$median" >> "$OUT"
}

# The keyset position after the first page of a read, for page two.
after() { # json args for marketplace_page -> "published_at id" of its 24th row
  q "set role authenticated; select set_config('request.jwt.claims', '{\"sub\":\"$MEMBER\",\"role\":\"authenticated\"}', false);
     select published_at || '|' || id from public.marketplace_page($1) offset 23 limit 1;" | tail -1
}

# label | marketplace_page arguments (SQL named form) | the same as JSON
READS=(
  "tier 1: fits my garage, stated, not mine|p_fit => true, p_fit_via => 'stated', p_not_seller => '$MEMBER', p_limit => 24|{\"p_fit\":true,\"p_fit_via\":\"stated\",\"p_not_seller\":\"$MEMBER\",\"p_limit\":24}"
  "tier 2: fits my garage, source, not mine|p_fit => true, p_fit_via => 'source', p_not_seller => '$MEMBER', p_limit => 24|{\"p_fit\":true,\"p_fit_via\":\"source\",\"p_not_seller\":\"$MEMBER\",\"p_limit\":24}"
  "tier 3: newest, not mine|p_not_seller => '$MEMBER', p_limit => 24|{\"p_not_seller\":\"$MEMBER\",\"p_limit\":24}"
  "tier 1 in a category (engine)|p_fit => true, p_fit_via => 'stated', p_not_seller => '$MEMBER', p_category => 'engine', p_limit => 24|{\"p_fit\":true,\"p_fit_via\":\"stated\",\"p_not_seller\":\"$MEMBER\",\"p_category\":\"engine\",\"p_limit\":24}"
  "tier 2 in a subcategory (wheels)|p_fit => true, p_fit_via => 'source', p_not_seller => '$MEMBER', p_category => 'wheels-tires', p_subcategory => 'wheels', p_limit => 24|{\"p_fit\":true,\"p_fit_via\":\"source\",\"p_not_seller\":\"$MEMBER\",\"p_category\":\"wheels-tires\",\"p_subcategory\":\"wheels\",\"p_limit\":24}"
  "one car: stated, not mine|p_vehicle => '$VEHICLE', p_vyear => $VYEAR, p_fit_via => 'stated', p_not_seller => '$MEMBER', p_limit => 24|{\"p_vehicle\":\"$VEHICLE\",\"p_vyear\":$VYEAR,\"p_fit_via\":\"stated\",\"p_not_seller\":\"$MEMBER\",\"p_limit\":24}"
  "one car: source, not mine|p_vehicle => '$VEHICLE', p_vyear => $VYEAR, p_fit_via => 'source', p_not_seller => '$MEMBER', p_limit => 24|{\"p_vehicle\":\"$VEHICLE\",\"p_vyear\":$VYEAR,\"p_fit_via\":\"source\",\"p_not_seller\":\"$MEMBER\",\"p_limit\":24}"
  "one car: stated, in a category (engine)|p_vehicle => '$VEHICLE', p_vyear => $VYEAR, p_fit_via => 'stated', p_not_seller => '$MEMBER', p_category => 'engine', p_limit => 24|{\"p_vehicle\":\"$VEHICLE\",\"p_vyear\":$VYEAR,\"p_fit_via\":\"stated\",\"p_not_seller\":\"$MEMBER\",\"p_category\":\"engine\",\"p_limit\":24}"
  "leave out the biggest seller: newest|p_not_seller => '$BIG_SELLER', p_limit => 24|{\"p_not_seller\":\"$BIG_SELLER\",\"p_limit\":24}"
  "before: one car, no new arguments (today's Home)|p_vehicle => '$VEHICLE', p_vyear => $VYEAR, p_limit => 30|{\"p_vehicle\":\"$VEHICLE\",\"p_vyear\":$VYEAR,\"p_limit\":30}"
  "before: fits my garage, no new arguments|p_fit => true, p_limit => 24|{\"p_fit\":true,\"p_limit\":24}"
  "before: newest, no new arguments|p_limit => 24|{\"p_limit\":24}"
)
COUNTS=(
  "count, one car, not mine, cap 100|{\"p_vehicle\":\"$VEHICLE\",\"p_vyear\":$VYEAR,\"p_not_seller\":\"$MEMBER\",\"p_cap\":100}"
  "count, one car, engine, not mine, cap 100|{\"p_vehicle\":\"$VEHICLE\",\"p_vyear\":$VYEAR,\"p_not_seller\":\"$MEMBER\",\"p_category\":\"engine\",\"p_cap\":100}"
  "count, one car, stated, not mine, cap 100|{\"p_vehicle\":\"$VEHICLE\",\"p_vyear\":$VYEAR,\"p_fit_via\":\"stated\",\"p_not_seller\":\"$MEMBER\",\"p_cap\":100}"
  "before: count, one car, cap 100|{\"p_vehicle\":\"$VEHICLE\",\"p_vyear\":$VYEAR,\"p_cap\":100}"
)

echo
echo "== through PostgREST, as the member (median of $RUNS)"
for r in "${READS[@]}"; do
  IFS='|' read -r label sqlargs json <<< "$r"
  t "$label" /rpc/marketplace_page "$json"
  pos=$(after "$sqlargs")
  if [ -n "$pos" ]; then
    t "  page two" /rpc/marketplace_page "${json%\}},\"p_after_created\":\"${pos%%|*}\",\"p_after_id\":\"${pos#*|}\"}"
  fi
done
for r in "${COUNTS[@]}"; do
  IFS='|' read -r label json <<< "$r"
  t "$label" /rpc/marketplace_count "$json"
done

[ "$PLANS" = "1" ] || exit 0
echo
echo "== plans, as the member's own role (row security on)"
for r in "${READS[@]}"; do
  IFS='|' read -r label sqlargs json <<< "$r"
  echo
  echo "-- $label"
  psql -Atq -v ON_ERROR_STOP=1 <<SQL | grep -E "Execution Time|Planning Time|Index|Seq Scan|Limit|Nested|Hash|Sort|Buffers: shared" | head -"${PLAN_LINES:-14}"
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"$MEMBER","role":"authenticated"}', false) \\g /dev/null
select public.marketplace_query_sql('page', '', coalesce(a.c, ''), coalesce(a.s, ''), '', '', '', null, null,
  coalesce(a.v, ''), coalesce(a.y, 0), 0, 9999, coalesce(a.f, false), 'newest', null, null, null, false, 0, coalesce(a.l, 24), null, null,
  coalesce(a.via, ''), a.ns) as sql
from (select (j->>'p_category') c, (j->>'p_subcategory') s, (j->>'p_vehicle') v, (j->>'p_vyear')::int y, (j->>'p_fit')::boolean f,
             (j->>'p_limit')::int l, (j->>'p_fit_via') via, (j->>'p_not_seller')::uuid ns
      from (select '$json'::jsonb j) x) a \\gset
explain (analyze, buffers) :sql;
SQL
done
