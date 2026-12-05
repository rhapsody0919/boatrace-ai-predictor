未審査の案。適用の根拠にしない

審査: system-architect（2026-12-06）が「条件つき可」（P1 の表を先に当てる・消し方を planDay にそろえる、を反映済み）。measurement-planner（2026-12-06）は P0 なし、P1 4件（一覧の行の不足・☆の割合の分母と分子・初回の日のページ数・未登録の次元）を反映済み。マイグレーションにするのは窓口、適用はオーナーの db-apply（heavy）

# GA4 の実験のイベントを日別で Supabase に置く（growth_ga4_events_daily）

- 依頼: オーナー 2026-12-06「今後は自動にしたい」（「今節の続き」の読み BOA-1750 を、オーナーが GA4 の画面を撮らずに読めるようにする）
- 目的: 実験・機能のイベントの件数（日 × イベント × カスタムディメンション）を、マーケの窓口が claude_ro の読み取りの SQL で読めるようにする。新しい実験では、取る物の一覧に1行足すだけで済む（マイグレーションを要らなくする）
- 今の穴: `growth_ga4_daily`（#218）は PV・sessions・着地だけで、イベントとカスタムディメンションが無い。作り手もマーケも GA4 の鍵を使わないので、イベントを読むにはオーナーの手が要る
- 書き手: 既存の `scripts/growth/collect-ga4-daily.js`（同じ Actions の回、Environment prod-jobs）。PV の系列を書いた後に、新しい表へ書く。workflow は変えない（runReport が数本増えるだけで、timeout の20分にも引数にも影響しない）
- ADR-0066 の 2026-12-01 の追記（自サイトの計測は Actions＋prod-jobs。窓の取り直し・0件で失敗・job-watch と data_health への登録）の範囲に入る。新しい ADR は要らない（system-architect 2026-12-06）
- 読み手: claude_ro。画面では使わないので anon・authenticated には何も付けない
- 数字は repo・ログ・PR に出さない（この表にだけ置く。ログは日付と行数だけ）

## 別の表にする理由

`growth_ga4_daily` の `series` の CHECK を広げる案より、別の表にするほうが簡単。

- 次元の数と名前がイベントごとに違う（`rc_cell`・`rc_action`・`fav_entry`・ユーザー範囲の `return_arm`）。PV の表の `channel` の列に押し込むと、読みの SQL が型ごとに分かれる
- 指標が違う（PV の表は page_views・sessions、イベントは eventCount・totalUsers）
- `planDay` の「site の行がある日だけ消す」の決まりを、イベントの側で別に持てる

## 取る物の一覧（コード `scripts/lib/growth/ga4EventSeries.js`、マイグレーションではない。measurement-planner 2026-12-06 の直しを反映）

1行 = 1つの runReport（日付 × 次元、イベント名の絞りは EXACT、hostName は `growth_ga4_daily` と同じ）。各行は `since`（取り始めの日。登録より前の `(not set)` だけの行を作らない）・`until`（取り終わりの日の翌日）・`filter`・`metrics`・`spec`（読みの正本のパス）を持つ。

| key | eventName | 次元 | 絞り | 指標 | 読み |
|---|---|---|---|---|---|
| return_effect_start | return_effect_start | customEvent:rc_cell | – | eventCount | 主の分母・組の偏り（端末ごとに1回なので件数＝端末の数） |
| return_effect | return_effect | customEvent:rc_cell | – | eventCount | 主の分子（開始の日 = date − d、d は rc_cell の末尾） |
| return_card_view | return_card_view | customEvent:rc_cell | – | eventCount | 届いたか（同意の前に組が決まった端末は送らないので、on の分母より少なくてよい） |
| return_card_action | return_card_action | customEvent:rc_cell・customEvent:rc_action | – | eventCount | 副 |
| favorite_add_by_entry | favorite_add | customEvent:fav_entry・customUser:return_arm | – | eventCount | `fav_entry=return_card` の件数 |
| favorite_add_users_by_arm | favorite_add | customUser:return_arm・firstSessionDate | arm が on / off | totalUsers | ☆の割合の分子（`date=firstSessionDate` の行だけ） |
| today_row_click_by_arm | today_row_click | customEvent:row_kind・customUser:return_arm・firstSessionDate | arm が on / off | eventCount | 副（row_kind の登録は未確認） |
| page_view_first_day_by_arm | page_view | customUser:return_arm・firstSessionDate | arm が on / off | screenPageViews・totalUsers | 守り（初回の日のページ数） |
| race_tab_select_by_arm | race_tab_select | customEvent:tab_id・customUser:return_arm・firstSessionDate | arm が on / off | eventCount | 守り。案内の「今節タブ」も `tab_id=meet` を送るので、meet を除いた和と含めた和を両方出す |

