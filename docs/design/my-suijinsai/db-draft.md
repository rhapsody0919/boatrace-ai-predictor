# 未審査の案。適用の根拠にしない

/my の水神祭の部品に「デビューn走目」を出すための、出走回数の列の案。マイグレーションは作り手が作らない（AGENTS.md の安全の3）。人がマイグレーションの PR にし、番号は PR を作るときに origin/master の最大＋1。本番 DB には接続していない（安全の2）ので、下の「未検証」は人が確かめる。

## なぜ要るか

- 今の `rookie_milestones.run_no` は、`scripts/lib/rookieMilestones.js` の `scanMilestones` が has_result のレースに番組へ載った走を全部数える（欠場・失格の走も数える）。
- 公式の出走回数は、1〜6着＋F＋L1＋K1＋S1＋S2 で、K0・L0・S0（選手責任外）を数えない（`docs/knowledge/data-definitions.md` の期別成績の節。末尾1は選手責任で出走に数え、0は責任外で数えない。S1/S2 の区別は公式に説明が無く未確認）。
- 報道の「n走目」と run_no がずれる疑い: 寺田夢生は報道246・DB 249（差3）。原因は責任外の欠場などを数えているため、という仮説（未検証）。この差のまま画面に出さない。
- 公式はデビュー日・初1着の日・通算の出走回数を出していない。だから「n走目」は当サイトの集計で、公式の出走回数と同じ規則にそろえて初めて、報道と照らせる。

## 案

`rookie_milestones` に列を足す（表の定義は `docs/design/outer-boats-alert/db-draft.md`）。

```sql
SET LOCAL lock_timeout = '10s';

-- 公式の出走回数にそろえた、その走までの通算（その走を含む）。NULL は「そろえられていない」
ALTER TABLE public.rookie_milestones
  ADD COLUMN IF NOT EXISTS official_run_no integer;
COMMENT ON COLUMN public.rookie_milestones.official_run_no IS
  '節目の走が、デビューから数えて何走目か。公式の出走回数と同じ規則（1〜6着・F・L1・K1・S1・S2 を数え、K0・L0・S0 は数えない）。NULL は、デビューからの記録がそろっていない／規則をそろえられない';
```

- 新しい列は NULL 可で足すだけ（既存の行・既存の読み手に影響しない。RLS・GRANT は表のまま変えない）。
- 画面は `official_run_no IS NOT NULL` の選手にだけ「デビューn走目」を出す（PR2）。NULL の選手は何走目を出さず、水神祭の事実だけを出す。

## 朝のジョブの数え方（コードの案、マイグレーションではない）

`scripts/daily/generate-rookie-daily.js` の節目の数え直し（直近7日）で、`official_run_no` も書く。数え方は純関数にして `scripts/lib/pure/` に置き、`scanMilestones` の `n` とは別に持つ。

1. 走ごとに、その艇の公式の着の符号（`race_results` / `race_facts` の `official_finish_code`。K の生コード）を見て、数える走かを決める。数える: 着 1〜6、F、L1、K1、S1、S2。数えない: K0、L0、S0、出走表にあって走っていない走（欠場の0）。
2. 符号が NULL・未知の走が1つでもあれば、その選手は `official_run_no = NULL`（推測で数えない）。
3. 「デビュー」は最初の走（has_result のレースの最初の日）。これより前の記録が DB に無い選手（今の `race_facts` が遡れる範囲より前にデビューした人）は、数え始めが本当のデビューと言えないので NULL にする。判定は、登番の期の初出走の年月が `race_facts` の範囲に入っていること。
4. 再実行しても同じ値になる（upsert、変わらない行は書かない `scripts/lib/unchangedRows.js`）。過去分は `scripts/maintenance/` の CLI で同じ関数を回す。

## 検証の手順（適用の前後）

人が本番で確かめる（作り手は本番に繋がない）。

| 照らす先 | 見ること | 合格 |
|---|---|---|
| 寺田夢生（報道246走目） | 初1着の `official_run_no` | 報道と一致。今の run_no=249 との差が、K0・L0・S0 や欠場の走の数と一致する |
| 薗頭心（報道172走目） | 同上 | 一致 |
| 得山大輝 | 同上 | 報道があれば一致。無ければ公式の期ごとの出走回数（`racer_period_stats` の starts の合計）と一致 |
| 直近7日の初1着の全員 | `official_run_no` が NULL の人数と理由 | NULL の理由が「記録が遡れない」だけで、符号 NULL・未知が無い |
| 公式の期ごとの出走回数 | 数え方の規則を `racer_period_stats` の starts に当てて、一致率を見る | 一致しない期があれば、その差の符号を調べてから適用する（S1/S2 の区別が未確認） |

3人の報道の数字と一致しない規則は、適用しない（画面に出さない）。

## 適用と戻し

- 適用: 人が ALTER を本番に流す → 朝のジョブの数え方の PR をマージ → 過去分の CLI を回す → 上の検証。
- 戻し: 画面の PR2 を戻す（または `official_run_no` を見ない）→ `ALTER TABLE public.rookie_milestones DROP COLUMN IF EXISTS official_run_no;`。列を足しただけなので、他の機能へは影響しない。

## 未検証

- 寺田の差3が責任外の走で説明できること（本番の `race_facts` を見ていない）。
- `official_finish_code` が `race_facts` の全走に入っていること、K0・L0・S0 の割合。
- S1 と S2 を両方数える決まりの根拠（公式に説明が無く未確認）。
- `race_facts` が遡れる範囲（BOA-1719 の取り込みで広がる）。広がれば NULL の選手が減る。
