# データの欠け（レーン J）の DB の変更の案

> **未審査の案。適用の根拠にしない。** マイグレーションは窓口が作る（番号は PR を作るときに origin/master の最大＋1）。適用はオーナーの db-apply。設計は [plan.md](./plan.md)。system-architect の設計の審査（2026-11-28）と、この文書の審査（2026-11-30、判定「直してから進める」、P0 なし）の指摘は反映済み。§2 の 2026-12-04 の直し（全会場・匿名の SELECT）も system-architect が審査し（判定「直してから進める」、P0・P1 なし）、指摘は反映済み。SQL はマイグレーションの PR で改めて審査する。

## 0. 変えない物と、変える物

| 段 | DB の変更 | マイグレーション | 理由 |
|---|---|---|---|
| J1a 種別（節）・グレード・風向の区分 | **なし** | — | race_facts の列（series_kind・race_grade・wind_sector）は 212 にある。書き手が race_series・風向を読むだけ |
| J1b 女子戦（レース単位） | race_facts に列 `field_gender` | M1（列と NOT VALID の CHECK）→ M2（VALIDATE） | 節の種別では拾えないレースがある（plan.md §5） |
| J1b の性別の出所 | 新しい表 `racer_sex` | 214（適用済み 2026-11-29。下の §1.5） | 本番の racer_profiles.sex は全行 NULL（2026-11-28 の Q8）。書くのは手動の `fan-backfill.js sync-profiles --apply` だけで Cron は書かず、引退した選手の行も無い |
| J1a の語彙の守り（任意） | race_facts に CHECK（wind_sector・tide_phase） | M1・M2 に同梱 | 書き手の語彙を DB でも守る。足さなくても動く |
| J2 潮位 | 新しい表 `tide_station_daily`（匿名に読ませる） | M3（オーナーの決定 2026-12-04: 干満のある全ての会場で作る） | どこにも無い |
| J3 結果のページの気象 | 新しい表 `race_result_weather` | M4（V0・V1・ADR-0101 の追記の後） | race_conditions を上書きすると学習に発走の後の値が入る。kb_archive_extra は main の期間に使えない（CHECK `race_date <= '2025-12-02'`） |

- 進みは `backfill_progress`（212）。日の単位でない取得は `unit_id='YYYY-MM-DD|<id>'`（212:202 の CHECK が先頭10文字と target_date の一致を求める）
- 戻しはマイグレーションごと。**先に書き手を戻し、その後に列・表を消す**（書き手が消えた列を送ると PostgREST が落ち、窓の書き込みが丸ごと止まる）

## 1. M1・M2 `race_facts.field_gender` と語彙の CHECK（J1b）

db-apply は1ファイルを1つのトランザクションで流す（docs/operation/db-apply.md:51-54）。同じファイルに ADD CONSTRAINT … NOT VALID と VALIDATE を置くと、ACCESS EXCLUSIVE の錠を COMMIT まで持ったまま全行を読む（今夜の後は kb の全行がある）。列の追加に CHECK を書いても同じく全行を読む。なので2本に分ける。

```sql
-- M1（未審査の案。適用の根拠にしない）。列は CHECK なしで足し、CHECK は名前つきの NOT VALID（新しく書く行にだけ効き、既存の行を読まない）
SET LOCAL lock_timeout = '10s';
ALTER TABLE public.race_facts ADD COLUMN IF NOT EXISTS field_gender text;
ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_field_gender_check;
ALTER TABLE public.race_facts ADD CONSTRAINT race_facts_field_gender_check
  CHECK (field_gender IS NULL OR field_gender IN ('female', 'male', 'mixed')) NOT VALID;
ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_wind_sector_check;
ALTER TABLE public.race_facts ADD CONSTRAINT race_facts_wind_sector_check
  CHECK (wind_sector IS NULL OR wind_sector IN ('tail_strong', 'tail', 'calm_cross', 'head', 'head_strong')) NOT VALID;
ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_tide_phase_check;
ALTER TABLE public.race_facts ADD CONSTRAINT race_facts_tide_phase_check
  CHECK (tide_phase IS NULL OR tide_phase IN ('rising', 'falling', 'high', 'low', 'none')) NOT VALID;
COMMENT ON COLUMN public.race_facts.field_gender IS
  '出走した艇（欠場を除く）の選手の性別（racer_sex.sex）から書き手が決める区分。全員女子=female・全員男子=male・混ざる=mixed、1艇でも性別が分からなければ NULL（docs/design/data-gaps）';
```

