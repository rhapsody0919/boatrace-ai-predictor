# 未審査の案。適用の根拠にしない

definition-unify（定義の統一）の E-22・E-23 のうち、DB の変更が要る残り。画面側は E-22 #4381・E-23（今節の通常の平均）#4382 で直した。作り手はマイグレーションを作らない（AGENTS 安全の3）ので、SQL の案・試験・適用と戻しの手順をここに置く。system-architect の審査（2026-12-06、「直して推す」）の指摘を入れた版。

## 1. E-22 RPC 029 の窓の起点をレースの日へ

### 今

`docs/db-migration/029_race_analysis_rpc.sql` の4関数は、窓の起点を `now()`（UTC の今日）から数える。本番の本文は 029 のままで、後で足されたのは 187 の `search_path` だけ（187 に記録された本番の md5(prosrc) と 029 のファイルの md5 が4本とも一致。審査で照合）。

| 関数 | 窓 | 行 | 本番の md5(prosrc) の頭 |
|---|---|---|---|
| `get_race_st_predictability` | 90日 | 28 | 674d7322 |
| `get_race_exhibition_trend` | 90日 | 86 | e21c5839 |
| `get_race_technique_profile` | 90日 | 140 | cf461cf4 |
| `get_race_return_rate` | 180日 | 192 | 8db09765 |

過去のレースを開くと窓が見た日から数えられて短くなり、90日（180日）より前のレースでは0件になる（windows-inventory.md §8.1）。画面側のクライアント集計（RPC が無いときの代わりの経路）は #4381 でレースの日の起点に直したので、RPC と代わりの経路で値が食い違う。

### 案

4関数の `cutoff` の CTE だけを替える。起点はレースの日と今日の早い方（前日の出走表で、まだ無い日を窓に入れない）。race_id が形に合わないときは今日（今までの動き）。

```sql
-- 例: get_race_st_predictability（90日）。ほかの3関数も cutoff の1か所だけ同じ形に替える（get_race_return_rate は 180）
CREATE OR REPLACE FUNCTION get_race_st_predictability(p_race_id TEXT)
RETURNS JSON
LANGUAGE sql
STABLE
SET search_path = public, pg_temp   -- CREATE OR REPLACE は SET を書かないと 187 の proconfig を NULL に戻す
AS $$
WITH entries AS ( ... 029 のまま ... ),
cutoff AS (
  SELECT to_char(
    LEAST(
      CASE WHEN p_race_id ~ '^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$' THEN left(p_race_id, 10)::date END,
      (now() AT TIME ZONE 'utc')::date
    ) - 90,
    'YYYY-MM-DD'
  ) AS d
),
... 029 のまま ...
$$;

GRANT EXECUTE ON FUNCTION get_race_st_predictability(TEXT) TO anon, authenticated;  -- 114番以降は関数ごとに1文（verify:migration-rls）
```

- `LEAST` は NULL を無視するので、race_id が読めないときは今日になる。正規表現は `src/pure/raceId.js` の `parseRaceId` の形に合わせた
- 有り得ない日付（`2026-02-30-…`）は `::date` が 22008 で落ちる（JS は翌月に繰り上げる）。DB に無い race_id だけの話（P3）
- 関数の引数・戻りの形・キーは変えない。出ている版（最大約12時間）とも両立し、当てる順も自由
- 規則は `raceWindowStart`（`scripts/maintenance/verify-race-window-start.js` が固定）と同じ。どちらも UTC の今日
- 副作用: `scripts/lib/raceIndicatorData.js` も同じ RPC を呼ぶので、過去の日の予想を作り直すと値が変わる（窓が正しくなる向き）
- 負荷: 90日より前のレースは今は空の範囲で一瞬で終わるが、替えた後は普通の量を読む。過去のレースの閲覧の分だけ増える（EXPLAIN は未取得）

### 試験（マイグレーションの PR で `scripts/maintenance/verify-*.js` にする。PGlite にファイルを当てる形、187 の verify が手本）

