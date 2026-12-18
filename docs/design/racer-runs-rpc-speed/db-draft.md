# get_racer_runs の所要を縮める（DB の変更の案）

> **未審査の案。適用の根拠にしない。** マイグレーションは作り手が作らない（AGENTS.md 安全の3）。この案を system-architect に通したうえで、オーナーが許した形で SQL を出す。
> 依頼: 取りまとめ（R-34 の前提の確認、2026-12-17）→ 窓口 2026-12-18「get_racer_runs の EXPLAIN の結果から、直し方（索引・temp に溢れる所・返す列の絞り）を案にして」。
> 本文の「実測」は窓口が本番で読み取りだけで取った値。「仮説」は未検証で、下の測りで確かめてから選ぶ。
> 審査: system-architect 2026-12-18（打ち切りの秒数・測り方・C1 の却下・順序の保証・戻しの確かめを本文に反映済み。残りは測りの結果待ち）。

## 実測（窓口、2026-12-18、SET ROLE anon・racer_id 4189（2433走）・p_from 2019-01-01）

`SELECT get_racer_runs(4189, '2019-01-01')` の Execution Time **5377.8 ms**、Buffers shared hit=64400 read=7059、temp read/written=836 ページ（約6.5MB）。**anon の statement_timeout は 3 秒**（窓口が pg_roles で確認、2026-12-18。authenticated・authenticator は 8 秒。PostgREST は成り代わった役の値を当てる）。サイトからの呼び出しは anon なので、**この選手では 3 秒で打ち切られて失敗する**（5.4 秒 > 3 秒）。
関数（plpgsql）の中の計画は Function Scan で見えない。R-34 の画面は「選手の窓は区切らない」（#4261、2026-12-04）ので、p_from は kb の始まり（2019-04）で呼ぶのが通常になる＝**この値は最悪でなく標準**。過去の走の画面をこの関数に切り替える（R-34 の P2 以降）前提として、3 秒を十分に下回る形に直す。

## 何が遅いかの仮説（未検証。当たりやすさは測りで決まる。番号は旧版のまま）

関数の本文（213）の形: `run_facts r`（本人 2433 行）に `race_facts f` を JOIN し、行ごとの副問い合わせで同じレースの `run_facts o`（6艇）を `jsonb_agg` し、全体を `jsonb_agg(... ORDER BY race_id)` する。

4. **冷えた読み（I/O）**。read=7059 の不規則な読みが主因かもしれない。Small の DB（db-operations.md）で 0.5〜1ms/回なら数秒になる（推測）。kb は race_id 順に入るので、レース1つにつき f と o の heap が最低約2ページ。**2回目が速ければ主因はこれで、A〜C は効きが小さい**。
1. **RLS の EXISTS が他の5艇の行ごとに走る**。`run_facts` のポリシー（213）は `racer_id = 設定 OR EXISTS (SELECT 1 FROM race_facts f WHERE f.race_id = run_facts.race_id AND 設定 = ANY (f.racer_ids))`。副問い合わせの `o` のうち本人以外の約5行は EXISTS に進む（race_facts 自身のポリシー `設定 = ANY (racer_ids)` も掛かる）。2433×5 ≒ 12,000 回の主キー引き。hit=64400 は約26 ページ/走で矛盾しないが、hit は温かければ1回数µs で、**12,000 回だけで数秒にはなりにくい**（推測）。EXISTS は OR の中なので半結合にならず SubPlan になる。計画しだいで hashed SubPlan（race_facts を1回 Seq Scan）にもなりうる。
2. **temp 836 ページ**。集約の ORDER BY の並べ替えが work_mem（既定 4MB）を超えた、または Hash Join の溢れ（Batches>1）。決め打ちしない。
3. **返す列が多い**。`r.*`・`to_jsonb(f)` は全列で、画面が使うのは一部（`tablesFromRacerRuns` が読む列）。

plpgsql の中の文は同じ接続で5回を超えると generic plan に移りうる。generic では `race_id >= $2` の見積もりが変わり、race_facts との結合が Hash Join＋Seq Scan に化けうる。**直書きの値の EXPLAIN は custom plan で、本番の経路とは違いうる**。

## 測り方（オーナーが、窓口が 5377ms を取ったのと同じ経路で。読み取りだけ）

SQL Editor は最後の文の結果しか出さない（db-operations.md）ので、BEGIN〜ROLLBACK 型は渡さない。Editor の接続に役や設定を残す形（`set_config(..., false)`・単独の `SET ROLE`）も使わない。5377ms を取った経路（SET ROLE anon が通った実績のある経路）で、次を測る。

事前（読み取り）:
- `SHOW server_version;`（仮説2 の見え方が版で変わる。本番の版は文書に記録が無い＝未検証）
- `SELECT rolname, rolconfig FROM pg_roles WHERE rolname IN ('anon','authenticator','authenticated')`（打ち切りの今の値。3s は 10/31 の記録と 12/18 の窓口の確認）
- `SELECT proname, md5(prosrc), provolatile, prosecdef, proconfig, proacl, obj_description(oid) FROM pg_proc WHERE proname='get_racer_runs'`（適用前の姿。戻し先の確認を兼ねる）
- `SELECT racer_id, count(*) FROM run_facts GROUP BY 1 ORDER BY 2 DESC LIMIT 5`（走数が最大の選手。4189 が最大かは未確認）

EXPLAIN（関数の本文の SELECT。`boatai.facts_racer_id` を立てて、anon で）:
- 本文の直書き版（下の SQL）を**2回続けて**（1回目と2回目の差で仮説4）
- `PREPARE q(int, date) AS <同じ SELECT の 4189・'2019-01-01' を $1・$2 にしたもの>` を作り、`plan_cache_mode` を `force_generic_plan` と `force_custom_plan` の両方にして `EXPLAIN (ANALYZE, BUFFERS) EXECUTE q(4189, '2019-01-01')`（仮説2 の Hash Join の化けを見る）
- 副問い合わせの SubPlan／hashed SubPlan、`race_facts` の loops、Agg の `Disk`／Hash の `Batches` を読む
- 比べ: (a) `to_jsonb(f)`・`r.*` を3列だけにした版（仮説3の上限）、(b) RLS を通さない役（postgres）の版（外の race_facts の RLS も消えるので、**仮説1だけでなく RLS 全体の寄与の上限**）、(c) `TIMING OFF` の版（時刻の計測の負荷で所要が膨らむ）
- `SELECT pg_column_size(get_racer_runs(4189,'2019-01-01'))`（返す量。仮説3と Egress）
- SET ROLE では役の設定（statement_timeout・work_mem）が当たらないので、EXPLAIN の SETTINGS と rolconfig を並べて記録する

```sql
-- 関数の本文の SELECT（213 と同じ。直書き版）
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
SELECT COALESCE(jsonb_agg(to_jsonb(u) - 'built_at' - 'rule_version' ORDER BY u.race_id), '[]'::jsonb)
  FROM (
    SELECT r.*,
           to_jsonb(f) - 'race_id' - 'era' - 'race_date' - 'built_at' - 'rule_version' AS race,
           (SELECT jsonb_agg(jsonb_build_object(
                     'boat_number', o.boat_number, 'racer_id', o.racer_id, 'course', o.course,
                     'start_timing', o.start_timing, 'is_flying', o.is_flying,
                     'finish_mark', o.finish_mark, 'finish_rank', o.finish_rank,
                     'exhibition_time', o.exhibition_time) ORDER BY o.boat_number)
              FROM public.run_facts o WHERE o.race_id = r.race_id) AS boats
      FROM public.run_facts r
      JOIN public.race_facts f ON f.race_id = r.race_id
     WHERE r.racer_id = 4189 AND r.race_id >= '2019-01-01'
  ) u;
```

**この数字が出るまで、下の案は選ばない**。

## 測りの結果と選ぶ案（窓口、2026-12-18 16時台、claude_ro＝BYPASSRLS・PG 17.6・racer 4189・p_from 2019-01-01、直書きの SELECT）

