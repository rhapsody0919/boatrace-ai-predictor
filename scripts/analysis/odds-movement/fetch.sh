#!/bin/bash
# オッズの動きの検証の材料を、読み取り専用ロールで4日ずつ取る（レースの無い夜から8時まで）。
#   RO_ENV=<ro-db.env のパス> bash scripts/analysis/odds-movement/fetch.sh 2026-09-21 2027-01-01
# 3連単120通りは DB の中で艇ごとの 1/オッズ の和（1着 a・2着 b・3着以内 c）にして取り出す。出力は work/（git に入れない）
set -euo pipefail
OUT=data/analysis/odds-movement/work; mkdir -p "$OUT"
FROM=$1; TO=$2
q() {
  [ -s "$OUT/$2" ] && return
  node --env-file="$RO_ENV" scripts/db/ro-query.js --json --limit 5000 "$1" > "$OUT/tmp" && mv "$OUT/tmp" "$OUT/$2"
  sleep 3
}
arr() { # $1 = 艇番 B を含む like の形
  local o=""; for b in 1 2 3 4 5 6; do o="$o${o:+,}coalesce(round(1e5*sum(1/v) filter (where k like '${1//B/$b}')),0)"; done
  echo "array_to_string(array[$o],',')"
}
SUMS="lateral (select count(*) n, $(arr 'B-%') a, $(arr '_-B-%') b, $(arr '%B%') c from (select key k, nullif(value,'')::float8 v from jsonb_each_text(o.trifecta_all)) z where v>0) t"
s=$FROM
while [[ "$s" < "$TO" ]]; do
  e=$(date -j -v+4d -f %Y-%m-%d "$s" +%Y-%m-%d); [[ "$e" > "$TO" ]] && e=$TO
  IN="race_id>='$s' and g.race_id<'$e'"
  q "select o.race_id r, o.window_min w, t.* from race_odds o join races g using(race_id), $SUMS where g.$IN and o.window_min is not null and o.trifecta_all is not null" "win-$s.json"
  q "select o.race_id r, 99 w, t.* from race_odds_final o join races g using(race_id), $SUMS where g.$IN and o.trifecta_all is not null" "fin-$s.json"
  # 取得の秒（今の締切から）と、3連単120通りのオッズ（組のキーの順。combos.py が使う）
  SEC="round(extract(epoch from (o.captured_at-((g.race_date+g.start_time) at time zone 'Asia/Tokyo')))) sc"
  q "select o.race_id r, o.window_min w, $SEC from race_odds o join races g using(race_id) where g.$IN and o.window_min in (-30,-10,-5,0) and o.trifecta_all is not null" "sec-$s.json"
  q "select o.race_id r, o.window_min w, $SEC, (select string_agg(coalesce(nullif(value,''),'0'),',' order by key collate \"C\") from jsonb_each_text(o.trifecta_all)) o from race_odds o join races g using(race_id) where g.$IN and o.window_min in (-10,-5,0) and o.trifecta_all is not null" "cmb-$s.json"
  # 着・払戻（race_results.payout_trifecta は3連複。3連単は race_payouts の 3tan を使う）
  q "select x.race_id r, rank1 a, rank2 b, rank3 c, is_cancelled ic, is_no_race nr, refund_boats rf, payout_win pw, (select string_agg(concat_ws(':',boat_number,grade,coalesce(is_absent,false)),'|' order by boat_number) from race_entries e where e.race_id=x.race_id) e from race_results x join races g using(race_id) where g.$IN" "res-$s.json"
  q "select g.race_id r, (select string_agg(combination||':'||payout,'|') from race_payouts p where p.race_id=g.race_id and bet_type='place') pl from races g where g.$IN" "crs-$s.json"
  q "select g.race_id r, max(payout) p from race_payouts p join races g using(race_id) where bet_type='3tan' and g.$IN group by 1" "pay-$s.json"
  q "select d.race_id r, string_agg(concat_ws(':',boat_number,'','','',coalesce(exhibition_course::text,'')),'|' order by boat_number) x from exhibition_data d join races g using(race_id) where g.$IN group by 1" "exh-$s.json"
  # 風の向きは結果ページの記録（発走の前には分からない）
  q "select g.race_id r, f.wind_sector s, c.wind_speed ws, coalesce(f.series_day,c.series_day) d, coalesce(f.is_final_day,c.is_final_day) fd, f.is_final fi, f.field_gender ge, coalesce(c.race_labels::text,'') lb from races g left join race_facts f using(race_id) left join race_conditions c using(race_id) where g.$IN" "lab-$s.json"
  echo "$s"; s=$e
done