- 各 key に、カスタムディメンションを付けない `dims='(total)'` の行（date × eventName だけ）も取る。カスタムディメンションの行の和との差が、しきい値・(other) で欠けた量になる
- 人数（totalUsers）は `date=firstSessionDate` の層でだけ足す。それ以外は日の和にしない。☆の割合と1端末あたりのページ数の分母は、同じ日の `return_effect_start` の eventCount（totalUsers は分母にしない）
- 未登録のカスタムディメンションで runReport は失敗しうる（未検証）。key ごとに getMetadata で次元の有無を見て、無ければその key だけ飛ばしてログに `key=… 未登録` を1行出す。key ごとの失敗は他の key・PV の系列を止めない（ただし GA4 の取得そのものの失敗は exit 1）
- `customUser:return_arm` が報告でイベントの時点の値か最新の値かは未検証。最初の `--dry-run` で `first_visit` × `customUser:return_arm` を1回取って確かめる（on / off が出れば最新の値、全部 `(not set)` ならイベントの時点）。組の間の比較はどちらでも偏らないが、1端末あたりのページ数の水準は変わる
- `firstSessionDate` と `customUser:` を同じ要求で組めるかも `--dry-run` で確かめる
- 締め（2027-01-16）の後に `return_effect` が止まる 2027-01-23 を過ぎ、最後の読み（2027-01-25）が済んだら、`until` で取るのをやめる（表の行は残す）

## 読みの SQL の型（主の指標、開始の日にそろえる）

```sql
-- 開始の日ごと・組ごとの 分母 と 分子（d は rc_cell の末尾、開始の日 = date - d）
WITH s AS (SELECT date AS cohort, split_part(split_part(dims,'=',2),'_',1) AS arm, event_count AS n
           FROM growth_ga4_events_daily WHERE key='return_effect_start' AND dims<>'(total)'),
     e AS (SELECT date - split_part(split_part(dims,'=',2),'_',4)::int AS cohort,
                  split_part(split_part(dims,'=',2),'_',1) AS arm, sum(event_count) AS r
           FROM growth_ga4_events_daily WHERE key='return_effect' AND dims<>'(total)' GROUP BY 1,2)
SELECT s.cohort, s.arm, s.n, coalesce(e.r,0) AS returned
FROM s LEFT JOIN e USING (cohort, arm) ORDER BY 1,2;
```

最後の読みでは、開始の日が締めの日（2027-01-16）以下の層だけを使う。

## 表の形（1行 = 日 × key × 次元の値の組）