```sql
-- M2（未審査の案。M1 の後の別のマイグレーション）。VALIDATE は SHARE UPDATE EXCLUSIVE で読みも書きも止めない
SET LOCAL lock_timeout = '10s';
ALTER TABLE public.race_facts VALIDATE CONSTRAINT race_facts_field_gender_check;
ALTER TABLE public.race_facts VALIDATE CONSTRAINT race_facts_wind_sector_check;
ALTER TABLE public.race_facts VALIDATE CONSTRAINT race_facts_tide_phase_check;
```

- 当てる時: kb の CLI が止まっている間で、`race_facts_main` の起動（30分ごと）の合間。M1 は ADD CONSTRAINT を含むので db-apply が heavy にし、オーナーが承認を押す。その時刻（上の窓）を M1 の PR 本文にも書く（db-operations.md:143）
- 事前（読み取り）: M2 の VALIDATE が落ちないことを先に見る。`SELECT wind_sector, count(*) FROM public.race_facts GROUP BY 1;` と `SELECT tide_phase, count(*) FROM public.race_facts GROUP BY 1;` で語彙の外が0行。あわせて racer_sex で plan.md §4 の Q8a・Q8b（性別の埋まり）
- M1 の後（読み取り）: `SELECT conname, convalidated FROM pg_constraint WHERE conrelid='public.race_facts'::regclass AND conname IN ('race_facts_field_gender_check','race_facts_wind_sector_check','race_facts_tide_phase_check');` が3行で全部 false。`SELECT attname FROM pg_attribute WHERE attrelid='public.race_facts'::regclass AND attname='field_gender' AND NOT attisdropped;` が1行
- M2 の後（読み取り）: 同じ pg_constraint の SELECT が3行とも true。M1 と M2 を見分けられる観測はこれだけ（db-operations.md:19）
- M1 を流し直すと、DROP してから NOT VALID で足し直すので、M2 で検証済みの制約が未検証（false）に戻る。M2 の後に M1 を流し直したら M2 も流し直す
- NULL を許す列の追加で既定値が無いので、表の書き換えは起きない
- `get_racer_runs` は `to_jsonb(f)` でレースの列を全部返すので、関数を直さずに画面へ届く。表の単位の GRANT と RLS が新しい列にも効く
- 本番の postgres が superuser でないことは問題にならない（表の持ち主は postgres、SET 句・GUC・DEFINER を使わない）
- 書き手の payload は全行が同じ列を持つ（db-operations.md:21）。**M1 の適用を確かめる → field_gender の書き手の PR をマージ → 定時の配備** の順（M1 はコードを要さない）。逆にすると kb・main の書き込みが 42703 で止まる（黙っては壊れない）
- 書き手の PR で `RACE_FACTS_RULE_VERSION` を 4 に上げる。版を上げるたびに kb の race_facts（約37万行）を CLI で書き直すので、J2・J3 の版の上げと時期が近ければ1回にまとめる
- 戻し（書き手を戻した後）: `BEGIN; SET LOCAL lock_timeout='10s'; ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_field_gender_check; ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_wind_sector_check; ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_tide_phase_check; ALTER TABLE public.race_facts DROP COLUMN IF EXISTS field_gender; COMMIT;`

## 1.5 `racer_sex`（214、適用済み 2026-11-29）

J1b の性別の出所。案は 214_racer_sex.sql（#3729）として本番に入り、書き手（#3736: scripts/lib/racerSexRows.js・fanPeriodJob.js の1段・racer-sex-backfill.js）もマージされた。過去分の取り込みはオーナーが 2026-11-29 に済ませた（オーナーの言。本番の件数は未照合）。正本は 214 の SQL と racerSexRows.js で、この節は案との違いだけを残す。

