#!/usr/bin/env bash
# "Fits my garage" and one vehicle walking the fit index (migration
# 20261224090000), at volume, through a real PostgREST, as members with 1 to
# 138 cars of the commonest models. Throwaway databases only.
#
#   PARTS=2000000 bash scripts/perf/fresh-db.sh
#   MODE=before API=http://127.0.0.1:55442 bash scripts/perf/fit-walk.sh   # answers kept
#   (apply supabase/migrations/20261224090000_marketplace_fit_walk.sql)
#   MODE=after  API=http://127.0.0.1:55442 bash scripts/perf/fit-walk.sh   # compared, then timed
#   MODE=times  ...                                                        # timings only
#
# Sameness: every page (skipped to, or walked to by position, forwards and
# back) must be the same parts in the same order as the answer kept before
# the migration (MODE=before), and as the same request with a price ceiling
# no part passes over (p_max_cents 2147483647), which keeps it on the old
# read. Answers other than 200 and a list fail the run. The members are made
# here (fitwalk-<n>, committed; their cars are the commonest models, about
# two cars in three a different model); the one-vehicle reads cover the
# commonest model, a middling one, the rarest with parts, and a make alone.
# Timings: medians of RUNS (5) after a warm-up, 13 rows (12 cards and one to
# know there is more), the member's own parts left out, as Home asks.
set -uo pipefail
API="${API:?Set API to the throwaway PostgREST, e.g. http://127.0.0.1:55442}"
case "$API" in http://127.0.0.1:5544[0-9]|http://localhost:5544[0-9]) ;; *) echo "Throwaway PostgREST only" >&2; exit 1 ;; esac
export PGPASSWORD="${PGPASSWORD:-postgres}" PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-55441}" PGUSER="${PGUSER:-supabase_admin}" PGDATABASE="${PGDATABASE:-postgres}"
case "$PGPORT" in 55441|55443|55445) ;; *) echo "Throwaway database only" >&2; exit 1 ;; esac
MODE="${MODE:-times}"
case "$MODE" in before|after|times) ;; *) echo "MODE is before, after or times" >&2; exit 1 ;; esac
SIZES="${SIZES:-1 2 3 6 12 30 138}"
RUNS="${RUNS:-5}"
OUT="${OUT:-scripts/perf/results/fit-walk}"
SECRET=super-secret-jwt-token-with-at-least-32-characters-long
mkdir -p "$OUT/before"
q() { psql -Atqc "$1"; }

# The members: fitwalk-<n> with n cars of the commonest models.
for n in $SIZES; do
  q "do \$\$
  declare m uuid := md5('fitwalk:$n')::uuid;
  begin
    if exists (select 1 from public.profiles where id = m) then return; end if;
    insert into auth.users(id, email) values (m, 'fitwalk-$n@drvn.test');
    insert into public.profiles(id, username) values (m, 'fitwalk_$n') on conflict (id) do nothing;
    insert into public.cars(owner_id, slug, make, model, year, is_public)
    select m, 'fitwalk-$n-' || i, p.make, p.model, 2024 - (i * 7) % 40, true
    from generate_series(0, $n - 1) i
    join (select make, model, row_number() over (order by count(*) desc, make, model) - 1 as rank
          from public.cars group by make, model) p on p.rank = (i * 2) / 3;
  end \$\$" >/dev/null || { echo "could not make member fitwalk-$n" >&2; exit 1; }
done

