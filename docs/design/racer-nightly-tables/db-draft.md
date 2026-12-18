# 選手の数字を夜に集計した件数の表から読み、行は1ページずつ読む設計（DB の案）

> **未審査の案。適用の根拠にしない。** マイグレーションは作り手が作らない（AGENTS.md 安全の3）。
> 審査（2026-12-18）: system-architect（P1 7・P2 7）・data-scientist（P1 2・P2 8）の指摘を本文に反映済み。残る判断は「決めてほしいこと」。
> 依頼: オーナー 2026-12-18 18時「はい」（取り直し U〈#5192〉を当座に入れ、『数字は夜に集計した表から読み、一覧は1ページずつ読む』設計を書かせて審査に当てる）と、同日の補足「1日にn回か、事前に集計しておけば良いと思ったが」。期間はオーナー 2026-12-04「読む材料は直近2年（730日）、物語は全期間」。棚卸しは `inventory.md`。

## 目的と前提（審査で訂正）
- **今の画面は `get_racer_runs` を呼んでいない。** 選手の730日の走は 203 の `get_racer_scoped_race_rows`（本体の表・2025-12〜・中央217走、`racerQueries4.js:173`）で読む。`get_racer_runs`（run_facts・kb を含む・730日で約620走）の冷えた1回目 2.5〜2.7s（#5191）は、**R-34 P2 で画面を run_facts に切り替えた後**の問題。203 の冷えた1回目は未測定。
- 狙い: 画面が「数えるための行」を読まなくて済む形にし、6人ぶんを並べて読むレースの画面でも 3 秒の線を越えないようにする。取り直し（U）は当座の手。

## 全体の形（3つの読み）
| 読み | 何を | 置き場 |
|---|---|---|
| A. 夜の件数の表 | 率・平均ST・コース別・会場別・条件別・進入分布・ST 考察・決まり手の**件数** | 新しい表（T0〜T6。件数だけ） |
| B. 行を1ページずつ | 直近10走・推移の点列・ST 履歴・今節の走・/my の升・A の後に増えた走 | 新しい RPC `get_racer_runs_page`（案）。今節は既存 `get_racer_runs(p_from = 節の始まりの7日前)` |
| C. 通算・期ごとの推移 | 全期間の件数 | 既存 `racer_term_stats`（190）。満たすのは勝率・1〜3着率・出走数の期ごとの推移だけ（ST の列が無い。2019-04 より前が無いので札は「2019年4月以降」。2025-11 の期は kb と本体の2行を足す）。ST の推移が要るなら別表 |

## 表を使ってよい条件（審査の最重要点）
AGENTS.md「そのレースの時点で分からない値を事前の判定に使わない」・ADR-0111 決定3・ADR-0113 追記（2026-12-13）・`docs/knowledge/data-definitions.md:117` は、窓にそのレースの日が入る件数を事前の判定に使わないと決めている。「昨夜まで」の注記では足りない（結果を知った値が出る）。そこで:
- 表の各選手に `data_until`（入れた走の最後の race_date。**cron の時刻ではない**）を T0 に持つ。
- **表示中のレースの `race_date` が `data_until` より後のときだけ表を使う**（今日・明日のレース）。画面は表の件数に、B で読んだ `race_id > data_until かつ < 表示中のレース` の行（0〜3走。`get_racer_runs(p_from)` で軽い）の数え直しを**足す**。こうすると今日のレースでは今の端末の値と一致し（同日の先行レースを含む今の切り方と同じ）、「昨夜まで」の注記が要らず、1か月の窓の鮮度の問題も消える。窓の始点は1日（明日のレースなら2日）ずれる。
- **`race_date <= data_until` の過去のレースでは表を使わず、今の道（203。R-34 P2 の後は `get_racer_runs`）のまま**にする。表の値から `[そのレース, data_until]` の行の分を引く案（表は件数なので引き算ができる）は、昔ほど行を引くので、数日前までに限って別に検討する。**過去のレースは速くならない**（クローラーが描く過去のレースの Egress も残る）。過去のレースの閲覧の割合は未測定（GA4）。
- 表・T0 が無い（42P01・PGRST205）・T0 が未計算・条件を満たさないときは今の道に落とす。出ている古い版は表を読まないので、先に出しても壊れない。