- 選手1人に1行（fan の HEAD_FIELDS、1=男・2=女）。racer_period_stats に列を足す案は採らなかった（期ごとに約14回重なる。verify-fan-period.js:150 が H5 になる）
- REVOKE は anon・authenticated の2文に分けた（verify-migration-rls は1文の先頭の名前しか読まない）。GRANT は書かない（§2 と同じ）
- source_fan は「最初にその値を書いた fan」。書き手は sex だけを比べるので後の fan では書き直さない（racerSexRows.js:8）。214 の SQL の列の注釈は「最後に値を確かめた fan」のまま食い違う（DB の COMMENT ではない。直すかは窓口の判断）
- 書き方は upsertChangedRows でなく、racerSexRows.js の planRacerSexWrites と upsert（1・2 だけ、男女が逆の既存は書かずに警告）
- 事後の確かめ: 214 の頭の注釈の SELECT（PK と CHECK、RLS、anon の SELECT が false、service_role・claude_ro の権限が true）
- 埋まらない所: 新人は次の期の fan に載るまで性別が分からない見込み（未検証）。main の新人の居るレースは最大で半年余り field_gender が NULL。画面の女子戦は plan.md §3.2 の `series_kind` との OR で補う
- racer_profiles.sex を埋める `sync-profiles --apply` は回さない（読み手が居ない。racer-profiles の Cron と SEASON_COLUMNS を二重に書く）

## 2. M3 `tide_station_daily`（J2、干満のある全ての会場）

### 2026-12-04 の直し（オーナーの決定と検証の結果を受けて）
- オーナーの決定（12/4、取りまとめ経由）: 潮位は江戸川だけでなく、干満のある全ての会場で作る。原文「潮位は気にしているファンもいると思うので、全てのデータを用意した方が良いと思った」
- **画面に出すのは事実の値だけ**: そのレースの締切の時刻の潮位、上げ潮・下げ潮、その日の満潮・干潮の時刻。「潮が効く」の判定や文字は出さない（11/28 の決まり）
  - 効き目を書いてよいのは検証を通った所だけ（江戸川のまくり、[analysis/tide-auc.md](./analysis/tide-auc.md)）。それも出すかはモックの承認のときに聞く
- **代用の地点の3会場（鳴門・若松・大村）も画面に値を出す**。画面では「推算の地点: ○○」を添え、効き目の主張はしない
  - facts の `tide_phase`・`tide_cm` は、この3会場では NULL のまま（system-architect の審査 2026-12-04 の推奨。data-scientist は検証で NULL を推した。画面はこの表を直に読むので、facts を埋めなくてもオーナーの決定を満たせる。選手ページの条件の軸に、効き目の無い会場を混ぜない）
- **匿名に読ませる**: 前の案は「画面は facts の tide_cm・tide_phase だけを読む」だった
  - 出走表・直前情報は facts を読まず、facts は get_racer_runs の中でしか読めない
  - 満潮・干潮の時刻も facts に無い
  - そこで、この表を匿名に SELECT させる。気象庁の公開の推算で、加工した値。ほかの選手やレースの情報を含まない
  - 画面は会場と日で、その地点の行を1〜2行（締切が日をまたぐなら翌日も）読む
  - 締切の時刻の潮位と位相は、facts の書き手と同じ純関数（`src/pure/` に置く。検証の台本の `tideAt` と同じ規則）で計算する。画面の値と facts の値の作り方を1つにする
  - その純関数の規則を変える PR では `RACE_FACTS_RULE_VERSION` を上げる（上げないと facts が作り直されず、画面と黙ってずれる）。固定の入力と出力を照らす verify を新しいファイルで置く
  - 関数は値（潮位・位相・満潮と干潮の時刻）だけを返し、効き目の判定を持たない（効き目は江戸川だけが検証を通った。持たせるなら別の関数か定数）
  - 位相の語彙は rising・falling・high・low（満潮・干潮の前後30分）。30分は検証で使った値で、画面の境としては根拠が無い。画面で high・low をどう見せるか（「満潮前後」と出すか、上げ潮・下げ潮に寄せるか）はモックの問いに入れる
  - 締切の出所: 画面は races の今の締切を使う。facts は書いた時点の締切の値（締切が後で変わると、ずれうる）
  - 締切が23時台のときは翌日の0時の値が要る。読みはいつも2日分（d と d+1）を取り、翌日の行が要るのに無ければ NULL を返す（throw も、前の日の値で補うこともしない）。本番の race_facts.deadline_time は最大 22:54・最小 06:39 で、23時台は0件（窓口が claude_ro で確かめた、2026-12-04）