| | 所要 | Buffers | 内訳 |
|---|---|---|---|
| 1回目（冷え） | 5516.6 ms | hit=14103 read=7682 | run_facts r の Bitmap Heap Scan 525ms（read 1996）、race_facts_pkey の Index Scan 1.485ms×2433（read 3605）、副問い合わせ run_facts_pkey 1.114ms×2433（read 2081） |
| 2回目（直後） | 565.4 ms | hit=21781 read=0 | 計画は同じ（Nested Loop。Hash Join への化けなし） |

読み分け: 2回目が 1 秒を下回る → **主因は冷えた読み（I/O、仮説4）**。RLS を通さない役でも 5.5 秒なので、RLS（仮説1）は主因でない。**未測定**: RLS を通した anon の版（RLS の分は上乗せ）、PREPARE の generic/custom、3列だけの版。

### 審査の結論（system-architect、2026-12-18。C2 の下書きと上の測りに対して）
- **C2 は冷えた読みを減らさない（ほぼ確実）**。効くとしても温まった後の SubPlan 2433 回の起動ぶん（数十 ms の見込み、推測）だけ。読むページ数は変わらず、o 側の索引の葉を同じ数だけ引く（半結合の入れ子の索引引きなら）。「race_id の順にまとめて不規則な読みを減らす」も効かない（今も r が Bitmap Heap Scan の物理の順で出るので、o を引く順はすでに上がり順）。race_facts の読み（3605）は C2 でも変わらない（JOIN のまま）。むしろ mine が2回参照され MATERIALIZED の CTE になり、boats は GROUP BY の副問い合わせなので結合の条件が押し込まれず、計画の選び肢が増える（Seq Scan に化けると冷えが大きく悪化する）。**推奨から外す。残すなら、冷えた1回目で Seq Scan に化けていないことの確認を条件にする。**
- **B2（r だけの被覆索引）の効きは約4分の1でなく、ほぼ0の見込み**。r の heap（1996）は消えるが、今は r の heap が o の heap を温めている（kb は race_id 順に入り、同じレースの6艇は同じ heap ページ）ので、o の heap が冷えて同数の同期の読みが増える。o の索引も被覆にしても o の葉の約2000は残る。**外す。**
- **ADR-0113 決定4 の `CLUSTER run_facts USING (racer_id, race_id)` は 213 の後は逆効果**（1レースの6艇が6人の塊に散り、o の heap が1レースあたり約5ページの冷えた読みになる。約+1万、算数による推測で未測定）。ACCESS EXCLUSIVE のロックも要る。ADR に「取り消す」の追記が要る。
- 同値: C2 の SQL は旧本文と jsonb で同値。plpgsql の `SELECT … INTO v_rows FROM (WITH … SELECT …) u;` は正しい。**同じレースに本人の走が2つある行の順だけは旧版でも不定**なので、旧新の両本文を `ORDER BY u.race_id, u.boat_number` にそろえる（旧版が不定なので振る舞いは悪くならない）。DISTINCT は IN が半結合なので要らない（害は無い）。
- 冷えの中身（推測。分けた実測は無い）: 遅いのは入れ子の索引引き約5,700回の同期の読み（btree の葉は先読みされない、約1ms/回）。内訳は race_facts_pkey の葉約1300＋heap約1900、o の run_facts_pkey の葉約2000。r の Bitmap Heap Scan は先読みが効いて軽い（約0.26ms/回）。**race_facts の 3605 の内訳は未測定**（Index Scan の Buffers は葉と heap の両方）。
- 3 秒を切るための算数（推測）: 同期の読みを約2000回未満にしない限り、約2400走の選手は冷えた1回目で 3 秒を超える。**本文の直しだけでは届かない見込みが高い**。ADR-0113 の見直しの契機（3秒を超え始めたとき）はすでに満たしている。

冷えを実際に減らす手（効きは推測、ADR との関係つき。選ぶのはオーナー）:

| 手 | 冷えへの効き | ADR-0113 との関係 |
|---|---|---|
| G1 race_facts に GIN (racer_ids) を足し、本文に `f.racer_ids @> ARRAY[p_racer_id]` を足す | race_facts の葉約1300が消え、heap は Bitmap の先読みに乗る。約3.6s → 約0.5s（推測） | 反しない（索引を足すだけ、RLS は変えない）。表を触るので別の審査と `CREATE INDEX CONCURRENTLY`（232 の形） |
| G2 o を `race_id = ANY(v_ids)` の Bitmap で読む | o の heap はもとから hit なので、葉約2000は残る。小さい | 反しない |
| G3 同じレースの6艇の8列を race_facts に配列で持つ | o の読みが全部消える。G1 と合わせて約2400走でも約1s（推測） | **反する**（追記(2)「顧みた案」で退けた）。覆すなら追記が要る |
| G4 p_to を足し、窓を年ごとに並べて呼ぶ／新しい窓から順に読む | 1回の文が短くなり、並べた読みで I/O が重なる。接続が増える | 決定4 には反しない。#4261 と、出ている古い版（最大約12時間）との両立が論点（今の引数は p_from だけなので、p_to を足すと別の多重定義が要る）。製品の判断 |
| G5 pg_prewarm・Compute を Medium へ | 表と索引が全部キャッシュに収まるなら根本の解決 | 反しない。費用はオーナーの判断。大きさは未測定 |
| G6 画面が打ち切りの後に1回だけ取り直す | 打ち切られた文の読みはキャッシュに残るので2回目は速い見込み（未検証） | 反しない。待ちは約6秒 |
| G7 中継の CDN（ADR-0116）に載せる | 2人目からは速いが、最初の1人は 3 秒のまま | 反しない。冷えの直しにはならない |

C1・E・anon の 3 秒を上げる（全 RPC の守りを緩める）は推さない。

ADR-0113 の見直しの論点: (1) 冷えた1回目に 3 秒を約束するのか、G6 のように取り直して成功すればよいのか (2) 追記(2)「6艇の値は race_facts に配列で持たない」を測りの結果を踏まえて覆すか（G3） (3) 「窓を区切らない」（#4261）を、取得の上で窓を分けて順に読む形で満たしてよいか（G4） (4) CLUSTER の手当ての取り消し (5) G5 の費用。どの手を選んでも追記は要る。

次の測り（読み取りだけ。窓口が claude_ro で。G1 を選ぶ前に）:
- `SELECT pg_size_pretty(pg_total_relation_size('public.run_facts')), pg_size_pretty(pg_total_relation_size('public.race_facts')); SHOW shared_buffers; SHOW effective_io_concurrency;`（G5 の見込み）
- race_facts の読みの内訳: 1回の呼び出しの前後の `pg_statio_user_tables.heap_blks_read` と `pg_statio_user_indexes.idx_blks_read`（race_facts・run_facts とそれぞれの索引）の差（ほかの負荷の雑音が入るので目安）
- G1 の仮の確かめ: まだ読まれていない選手の race_id の配列で、`SET enable_indexscan = off` のうえ `EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM race_facts WHERE race_id = ANY('{…}')`（SET はその接続の中だけ）
- anon の冷えた1回目（下のオーナーの1文）

### 追加の測り（窓口、claude_ro、2026-12-18 16時台）と、オーナーに流してもらう1文
- 別の選手 3746（2364走、未読）の1回目: 3961.7ms（TIMING OFF）、Buffers hit=14329 read=6813（内訳 r heap 1812＋index 22、race_facts 3215、o 側 1786）。**冷えは毎回起きる**（4189 の 5.5 秒と同じ形）。
- anon の版（RLS の上乗せ）は claude_ro が anon の member でなく SET ROLE できないので窓口では取れない。取るならオーナーの SQL Editor（5377ms を取った経路）。

オーナーに流してもらう1文（読み取りだけ。5377ms を取ったのと同じ経路で、まだ読まれていない選手 4084 の1回目と、直後の2回目を続けて）:

> 「5377ms を測ったのと同じ経路（SET ROLE anon が通る形）で、`EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT get_racer_runs(4084, '2019-01-01');` を2回続けて流して、1回目と2回目の Execution Time と Buffers の行（shared hit・read）をそのまま貼ってください」

