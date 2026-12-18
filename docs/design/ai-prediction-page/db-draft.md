# 未審査の案。適用の根拠にしない

/ai-prediction の「当たった割合」の表（オーナー承認 2026-12-18、[mock-redesign-2026-12-17](mock-redesign-2026-12-17/mock.html)）の材料を、`outer_alert_daily` の新しい列 `picks` に日ごとの件数で持つ案。マイグレーションは作らない（AGENTS.md 安全の6点の3）。適用と過去分の書き込みはオーナー。

審査: system-architect 2026-12-18（案Z を推奨。既存の jsonb に足す案は朝のジョブと backfill CLI に黙って消される）。この SQL と手順は未審査。

## なぜ新しい列か

- 画面で `outer_alert_predictions` を数える案は、`p_trifecta`（120個の実数）で1日 約150KB・30日で約4.5MB の転送になる
- `outer_alert_daily.boats` は `withNonrookieBase`（scripts/daily/generate-rookie-daily.js）が "5"・"6" だけで作り直す。`calib` は `backfill-outer-alert-nonrookie-base.js` が丸ごと書き直す。足したキーは黙って消える
- 新しい列なら、書く CLI はその列だけを update する（読んで書き戻さない）。既存の書き手・verify の期待値に触れない

## SQL の案

```sql
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.outer_alert_daily ADD COLUMN IF NOT EXISTS picks jsonb;  -- NULL 可。足すだけ（expand）
COMMENT ON COLUMN public.outer_alert_daily.picks IS
  'AI予想タブの朝の見込みの当たりの日ごとの件数（/ai-prediction の当たった割合）。形は下の「picks の形」。NULL＝まだ数えていない日。朝の見込みだけで数える（ADR-0117 の展示後の値は別のキー）';
```

戻し: `ALTER TABLE public.outer_alert_daily DROP COLUMN IF EXISTS picks;`（画面は列の無い行・NULL の行を飛ばす）

## picks の形（日を足し合わせられる件数だけ）

```
{ "v": 1,
  "n": 予想の行がある ∩ 結果が確定した（欠場・返還・中止を除く）レースの数,
  "fav": {"win": , "top2": , "top3": },        // 本命＝p_win 最大の艇（同じ値は艇番の小さい方）が 1着/2着以内/3着以内に入ったレース数
  "b1":  {"win": , "top2": , "top3": },        // 1号艇を選び続けた場合（同じ母数）
  "exacta_rank":   [k=1..10 の件数],           // 実際の 1着-2着 が、見込みの高い順で k 位だったレース数（同じ値は辞書順）
  "trifecta_rank": [k=1..10 の件数],           // 同じく 3連単（rankedTrifecta の順）
  "fixed": {"exacta12": 件数, "trifecta123": 件数},   // 1-2・1-2-3 を選び続けた場合に当たったレース数
  "mv": {"<model_version>": レース数},               // 期間の途中で版が変わったとき混ざりを知らせる
  "bins": {"win": {"n": [20], "hit": [20], "psum": [20]}, "top2": …, "top3": …} }   // 6艇・新人を含む、見込み5%刻み（整数%で切る）。psum＝帯の中の見込みの合計（平均＝psum/n）
```

- 順位を件数で持てば、上位1・3・5組、上位1・5・10通りは画面で足して出せる。11位以下は `n` から引く
- 帯は画面の丸めと同じ整数%で切る（浮動小数で境目が1つ下の帯に落ちないため）。5%刻みならモックの帯（10/25/45、30/50/70）が全部作れる
- 行の大きさは約1KB（推定、未検証）。直近31行を読んでも数十KB

## 定義（data-accuracy-verifier に通す）

- 本命・2連単の最大の組は画面の選び方と同じ関数（`src/pure/outerAlertTrifecta.js` の `argmaxBoat`・`topExacta`、#5149）を使う（実装は 2連単の順位に rankedExacta・firstSecondMatrix を使い、1位の組は topExacta と同じ。画面に出す推定量＝評価した推定量）。本命は p_win 最大の艇で、2着以内・3着以内も同じ艇で数える（画面の太字は列ごとの最大なので、表の札は「本命＝1着の見込み最大の艇」）
- 母数は「予想の行がある」かつ `isExcluded` でないレース。1号艇の基準も同じレースで数える。`boats.all_n` は予想の無いレースも数えるので基準に使い回さない
- 結果は朝のジョブと同じ `race_facts` から。着順の同着・欠場の扱いは確かめる（未検証）
- 朝の見込みだけで数える（`generate-outer-alert.js` は締切の後に書き換えない）。ADR-0117 で画面が展示後の値に切り替わったら、新しいキーで別に数え、既存のキーの意味は変えない
- 期間の中で `model_version` が変わったら、版ごとの件数が混ざる。扱いは data-scientist が決める（未検証）
- 「全レース」とは書かず「返還の無い、結果が確定したレース」と書く（返還・欠場の艇のあるレース、結果なしは母数から除く）。帯の札は丸め後の範囲（「10〜24%」）。同着は finish_order に持てず、先に並んだ艇が上位（1着同着は12か月で約1件）

## 書き手と手順（オーナーの手は 2 と 4）

1. 書き手の PR（コード、AI の枝）: 日ごとの集計の純関数（`src/pure`）、朝の締めのジョブが `picks` を upsert に含める（列が無い DB では `isColumnMissingError` で `picks` を外して書く。x_morning の前例）、backfill CLI `scripts/maintenance/backfill-outer-alert-picks.js`（`picks` の列だけを1行ずつ update。変わらない行は書かない。update の結果が1行であることを検査。`p_trifecta` が欠けたら throw）
2. マイグレーション（上の SQL）をオーナーが適用（db-apply。朝のジョブの窓 JST 07:30〜08:30 を避ける）
3. 事前（claude_ro で読むだけ）: `picks` 列がまだ無いこと、`min/max(race_date)` と行数、日ごとの `outer_alert_predictions` の行数
4. backfill を dry-run → `--apply`（07:00〜08:30 を避ける。master の最新から）
5. 事後: 範囲の `picks` が NULL の行が0、各日の `n` ≤ その日の予想の行数、`fav.win` と `b1.win` が `n` 以下、もう一度 dry-run して書く行が0
6. 画面の PR は列の適用の後に出す（列の無い行・NULL の行は飛ばし、数えた日数を出す。デプロイは最大約12時間遅れうる）