- **出典**: 画面に「出典：気象庁ホームページ（URL）」と加工した旨（plan.md のまま）。地点の名前は、会場と地点の対応の定数（src/data、出典つき）に持たせる
- **干満差の無い会場**（12会場）: 行を持たず、取りにも行かない。画面は「干満差なし」と出すか非表示（モックで決める）
  - 「淡水」と書かない。蒲郡・津は汽水、常滑は海水で、どれも干満差が無い。分け方の正本は `src/data/venueWaterProfiles.js` の `tidal`
  - 会場と地点の対応の定数の鍵は `tidal:true` の12会場と一致させ、verify で照らす
- **欠けの表示**: 干満差のある会場で行が無い・読みが失敗したときは、InlineFetchError か欠けの表示にする。「干満差なし」とは分ける（AGENTS.md の落とし穴「失敗をデータなしにしない」）
- **年1回の取り込み**: 翌年分の推算は、前の年の2月末ごろに公開される（2027年分の最終更新 2026-02-27、2026年分 2025-02-21。HEAD の要求で確かめた。2028年分は 2026-12-04 時点で 404）
  - **Cron は今年と翌年だけ**を取る（ADR-0066:38 の取り直しの設計）。2019〜前年は、同じ関数を呼ぶ `scripts/maintenance/` の CLI で取る（約77ファイル、オーナーが `--apply`）。ADR-0066:35・AGENTS.md の「過去分は CLI」に合わせる（system-architect の推奨）
  - 404 は「未公開」として正常に扱う。それ以外の 4xx・5xx と書式の違いは error
  - 地点×年の単位で、行の upsert（1ファイル365行）が済んでから backfill_progress を書く（逆の順だと欠けたまま「済み」になる）。失敗した地点×年は次の日に取り直す
  - 気象庁は公開の後もファイルを更新しうる。今年と翌年は、月の1日（今年）・2日（翌年）に取り直し、変わった行だけを書く（#4250。HEAD の Last-Modified を見る案は、backfill_progress に持つ列が無いのでやめた。費用は月に22ファイル）
  - 監視: 11月末までに翌年の分が全地点そろっていなければ知らせる（ADR-0066:43 の監視の1系統に乗せる）。無いと 1/1 から画面が黙って欠ける
  - 年末: 12/31 の締切は翌年 1/1 の行を読む。翌年の分は2月末に公開されるので間に合う
- **審査**: system-architect（2026-12-04、判定「直してから進める」、P0・P1 なし）の指摘はこの節に反映した
- **順序**: リンク先の analysis/ の読み物は、検証の PR #4241・#4242 で入る


- 1地点×1日を1行。気象庁の潮位表のファイルの1行（1日1地点）と1対1
- 毎時の行（past-data-backfill db-draft §4 の `venue_tide_hourly`）を取らない理由: 行が24倍（11地点×24時×365日×9年 ≒ 約87万行 対 約3.6万行）。書き手が半月の窓で読むのは 11地点×16日 ≒ 176行で、1000行の上限に掛からない。毎時で SQL から直に引く読み手は今は無い
- 会場でなく地点で持つ。会場と地点の対応は `src/data/` の定数（出典つき）。江戸川・平和島は同じ東京の行を読む
- 干満差の無い会場は行を持たない（facts では `tide_phase='none'`）