判定: anon の1回目が 3 秒を超える → 本文の直しだけでは足りない見込みが高い（上の「正直な限界」）。2回目が 1 秒以下 → 温まれば足りる。**4084 が未読か（read が大きいか）は流した結果の Buffers で確かめる**（読み済みなら read が小さく、冷えの測りにならない。そのときは別の選手に替える）。

### G1 の仮確かめの結果（窓口、claude_ro、2026-12-18 16時台。G1 の索引は無いので、race_facts を本人のレース ID の配列で引く Bitmap で代用）
選手 4084（2321走、冷えていた）、`SET enable_indexscan/seqscan = off` のうえ `SELECT f.* FROM race_facts f WHERE f.race_id = ANY (本人のレース ID の配列)`:
- 全体 4101.7ms（TIMING OFF）。race_facts の Bitmap Heap Scan: Heap Blocks exact=1741、Buffers hit=3637 read=4223。
- InitPlan（run_facts r の Bitmap Heap Scan）: Heap Blocks 1890、read=1734（索引 read 21）。
- race_facts_pkey の Bitmap Index Scan（2505 行）: read=2611。差し引き race_facts の heap の read は約 1612（4223−2611）。
- 読み: **G1 の GIN が消すのは pkey の葉の約 2600 回だけ**。race_facts の heap 約 1600 と run_facts（本人の行）約 1700 の冷えた読みは残る（どちらも Bitmap で先読みが効く側）。o 側（他の5艇の run_facts_pkey の葉、約 1800〜2000 回）は今の本文なら残る。1ms/回の同期の読みと 0.26ms/回の先読みの読みで見積もると、G1 単独の冷えた1回目は **約 3 秒前後（推測）**。G1 単独では 3 秒をわずかに超えうる。pg_statio の差は他の接続の読みが混ざるので取っていない。

## 案（関数の本文だけ。表・索引・RLS を変えない案から）

読み分け（測りの後）: **2回目が 3 秒を大きく下回る → 主因は I/O**。B（と B2）を中心にし、効かなければ ADR-0113 の見直し（p_from の既定・計算資源・事前に表へ置く案の再検討）をオーナーに上げる。**2回目も遅い → 計画**（Hash Join・hashed SubPlan・Agg の溢れ）に合わせて A／C2 を選ぶ。

**A. 並べ替えを索引の順に任せる**: 内側に `ORDER BY r.race_id` を置き、外の `jsonb_agg` の `ORDER BY` を外す（本番が PG16 以降なら、外側の ORDER BY を残したまま入力を索引の順にして Sort を省かせる手もある。版と計画を見てから）。ただし並べた副問い合わせからの集約の順は「たいてい保たれる」だけで保証ではなく、PGlite で合っても本番の計画（Hash Join 等）で崩れうる。**使い手は race_id 順を前提にする（racerRunsTables.js）ので、A を採るなら `tablesFromRacerRuns` の前で race_id の順に並べ直す純関数を足して守る**（2433 行の並べ替えは安い）。

**B. 返す列を画面が使う物だけにする**: `tablesFromRacerRuns` と `buildRacerScopedRaceRows` が読む列だけを `jsonb_build_object` で明示し、`r.*`・`to_jsonb(f)` をやめる。列を足すたびに関数の作り直しが要る（215・222・223 の注釈は「to_jsonb(f) で全列を返す」前提）ので、**列の一覧を src/pure に置き、関数と同じ PR で照らす verify を付ける**。出ている古い版が最大約12時間動く（AGENTS.md の配備）ので、**絞る列は新しい版と出ている版の両方が読む列の和集合**にする。出す範囲を狭めるだけなので安全の面は問題ない。

**B2. 被覆索引（主因が I/O のとき。表を触るので別の審査）**: B で列を絞ったうえで、r の読みを heap に行かせない `(racer_id, race_id) INCLUDE (...)` の索引を検討する。f と o の読みは残る。なお ADR-0113 決定4 の手当て「`CLUSTER run_facts USING (racer_id, race_id)`」は、213 で boats が入った後は同じレースの6艇が6ページに散って o の読みが増える逆効果になりうる（推測、未測定）。**この食い違いは ADR-0113 への追記の候補**。
  - **審査（2026-12-18）: ほぼ効かない見込みで外す**（上の「審査の結論」）。

**C2. boats を副問い合わせでなく1回の結合にする**: 本人のレース ID の集合に対して `run_facts o` を1回読み、`race_id` でまとめる。入れ子 2433 回が1回の走査になり、計画が安定する。RLS の評価の行数は同じで、安全の面は INVOKER＋RLS のままなので問題ない。**同じレースに同じ選手の走が2つある場合（racerRunsTables.js）があるので、本人のレース ID の集合は DISTINCT にする**（しないと boats が重なる）。
  - **審査（2026-12-18）: 冷えた読みを減らさない。推奨から外す**（上の「審査の結論」）。

**却下（ADR と verify に反する）**
- **C1（SECURITY DEFINER の内側の関数）**: ADR-0113 決定4 は「SECURITY DEFINER は使わない」で、却下した選択肢にも載っている。INVOKER の外側から呼ぶには内側を anon に開くしかなく、`verify-migration-rls` の規則7（DEFINER を anon／authenticated／PUBLIC に開かない）に当たり、これを緩めるのは作り手には禁止（AGENTS.md 安全の4）。内側の引数を race_id の集合にすると匿名が任意のレースの6艇を引け「1選手分だけ」が崩れ（P0 相当）、racer_id だけにすると全体を DEFINER にするのと同じになる。選ぶなら ADR の改定とオーナーの判断が要る。
- **D（窓を年ごとに分けて呼ぶ）**: Egress は窓が重ならなければ合計は同じなので理由にしない（審査）。本当の論点は、p_to を足すと引数の形が変わり古い版（最大約12時間）との両立に別の多重定義が要ること、R-34 の「窓を区切らない」（#4261）との関係（上の G4）。
- **E（選手ごとの走を表に置く）**: ADR-0113 が避けた二重の正本。

**目標**は、anon の statement_timeout（3 秒）に対し **1 秒以下（最大の選手・p_from 2019。窓口の目安、根拠なし）**。5.4 秒から約 5 倍以上の短縮で、A・B だけで届く保証は無く、主因が I/O なら本文の直しだけでは 3 秒を切れない見込みが高い（推測）。3 秒を超えたまま進める場合は ADR-0113 への追記が要る（見直しの契機が「3秒を超え始めたとき」）。超える間は R-34 の P2 以降（読みの置換）を出さない。

## 適用と戻し（案）

- 適用: 新しい関数の本文だけ（`CREATE OR REPLACE FUNCTION public.get_racer_runs(integer, date)`。引数・戻り値の型は変えないので DROP は要らず、権限は引き継がれる。213 と同じ REVOKE・GRANT を書き直す。書かないなら verify-migration-rls の規則6の `-- function-exempt:` 行が要る）。`SET LOCAL lock_timeout = '10s'`、db-apply（作り手はマイグレーションを作らない）。
- 当てる時: いつでも（表を触らない案のとき）。
- **事前に**本番の `md5(prosrc)` が `292b8203bb1f75a6e5b79a7e65915fc9` であることと、`provolatile`・`prosecdef`・`proconfig`・`proacl`・`obj_description` を記録する（md5 は属性を見ない。213 のままである証拠で、戻し先が正しい証拠）。
- 確かめ: 古い本文と新しい本文を PGlite の同じ表に当て、選手ごとに**戻り値の jsonb が（配列の順も含めて）一致する**ことを verify で見る（B を採るなら列の絞りだけが差）。`verify-facts-racer-guc.js`（既存）を新しい本文でも流す。本番では適用の前後で、anon の経路で走数が最大の選手が 3 秒未満か、数人の選手の `md5(get_racer_runs(...)::text)` が前後で一致するか、属性と新しい md5 を記録する。
- 戻し: 213 の本文に戻す（行99〜142 の CREATE・COMMENT・REVOKE・GRANT を、213 が 212 の戻しを注釈に写した形で全文を db-apply の PR に載せる）。戻した後に `md5(prosrc)` が `292b8203…` に一致し、上の属性が適用前の記録と一致することで確かめる。この md5 は 213 の行99〜の `AS $$`〜`$$;` の間（審査が手元で計算して一致を確認）。