## 定義（表にする前に1つに決める。画面の値が変わるので記録に残す）
| 項目 | 今 | 案（data-scientist の推奨） |
|---|---|---|
| 母数 | 基本情報の棒は欠場を母数に入れ、コース別の表は欠場を落とす（`actualCourse` が null）。`racer_recent_form`・`racer_st_ranking` は欠場を外す | 成立して結果がある走のうち欠場を除く。F・L・転覆・落水・失格は母数に入れて外れとして数える（既存2つの job と同じ）。表には `runs`（除く）と `entries`（含む）を持ち、画面は `runs` を使い、式は `src/pure` の1か所 |
| 平均ST | 基本情報は F・出遅れを除く、ST 考察は F だけ除いて L を含む、`racer_st_ranking` は F・L・欠を除く | 「F・L・欠を除く本番ST」に1つ。L の数は別の列（`late_l_count`）に持つ |
| grade | `gradeBucket(null)` は other（一般戦・SG/G1 の行から黙って落ちる）。race_grade は取得済み約76%（2026-09-15。今は未検証） | `grade_bucket` を ippan／sgg1／other／unknown の4つ。all は4つの合計、ippan・sgg1 は unknown を除く。「グレード不明 x走を除く」を添える |
| 窓 | 3か月・1か月は表示中のレースの日から91・31暦日、全期間は閲覧時の今−730日（実質 2025-12-02〜）、今期は 5/1・11/1 から | `win` は term・730・90・30。窓は `[data_until+1 − W, data_until]`。端末と同じ式にそろえる |

## 表の案（件数だけ・率は読み手の純関数。`racer_st_ranking`・`racer_recent_form` と同じ型）
共通: RLS 有効・anon は SELECT のみ・書き手は service_role だけ（076 以降は GRANT を明示）。
- **T0 `racer_nightly_meta`**: racer_id（PK）・data_until・rule_version・runs_total・computed_at。「未計算」と「0走」の区別、鮮度、窓の基準はここだけに持つ（各行に built_for を持つと毎晩全行が変わる。racer_course_technique_stats の window_end が 9,503 行中 9,499 行を毎日書き直した先例、db-operations.md:127）。
- T1〜T6 は**画面が使う切りの組だけ**にする（会場×グレード×コースの全組合せは使っていない）:
  | 型 | PK | 値 |
  |---|---|---|
  | T1v | racer_id・win・venue_code・grade_bucket | runs・entries・wins・top2・top3・st_n・st_sum（棒・得意会場・条件別の全国/当地） |
  | T1c | racer_id・win・actual_course・grade_bucket | 同上（コース別の表・今日の想定コース・6艇の当地行は当地×コースを別に1組 T1cv） |
  | T2 | racer_id・win・boat_number・actual_course | runs（進入分布・枠なり率・前づけ・AI コピー・選手ページ） |
  | T3 | racer_id・win・actual_course | n・n_with_best・stable・late・n_with_inner・breakout・flying・st_sum・bin0〜6（ST 考察。**級は PK に入れない**。級別は全国比の相手 `st_course_baseline` を引く側の話） |
  | T4 | racer_id・win・cond_key | base_n・runs・wins・top2・top3・st_n・st_sum（初日・最終日・波5cm以上・F持ち時・F無し時） |
  | T5 | racer_id・win・actual_course | runs・wins・nige_lost・makurare・sashi_lost（**既存 `racer_course_technique_stats`（098・238）と元が2つになると母数・期間がずれる。どちらか1つに寄せる**） |
  | T6 | racer_id・win | fast_runs・fast_wins・fast_top2・fast_top3 |
- 表は線を持たず件数を全部持つ（n<5 を落とさない）。線（`SMALL_SAMPLE_THRESHOLD=6`、会場ランキング n≥5、被まくり n≥30、枠なり n<30 は few）は既存の純関数に1か所でそろえる。0件のセルは行が無いので、0走と未集計は T0 で分ける。読み手は `rule_version` が違う行を捨てる（`racerRecentForm.js` の `isListedRecentRow` と同じ）。
- **行数（実数が要る）**: 上限は Σ選手 min(走数, セルの数) かつ窓の総走数（≒窓のレース数×6。本体の 50,040 レース／約10.5か月〔db-operations.md:166〕から延ばすと730日で約69万走、推測）。「選手1600人×217」は上限にならない（217 は 203 の本体だけの値）。**claude_ro で組の数を数えてから決める**（事前確認）。
- 匿名に開く範囲: 30日の窓を会場×格×コースで切ると n=1 のセルが多く、その `st_sum` は1走の ST そのものになる。数十万行を一括で SELECT できると、ADR-0113 追記（2026-12-04）が線を引いた「ほぼ1レース1行」に近づく。値は公式の公開の成績で新しい漏れではないが、**公開の範囲を広げる判断**なので ADR-0113 に追記しオーナーに一言確かめる。30・90日の窓から会場の軸を外せないか、n=1 のセルの割合を数えて決める。

