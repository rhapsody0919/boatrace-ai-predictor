未審査の案。適用の根拠にしない

# GA4 の実験のイベントを日別で Supabase に置く（growth_ga4_events_daily）

- 依頼: オーナー 2026-12-06「今後は自動にしたい」（「今節の続き」の読み BOA-1750 を、オーナーが GA4 の画面を撮らずに読めるようにする）
- 目的: 実験・機能のイベントの件数（日 × イベント × カスタムディメンション）を、マーケの窓口が claude_ro の読み取りの SQL で読めるようにする。新しい実験では、取る物の一覧に1行足すだけで済む（マイグレーションを要らなくする）
- 今の穴: `growth_ga4_daily`（#218）は PV・sessions・着地だけで、イベントとカスタムディメンションが無い。作り手もマーケも GA4 の鍵を使わないので、イベントを読むにはオーナーの手が要る
- 書き手: 既存の `scripts/growth/collect-ga4-daily.js`（同じ Actions の回、Environment prod-jobs）。PV の系列の後に、新しい表へ書く。workflow は変えない
- 読み手: claude_ro。画面では使わないので anon・authenticated には何も付けない
- 数字は repo・ログ・PR に出さない（この表にだけ置く。ログは日付と行数だけ）

## 別の表にする理由

`growth_ga4_daily` の `series` の CHECK を広げる案より、別の表にするほうが簡単。

- 次元の数と名前がイベントごとに違う（`rc_cell`・`rc_action`・`fav_entry`・ユーザー範囲の `return_arm`）。PV の表の `channel` の列に押し込むと、読みの SQL が型ごとに分かれる
- 指標が違う（PV の表は page_views・sessions、イベントは eventCount・totalUsers）
- `planDay` の「site の行がある日だけ消す」の決まりを、イベントの側で別に持てる

## 取る物の一覧（コード `scripts/lib/growth/ga4EventSeries.js`、マイグレーションではない）

1行 = 1つの runReport（日付 × イベント名 × 次元）。イベント名の絞りは EXACT、hostName は `growth_ga4_daily` と同じ。

| key | eventName | 次元（GA4 の API 名） | 使う読み |
|---|---|---|---|
| `return_effect_start` | return_effect_start | `customEvent:rc_cell` | 分母・組の偏り |
| `return_effect` | return_effect | `customEvent:rc_cell` | 分子（rc_cell に組・☆・何日後が入る） |
| `return_card_view` | return_card_view | `customEvent:rc_cell` | 届いたか |
| `return_card_action` | return_card_action | `customEvent:rc_cell`・`customEvent:rc_action` | 副の指標 |
| `favorite_add_by_arm` | favorite_add | `customEvent:fav_entry`・`customUser:return_arm` | ☆の割合（on・off） |
| `race_tab_select_by_arm` | race_tab_select | `customUser:return_arm` | 守り |

- 締め（2027-01-16）の後に `return_effect` が止まる 2027-01-23 を過ぎ、最後の読み（2027-01-25）が済んだら、一覧から外す行を PR で消す（表の行は残す）
- 守りの「初回の日のページ数」（組ごと）は、`page_view` × `customUser:return_arm` × `newVsReturning` で取れるかを審査で決める（未確定）

## 表の形（1行 = 日 × key × 次元の値の組）

| 列 | 型 | 中身 |
|---|---|---|
| date | DATE | GA4 のプロパティの時間帯の日 |
| key | TEXT | 一覧の key（同じイベントを別の次元で取っても重ならない） |
| dims | TEXT | 次元の値を `名前=値` で並べて `|` でつないだ物（例 `fav_entry=return_card|return_arm=on`）。次元が無い key は `(all)` |
| event_count | INTEGER | eventCount |
| total_users | INTEGER | totalUsers（日をまたいで足せない。読みでは日の和にしない） |
| fetched_at | TIMESTAMPTZ | この行を最後に書いた取得の開始時刻 |

主キー (date, key, dims)。毎回 7daysAgo〜yesterday を取り直し、変わらない行は書かない（`unchangedRows.js`）。ある key が今回1行以上返した日だけ、今回の取得に無いその key の行を消す。1日は数十行の見込み（目安・未検証）。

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
    dims          TEXT        NOT NULL,
    event_count   INTEGER     NOT NULL CHECK (event_count >= 0),
    total_users   INTEGER     CHECK (total_users >= 0),
    fetched_at    TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (date, key, dims)
);

COMMENT ON TABLE public.growth_ga4_events_daily IS
    'GA4 のイベントの日別（hostName=www.boat-ai.jp）。key は scripts/lib/growth/ga4EventSeries.js の一覧の名前、dims は次元の値を 名前=値 で | につないだ物（次元なしは (all)）。total_users は日をまたいで足せない。GA4 は Cookie に同意した人だけを数える';

ALTER TABLE public.growth_ga4_events_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.growth_ga4_events_daily FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.growth_ga4_events_daily TO service_role;
GRANT SELECT ON public.growth_ga4_events_daily TO claude_ro;

COMMIT;
```

## 試験と適用の順

1. コードの PR（一覧・行の変換・書き込みの計画の純関数と verify）を先に入れる。表が無い間は、イベントの側だけ書き込みを飛ばしてログに1行出す（PV の取り込みを止めない）。`--dry-run` で GA4 の応答の形を確かめる
2. 窓口がマイグレーションにし、オーナーが db-apply で適用する
3. 次の定時の回で 7日分が入る。過去分は `--from 2026-12-06 --to <昨日>` で取り直す
4. 戻すときは表を DROP し、一覧を空にする

## 決まっていないこと（審査で決める）

- GA4 のしきい値（データのしきい値）で、少ない件数の行が抜けないか。抜けた日の読み方
- `customUser:return_arm` をイベントの報告の次元に使えるか（ユーザー範囲の次元は、そのイベントの時点で付いている値になる）
- データ鮮度の見張り（227 の data_health）にこの表を足すか