## 未検証・弱い所

- 仮説は全部、EXPLAIN を取る前の推測。「12,000 回」は 2433×5 の算数で、計画は見ていない。
- 本番の PostgreSQL の版・anon の今の rolconfig（10/31 の記録＋12/18 の窓口の確認）・4189 が最大か。
- 目標の 1 秒（窓口の目安）・「約26ページ/走」の検算は目安（根拠なし）。
- A の順序の保証は本番の計画しだいで、純関数の並べ直しで守る前提。
- 文書の食い違い: racerRunsTables.js の頭の注釈は「facts の本体の期間（2025-12-03〜）」、本案は R-34 の「窓を区切らない（kb の 2019-04 から）」（#4261）を前提にしている。今の方針の正は取りまとめの決定（kb の書き直しの後）。

## SQL（C2。そのまま流せる形ではなく、審査とオーナーの許しの後にマイグレーションの PR へ写す下書き）

関数の本文だけを替える（引数・戻り値・権限は 213 のまま）。`to_jsonb(u)` の中身は旧版と同じ（r.* ＋ race ＋ boats）で、戻り値の jsonb は選手ごとに一致するはず（**未検証。マイグレーションの PR で、旧本文と新本文を PGlite の同じ表に当てて jsonb が一致することを verify で見る**。同じレースに同じ選手の走が2つあるデータと、boats が空になるレースを含める）。

```sql
  SELECT COALESCE(jsonb_agg(to_jsonb(u) - 'built_at' - 'rule_version' ORDER BY u.race_id, u.boat_number), '[]'::jsonb)
    INTO v_rows
    FROM (
      WITH mine AS (
        SELECT r.*
          FROM public.run_facts r
         WHERE r.racer_id = p_racer_id
           AND r.race_id >= to_char(p_from, 'YYYY-MM-DD')
      ), boats AS (
        SELECT o.race_id,
               jsonb_agg(jsonb_build_object(
                 'boat_number', o.boat_number, 'racer_id', o.racer_id, 'course', o.course,
                 'start_timing', o.start_timing, 'is_flying', o.is_flying,
                 'finish_mark', o.finish_mark, 'finish_rank', o.finish_rank,
                 'exhibition_time', o.exhibition_time) ORDER BY o.boat_number) AS boats
          FROM public.run_facts o
         WHERE o.race_id IN (SELECT DISTINCT race_id FROM mine)
         GROUP BY o.race_id
      )
      SELECT m.*,
             to_jsonb(f) - 'race_id' - 'era' - 'race_date' - 'built_at' - 'rule_version' AS race,
             b.boats
        FROM mine m
        JOIN public.race_facts f ON f.race_id = m.race_id
        LEFT JOIN boats b ON b.race_id = m.race_id
    ) u;
```

- 旧版との同値の理由: 副問い合わせ `WHERE o.race_id = r.race_id` を、本人のレース ID の集合への1回の `GROUP BY race_id` に替えただけ。ある走の boats が見つからない（RLS で見えない）ときは、旧版の副問い合わせも NULL、こちらも LEFT JOIN で NULL（キー `boats` は両方に残る）。同じレースに本人の走が2つあるときも、2行それぞれに同じ boats が付く。
- RLS・INVOKER は変えない（o の読みは今までどおり RLS を通る）。
- **B（列を絞る）はこの下書きに入れない**: 読みを減らさない（heap は行ごと読む）ので冷えには効かず、画面が読む列の一覧は R-34 P2 以降で増える（今の `racerRunsTables.js` が読むのは boat_number・f_count・finish_rank・is_late_start・race_date・racer_class と race の payout_win・race_status・technique だけで、`buildRacerScopedRaceRows` など後の読み手は含まない）。列を絞ると読み手を足すたびに関数の作り直しが要る。冷えの測り（上の1文）の後、返す量（`pg_column_size`）が問題と分かったときに別の案で出す。

## G1 の設計（下書き。審査待ち。マイグレーションの PR は審査の後）

オーナーが 2026-12-18 に窓口の会話で G1 で進めてよいと答えた（窓口の報告）。順: 索引（SQL Editor で1文ずつ、`CREATE INDEX CONCURRENTLY`。232 の前例どおり db-apply では流さず、適用後に APPLIED.md の行）→ 関数の本文の直し（別のマイグレーション。db-apply）→ ADR-0113 の追記。

```sql
-- 索引（トランザクションの外。1文だけ流す）
CREATE INDEX CONCURRENTLY IF NOT EXISTS race_facts_racer_ids_gin ON public.race_facts USING gin (racer_ids);
-- 確かめ: SELECT indisvalid, indisready FROM pg_index WHERE indexrelid = 'public.race_facts_racer_ids_gin'::regclass;（両方 t）
```

本文の形（下書き。本人のレースを race_facts 側から GIN で引き、本人の行は (racer_id, race_id) の索引で引き、2つを race_id で結合する。計画は審査と冷えた EXPLAIN で確かめる）:
```sql
  WITH mine AS (
    SELECT r.* FROM public.run_facts r
     WHERE r.racer_id = p_racer_id AND r.race_id >= to_char(p_from, 'YYYY-MM-DD')
  ), fm AS (
    SELECT f.* FROM public.race_facts f
     WHERE f.racer_ids @> ARRAY[p_racer_id] AND f.race_id >= to_char(p_from, 'YYYY-MM-DD')
  )
  -- boats は C2 の形か旧版の副問い合わせ（審査で選ぶ。o 側の葉は G1 では減らない）
```
- **G1 単独では 3 秒を切れない見込み**。切るには o 側（他の5艇）の読みを減らす手が要る: G3（同じレースの6艇の8列を race_facts に配列で持つ。ADR の追記(2)を覆す）、または race_facts の行を詰めて heap を減らす等（未検討）。審査で「G1＋何で 3 秒を切るか」を見る。

## G1 の審査の結論（system-architect、2026-12-18。手元の PGlite 18.3・合成データで計画を確かめた。本番は 17.6 で、leakproof の値と計画は本番の読み取りと anon の冷えた EXPLAIN まで推測）

**計画どおりの G1（索引だけ足す）は anon では効かない（P1）。**
- 本文の `f.racer_ids @> ARRAY[p]` は、RLS の掛かる表では GIN の索引条件にならない（`arraycontains` は leakproof でない。`int4eq`・`texteq`・`text_ge` は leakproof）。fm を単独で流すと `Seq Scan on race_facts`（本番は 225MB）。
- run_facts のポリシー（213）の EXISTS が他の5艇の行ごとに race_facts_pkey を引き直すので、G1 で消すはずの葉の読み約 2600 回が anon では戻る。窓口の仮確かめは claude_ro（BYPASSRLS）で取ったので、この2つが見えていない。
- **効かせるには2表のポリシーを `@>` の形に書き換える**（通す範囲は変わらない。RLS の側の条件なので索引条件に上げられる）: race_facts は `racer_ids @> ARRAY[s]`、run_facts は `racer_id = s OR race_id IN (SELECT f.race_id FROM race_facts f WHERE f.racer_ids @> ARRAY[s])`（s は `nullif(current_setting('boatai.facts_racer_id', true), '')::integer`）。他の艇の判定は hashed SubPlan（1回の文で1回作る）。PGlite で選手3人（racer_ids に NULL を含むレースあり）の jsonb が旧ポリシー＋旧本文と一致、設定が空なら両表とも0行。
- 本文の `mine`・`fm` は **`AS MATERIALIZED`** にする（無いと anon で r を1行ずつ引く Nested Loop になり、r の heap 約 1700 回が先読みの効かない同期の読みになる）。MATERIALIZED なら custom/generic のどちらでも Hash Join・r の Bitmap Heap Scan・race_facts の GIN の形（PGlite）。本番の冷えた EXPLAIN で、mine が Bitmap Heap Scan・fm が GIN・Hash Join であることを確かめる。