```sql
-- M3（未審査の案。適用の根拠にしない）
SET LOCAL lock_timeout = '10s';
CREATE TABLE IF NOT EXISTS public.tide_station_daily (
  station_code text        NOT NULL CHECK (station_code ~ '^[A-Z0-9]{2}$'),
  tide_date    date        NOT NULL,
  hourly_cm    smallint[]  NOT NULL CHECK (array_ndims(hourly_cm) = 1 AND array_lower(hourly_cm, 1) = 1
                                           AND array_length(hourly_cm, 1) = 24 AND array_position(hourly_cm, NULL) IS NULL),
  high_times   time[]      NOT NULL DEFAULT '{}',
  high_cm      smallint[]  NOT NULL DEFAULT '{}',
  low_times    time[]      NOT NULL DEFAULT '{}',
  low_cm       smallint[]  NOT NULL DEFAULT '{}',
  source       text        NOT NULL CHECK (source IN ('jma_suisan')),
  fetched_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (station_code, tide_date),
  CHECK (cardinality(high_times) = cardinality(high_cm) AND cardinality(low_times) = cardinality(low_cm)),
  CHECK (cardinality(high_times) <= 4 AND cardinality(low_times) <= 4)
);
COMMENT ON TABLE public.tide_station_daily IS
  '気象庁の潮位表（推算・天文潮）の1地点1日1行（docs/design/data-gaps）。hourly_cm は 0〜23時（JST）の毎時の潮位（cm、地点ごとの潮位表基準面。地点の間で比べない）。満潮・干潮は時刻順、予測されない回（9999/999）は詰める。会場と地点の対応は src/data の定数。facts の書き手と、出走表・直前情報の画面（匿名の SELECT）が読む。出典: 気象庁ホームページ';
ALTER TABLE public.tide_station_daily ENABLE ROW LEVEL SECURITY;
-- 画面が読む（2026-12-04 の直し）。公開の推算の加工値で、ほかの情報を含まない。facts_coverage（212）と同じ書き方
DROP POLICY IF EXISTS tide_station_daily_read ON public.tide_station_daily;
CREATE POLICY tide_station_daily_read ON public.tide_station_daily FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.tide_station_daily FROM anon;
REVOKE ALL ON public.tide_station_daily FROM authenticated;
GRANT SELECT ON public.tide_station_daily TO anon;
GRANT SELECT ON public.tide_station_daily TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tide_station_daily TO service_role;
```

- GRANT は facts_coverage（212）と同じく明示する（2026-12-04 の直し。前の案は「書かない」）。claude_ro の SELECT は既定の権限（schema-snapshot.json の defaultPrivileges）。事後に has_table_privilege で確かめる。なお CREATE TABLE の中の array_ndims・array_position は db-apply の許可の外なので、M3 は GRANT が無くても heavy（承認の経路）のまま（dbApplyNameParts.js:43-55）
- 事前（読み取り）: `SELECT to_regclass('public.tide_station_daily');` が NULL（IF NOT EXISTS は表が既にあると黙って何もしない）。締切の最大は確かめ済み（22:54、上の §2）
- 事後（読み取り）: `SELECT contype, count(*) FROM pg_constraint WHERE conrelid='public.tide_station_daily'::regclass GROUP BY 1;` で PK 1・CHECK 5。`relrowsecurity` が true、`has_table_privilege('anon', …, 'select')` が **true**（2026-12-04 の直し）、anon の insert が false、service_role の insert・claude_ro の select が true。policy は1行（tide_station_daily_read）
- 容量（推定、実測なし）: 1行 約290B＋PK 約30B（配列5本の分。最初の案の150B は小さすぎた）で 11地点×365日×9年 ≒ 約3.6万行・約12MB、1年あたり約1.3MB
- time[] は PostgREST が "HH:MM:SS" で返すので、書き手も同じ形で送る（違う形だと `unchangedRows.js` が毎回「変わった」と見て書き直す）
- 匿名は SELECT だけ（2026-12-04 の直し）。選手ページの集計は今までどおり facts の `tide_cm`・`tide_phase`（ADR-0113）。出走表・直前情報はこの表を直に読む
- 匿名の読みの量: 1ページで1〜2行（約300B）。Egress は小さい見込み（未実測）
- 戻し: `BEGIN; SET LOCAL lock_timeout='10s'; DROP TABLE IF EXISTS public.tide_station_daily; COMMIT;`（書き手と Cron を先に止める。取り直しは気象庁の99ファイル）

