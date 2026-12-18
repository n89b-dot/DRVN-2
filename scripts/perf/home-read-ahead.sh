#!/usr/bin/env bash
# Home's read ahead at volume (docs/plans/2026-12-home-narrows-in-place.md,
# step 1): every wall the band offers, 12 cards each, as one signed-in member,
# through a real PostgREST. Each read alone, then all at once.
#
# A database comparison only: it is the reads' cost in Postgres and
# PostgREST, not the Home request (cars, follows, filling in cards, marks,
# fit evidence, photo signing), which the plan's second benchmark measures.
# Every answer is checked: a status other than 200, or an answer that is
# not the shape asked for, fails the run. Throwaway databases only.
#
#   PARTS=2000000 bash scripts/perf/fresh-db.sh
#   API=http://127.0.0.1:55442 bash scripts/perf/home-read-ahead.sh
#   MEMBER_ID=<uuid> ...   a chosen member; otherwise the one whose six
#                          newest cars are the most popular models
set -uo pipefail
API="${API:?Set API to the throwaway PostgREST, e.g. http://127.0.0.1:55442}"
case "$API" in http://127.0.0.1:5544[0-9]|http://localhost:5544[0-9]) ;; *) echo "Throwaway PostgREST only" >&2; exit 1 ;; esac
export PGPASSWORD="${PGPASSWORD:-postgres}" PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-55441}" PGUSER="${PGUSER:-supabase_admin}" PGDATABASE="${PGDATABASE:-postgres}"
case "$PGPORT" in 55441|55443|55445) ;; *) echo "Throwaway database only" >&2; exit 1 ;; esac
SECRET=super-secret-jwt-token-with-at-least-32-characters-long
RUNS="${RUNS:-5}"
q() { psql -Atqc "$1"; }
# The costliest member: the most cars (up to six), the most popular models.
MEMBER=${MEMBER_ID:-}; [ -n "$MEMBER" ] || MEMBER=$(q "with pop as (select make, model, count(*) n from public.cars group by 1,2)
  select c.owner_id from public.cars c join pop using (make, model)
  group by 1 order by least(count(*),6) desc, sum(pop.n) desc limit 1")
echo "member $MEMBER: $(q "select count(*) from public.cars where owner_id='$MEMBER'") cars: $(q "select string_agg(coalesce(year::text,'?')||' '||make||' '||model, ', ') from (select * from public.cars where owner_id='$MEMBER' order by created_at desc limit 6) c")"
echo "follows: $(q "select count(*) from public.follows where follower_id='$MEMBER'" 2>/dev/null || echo '?')"
CARS=(); while IFS= read -r line; do [ -n "$line" ] && CARS+=("$line"); done < <(q "select m.id || '-' || mo.id || ' ' || coalesce(c.year, 0) from (select * from public.cars where owner_id = '$MEMBER' order by created_at desc limit 6) c join public.catalog_makes m on m.name = c.make join public.catalog_models mo on mo.make_id = m.id and mo.name = c.model")
echo "cars with catalogue ids: ${#CARS[@]}"
TOKEN=$(node -e 'const c=require("crypto");const b=s=>Buffer.from(JSON.stringify(s)).toString("base64url");const h=b({alg:"HS256",typ:"JWT"}),p=b({sub:process.argv[1],role:"authenticated",aud:"authenticated",exp:Math.floor(Date.now()/1e3)+86400});console.log(h+"."+p+"."+c.createHmac("sha256",process.argv[2]).update(h+"."+p).digest("base64url"))' "$MEMBER" "$SECRET")
L=13 # 12 cards and one to know there is more
BODIES=()
LABELS=()
add() { LABELS+=("$1"); BODIES+=("$2|$3"); }
add "all: fits my garage, stated" /rpc/marketplace_page "{\"p_fit\":true,\"p_fit_via\":\"stated\",\"p_not_seller\":\"$MEMBER\",\"p_limit\":$L}"
add "all: fits my garage, source" /rpc/marketplace_page "{\"p_fit\":true,\"p_fit_via\":\"source\",\"p_not_seller\":\"$MEMBER\",\"p_limit\":$L}"
add "all: newest" /rpc/marketplace_page "{\"p_not_seller\":\"$MEMBER\",\"p_limit\":$L}"
i=0
for car in "${CARS[@]}"; do
  i=$((i+1)); v="${car% *}"; y="${car#* }"
  add "car $i: stated" /rpc/marketplace_page "{\"p_vehicle\":\"$v\",\"p_vyear\":$y,\"p_fit_via\":\"stated\",\"p_not_seller\":\"$MEMBER\",\"p_limit\":$L}"
  add "car $i: source" /rpc/marketplace_page "{\"p_vehicle\":\"$v\",\"p_vyear\":$y,\"p_fit_via\":\"source\",\"p_not_seller\":\"$MEMBER\",\"p_limit\":$L}"
  add "car $i: count, cap 100" /rpc/marketplace_count "{\"p_vehicle\":\"$v\",\"p_vyear\":$y,\"p_not_seller\":\"$MEMBER\",\"p_cap\":100}"
done
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
FAILED=0
# One read: its status and time, its answer kept to be checked.
one() { curl -s -o "$OUT/$3" -w "%{http_code} %{time_total}" --max-time 30 -X POST "$API$1" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d "$2"; }
# A page is a list of rows; a count is a number. Anything else fails the run.
check() {
  local path="$1" status="$2" file="$3" label="$4" want=array
  [ "$path" = /rpc/marketplace_count ] && want=number
  if [ "$status" != 200 ] || ! node -e 'const v=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit((process.argv[2]==="array"?Array.isArray(v):typeof v==="number")?0:1)' "$file" "$want" 2>/dev/null; then
    echo "  FAILED: $label answered $status, not a $want" >&2; FAILED=1
  fi
}
echo; echo "Each read alone (median of $RUNS after a warm-up):"
for k in "${!LABELS[@]}"; do
  path="${BODIES[$k]%%|*}"; body="${BODIES[$k]#*|}"
  out=$(one "$path" "$body" "warm-$k"); check "$path" "${out%% *}" "$OUT/warm-$k" "${LABELS[$k]}"; ts=(); st=
  for ((r=0;r<RUNS;r++)); do out=$(one "$path" "$body" "alone-$k-$r"); st="${out%% *}"; check "$path" "$st" "$OUT/alone-$k-$r" "${LABELS[$k]}"; ts+=("$(echo "${out##* } * 1000" | bc -l)"); done
  printf '  %-34s %s %6.0f ms  (max %6.0f)\n' "${LABELS[$k]}" "$st" "$(printf '%s\n' "${ts[@]}" | sort -n | awk '{a[NR]=$1} END{print a[int((NR+1)/2)]}')" "$(printf '%s\n' "${ts[@]}" | sort -n | tail -1)"
done
echo; echo "All of them at once (${#LABELS[@]} reads; the database's share only):"
for ((r=0;r<RUNS;r++)); do
  s=$(node -e 'console.log(Date.now())')
  for k in "${!LABELS[@]}"; do path="${BODIES[$k]%%|*}"; body="${BODIES[$k]#*|}"; one "$path" "$body" "par-$r-$k" > "$OUT/par-$r-$k.status" & done; wait
  e=$(node -e 'console.log(Date.now())'); echo "  run $((r+1)): $((e-s)) ms"
  for k in "${!LABELS[@]}"; do st=$(cut -d' ' -f1 < "$OUT/par-$r-$k.status"); check "${BODIES[$k]%%|*}" "$st" "$OUT/par-$r-$k" "${LABELS[$k]} (at once)"; done
done
[ "$FAILED" = 0 ] || { echo "One or more reads failed: the measurement does not count." >&2; exit 1; }