**冷えた1回目の見積もり（推測）**: 冷えた読みの単価は同じ日でも 0.63（3746）〜0.80（4189）〜1.16ms（4084）でぶれる。先読みの読みは同期の約 0.26 倍。温まった後の CPU（約 0.4〜0.6 秒、4189 の2回目 565ms から）も足す。

| 手（4084 級・2321走） | 冷えた1回目 |
|---|---|
| 今のまま | 4.6〜8.1s（実測 4.0〜5.5s） |
| 索引だけの G1（anon） | 改善しない（fm が Seq Scan に化けると悪化） |
| G1＋ポリシーの書き換え | **2.3〜3.7s**（3 秒は約束できない） |
| 上に effective_io_concurrency の引き上げ | 約 2〜3.2s（今の値も効きも未測定） |
| **G1＋ポリシーの書き換え＋G3** | **1.0〜1.5s**（先読みが効く前提。効かないと 2.8〜4.8s） |
| 行を詰める（race_facts・run_facts） | ほぼ0（読むページ数はレースの数で決まる。ACCESS EXCLUSIVE も要る）。却下 |
| boats を別の RPC にして並べて呼ぶ | B 側に o の葉約 1900 が残り約 2.4〜3.1s。却下 |
| boats の要らない画面に分ける | 却下（`racerRunsTables.js` は本人のコース・他の艇の着・6艇の ST・展示を boats から読む。R-34 の表に要る） |

**推奨: G1＋ポリシーの書き換え＋G3（同じレースの6艇の値を race_facts に配列で持つ）。** 見込み約 1.0〜1.5s。安全の網として G6（打ち切られたら1回だけ取り直す）を足してよい。**ポリシーの書き換えは RLS の変更（セキュリティの判断）、G3 は ADR-0113 追記(2) を覆す設計の変更なので、どちらもオーナーの判断が別に要る**（オーナーが 12/18 に許したのは G1＝索引まで）。

G3 を決める前に測る（読み取りだけ）: `SHOW effective_io_concurrency;`、まだ読まれていない選手で race_facts を Bitmap で引く仮確かめを **TIMING ON** でやり直し、Bitmap Heap Scan の段から Bitmap Index Scan の段を引いて race_facts の heap の1回あたりを出す（4084 は TIMING OFF で分けられなかった）。本番の `proleakproof`（`SELECT proleakproof FROM pg_proc WHERE proname='arraycontains'` が false）。

### G3 の中身（下書き）
- 書き手: `scripts/lib/raceFactsKb.js`・`raceFactsMain.js` の `RACE_FACT_COLUMNS` に列を足す（racer_ids と同じく、その場の艇の行から作る。書き手は1つのまま、ADR 決定2）。
- 列: racer_ids と finish_order 以外の6列（course・start_timing・is_flying・finish_mark・finish_rank・exhibition_time）を配列で。jsonb 1本だとキー名が行ごとに入り約4倍（推測）。1行あたり約 +300B（推測）。量は `count(*)` と `avg(pg_column_size(f.*))`（TABLESAMPLE）で先に測る。
- 艇があるかの印: 今の boats は run_facts の行がある艇を全部出し、racer_id が NULL の艇も含む。racer_ids の NULL は「艇が無い」と「racer_id が NULL」を区別できないので、印の持ち方を決めて verify で見る（未決）。
- 移す順: (1) 列を NULL 可で足し、同じマイグレーションで本文を `COALESCE(配列から作る, 旧の o の副問い合わせ)` にして埋め直しの間も壊さない → (2) 書き手の PR → (3) 埋め直す（kb は層の CLI の `--apply` を半月ずつ、upsertChangedRows で全行書き直しになり WAL・膨らみが出るので夜間。main は毎晩の古い月の順か CLI）→ (4) 一致の SQL（213 の racer_ids の確かめと同じ形）が0件になったら戻り道を外す。
- RLS・匿名に出る中身は増えない（同じ8列は 213 からその選手のレースの範囲ですでに出ている）。

### 索引の手順（`CREATE INDEX CONCURRENTLY`）
- 形: `CREATE INDEX CONCURRENTLY race_facts_racer_ids_gin ON public.race_facts USING gin (racer_ids) WITH (fastupdate = off);` **`IF NOT EXISTS` は付けない**（失敗で残った INVALID の索引を「もうある」として黙って飛ばす）。1回の実行に1文だけ（SQL Editor で）。前に SET も置けない。
- `fastupdate = off`: on だと読みのたびに保留の一覧（最大 4MB）をなめる。cron が15〜30分ごとに書くので溜まる。
- ロック: SHARE UPDATE EXCLUSIVE（読み・書きは止めない。DDL・VACUUM・ANALYZE は待つ）。cron の書き込みが静かな時間（夜間）に当てる。所要は目安（根拠なし）で数十秒〜数分。
- 事前: `SELECT to_regclass('public.race_facts_racer_ids_gin')` が NULL、`proleakproof` が false、213 の一致の SQL が0件。事後: `indisvalid`・`indisready` が t、`pg_get_indexdef` に fastupdate=off、`pg_relation_size` を記録。失敗したら `DROP INDEX CONCURRENTLY IF EXISTS public.race_facts_racer_ids_gin;` を1文で流してから作り直す。
- db-apply に載せない理由: db-apply はファイルを1つのトランザクションで流し、inspect が `CONCURRENTLY` を拒む（`scripts/lib/dbApplySqlParts.js` の REJECT_RULES、`docs/operation/db-apply.md`）。CONCURRENTLY でない CREATE INDEX は SHARE ロックで cron の書き込みを止める。232 と同じく、手で当てた後に SQL のファイルと APPLIED.md の行を同じ PR に入れる。232 との違い: 232 は部分の btree 2本（1.4MB・16MB）、今回は全行の GIN で fastupdate を指定する。

### 本文・ポリシーの直しのマイグレーション（索引の後。db-apply）
- 順: 索引（手）→ ポリシーの書き換え＋本文 → anon で冷えた測り → G3（列と本文）→ 書き手 → 埋め直し。
- 冒頭に `DO` で `pg_index` の indisvalid を見て、無ければ RAISE（索引が無いまま当たると MATERIALIZED の fm が Seq Scan になり全選手で打ち切り）。
- 事前の記録: md5 `292b8203bb1f75a6e5b79a7e65915fc9` と属性に加え、`pg_policies` の2本の qual。
- 戻し: 213 の本文を**そのまま**（md5 が一致すること。`ORDER BY u.race_id, u.boat_number` は新しい本文にだけ入れる）、213 の2本のポリシーを戻す（今回の形はどちらも互いを参照しないので戻す順は自由）。索引は残してよい（消すなら `DROP INDEX CONCURRENTLY`）。
- jsonb の一致の verify（新しい `verify-*.js`）: 旧本文は同じレースに本人の走が2つあると順が決まらないので、比べる前に (race_id, boat_number) で並べる。入れる場合: 同じレースに本人の走が2つ・boats が空・racer_ids に NULL を含む・racer_ids と run_facts.racer_id が食い違う（BYPASSRLS の呼び出しでは新しい本文はその行を落とす。前提の一致の SQL が0件）。本番の前後の比べは md5 の文字でなく jsonb の `=`。

### ADR-0113 の追記案
決定4: 「CLUSTER か INCLUDE の索引」の取り消し。RLS の式: race_facts を `@>`、run_facts の EXISTS を `IN (SELECT … @> …)` に替える理由（leakproof・行ごとの pkey 引き）と、通す範囲が変わらないこと。索引: race_facts_racer_ids_gin（fastupdate=off、CONCURRENTLY を手で）。G3 を採るなら追記(2) を覆す理由（冷えた1回目の同期の読みの算数・範囲6列・二重の値を同じ組み立てで作る・一致の SQL・移す間は o の副問い合わせへ戻る・「boats に列を足すときはこの ADR を見直す」）。見直しの契機の測り方: 「anon・冷えた1回目・走数が最大の選手」。決定4の本文は今も「関数に SET 句」「race_facts は EXISTS」と書いてあるので、追記のとき「追記で置き換え」の注を付ける。