## 3. M4 `race_result_weather`（J3、V0・V1・ADR-0101 の追記の後）

- 結果のページ（raceresult）の水面気象を1レース1行。両 era（kb 2019-04-15〜、main の前半）。今の結果の取得が書く race_conditions とは別に置き、学習のデータ（race_conditions を読む）に入れない
- 列は `toWeatherColumns`（scripts/lib/beforeinfoWeather.js:219）と同じ値。風向は取得した矢印の番号の名（race_conditions と同じ語彙）

```sql
-- M4（未審査の案。適用の根拠にしない）
SET LOCAL lock_timeout = '10s';
CREATE TABLE IF NOT EXISTS public.race_result_weather (
  race_id           text        PRIMARY KEY CHECK (race_id ~ '^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$'),
  race_date         date        NOT NULL,
  weather           text,
  wind_direction    text,
  wind_speed        numeric(4,1),
  wave_height       smallint,
  temperature       numeric(4,1),
  water_temperature numeric(4,1),
  fetched_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (left(race_id, 10) = to_char(race_date, 'YYYY-MM-DD')),
  CHECK (num_nonnulls(weather, wind_direction, wind_speed, wave_height, temperature, water_temperature) > 0)
);
COMMENT ON TABLE public.race_result_weather IS
  '公式の結果のページの水面気象（レースの時点の値）を後日に取り直した1レース1行（docs/design/data-gaps §3.4）。race_conditions（学習のデータが読む）とは別。facts の書き手が condition_source=race_result の出所として読む。wind_direction は画面の矢印の番号の名（race_conditions と同じ）';
ALTER TABLE public.race_result_weather ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.race_result_weather FROM anon;
REVOKE ALL ON public.race_result_weather FROM authenticated;
```

- GRANT・事前・事後は §2 と同じ形（PK 1・CHECK 4。left・to_char・num_nonnulls が許可の外なので heavy）
- 容量（推定、実測なし）: 1行 約105B＋PK 約35B。main の前半 約4万＋kb 1〜2年分 約5.5万〜11万で 13〜21MB（kb を全部取ると約52MB）。一度きりで、2026-09-19 以後は race_conditions が持つ
- **kb の行の風向は替えない**（審査 2026-11-30 の P1）。wind_direction はこの表では矢印の番号の名（main と同じ意味）だが、kb の書き手は `windSectorOf({era:"kb"})`（src/pure/windSector.js:33）で K の本当の方位として扱う。そのまま kb の行に当てると扇形がずれる。なので kb の行はこの表から気温・水温だけを使い、風・波・天候と `condition_source='k_file'` は K のまま残す（K はレースの時点の値、ADR-0113 決定6）。main の前半の行は全部の列を使ってよい（同じ意味）。plan.md §3.4 の「行があればそれを条件の列に使う」は、#3707 のマージの後にこの形へ直す
- 16方位で風を細かくするなら（V2）、windSectorOf に era と別に「方向の意味」を引数で渡し、verify で固める。その時に ADR-0113 に追記する
- 気象が1項目も読めないページは行を作らない（CHECK でも守る）。中止・不成立のレースは対象にしない
- 食い違い: past-data-backfill db-draft §3 は kb の気温・水温・16方位を `kb_archive_extra`（source='raceresult' のレースの行）に置く設計。J3 はこの表に移し、kb_archive_extra のその列は使わない。212 は列を持ったまま（消すかは窓口の判断）
- 戻し: 書き手を戻して facts を作り直してから `BEGIN; SET LOCAL lock_timeout='10s'; DROP TABLE IF EXISTS public.race_result_weather; COMMIT;`

## 4. 試験（マイグレーションの PR で、PGlite）