## 夜の作り直し（Cron・書き手）
- ADR-0066 改訂1の共通ラッパ・`scrape_job_state.mode`（off／shadow／live）。**cron の行は1行だけ**（`vercel.json` の crons は 98 件で上限は100〔2026-09-19 の確認、今の値は未検証〕。本番と再試行の2行ずつは置けない。取り逃しは次の回が拾う）。T0〜T6 を順に1つの job で回す。
- 時刻: **01:30 JST 前後**（result-catchup 23:50・00:30 JST の後、racer-career-main 01:00・racer-boat-return-baseline 01:20 とずらす）。`data_until` は「結果がそろった最後の日」にする。22:30 JST だと夜間レースの結果が入る前に当日を `data_until` にしうる。K ファイルの直し（07:00）は全部を作り直すので次の晩に直る。
- **読み方**: 登録番号の帯 100 で読むと、(a) RETURNS TABLE が 1000 行で黙って切れる（帯あたり T1 で約2万行。`racerStRankingJob.js` の ROW_CAP、db-operations.md:22・135）、(b) racer_id の索引から kb の散った heap を引き、冷えた不規則な読み（約2.9 read/走）が全走で数十万回になりうる。**race_id の範囲で月ごとに読む RPC（jsonb で返す）を730日で約24回呼び、Node で足し合わせる**（ADR-0111 決定2 の型。T3・T6 に要る同じレースの6艇もそろう）。PostgREST 経由は1回8秒が上限（db-operations.md:54）なので、月ごとの冷えた所要は事前に測る（未測定）。
- **書き方**: 窓が毎日すべるので、その日に走った選手だけでなく窓から落ちる日（D−30・D−90・D−730）に走った選手の行も毎晩変わる。処理した選手について、新しい集合に無い PK を DELETE する（0になったセルは upsert では消えない。db-operations.md:29、ADR-0104 決定6）。毎晩の変更は数万行の見込み（推測）。`built_for` を各行に持たない（T0 に移した）。
- 負荷（推測、未測定）: 帯の数は約23（登録番号の範囲からの推測）。月ごと24回×表の数。Disk IO の枠（Small）に毎晩どれだけ響くか、夜の読みが shared_buffers を追い出して朝の1人目が冷えるかも未測定。T1 と T3 は別のリクエストで書かれるので、同じ選手で数分ずれる。
- 「作り直す回数」の結論: **夜1回＋B で足りる**。各場の最終レース後の再集計は、cron の枠（上）でも置けず、表の足し差し（上の条件）で当日分が補われるので要らない。

## B: `get_racer_runs_page`（案）
- 署名: `(p_racer_id, p_before_race_id, p_before_boat, p_limit)`。続きの位置は (race_id, boat_number)（同じレースに本人の行が2つあると race_id だけでは境目で落ちる）。`p_limit` が NULL・0以下は例外、上限は100（根拠なしの目安）。`jsonb_agg(… ORDER BY race_id DESC, boat_number)` と順を明示し、LIMIT は副問い合わせの中。範囲の条件に `COLLATE "C"`（203 の書き方）を付けると索引の2列目で切れないので、付けない形で JS の比較と同じ結果かを verify する。
- **GUC の関門**: `boatai.facts_racer_id` を立ててよいのは `get_racer_runs` だけ（`scripts/lib/factsRacerGucRules.js:72・82`、`verify-facts-racer-guc.js`）。新しい名前は CI が赤になる。許す一覧を2つの名前にするのは関門を緩める変更（AGENTS 安全の4）なので、ADR-0113 に追記し窓口の判断で同じ PR に入れる（推奨）。本文は 213 と同じく `set_config(…, true)` で立てて空に戻す形（SET 句は使わない）。多重定義にする案は PostgREST が引数名の集合で選び、既定値が重なると PGRST203 になるので採らない。
- 所要の見込み（推測・未測定）: 約2.9 read/走 × 0.5〜1.45ms。30走で 0.05〜0.13s＋固定費、90走（推移の60点分）で 0.15〜0.4s。RLS の EXISTS が他の5艇ぶん乗り、generic plan になりうる。
- **B は「常に最新」ではない**: run_facts の本体の分は race-facts-main が30分ごとに作る（ADR-0113 決定3）ので最大で30分強遅れる。203 は本体の表を直に読むので遅れない。今節・今日の走の画面は、B に切り替えると後退する。札・仕様に書く。
- 推移の点列は、行を90走ぶん読んで画面で作る案と、夜に点列（最大60点×3指標）を jsonb で持つ案（表が1つ増える）。未決。