## TIMING ON の仮確かめと、見積もりの訂正（窓口、claude_ro、2026-12-18 17時前。選手 3946・2379走・冷えていた）
- `effective_io_concurrency` = 200。`arraycontains` の `proleakproof` = false（審査の P1 の前提どおり）。
- 全体 4608ms。段ごと: run_facts r の Bitmap Heap（InitPlan、Heap Blocks 1906、read 1474）約 1663ms＝**約 1.1ms/read**。race_facts_pkey の Bitmap Index Scan は 3217ms で終わり、InitPlan を引いて約 1554ms（read 2087＝**約 0.74ms/read**）。race_facts の Bitmap Heap の段は 3219→4607 の約 1388ms（heap の read は 3471−2087＝約 1384、Heap Blocks 1809＝**約 1.0ms/read**）。
- **訂正**: 審査の見積もりは「先読みの効く読みは同期の約 0.26 倍」としたが、eic=200 でも **Bitmap Heap の読みは約 1.0〜1.1ms/read で、先読みの効きは見えない**。r の heap（約 1.66s）と race_facts の heap（約 1.39s）＝約 3.05s は、G1 でも消えない。
- 読み直し（推測）: G1＋ポリシーの書き換えで消えるのは pkey の約 1.55s だけ。この測りには o 側（他の5艇、葉 約 2000 回＝約 1.5〜2s）が入っていないので、**G1＋ポリシーの書き換えの冷えた1回目は約 5 秒前後**（3.05s＋o 側＋温まった後の CPU 約 0.5s）。**G3 を足しても約 3.5 秒前後（3.05s＋CPU 0.5s）で、3 秒を切らない見込み**。審査の「G3 で約 1.0〜1.5s」は先読みが効く前提だったので取り下げる。
- 3 秒に届きうる組み合わせ（すべて推測）: **G1＋ポリシーの書き換え＋G3＋B2（r の被覆索引）**。G3 で o の読みが消えると、B2 の理由（r の heap が o の heap を温めている）がなくなり、r の heap 約 1.66s を index-only で消せる（`run_facts (racer_id, race_id) INCLUDE (画面が読む列)`。列が増えると索引の作り直し）。残りは race_facts の heap 約 1.39s＋GIN の数ページ＋CPU 約 0.5s で約 2〜2.5s の見込み。表に索引と列を足すので、G3 とあわせて審査し直す。
- ほかの手の見え方: **G5（キャッシュ・Compute の増強）は 2表合計 885MB が shared_buffers 512MB を超える**ので、prewarm だけでは収まらず、Compute を上げる前提（費用はオーナーの判断）。**G6（打ち切り後に1回取り直す）と G7（CDN）は、冷えた1回目そのものは速くならない**。
- 結論（推測）: **索引と本文の直しだけでは、冷えた1回目を 3 秒未満に確実に収める手は見えていない**。G1 を単独で進めても効かない（上の審査）ので、**G1 の索引は先に作らず、方針をオーナーが決めてから**にする。選択肢: (a) G1＋ポリシー＋G3＋B2 の全部を、冷えた EXPLAIN で段階的に確かめながら進める（表・RLS・ADR の変更が多い）、(b) Compute の増強（G5）、(c) 画面側で受け入れる（初回は打ち切り→取り直し、G6。R-34 P2 以降の体験の判断）。

## G4 と G1 系の比較審査（system-architect、2026-12-18）と、窓の前提の訂正

**P1: この文書の「p_from は kb の始まり（2019-04）が通常」の前提は、repo の根拠から外れている。** `#4261` の本文（`docs/design/racer-period-stats/analysis/e30-fuel-venue-shift.md:13`）が決めたのは「選手の **2年の窓** を E30（新燃料）で区切らない」ことで、全期間を読む決定ではない。今の画面は `racerHistoryCutoff()`（730日）で読み（`src/services/racerQueries2.js` の `getRacerScopedRaceStats`、`src/pure/racerHistoryWindow.js`）、集計はクライアントがする。全期間を読むという決定は repo の中に見つからない（**取りまとめの決定が別にあるかは未確認**。R-34 P2 の窓を取りまとめに確かめる）。この文書の実測は p_from=2019-01-01（約2400走）の最悪側で、730日の窓なら約630走（4189 の年平均約316走から推定）。

**G0（730日の窓のまま、DB を変えずに測る）を先にやる**: 冷えた1回目は走数にほぼ比例する（1走あたり約2.9〜3.2回の読み、実測 1.68〜2.27ms/走）。式 `T ≈ T_fix + n × (ρ × c_read + c_cpu)`（ρ=2.9〜3.2、c_read=0.6〜1.2ms、c_cpu≈0.23ms/走、T_fix は数十 ms。推測）:

| 走数 | 実測の率で | 式の幅で |
|---|---|---|
| 350 | 0.6〜0.8s | 0.7〜1.4s |
| 630（730日の窓） | 1.1〜1.4s | 1.25〜2.5s |
| 2433（実測） | 4.1〜5.5s | — |

**窓口の仮説「画面は1ページずつ・新しい順に読むので1回を約350走に絞れる」はどの画面にも当てはまらない**: ページ送り（`racerPerformanceView.js` の `VC_RACE_PAGE_SIZE=10`）は 730日を全部読んだ後の手元のページ送り。使い手（`useBasicInfoData.js:219`・`RaceWakuInfoTabData.jsx:74` ほか）は全窓を読んでから集計する。**画面は6人の選手を並べて取る**ので、3秒の判定は1本でなく**6人を同時に冷えた状態**で見る。

| | G0（730日のまま測る） | G4（p_to・1年ごとに並べる） | G1＋ポリシー＋G3（＋B2） |
|---|---|---|---|
| 冷えた1回目 | 約630走で 1.1〜2.5s（推測） | 1年ごと 0.6〜1.4s。全期間の総量は変わらず、集計の画面では根本の直しにならない（6人×8年=48本） | 全期間で約3.5s、B2 も足して約2〜2.5s |
| DB の変更 | なし | 関数の署名だけ（DROP＋CREATE）。表・索引・RLS は変えない | GIN・RLS の式・race_facts の列・埋め直し（kb 37万行の WAL）・被覆索引 |
| ADR | 追記（見直しの契機の測り方・CLUSTER の取り消し） | 決定4 に p_to を追記 | 追記(2) を覆す・RLS の式・索引 |
| 古い版との両立 | 問題なし | P2 の前なら問題なし | 本文と表を段階で移す |
| 画面の手間 | なし | 合わせ・並べ替え・1本でも失敗したら全体を失敗に（ADR-0069）・境目 | なし |
| 戻しやすさ | — | 高い（213 の本文と md5） | 低い（列と埋め直し） |
| オーナーの判断 | 窓の確認だけ | 製品として窓をどう読むか | RLS（セキュリティ）・ADR を覆す・費用 |

**推奨: 先に G0**（R-34 P2 の窓を確かめ、730日の窓で anon・冷えた・6人同時を測る）。足りないときだけ G4（1年単位で並べて呼ぶ）。G1＋ポリシー＋G3（＋B2）は、全期間を1回で 3 秒未満にすると決めた場合の最後の手として残す。段階案（G0 → G4 → G1 系）は取れる（重ねると G1 の fm〔GIN〕が race_id の範囲で絞れず窓ごとに全年分の heap を読みうるので、冷えた EXPLAIN で確かめる）。

**G4 の引数の形（P1）**: `CREATE OR REPLACE` では引数を変えられない。**`get_racer_runs(integer, date, date DEFAULT NULL)` を今の2引数の版と並べて置くのは不可**（2引数の呼び出しが両方に当たり、SQL は "is not unique"、PostgREST は PGRST203 で古い呼び出しが壊れる）。取れる形: (a) DROP＋CREATE で `p_to date DEFAULT NULL` を足す（本文は1つ。省いた引数は既定値で解決）、(b) 既定値なしの別の多重定義 `(integer, date, date)`（古い版は md5 292b… のまま、本文が2つ）。**今は本番に `get_racer_runs` の呼び手がいない**（`getRacerRunsTables` は #5113 でまだ呼ばれていない）ので、**P2 を出す前に署名を変えるなら古い版との両立は問題にならない**（上の「別の多重定義が要る」は不正確）。推奨は (a) を P2 の前に。権限: 113 で既定の EXECUTE が剥がされているので、新しい署名ごとに `REVOKE ALL … FROM PUBLIC` と anon・authenticated・service_role への `GRANT EXECUTE` を、1関数1文・署名つきで書く。意味は半開区間 `[p_from, p_to)`（`race_id < to_char(p_to,'YYYY-MM-DD')`、p_to が NULL なら上は開いたまま、`p_to <= p_from` は RAISE）。ADR-0113 の追記 2026-11-27 が禁じたのは `SET boatai.*` の SET 句だけで、`SET search_path = public` は残してよい。