- verify はマイグレーションごとに別にする（1本にまとめると M3・M4 が無い間は通らない。214 の verify-racer-sex-migration.js と同じ形）。流す順は 212 → 213 → 214 → M1 → …
  - M1: 語彙の外の field_gender・wind_sector・tide_phase が拒まれる。M1 を2回流しても落ちない。get_racer_runs の jsonb に field_gender が出る。NOT VALID が既存の行を読まないことは、M1 の前に語彙の外の行を入れておき、M1 が通ることで確かめる
  - M2: その行があると VALIDATE が落ちる。消すと通り、convalidated が true
  - **M1 の PR で verify の部品を直す**: verifyData/race-facts-migration-files.js は 212・213 しか流さない。RACE_FACT_COLUMNS に field_gender を足すと、それで INSERT する verify 3本（race-facts-kb-rows:145・race-facts-main-rows:106・wind-sector-rows）が PGlite で列を知らずに落ちる。部品に M1 の SQL を export する1行を足し、212 → 213 → M1 と流す（期待値は緩めない。部品の変更が H5 の分類器に当たるかは未検証）
  - M3: 24でない配列・2次元・下限が0・NULL を含む配列・満潮の時刻と値の数の違い・5回目の満潮が拒まれる。主キーの重なりで upsert が1行のまま
  - M4: 気象が全部 NULL の行・race_id と race_date の食い違いが拒まれる
  - M3（tide_station_daily、2026-12-04 の直し）: `SET ROLE anon` の後の SELECT が通り、INSERT・UPDATE・DELETE が permission denied。policy は tide_station_daily_read の1行
  - M4（race_result_weather）と、ほかの匿名に開けない表: `SET ROLE anon` の後の SELECT が permission denied
  - backfill_progress に `unit_id='2019-01-01|TK'`・`target_date='2019-01-01'` の行が入る（source='jma_tide'）。`'TK-2019'` が拒まれる
- 書き手の純関数（潮位の補い・位相・風向の区分・女子戦の判定）は DB に依らない verify で
- 表を足したら `node scripts/maintenance/generate-er-diagram.js data-gaps` を回す（db-operations.md:12）

## 5. 取得（ADR-0066 の共通のラッパ）

| ジョブ | 起動 | 1起動の量 | 書く先 | 止め方 |
|---|---|---|---|---|
| `tide_table`（J2） | 毎日（fan_period と同じ形、registry.js:323。06:00・06:30 の2行）。cron は UTC で書き JST を注釈。取っていない「地点×年」（**今年と翌年だけ**。2019〜前年は CLI、§2 の 2026-12-04 の直し）が無ければ0リクエスト。翌年の分が未公開の間は1日1地点だけ確かめ、backfill_progress に未公開として残す（no_file は「遡れる最古の日より前」の意味なので使わない、212:209。語は書き手の PR で決める） | 最大11ファイル（約50KB/ファイル）＋4,015行。120秒に収まる見込み（気象庁の応答は未検証） | tide_station_daily（`upsertChangedRows` を chunkColumn=tide_date で、90日×11地点≒990行以下の chunkSize。fullPageRows・failOnFetchError を付ける。既定の race_id×100 では1000行の上限に掛かる、unchangedRows.js:395、db-operations.md:22） | 書式の違い（桁・地点記号）は構造の変更とみなし何も書かない（error）。365・366行でなければ error |
| fan_period に1段（J1b） | 今の fan_period（毎日、取り込み済みの期は0リクエスト） | 1つの fan の全選手（約1650行。変わらない行は書かない） | racer_sex（racer_period_stats より先） | 書けなければ throw（その期の stats も書かない） |
| raceresult の過去分（J3） | JST 01:00〜06:00。past-data-backfill §4 の段2 のジョブ。起動の間隔は書き手の PR で決める（5分ごとなら1晩約1,200件、main の前半は約34夜・kb の1年分は約46夜、推定） | 20レース前後（目安）。1起動 20×（2.2秒の間隔＋応答）≒90秒で300秒に収まる見込み（応答は未検証） | race_result_weather | ADR-0101 に J3 の前に追記する（ブレーカーのキーを分けるか・1晩の上限）。それまで live にしない |

