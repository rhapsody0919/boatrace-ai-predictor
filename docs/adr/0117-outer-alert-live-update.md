# ADR 0117: 5・6号艇アラートの予想は、展示の後に専用の Vercel Cron の JS で木を評価し直し、締切の前に出し直す

## ステータス

採用（2026-12-20、オーナーが窓口の会話で直に「『提案』から『採用』にしてよい」）。提案は 2026-12-12。オーナーの依頼は 2026-12-12「気象も入れて作ってほしい」（窓口経由）、書くだけの運転の開始は 2026-12-20「c' の書くだけの運転、今始めて」。設計の審査は system-architect（2026-12-12）。DB の案は [live-db-draft.md](../design/outer-boats-alert/live-db-draft.md)（未審査の案）。

関係する ADR: [ADR-0083](./0083-per-race-contribution-treeshap-in-js.md)（LightGBM の dump を JS で評価し Python と一致を検査する前例。決定3・5・6・7）、[ADR-0085](./0085-analogy-v16-daily-batch-to-storage.md)（決定4: 展示後の段は専用の2分ごとの Cron）、[ADR-0066](./0066-scraping-execution-consolidation-to-vercel.md)（Vercel Cron の共通ラッパ・リース・catch-up）、[ADR-0116](./0116-screen-reads-via-cdn-relay.md)（画面の読みの CDN。将来の載せ先）。

## 背景

- 朝（JST 07:40・08:10）に出す 5・6号艇アラートの予想は、出走表の時点の値で、展示（締切の約20〜8分前）を使わない。研究では、展示と気象を入れた (c)（1着の木と、条件つきの2着・3着の木）が、本体の期で朝の予想より 3連単の log loss が改善した（暫定、未審査。private の `stage1/cond/late2-main.txt`）。数字は公開しない
- 朝の特徴量（選手の過去の集計）は Python でしか作れない（ADR-0083 は「特徴量も JS で作る」を退けた）
- 研究の「展示の時の気象」は beforeinfo の値ではない。**1つ前のレース（R−1）の、結果ページか K ファイルの気象**を shift(1) した値で、1Rは常に欠け。直前情報の気象は「時点が不明」として使っていない。一方で本番の beforeinfo の気象には時刻がある（題の「HH:MM現在」か「N R時点」が `race_conditions.weather_observed_at` に入る。`scripts/lib/beforeinfoWeather.js`）

## 決定

1. **展示の後、専用の Vercel Cron の JS が (c)′ の木（1着の木と、条件つきの2着・3着の木。2着・3着は seed ごとに割り直して平均）を評価し直し、`outer_alert_live` に書く**。木は LightGBM の `dump_model()` の JSON を Storage に置き、manifest の sha256 と照らして読む（違えば throw。`scripts/ml/outer_alert/download.js` と同じ）。評価器は ADR-0083 の `compileModel` と、生スコアを返す評価の関数を、`scripts/lib` から読めるよう先に `src/pure` へ移す（依存の向きの関門に落ちないため）
2. **起動は ADR-0085 決定4と同じ形**: 2分ごと、ADR-0066 の共通ラッパ（`createScrapeCronHandler`）、リースで重ねない、mode は `scrape_job_state`（job=outer_alert_live。live で書き始める）
3. **朝の特徴量の行列を朝の行と同時に残す**: 朝の `predict.py` が出す6艇×列の X を `outer_alert_predictions` の NULL 可の jsonb 列に書く。07:40 と 08:10 の2回の実行のうち ON CONFLICT DO NOTHING で先に書いた回が勝つので、朝の値と特徴量が必ずそろう
4. **JS で作る物**: 展示の列（ex・ex_rank・ex_minus_min・ex_minus_mean・ex_minus_b1。6.0〜8.0秒の外は欠け）、気象の列（R−1 の ws・wh・wsec）、`stage_feats` の移植、120組の組み立て、cond_top。Python の固定データと照らす verify（特徴量は完全一致、生スコアの差は ADR-0083 の 1e-9）を版ごとの関門にする。**ADR-0083 決定5（float32 の約束）に従う**: `x_morning`・展示タイム・気象を読んだら `Math.fround` する。固定データの meta に `dtype: "float32"` を入れ、照合の verify で、dtype が違うか fround が抜けた実装を落とす

## 気象の取り方

学びの定義は「同じ場・同じ日の R−1 自身の、結果ページか K ファイルの気象」。本番は次の順で取る。