**3 秒未満の判定**: anon（オーナーの SQL Editor の経路）・冷えた（`read/走 ≥ 2.5`、下回ったら別の選手）・**P2 が実際に使う窓で走数が最大の選手**・6人同時・generic plan（`PREPARE`＋`force_generic_plan`）でも。線は Execution Time ≤ 2s（目安、根拠なし。通信と同時の呼び出しの余白）。

**G0 の手順**: (1) 窓口が claude_ro で、730日の窓の走数の上位 `SELECT racer_id, count(*) FROM run_facts WHERE race_id >= '<今日−730>' GROUP BY 1 ORDER BY 2 DESC LIMIT 5`、年ごとの最大、未読の2〜3人の `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)`。(2) オーナーに anon の1文、窓口に Supabase の Disk IO budget（eic=200 でも先読みが見えず約1ms/read という形は Small の Disk IO の枠の天井とも合う〔推測〕。天井なら G4 の並列も G5 の見方も変わる）。(3) G4 を選ぶなら、署名の変更は db-apply の1トランザクション（事前に md5 292b…・proacl・依存が0、事後に `pg_get_function_identity_arguments`・anon の2引数の呼び出しが適用前と jsonb の `=` で一致、年ごとの呼び出しを足した物が2引数の結果と一致。戻しは DROP して 213 の本文を全文流し md5 の一致）。

## G0 の測り（窓口、claude_ro＝BYPASSRLS、2026-12-18 17時台、TIMING OFF。730日の窓 `race_id >= '2024-12-18'`）
- 730日の窓の走数の上位: 5018＝622・4856＝615・4189＝614・3612＝612・4199＝607・4000＝606（どれも約 600〜620 走。最大でも約 630 の見積もりの内）。
- 直書き版の SELECT: **5018＝601.99ms**（hit 4697・read 896、r は Index Scan、race_facts read 810、o read 70）、**4856＝749.21ms**（hit 4714・read 871、race_facts read 704、o read 124）。read/走は約 1.4〜1.45。
- 注意: 2.9〜3.2 回/走（全期間の冷えた測り）より少ないのは、**最近の分が一部温まっているため（完全な冷えではない）**。それでも 3 秒の約 1/4。**BYPASSRLS の値**で、anon の RLS の上乗せは未測定（オーナーの SQL Editor でしか取れない。730日の窓・最大の選手 5018 を2回、窓口が頼む）。
- 読み: **G0（DB を変えず 730日の窓のまま）は RLS 抜きでは成り立つ**。推奨は G0。残る確かめ: (1) anon の冷えた1回目（5018）、(2) 6人同時（レースの画面）、(3) R-34 P2 が読む窓が 730日か全期間か（窓口が取りまとめに確認）。全期間を1回で読むと決まった場合だけ G4・G1 系に戻る。G1 の索引・ポリシーの書き換え・G3 は、今は作らない。

## 窓の決定（取りまとめの報告、2026-12-18）と、推奨の確定

- オーナーが **2026-12-04 朝に取りまとめの会話で決めている**（原文「選手の集計の期間は推奨どおり」）: 読む材料（率・ST・コース別・条件別・会場別）は**直近2年（730日）**、物語（通算・期ごとの推移・節目）は**全期間**。同日、窓口経由で「E30 で区切らず直近2年、会場の注記なし」も決めた。記録は取りまとめの進捗の一枚（12/04 朝の行）で、repo には入っていない（取りまとめの報告）。**よって `get_racer_runs` で読む表（R-34 の読む材料）は 730 日でよく、全期間を読む決定は無い。**
- これを受けて **推奨は G0（DB を変えず 730日の窓のまま）に確定**。G1（ポリシーの書き換えを含む）・G3・G4 は、G0 で足りないと分かったとき（anon の冷えた1回目が線を超える）の次の手にする。オーナーの「G1 で進めてよい」は全期間を前提にした答えなので、G0 に変えることは窓口からオーナーに一言伝える。
- 物語の側（通算・期ごとの推移・節目）がこの関数を使う予定: repo の設計文書・src の中に `get_racer_runs` を使う記述は見つからない（今の呼び手は PGlite の verify だけ。**予定は未確認**で、取りまとめの R-34 の計画で決まる）。物語が全期間をこの関数で読むなら、そのときだけ G4（p_to で年ごとに）か G1 系が要る。
- 730日の窓の冷えた1回目を測る SQL（窓口が claude_ro で。まだ測っていない走数 600 超の選手 3612・4199・4000 で。直書き版は上の「測り方」の SELECT の `4189`・`'2019-01-01'` を替える）:
```sql
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT COALESCE(jsonb_agg(to_jsonb(u) - 'built_at' - 'rule_version' ORDER BY u.race_id), '[]'::jsonb)
  FROM (
    SELECT r.*,
           to_jsonb(f) - 'race_id' - 'era' - 'race_date' - 'built_at' - 'rule_version' AS race,
           (SELECT jsonb_agg(jsonb_build_object(
                     'boat_number', o.boat_number, 'racer_id', o.racer_id, 'course', o.course,
                     'start_timing', o.start_timing, 'is_flying', o.is_flying,
                     'finish_mark', o.finish_mark, 'finish_rank', o.finish_rank,
                     'exhibition_time', o.exhibition_time) ORDER BY o.boat_number)
              FROM public.run_facts o WHERE o.race_id = r.race_id) AS boats
      FROM public.run_facts r
      JOIN public.race_facts f ON f.race_id = r.race_id
     WHERE r.racer_id = 3612 AND r.race_id >= '2024-12-18'
  ) u;
```
  冷えているかは Buffers の read で見る（read/走が約 1.4 より小さければ温まっているので別の選手に替える。全期間の冷えは約 2.9〜3.2）。anon の上乗せはオーナーの SQL Editor（`SET ROLE anon` が通った経路。`boatai.facts_racer_id` を立てるので、関数 `SELECT get_racer_runs(5018, '2024-12-18')` を `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)` で2回）。

### G0 の測りの追加（窓口、claude_ro、2026-12-18 17時台、TIMING OFF）
- 3612（612走、窓 2024-12-18）＝**1370.66ms**、hit 4657・read 840（read/走 約 1.37）。r は Index Scan（read 86）、race_facts read 496、o read 258。read の数は前の2人（5018・4856）と同じくらいなのに時間が約倍で、1回の読みが約 1.6ms と遅い（その時の IO の込み具合で揺れる、推測）。
- 730日の窓で最大級の選手の BYPASSRLS の値は **0.6〜1.4 秒**（3 人）。anon の上乗せはオーナーの SQL Editor の測りを待つ。