token() { node -e 'const c=require("crypto");const b=s=>Buffer.from(JSON.stringify(s)).toString("base64url");const h=b({alg:"HS256",typ:"JWT"}),p=b({sub:process.argv[1],role:"authenticated",aud:"authenticated",exp:Math.floor(Date.now()/1e3)+86400});console.log(h+"."+p+"."+c.createHmac("sha256",process.argv[2]).update(h+"."+p).digest("base64url"))' "$1" "$SECRET"; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
FAILED=0
# One page: the ids in order, one per line, or FAIL. No token: signed out.
page() { # token body
  local code auth=(); [ -n "$1" ] && auth=(-H "Authorization: Bearer $1")
  code=$(curl -s -o "$TMP/r" -w "%{http_code}" --max-time 120 -X POST "$API/rpc/marketplace_page" \
    ${auth[@]+"${auth[@]}"} -H "Content-Type: application/json" -d "$2")
  if [ "$code" != 200 ]; then echo "FAIL $code"; return; fi
  node -e 'const v=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));if(!Array.isArray(v))process.exit(1);for(const r of v)console.log(r.id+" "+r.published_at)' "$TMP/r" 2>/dev/null || echo "FAIL shape"
}
ms() { curl -s -o /dev/null -w "%{http_code} %{time_total}" --max-time 30 -X POST "$API/rpc/marketplace_page" -H "Authorization: Bearer $1" -H "Content-Type: application/json" -d "$2"; }
median() { sort -n | awk '{a[NR]=$1} END{print a[int((NR+1)/2)]}'; }

# What each member asks: its garage, by kind of fit, and its six newest
# cars one at a time. The vehicles for everyone: the commonest model, a
# middling one, the rarest with a part for sale, a make alone.
VEHICLES=$(q "with f as (select make_key, model_key, count(*) n from public.listing_vehicle_fit group by 1, 2),
  r as (select *, row_number() over (order by n desc) rk, count(*) over () total from f where model_key <> '')
  select m.id || '-' || mo.id || ' ' || r.n from r
  join public.catalog_makes m on lower(m.name) = r.make_key join public.catalog_models mo on mo.make_id = m.id and lower(mo.name) = r.model_key
  where rk in (1, total / 2, total) order by rk")
VEHICLES="$VEHICLES
$(q "select id || ' make' from public.catalog_makes where id = (select min(id) from public.catalog_makes where name like 'Make%')")"
echo "vehicles (catalogue id, fit rows):"; echo "$VEHICLES" | sed 's/^/  /'

# Sameness: one request, by skipping and by position, against the kept
# answer and against the old read. The old read of a garage of more than
# OLD_UPTO cars (12) can take minutes a page, so there only the kept answer,
# which is the old function's own, is compared.
SAME=0
A=""
one() { # label key token body old?
  local label="$1" key="$2" tok="$3" body="$4" old=""
  if [ "$MODE" = before ] && [ -s "$OUT/before/$key" ]; then A=$(cat "$OUT/before/$key"); [ "$A" = "-" ] && A=""; SAME=$((SAME + 1)); return; fi
  A=$(page "$tok" "$body")
  if [[ "$A" == FAIL* ]]; then echo "  FAILED: $label answered $A" >&2; FAILED=1; A=""; return; fi
  if [ "$MODE" = before ]; then printf '%s\n' "${A:--}" > "$OUT/before/$key"; SAME=$((SAME + 1)); return; fi
  if [ "${5:-}" = old ]; then
    old=$(page "$tok" "${body%\}},\"p_max_cents\":2147483647}")
    if [[ "$old" == FAIL* ]]; then echo "  FAILED: the old read of $label answered $old" >&2; FAILED=1; return; fi
    if [ "$A" != "$old" ]; then echo "  DIFFERS: $label from the old read ($(echo "$A" | grep -c .) vs $(echo "$old" | grep -c .) rows)" >&2; FAILED=1; return; fi
  fi
  if [ ! -f "$OUT/before/$key" ]; then echo "  no kept answer for $label" >&2; FAILED=1; return; fi
  local kept; kept=$(cat "$OUT/before/$key"); [ "$kept" = "-" ] && kept=""
  if [ "$A" != "$kept" ]; then echo "  DIFFERS: $label from the answer before the migration" >&2; FAILED=1; return; fi
  SAME=$((SAME + 1))
}
same() { # label token body [cars]
  local label="$1" tok="$2" body="${3%\}}" key old=old; key=$(echo "$label" | tr -c 'a-zA-Z0-9\n' '_')
  [ "${4:-0}" -gt "${OLD_UPTO:-12}" ] && old=""
  local off
  for off in 0 13; do one "$label offset $off" "$key-o$off" "$tok" "$body,\"p_limit\":13,\"p_offset\":$off}" $old; done
  # Three pages forward by position, then one back.
  local after="" back="" i last
  for i in 1 2 3; do
    one "$label position $i" "$key-p$i" "$tok" "$body,\"p_limit\":13$after}" $old
    [ -z "$A" ] && break
    last=$(echo "$A" | tail -1)
    after=",\"p_after_id\":\"${last%% *}\",\"p_after_created\":\"${last#* }\""
    [ "$i" = 2 ] && back="$after"
  done
  [ -n "$back" ] && one "$label back" "$key-back" "$tok" "$body,\"p_limit\":13$back,\"p_before\":true}" $old
}

if [ "$MODE" != times ]; then
  echo; echo "Sameness ($MODE):"
  ROWS=0
  for n in $SIZES; do
    m=$(q "select md5('fitwalk:$n')::uuid"); tok=$(token "$m")
    for via in stated source ""; do
      same "garage $n via ${via:-either}" "$tok" "{\"p_fit\":true,\"p_fit_via\":\"$via\",\"p_not_seller\":\"$m\"}" "$n"
    done
    if [ "$n" = 6 ] || [ "$n" = 138 ]; then
      while read -r car; do
        [ -n "$car" ] || continue
        v="${car% *}"; y="${car#* }"
        for via in stated source ""; do
          same "member $n car $v $y via ${via:-either}" "$tok" "{\"p_vehicle\":\"$v\",\"p_vyear\":$y,\"p_fit_via\":\"$via\",\"p_not_seller\":\"$m\"}"
        done
      done < <(q "select m.id || '-' || mo.id || ' ' || coalesce(c.year, 0) from (select * from public.cars where owner_id = '$m' order by slug limit 6) c
                  join public.catalog_makes m on m.name = c.make join public.catalog_models mo on mo.make_id = m.id and mo.name = c.model")
    fi
  done
  tok6=$(token "$(q "select md5('fitwalk:6')::uuid")")
  while read -r v rest; do
    [ -n "$v" ] || continue
    for y in 0 2016 1990; do
      for via in stated source ""; do
        same "vehicle $v $y via ${via:-either}" "$tok6" "{\"p_vehicle\":\"$v\",\"p_vyear\":$y,\"p_fit_via\":\"$via\"}"
        same "signed out vehicle $v $y via ${via:-either}" "" "{\"p_vehicle\":\"$v\",\"p_vyear\":$y,\"p_fit_via\":\"$via\"}"
      done
    done
  done <<< "$VEHICLES"
  echo "  $SAME pages $( [ "$MODE" = before ] && echo kept || echo 'the same as before and as the old read')"
fi

if [ "$MODE" != before ]; then
  echo; echo "Fits my garage, 13 rows, median of $RUNS after a warm-up (ms):"
  printf '  %-6s %10s %10s %10s\n' cars stated source either
  for n in $SIZES; do
    m=$(q "select md5('fitwalk:$n')::uuid"); tok=$(token "$m"); line=""
    for via in stated source ""; do
      body="{\"p_fit\":true,\"p_fit_via\":\"$via\",\"p_not_seller\":\"$m\",\"p_limit\":13}"
      ms "$tok" "$body" >/dev/null; ts=(); st=200
      for ((r=0;r<RUNS;r++)); do out=$(ms "$tok" "$body"); [ "${out%% *}" = 200 ] || st="${out%% *}"; ts+=("$(echo "${out##* } * 1000" | bc -l)"); done
      [ "$st" = 200 ] || { echo "  FAILED: $n cars via ${via:-either} answered $st" >&2; FAILED=1; }
      line="$line $(printf '%10.0f' "$(printf '%s\n' "${ts[@]}" | median)")"
    done
    printf '  %-6s%s\n' "$n" "$line"
  done
  echo; echo "One vehicle, 13 rows, signed in (ms):"
  tok=$(token "$(q "select md5('fitwalk:6')::uuid")")
  while read -r v rows; do
    [ -n "$v" ] || continue
    for y in 0 2016; do
      line=""
      for via in stated source; do
        body="{\"p_vehicle\":\"$v\",\"p_vyear\":$y,\"p_fit_via\":\"$via\",\"p_limit\":13}"
        ms "$tok" "$body" >/dev/null; ts=()
        for ((r=0;r<RUNS;r++)); do out=$(ms "$tok" "$body"); [ "${out%% *}" = 200 ] || { echo "  FAILED: $v answered ${out%% *}" >&2; FAILED=1; }; ts+=("$(echo "${out##* } * 1000" | bc -l)"); done
        line="$line $via $(printf '%.0f' "$(printf '%s\n' "${ts[@]}" | median)")"
      done
      echo "  $v ($rows) year $y:$line"
    done
  done <<< "$VEHICLES"
fi
[ "$FAILED" = 0 ] || { echo "One or more reads failed or differed: the run does not count." >&2; exit 1; }