| 列 | 型 | 中身 |
|---|---|---|
| date | DATE | GA4 のプロパティの時間帯の日 |
| key | TEXT | 一覧の key（同じイベントを別の次元で取っても重ならない） |
| dims | TEXT | 次元を一覧の並び順（並べ替えない）で `<API 名>=<値>` にして `|` でつないだ物（例 `customEvent:fav_entry=return_card|customUser:return_arm=on`）。API 名は接頭辞つきのまま。値の `%`・`|`・`=` は `%25`・`%7C`・`%3D` に置き換える。空の値は空のまま、`(not set)`・`(other)` はその文字のまま。カスタムディメンションを付けない合計の行は `(total)` |
| event_count | INTEGER | eventCount |
| total_users | INTEGER | totalUsers（日をまたいで足せない。読みでは日の和にしない） |
| subject_to_thresholding | BOOLEAN | その行を返した runReport の応答の `metadata.subjectToThresholding`（key・回ごとに同じ値を全行に入れる）。true の日の「行が無い」は 0 と読まない。項目名は `--dry-run` で確かめる（未検証） |
| other_row_loss | BOOLEAN | 応答の `metadata.dataLossFromOtherRow`（同じく key・回ごと。項目名は `--dry-run` で確かめる） |
| fetched_at | TIMESTAMPTZ | この行を最後に書いた取得の開始時刻 |

主キー (date, key, dims)。毎回 7daysAgo〜yesterday を取り直し、変わらない行は書かない（`unchangedRows.js`）。1日は数十行の見込み（目安・未検証）。

- 消し方（`ga4DailyStore.js` の planDay と同じ形）: その日に growth_ga4_daily の `site` の行が今回の取得にあり（GA4 がその日を処理済み）、かつ、その key が今回の範囲のどこかで1行以上返したときだけ、その日のその key の行のうち今回の取得に無い物を消す。範囲の全体で0行だった key（実験の後・絞りの誤り）は消さない。一覧から外した key は触らない
- 列の集合を全行でそろえる（PostgREST のバルク upsert は、列の無い行に NULL を書く）。取っていない指標は undefined でなく null。既存の行を読む select は fetched_at 以外の比べる列を全部読む
- 一覧の key の eventName・次元の並びを変えるときは、新しい key の名前にする（同じ key で形を変えると、窓の外の古い形の行が混ざる）
- イベントの側に「0件で失敗」の線は引かない（実験の後は0件が正常）。ログには key ごとの行数だけ出す。GA4 の取得・書き込みが失敗したら、PV を書き終えた後に exit 1 にする

## SQL（窓口がマイグレーションにする。番号は PR を作るときの origin/master の最大＋1）

```sql
-- NNN: GA4 の実験のイベントの日別（日 × 一覧の key × 次元の値）を置く表
--
-- 背景: growth_ga4_daily（218）は PV・sessions・着地だけで、イベントとカスタムディメンションが無い。実験（「今節の続き」BOA-1750 等）の読みを
--   オーナーの GA4 の画面に頼らず、読み取りの SQL でできるようにする。取る物は scripts/lib/growth/ga4EventSeries.js の一覧で、足すのに表の変更は要らない。
-- 書き手: scripts/growth/collect-ga4-daily.js だけ（service_role）。毎回 7daysAgo〜yesterday を取り直し、変わらない行は書かない。
-- 読み手: claude_ro。画面では使わないので anon・authenticated には何も付けない。
-- 戻し方: DROP TABLE public.growth_ga4_events_daily;（他の表から参照されない）

BEGIN;

SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.growth_ga4_events_daily (
    date          DATE        NOT NULL,
    key           TEXT        NOT NULL CHECK (key ~ '^[a-z0-9_]+$'),
    dims          TEXT        NOT NULL CHECK (dims <> '' AND length(dims) <= 1000),
    event_count   INTEGER     NOT NULL CHECK (event_count >= 0),
    total_users   INTEGER     CHECK (total_users >= 0),
    subject_to_thresholding BOOLEAN NOT NULL,
    other_row_loss          BOOLEAN NOT NULL,
    fetched_at    TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (date, key, dims)
);

COMMENT ON TABLE public.growth_ga4_events_daily IS
    'GA4 のイベントの日別（hostName=www.boat-ai.jp）。key は scripts/lib/growth/ga4EventSeries.js の一覧の名前、dims は次元の値を <API 名>=<値> で | につないだ物（合計は (total)）。total_users は date=firstSessionDate の層でだけ足せる。GA4 は Cookie に同意した人だけを数える';

COMMENT ON COLUMN public.growth_ga4_events_daily.date IS 'GA4 のプロパティの時間帯の日（JST）';
COMMENT ON COLUMN public.growth_ga4_events_daily.dims IS '一覧の並び順で <API 名>=<値> を | でつなぐ。値の %・|・= は %25・%7C・%3D。カスタムディメンションなしの合計は (total)';
COMMENT ON COLUMN public.growth_ga4_events_daily.total_users IS 'その日の totalUsers。日をまたいで足せない（date=firstSessionDate の層だけは足せる）';
COMMENT ON COLUMN public.growth_ga4_events_daily.subject_to_thresholding IS 'runReport の応答の metadata.subjectToThresholding。true の日の行の欠けは 0 と読まない';

ALTER TABLE public.growth_ga4_events_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.growth_ga4_events_daily FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.growth_ga4_events_daily TO service_role;
GRANT SELECT ON public.growth_ga4_events_daily TO claude_ro;

COMMIT;
```