## anon の測り（オーナー、SQL Editor、2026-12-18）と、推奨の改め（system-architect の審査）
**この節が上の「G0 に確定」「anon の上乗せは未測定」より新しい。上の2つは読み替える。**
- `get_racer_runs(5018, '2024-12-18')`（622走）: **1回目 2681.327ms**（hit 17254・read 1796・dirtied 1）、**2回目 167.596ms**（hit 19050・read 0）。温まれば RLS 込みで約0.17秒で、遅さは全部ディスクの読み。1回目の線（Execution ≤ 2s）を超えた。
- anon の read が BYPASSRLS（896）の倍に見えるのは RLS のせいではなく、**比べた BYPASSRLS の値が一部温まっていたため**と見る（推測）: anon の 1796/622＝2.89 read/走は、全期間を冷えた状態で測った 2.9〜3.2 とそろう。バッファの総数も、anon は 17254＋1796＝19050（2回目の hit と一致）、BYPASSRLS は 4697＋896＝5593。差 13457 を他の5艇×622走＝3110 回の EXISTS で割ると約4.3ページ/回で、race_facts_pkey の深さ3＋heap 1 と合う。EXISTS は直前の JOIN で f として読んだのと同じ葉・同じ heap を引くので、冷えていても新しい read にはならない。**RLS が増やすのは hit（CPU）だけ。** 反証の残り: 窓口の 5018 の測り（17時台、claude_ro）の**後**に anon で read 1796 なら、数十分でバッファから追い出されたことになり、「温める」系の手の前提が崩れる。2つの測りの時刻の順を確かめる。
- 時間に直す（推測）: (2681−167)ms÷1796 read ≈ 1.40ms/read。BYPASSRLS からの逆算は 0.5〜1.45ms/read。730日の窓・約620走の冷えた1回目 ≈ 1800×(0.5〜1.45)ms＋0.17s ＝ **1.1〜2.8s、IO の揺れの裾は約5s**（3612 は同じ read 数で約2倍）。

| 案 | 冷えた1回目の見込み | DB の変更 | 判定 |
|---|---|---|---|
| G0+（何もしない） | 1.1〜2.8s、裾は約5s。2回目は 0.17s。6人同時は未測定 | なし | 線を超える日がある |
| R（ポリシーの書き換えだけ） | **read は変わらない**。減るのは EXISTS の CPU だけで 0.1s 未満（推測）。GIN なしで `IN (SELECT …)` にすると race_facts を全部読み（約2.8万ページ）**悪化** | RLS の式（2表）＋GIN | 外す（G1 と抱き合わせでしか検討しない） |
| S（DEFINER） | read は同じ約1800（減るのは hit だけ） | 関数の属性・ADR-0113 の改定 | **外す**: 読みを減らさないのに守りの層を1枚外す。ADR-0113 決定4・却下の節・オーナーの条件（表を直に開けず INVOKER の RPC）に反する |
| G4（1年ずつ2本を並べる） | 1本約900 read で 0.6〜1.5s（IO が並べて進む前提）。Disk IO の枠が天井なら効かない（未検証）。合計の読みは減らない | 署名の変更（DROP＋CREATE） | U の次の手 |
| **U（57014 のときだけ1回取り直す）** | 打ち切りで読んだページは共有バッファに残るので、2回目は「残りの読み＋0.17s」で 0.2〜2.5s（推測）。**利用者の待ちは最悪で約4〜5.5s**、失敗はほぼ消える（推測） | **なし** | **推奨** |

**推奨は U**: `getRacerRunsTables`（`racerQueries13.js`）の中で、`error.code === '57014'`（statement timeout）のときだけ1回取り直す。DB は変えない・マイグレーションの PR は要らない。種類で分ける try/catch なので AGENTS の落とし穴の規則に合う（注釈に理由）。ほかの失敗は今のまま throw（ADR-0069）。`withCache` は失敗を保存しない（`src/services/core.js:230-242`）ので組み合わせられる。verify は、57014 で1回だけ再試行すること・2回目の失敗と別のコードは throw することを、関数を import して確かめる。オーナーの判断は「初回だけ最大約4〜5秒待つのを受け入れるか」の1点。代わりに **ADR-0113 の追記**（見直しの契機に当たった記録、冷えた初回は取り直しで受ける決定、3 秒の測り方〔anon・冷えた・窓の最大の選手・6人同時〕、CLUSTER の取り消し）が別 PR で要る。

**順序**: (1) 仮説を確かめる最小の測り（下）→ (2) 6人同時の冷えた測り（窓口が claude_ro で未読の6人を別々の接続で同時に。Disk IO の枠が天井かもここで分かる）→ (3) U の実装（画面の PR）→ (4) ADR の追記 → (5) 2 で取り直しも 3 秒を超えるなら G4、G1＋ポリシー＋G3＋B2 はその後。そのときのマイグレーションの PR の前に要る確かめ: md5 292b8203…・proacl・`pg_policies` の qual の記録・`pg_depend` の依存0・年ごとの呼び出しを足した物が2引数の結果と jsonb の `=` で一致。任意の後段: `get_racer_runs` を `RELAY_RPCS`（`api/_lib/sbRelay.js:35`、ADR-0116）に載せる（2人目以降の冷えを避ける。ただし 57014 が 5xx で返るかは未検証なので取り直しは U で明示する）。

**仮説を確かめる最小の測り**（オーナーの SQL Editor。まだ誰も測っていない 4199〈607走〉。Editor が複数の文を暗黙の1トランザクションで流す前提で、効いたかは最上段の r の行数が約607であることで見る。0行なら GUC が次の文へ渡っていない。read/走 が 2.5 未満なら温まっているので 4000 に替える）:
```sql
SET LOCAL transaction_read_only = on;
SET LOCAL ROLE anon;
SELECT set_config('boatai.facts_racer_id', '4199', true);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, VERBOSE)
SELECT COALESCE(jsonb_agg(to_jsonb(u) - 'built_at' - 'rule_version' ORDER BY u.race_id), '[]'::jsonb)
  FROM (
    SELECT r.*,
           to_jsonb(f) - 'race_id' - 'era' - 'race_date' - 'built_at' - 'rule_version' AS race,
           (SELECT jsonb_agg(jsonb_build_object(
                     'boat_number', o.boat_number, 'racer_id', o.racer_id, 'course', o.course,
                     'start_timing', o.start_timing, 'is_flying', o.is_flying,
                     'finish_mark', o.finish_mark, 'finish_rank', o.finish_rank,
                     'exhibition_time', o.exhibition_time) ORDER BY o.boat_number)
              FROM public.run_facts o WHERE o.race_id = r.race_id) AS boats
      FROM public.run_facts r
      JOIN public.race_facts f ON f.race_id = r.race_id
     WHERE r.racer_id = 4199 AND r.race_id >= '2024-12-18'
  ) u;
```
判定: o の `Index Scan using run_facts_pkey` の Filter の中のポリシーの SubPlan（`Index Scan using race_facts_pkey`）の loops が約3000、hit が約1.2〜1.3万で **read が約0なら仮説は確定**（R・S は読みに効かない）。read が数百以上なら外れで、R（GIN を伴う G1）を候補に戻す。窓口は直後に未読の 4000 で同じ SELECT（`SET ROLE`・set_config は無し、claude_ro）を流し、read/走 が anon とほぼ同じ（約2.9）なら「冷えれば RLS の有無で read は同じ」の裏が取れる。`SET ROLE` の測りには役の statement_timeout が当たらない（関数の呼び出しとは打ち切りの条件が違う）。

未検証: 57014 が supabase-js の `error.code` に出るか（手元の PGlite では出ない。録画の e2e か本番で1回）、Supabase の Editor で SET LOCAL が次の文へ残るか、Disk IO の枠（Small の IOPS）、shared_buffers 512MB に730日分（約230MB、推測）が他の表と取り合って収まるか。

### 4000 の測り（窓口、claude_ro＝RLS なし、TIMING OFF、2026-12-18 夕方）
- 4000（606走、窓 2024-12-18）: **Execution Time 2490.795ms**、hit 3902・read 1561（read/走 2.58）。r read 466・race_facts read 621・o read 474。**RLS 抜きでも冷えた1回目は約2.5秒**で、仮説（遅さは読み、RLS は hit だけ）と合う。
- 時刻の順: 5018 の claude_ro（602ms・read 896）が先（16時前後）、オーナーの anon（2681ms・read 1796）が後（17時台）。**数十分で追い出された見込み**で、温める手（先読み・cron）は効きにくい。「1回目の見込み 1.1〜2.8s」の上の側が実際に出る（BYPASSRLS でも 2.5s）。
- 6人同時の測りは、窓口の execute_sql が1本ずつしか流せず取れない（未測定のまま。U の実装の後に本番の画面で見る）。
- 仮説確定の測り（4199 の anon の SQL）をオーナーに頼むかは、窓口が U の問いと一緒に判断する。