1. 第1の出所（`wx_src=prev_result`）: R−1 の `race_conditions` で `weather_observed_at >= R−1 の発走予定` の行（結果ページの値。`conditionSourceOf` が race_result とする行）
2. 第2の出所（`wx_src=beforeinfo_prev`）: R の行の `weather_observed_at` が R−1 の発走予定と一致するとき（題が「(R−1)R時点」で、結果ページと同じ値）
R−1 は「同じ日・同じ場で race_number−1 の行」（研究は同じ日・場で1つ前の行）。その行が無ければ missing。

3. どちらも無ければ、締切の4分前まで待つ（`analogyV16Exhibition.js` の `WEATHER_WAIT_MINUTES` の前例）。その後は気象を欠け（NaN）にして出す（`wx_src=missing`）。**1Rは常に欠け**
4. 風の区分 wsec は、`race_conditions` の風向・風速から学びと同じ `windSectorOf` で作る（race_facts は夜まで無い）

使わない物: R の beforeinfo の気象をそのまま（公式が更新するまで (R−2) の古い値が入り、1Rや朝は「HH:MM現在」の値で学びの欠けを埋めてしまう）、(R−2) の値の代用（学びに無い）。

注意: 研究の (c) は R−1 の気象に時間の遅れの条件を付けていない。R−1 の結果の取得は締切の10分後からで、R の展示とほぼ同じ頃になる。間に合う割合は未検証。気象と展示それぞれの得の割合も未検証で、気象が間に合わないなら「展示だけ」の版のほうが本番に合う（稼働前に data-scientist が、R の計算の時点で R−1 の気象が無ければ欠けにして (c) を測り直す）。

## 書かない条件

- 6艇の展示がそろっていない、欠場・返還がある（学びは `sets_of` の6艇そろいだけ。ADR-0083 決定7と同じ）
- 締切の2分前以降、または待ちの期限を過ぎても条件が整わなかった（理由は `window_missed` として数える。余裕の幅は目安、根拠なし）。書く直前に `now < 締切` を確かめ、書いた後は書き換えない
- 朝の行か特徴量の列が無い、今の出走表の選手が朝の `racer_ids` と違う（差し替え）
- 「気象あり」でも「待ちの期限を過ぎた」でもない（気象が無いまま早く書くと後で直せない）
- Storage の木の sha256 が manifest と合わない
- race_id が主キーで ON CONFLICT DO NOTHING。2回目は書かない

書かないレースは、画面で朝の値に「展示前」の札を付ける。-60 分の時点では気象を書かない。

## 退けた案

- **Vercel の Python 関数**: ADR-0083 で、lightgbm の libgomp が実行環境にあるか確かめられず前例も無いと退けた。ADR-0066 の共通ラッパが JS なので、mode・リース・監視を作り直すことになる。numpy で木を評価しても、dump と自前の評価器が要り JS と同じ手間に新しい実行環境が加わるだけ
- **GitHub Actions**: dispatch でも起動に数十秒〜分かかり（ADR-0083）、展示から締切までの5%点は 12.4分。「展示後に GitHub Actions を起動すると締切に間に合わない」（ADR-0085）。朝の workflow は毎回 `npm ci` と `pip install` をするのでさらに遅い（所要時間は未検証）
- **展示の取得の `onChanged` から呼ぶ**: 失敗を取得の成否に影響させない（ADR-0083）が、展示の関数のリース・claimLimit・403 のブレーカーの枠にモデル7本の読み込みを同居させると取得を食う。展示を書いた時点で R−1 の気象がまだ無いことがあり、待てない。最初は使わない。遅れが問題なら速い経路として後で足す
- **1着だけ JS で直し、3連単を p′(w)/p(w) の比で直す**（前の案 D）: (c) の木から組み立て直すほうが、研究で測った物と同じ

## 画面

前向きの判定（確定した結果で、live と朝の3連単 log loss を比べる。目安 2027-02、何日分かは data-scientist が決める）の後に切り替える。**それまでは書くだけで、画面は朝の値のまま**。評価していない物を出さないため。判定の後は、live があれば「展示後」の札で live の値、無ければ朝の値に「展示前」の札。帯は朝のまま。live の3着内の% と朝の帯が食い違って見えうる。新人の3着内は朝の値のままで、朝と live が混ざる。見せ方は visual-designer へ（オーナーが決める）。live の取得は `getOuterAlertRace` の30分のキャッシュと分け、行が無いことを長く覚えない。ADR-0116 の中継に載せるなら tier は live（30秒）。