## 試験と適用の順（system-architect 2026-12-06 の P1 で、表を先にした）

1. マイグレーション（表だけ）を先にマージし、オーナーが db-apply で承認して当てる（GRANT を含むので heavy）。足すだけで今のコードからは読まれないので、先に当てても何も壊れない。当てた後、claude_ro で `SELECT to_regclass('public.growth_ga4_events_daily');` が NULL でないこと、`SELECT has_table_privilege('anon','public.growth_ga4_events_daily','SELECT');` が false であることを確かめる
2. 次にコードの PR（一覧・行の変換・書き込みの計画の純関数と verify）を入れる。表が無いときのために飛ばす分岐は持たない（適用を忘れても毎日 exit 0 で通る見逃しになる）
3. workflow は master を checkout して動くので、マージ直後の JST 10 時台の回から7日分が入る（定時の配備には左右されない）。過去分は workflow_dispatch で backfill_from=2026-12-06・backfill_to=昨日を、dry_run=true で1回試してから false で回す
4. 戻すときは、先に一覧を空にする PR を master に入れる（一覧が空なら DB を読み書きしない）。その後 `docs/reference/data-readers.md` で読み手が無いことを確かめ、オーナーが DROP TABLE を当てる。GA4 の保持期間の外の日を取り直せるかは未検証なので、要るなら DROP の前に CSV で repo の外へ退避する
5. data_health（227）には足さない。max(date)・fetched_at のどちらで見ても誤報になる（実験の後は0行、変わらない行は書き直さない）。job の生死は 227 の growth_ga4_daily と job-watch が見る

## 審査の割れ

- data_health に足すか: measurement-planner は「key ごとの最後の日を見る」、system-architect は「足さない（実験の後は0行が正常で誤報になる。job の生死は growth_ga4_daily と job-watch）」。誤報を避ける system-architect に従う

## 範囲の外で見つけたこと

- `src/utils/analytics.js` の `trackPageView` は、読み込みの最初の `page_view` を送った**後**に `setReturnArm` を呼ぶ。報告がイベントの時点の値なら、各読み込みの最初のページに return_arm が付かない。前に出す直しは別の PR（#4245 の持ち主）
- spec の「`return_card_view` は端末ごとに1回」は、同意の前に組が決まった端末では0回（`MeetNextCard.jsx`）

## 決まっていないこと（dry-run で決める）

- 応答の `subjectToThresholding`・`dataLossFromOtherRow` の項目名と、eventCount だけの要求で しきい値が外れるか（外れるなら件数の key と人数の key を分ける）
- `customUser:return_arm` の報告の値がイベントの時点か最新か（`first_visit` で確かめる）、`firstSessionDate` と組めるか
- `row_kind` が GA4 に登録済みか（未登録ならオーナーに登録を頼む。登録の日より前は遡らない）
- しきい値で行が欠けた日を、どこまでの欠けなら読むか（data-scientist に聞く。今は目安も無い）