- どれも進みは `backfill_progress`（source='jma_tide'・'raceresult'）。0件の書き込みを成功にしない
- facts は書き手が毎回全部の出所を読んで作り直す。潮位・水温が入ったら race の版（`RACE_FACTS_RULE_VERSION`）だけ上げる（plan.md §3.1。run の版は上げない）
- vercel.json の crons は J2 の2行と J3 の1行以上で、82行 → 85行以上。上限は1プロジェクト100（ADR-0066:24）
- **ADR の追記が先に要る**:
  - J2: ADR-0066:35 は「過去分は Cron でなく CLI」。**解決（2026-12-04）**: Cron は今年と翌年だけ、2019〜前年は同じ関数を呼ぶ CLI。ADR の追記は要らない
  - J3: ADR-0113 決定2 は facts の書き手の出所を列挙し、race_result_weather は無い（kb_archive_extra の raceresult の行と役目が重なる）。M4 の前に ADR-0113 に追記する。ADR-0101（止め方）と ADR-0067（取得の増加のオーナーの承認）も J3 の前提
  - #3742（特別な節の補正で種別も直す。QC シリーズは g3、レディース CC は g2、唐津のバトルトーナメントは節のまま）が ADR-0104 決定4 に無い。追記する。series_kind に語彙の CHECK を足すときは g2・g3 を含める

## 6. 適用の前後

- 事前（読み取り）: plan.md §4 の Q6・Q7・Q9。J2 は検証、J3 は V0・V1 が通ったこと
- 適用（J1b）: 214・書き手・過去分の CLI は済み（2026-11-29）→ §1 の事前の SELECT → M1 → convalidated が false → M2 → true → field_gender の書き手の PR（版 4、verify の部品に M1）→ 定時の配備 → facts の作り直し（kb は CLI、main は毎晩の起動で約3夜、推定）
- 適用: マイグレーション（窓口）→ db-apply（オーナー）→ 定時の配備 → 書き手・Cron の PR → vercel.json の crons の行（人）→ mode を live（オーナー）→ facts の作り直し（kb は CLI、main は毎晩の起動）
- 事後:
  - tide_station_daily（M3）: `relrowsecurity` が true、anon の SELECT が **true**・INSERT が false、policy が1行。claude_ro が SELECT できる（166 の既定の権限）。has_table_privilege は GRANT しか見ず、claude_ro は BYPASSRLS なので、行を入れた後に anon のキーの REST（`/rest/v1/tide_station_daily?select=tide_date&limit=1`）で1行返ることを見る
  - race_result_weather（M4）: `relrowsecurity` が true、anon の SELECT が false
  - 地点ごとの行の数が年の日数と一致
  - facts の干満差のある会場で `tide_phase` が埋まり、干満差の無い12会場で 'none'。鳴門・若松・大村は facts では NULL のまま（2026-12-04 の審査。画面は表を直に読んで値を出す）
  - Q6 で版ごとの行の数が作り直しの進みと合う

## 7. 費用の見積り（system-architect 2026-11-30。本番での実測なし、行の大きさは型からの計算）

| 対象 | 行の数 | 容量 | 1年あたり | Cron |
|---|---|---|---|---|
| race_facts.field_gender（M1） | kb 約37万＋main 約5.5万/年 | 約3MB（1行に約8B）。版 4 で全行を一度書き直すので vacuum まで一時的に膨らむ（race_facts の行の大きさは未実測） | 約0.5MB | 増えない（race_facts_main の既存の起動で racer_sex を読む分、1起動に1秒未満の見込み、未実測） |
| racer_sex（214、済み） | 約2,500〜3,500（未検証） | 約0.3MB以下 | ほぼ0 | fan_period（120秒）の中 |
| tide_station_daily（M3） | 4,015行/年、2019〜2027 で約3.6万 | 約12MB | 約1.3MB | 2行（06:00・06:30）。約9日で埋まる |
| race_result_weather（M4） | 9.5万〜15万（一度きり） | 13〜21MB（kb を全部取ると約52MB） | 0 | 1行以上（JST 01:00〜06:00） |
| vercel.json の crons | 82 → 85以上 | — | — | 上限100 |

本番の今の race_facts の行数・大きさは、窓口が claude_ro で `pg_total_relation_size('public.race_facts')` と `count(*)` を流して確かめる（作り手は本番に繋げない）。