1. race_entries に同じ選手の走を「レースの日の 89日前・91日前」と「見た日の 89日前」に置く。過去のレース（見た日の 200日前）で、レースの日の 89日前の走だけが数えられること
2. 今日のレースで今の版と同じ行、明日の race_id で今日の起点、`'bad'` で今日の起点
3. 当てた後も proconfig が `{search_path=public, pg_temp}`、anon の EXECUTE が残ること。2回当てても失敗しないこと
4. 戻しの後の md5(prosrc) が上の4つの値と同じこと

### 適用と戻し

- 事前（読み取り）: 4関数の md5(prosrc) が上の4つと同じ、proconfig が `{search_path=public, pg_temp}`。今日のレースと90日より前のレースの各1件で4関数の出力を控える
- 適用: 4関数の `CREATE OR REPLACE FUNCTION`（`SET search_path` と GRANT つき）を1本のマイグレーションに入れ、db-apply で当てる。番号は PR を作るときに origin/master の最大＋1
- 事後: proconfig が残る、`has_function_privilege('anon', …, 'EXECUTE')` が真、今日のレースの出力が事前と同じ、過去のレースで sample_count > 0。新しい本文の md5 を APPLIED.md に書く。`verify-rpc-output-keys.js` と `check-anon-access.js --expect-applied` を回す
- 戻し: 029 の4関数の本文を `SET search_path = public, pg_temp` と GRANT つきで `CREATE OR REPLACE` し直す（SET を書かないと search_path が消える）。戻した後の md5 が上の4つと同じことを確かめる

## 2. E-23 逃し率の全国の基準（venue_course_technique_baseline）— 判断待ち

### 今

`src/pure/nigashiStats.js` の `nationalNigashiBaseline` は `venue_course_technique_baseline`（098）の `race_grade='ALL'` を読む。表は毎朝、利用できる全期間の移動窓で作り直す（日数は決め打ちしない。098 の注釈で 2026-09-24 時点 295日、今の日数は未検証）。過去のレースを開くと、そのレースより後の走が基準に入る。窓（`from`〜`to`）は既にカードの本文に出ている（`NigashiCard.jsx:31-32`、`RacerNigashiCourses.jsx:32`）。

windows-inventory.md の 121行と §8.2 は「切る」、§9 は「切る所は事実の訂正なので聞かずに直す」と書いている。

### 切るための案と、推さない理由

- 案 A: `get_nigashi_baseline(p_race_date date)` の RPC を新しく作り、p_race_date より前の窓で全国の逃げ率をその場で数える。画面は anon で呼ぶので関数の時間は3秒（db-operations.md）。1回に約10万走を数え、いちばん見られるレース詳細で Disk IO が嵩む。ADR-0068（広い母集団は日次バッチで先に集計し、画面は小さな表を読む）に反するので推さない
- 案 B: 日ごとの写しを持つ表。行が毎日約600増え、今の利用（1行の基準）に見合わないので推さない

### 推す案（決まりを変えるので判断待ち）

- 表は替えず、過去のレースのときだけ、基準の行に「最新の集計（期間）」の注記を出す（§8.2 の1つめ、BOA-608 の決まり手の注記と同じ形）。画面側だけで済む（DB の変更なし）
- 基準は全国の逃げ率（定義上どのコースも同じ値、098 の注釈）で、後の走が入っても全国の率はほとんど動かない見込み（未検証。data-scientist に、窓を1か月ずらしたときの差を本番の読み取りで測らせてから言う）
- これは windows-inventory の「切る」を変えるので、取りまとめ経由でオーナーの判断を待つ。決まったら同じ行と §8.2 を書き換え、外れる理由を残す

## 3. 審査

- system-architect（2026-12-06）: 1 は「直して推す」。直す点（`SET search_path`・関数ごとの GRANT・正規表現を JS と揃える・試験を verify に・戻しの md5）はこの版に入れた。2 は「RPC を作らない」は妥当、ただし窓は既に画面にあり、「切る」の決定から外れるので書き換えが要る、との指摘
