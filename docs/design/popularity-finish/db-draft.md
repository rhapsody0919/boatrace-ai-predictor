# 未審査の案。適用の根拠にしない

BOA-1745 の、人気×枠番ごとの着順の内訳を置く集計の表の案。マイグレーションは作り手が作らない（AGENTS.md 安全の3）。審査を経た後、窓口が番号を付けて PR にする。

## 表

```sql
CREATE TABLE IF NOT EXISTS popularity_finish_distribution (
  popularity    SMALLINT NOT NULL CHECK (popularity BETWEEN 1 AND 6),   -- 締切時の単勝の人気
  boat_number   SMALLINT NOT NULL CHECK (boat_number BETWEEN 1 AND 6),  -- 枠番（艇番）
  boats         INTEGER  NOT NULL,   -- 母数（そのマスの艇の数）
  first_count   INTEGER  NOT NULL,
  second_count  INTEGER  NOT NULL,
  third_count   INTEGER  NOT NULL,   -- 4着以下は boats − 1〜3着
  window_start  DATE     NOT NULL,   -- 集計の窓の初めの日（JST）
  window_end    DATE     NOT NULL,   -- 集計の窓の終わりの日（JST）
  rule_version  SMALLINT NOT NULL DEFAULT 1,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (popularity, boat_number)
);

ALTER TABLE popularity_finish_distribution ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read" ON popularity_finish_distribution FOR SELECT USING (true);
GRANT SELECT ON popularity_finish_distribution TO anon, authenticated;
GRANT ALL ON popularity_finish_distribution TO service_role;
```

36行の固定。書き込みは夜の集計（service_role）だけで、毎回 upsert する。値が変わらない行は書かない（scripts/lib/unchangedRows.js）。

## 集計（cron の側。マイグレーションには含めない）
- 材料:
  - race_odds_final（race_id, win_all）
  - race_results（rank1〜rank3、不成立・中止の判定）
  - races（日付）
- 窓: 直近365日。race_odds_final は 2026-09-29 からなので、それより前は無い
- 除くレース: 6艇の単勝がそろわないレース（キーの欠け・0）、不成立・中止・結果の無いレース
- 取得は .range() の輪で行う（1000行で切れるため）。365日で約5.5万レース（未検証の目安）
- 時刻: kfile-sync（07:00 JST）の後。outcome_distribution の更新と同じ 07:30 / 12:30 JST の並び
- 期待が0でないのに0行のときは失敗にする

## 試験
- 純関数（src/pure）で、人気の付け方（同じオッズ）と着順の数え方を verify で確かめる
- 適用の後の確認（読み取り）:
  - `SELECT count(*) FROM popularity_finish_distribution` → 36
  - `SELECT has_table_privilege('anon','public.popularity_finish_distribution','INSERT')` → false

## 戻し
`DROP TABLE IF EXISTS popularity_finish_distribution;`（読み手は画面1か所だけ。表が無い間は列を出さない）