## 使い手ごとの仕分け（`inventory.md` の C1〜C11）
- 表＋B の足し差し（`race_date > data_until` のとき）: C1・C2・C3・C5・C8・C9 の `courseWins`・C11。
- 行だけ（今の道のまま）: C4・C6・C7、今節 ST の差の今節側。通常値側は表から今節の `≤ data_until` の分を引く。
- 表をそのまま使ってよい（レースに結び付かず「今」の値）: C10。

## 決めてほしいこと（オーナー・窓口）
1. 過去のレースは表で速くならない（今の道のまま）でよいか。閲覧の割合は未測定（GA4）。
2. 匿名に開く件数の表（n=1 のセルを含む）の公開の範囲（ADR-0113 追記）。
3. 定義の統一（欠場・平均ST・grade の unknown）で基本情報と ST 考察の表示の値が変わる。ADR か設計の記録に残してよいか。
4. 通算の札を「2019年4月以降」とするか、ST の推移の別表まで作るか。

## 事前確認（claude_ro、読み取りだけ）
Q1 窓ごとの T1v・T1c の組の数と runs=1 のセルの割合（30秒で打ち切られるなら月ごと）／Q2 窓の中の選手の数と直近14日の1日の走数の分布／Q3 `pg_relation_size`（run_facts・race_facts）・`datcollate`／Q4 730日の race_grade の NULL・unknown の割合／Q5 月ごとに数える本文の冷えた EXPLAIN（8秒より十分下か）／Q6 欠場の割合と、母数を替えたときの2連対率の差の分布／Q7 L の `start_timing` の分布と ST 考察の平均の差／Q8 端末の定義（203 の行を `basicInfoStats` 等に通す）と表の定義（`run_facts` を SQL で数える）を、2026-12-10〜17 の出走者全員で升ごとに突き合わせ、一致しない升の割合と差の最大（`scripts/analysis/racer-nightly-tables/` に残す案）。

## 順序と戻し
1. ADR-0113 に追記（使ってよい条件・公開の範囲・GUC の許す名前）→ 2. マイグレーション（T0〜T6・数える RPC は service_role だけ・ページの RPC。1関数1文の REVOKE・GRANT）→ 3. オーナーの db-apply → 4. 書き手と cron の1行 → shadow → live → 5. 画面の PR（使い手ごとに1つ）。
- 戻し: 画面の PR を revert し、本番の配備の sha に入ったのを確かめる → mode を off → cron の行を外す → `DROP FUNCTION get_racer_runs_page`・`DROP TABLE` T0〜T6（作り直せるので退避は要らない）。
- 事後の確かめ: 新しい表の relrowsecurity が true・anon は SELECT だけ・数える RPC の anon の EXECUTE が false・`verify-facts-racer-guc` が緑・shadow の後に run_facts から数えた件数と合計が一致（ADR-0113 決定5 の型）・毎晩の更新の行数が見積もりの範囲・`data_until` が単調に進む。

## 未検証
203 の冷えた1回目、行数・所要・Egress（1ページ6人で約180KB 無圧縮、推測）、cron の枠の今の値、月ごと RPC の冷えた所要、`get_racer_runs_page` の冷えた所要、過去のレースの閲覧の割合、当社の「欠」と S0/S1/S2 の対応（official-data-spec）、`rank1 === boatNumber` と `finish_rank = 1` の同着の違い。