## 稼働後の測り方

稼働前に、claude_ro（読み取り）で `scrape_slots`（job=result、R−1）の `done_at` と R の締切から、R−1 の気象が締切の何分前に DB にあったかの分布を出す（P2。上の注意の「間に合う割合」の実測）。

稼働後は毎日、live の ws・wh・wsec と翌日の race_facts の R−1 が一致する割合、`wx_src` の内訳、展示と気象の欠けの割合（研究の本体の期と比べる）、朝の行があるのに live が無いレースの数を理由ごとに。

## 人の手

- `vercel.json` に cron を1行（作り手は変えられない）。今は94件で、Vercel の上限は公式で確かめる（未検証）
- マイグレーション（オーナーの db-apply）: `outer_alert_live` と `outer_alert_predictions` の列
- `scrape_job_state` の行（job=outer_alert_live）
- (c) のモデル（private の `late_c_*`）を Storage に上げ、sha256 を manifest と照らす
- - ADR の承認（オーナー。承認の後にステータスを「採用」へ）
- 書き始め: Cron の mode=live にする（画面はまだ読まない。shadow はデータの表に書かないので、shadow を経ない）
- 画面の切り替え（上の判定の後。書き始めとは別の操作。anon の GRANT・ポリシーはこのときのマイグレーションで足す）

## 作り手の PR の順（どれも300行・5ファイル以内、src と docs を混ぜない）

評価器を `src/pure` へ移すだけ → docs（この ADR と db-draft）→ Python（X を残す・モデルの JSON と固定データ）→ 特徴量・気象・120組の `src/pure` と一致の verify → `scripts/lib/outerAlertLive.js`・`api/cron/outer-alert-live.js`・registry → 画面（判定の後）→ 毎日の照合の台本。

## 影響

- 画面が出さない間に、live の行が溜まる。判定の材料になる
- Python と JS の2つの評価器の一致を、版ごとの関門に入れないと黙ってずれる
- 本番の `features.py` の M2_COLS と研究の `cm.COLS` が同じ列かは未検証

## 追記（2026-12-30）: 前向きの判定を待たずに画面を作る

「画面」の節の「前向きの判定の後に切り替える。それまでは書くだけで、画面は朝の値のまま」と、展示後の見せ方（帯は朝のまま・札は「展示前」）を、この追記で置き換える。

- 決めた人はオーナー（2026-12-30、窓口の会話で直）。「AI予想の2つの改良を作りはじめて良い。」（問いは、1月と3月の確かめを待たず、過去のデータの結果で作り始めてよいか）。画面の見本には「展示後の予想の画面と5・6号艇アラートを、この形で作り込んでよい」。**公開（旗を入れる）・DB の権限・本番の木の差し替えは、この2つの言葉に含まれない。公開は別に承認を取る**
- 分かっている事: 展示と気象を入れると当たり組の確率の付け方が良くなる事は、事前に決めた期間（2024-01〜2025-12-02）で確かめてある。出している版が、これからのレースで朝の値より良いかはまだ確かめていない
- 前向きの判定は、出す条件ではなく公開後の監視として続ける。朝の版が途中で替わっても、替わる前の版を固定して比べる。**判定で展示後の版が朝の版より悪いと出たら、旗（`OUTER_ALERT_LIVE_PUBLIC`）を切る**
- 画面で守る事: 朝と展示後は別に学んだ木なので、差・矢印・増減を出さない。出す値が朝か展示後かを表ごとに印で示す。5・6号艇アラートは朝と展示後の2つの印を並べる。朝の過去の実績は展示後にも付く艇だけに出す。展示後の判定の線は朝の線と別に持ち（2020〜2022 で学んだ木の 2023 の予測の上位5%）、過去の成績は 2024-01-01〜2025-12-02、展示タイムが6艇そろったレース、新人を除く、後から当てはめた結果と書いて出す。展示後に外れた艇を、来ないと読める形（取り消し線・×・「外れ」）で出さない
- 読みは中継（[ADR-0116](./0116-screen-reads-via-cdn-relay.md)）を通す。`outer_alert_live` は区分 live、`outer_alert_predictions` は today
- 旗を入れる PR は単独で最後に出す。出し始めの日（`OUTER_ALERT_LIVE_FROM`）は本番に出る日の翌日以降にする
