# 会場公式のモーター成績を会場×日付の1回で取る（中継の CDN に当てる）

状態: 設計。2026-12-21。審査: system-architect（2026-12-21、案 B を推す。指摘は本文に入れた）。実装は別の PR（`src/` と `docs/` を分ける決まり）。
関係: [ADR-0116](../../adr/0116-screen-reads-via-cdn-relay.md)（画面の読みの中継 `/api/sb`）・[data-cdn-cache](../data-cdn-cache/design.md)・`api/_lib/sbRelay.js`（venue_motor_stats は daily、s-maxage 600）。

## 1. 目的と困りごと

- 目的: 人とボットが過去のレースを開いても、中継の関数と Supabase の読みが増えにくくする（アクセス比例の費用を下げる）
- 困りごと: `getVenueMotorStats(venueCode, motorNumber, asOfDate)`（`src/services/motorQueries3.js`）が1機ずつ `motor_number=eq.N&scraped_date=lte.<日>` で引く。URL がモーター×日付ごとに分かれ、CDN に当たらない（Vercel の観測、2026-12-20 の1日: venue_motor_stats は MISS が HIT の約8倍。実数は非公開の置き場）
- ついでの不具合: 出走表にモーター番号が無い艇で `motor_number=eq.null` を投げ、Supabase が 400 を返す（同じ観測で1日約100回）

## 2. 呼び出し元

| 呼び出し元 | 場面 | 1回に引く機 | asOfDate |
|---|---|---|---|
| `getRaceMotorBreakdown`（motorQueries3.js） | レース詳細・モータ情報の一覧（過去／当日） | 6機を同時 | 過去はレースの日、当日は null |
| `motorConditionLoad.js` のドリルダウン | モーター調子のドリル | 1機 | 過去はレースの日、当日は null |
| `motorQueries7.js`（選手の直近のモーター） | 選手ページ | 1機 | null |

## 3. 今と後の流れ

```
今:  6機 × getVenueMotorStats ──→ /api/sb/rest/v1/venue_motor_stats?select=*&venue_code=eq.V&motor_number=eq.N&scraped_date=lte.D&order…&limit=1   （6本、URL は 機×日付）

後:  6機 × getVenueMotorStats ─┬→ ① ?select=scraped_date&venue_code=eq.V&scraped_date=lte.D&order…&limit=1   （getVenueMotorSnapshot の1本目と同じ URL）
                               └→ ② ?select=*&venue_code=eq.V&scraped_date=eq.S&scraped_date=lte.D           （その日の会場の全行、約60行）
     同時の6機は1本にまとめ（in-flight）、番号で行を選ぶ。値は今までどおり機ごとの withCache に残す
```

- URL の種類: 機×日付 → 会場×日付（当日の null は会場ごと1種）。同じ会場・同じ日の12レースとドリルが同じ URL を引く
- 限界: 中継が過去の長い TTL にするのは URL に `race_id` があるときだけ（`relayCacheControl`）。この表は過去の日付でも daily の 600s のままで、当たるのは同じ会場・日を10〜20分の内に開いたとき。広げるなら中継の側の別の票
- 選手ページ（`motorQueries7.js`）は1本が2本（②は約60行の `select *`）になる。会場ごとに CDN で共有されるので差し引きは得の見込み（未検証）
- ①は会場の順位（`getVenueMotorSnapshot`）と同じ URL なので、ドリルを開いたときは CDN でも共有する
- ②の `lte` は `eq` と重なるが残す。asOfDate より後の行を読まないことを問い合わせの側でも保つ（既存の verify もこれを見る）
- 会場の行の束は保存しない（in-flight だけ）。保存すると、不変条件の破れた行を含む応答が TTL の間残り、取り直せない。localStorage も増やさない

## 4. 値が今と同じであること

- 主キーは (venue_code, motor_number, scraped_date)（`docs/db-migration/057_venue_motor_stats.sql`）。①の S は会場の asOfDate 以前の最新の取得日なので、S に行がある機は「その機の asOfDate 以前で最新の行」＝今の1機の取得と同じ行
- S に行が無い機（その日の会場サイトの一覧に載っていない機）は null（5. の案 B）。今は前の日の行を出していた
- 会場に asOfDate 以前の行が1つも無ければ null（今と同じ）
- `motor_number` が null・undefined なら引かずに null。今は 400 → `{ fetchFailed: true }` → 一覧のその列が「取得失敗」だった。番号が無い艇は成績も無いので null が正しい

## 5. 決めたこと: S に行が無い機は null（案 B）

S に行が無い機の扱い:

| 案 | 値 | 本数 | 既存の verify |
|---|---|---|---|
| A 1機の取得に落とす | 今と完全に同じ | 欠けた機の数だけ +1 | `verify-motor-window-generation` の「過去の一覧の問い合わせは2本」が3本になり落ちる（試験の世界では片方の機に成績の行が1つも無い） |
| B 落とさず null | 欠けた機だけ変わる（前の日の行 → null） | 常に2本 | 通る |

- 取り込みは会場ごと1日1ページで、成否は会場単位（`scripts/lib/venueMotorStatsJob.js`）。S に行が無い機は「その日の会場サイトの一覧に載っていない機」で、今はもっと前の日の行（入れ替え前の同じ番号の別のモーターでありうる）を出している
- 会場の順位（`getVenueMotorSnapshot`）は B と同じ扱い（S に無ければ null）
- **B に決めた**（審査の推し）。A は既存の verify の条件を変えないと入らない（AGENTS.md 安全の6点の4）。B で詳細と順位の値がそろう
- B で値が変わりうるのは2つ: (a) パーサーが一部の行を落とした日、その機だけ null（前は前の日の値）(b) 取り込みの upsert（1000行ずつ）の途中に読まれた日、会場の一部が欠けて CDN に最大約20分・機ごとの cache に30分残る（窓は秒の単位）
- (a) の頻度は本番の読み取りで確かめる（作り手は本番に繋がない。PR 本文に SQL を書き、窓口に委ねる）。散発的に1〜2機ずつ消えているなら、取り込みの側を直すのが先

## 6. 試験

- 新しい verify `scripts/maintenance/verify-venue-motor-stats-venue-fetch.js`（偽の supabase）: 6機で会場の問い合わせ2本・motor_number で絞らない、値は機ごとの最新の行（翌日の行を使わない）、S に居ない機は null、会場に行が無ければ null、null の番号は引かない、失敗は fetchFailed で保存しない
- 既存の verify（`verify-venue-motor-stats-make`・`verify-race-motor-breakdown`・`verify-motor-window-generation`）はそのまま通す
- 既存の e2e のうち、応答を URL の `motor_number` で引き当てて加工する2本（`unused-motor-2rate`・`motor-first-rate-pre-replacement`）は、加工を行の `motor_number` で引く形に直す（期待は変えない）

## 7. 範囲の外

- racer_period_stats（選手ごと・6人の組ごとの URL）も同じ手で減らせるかは、実装の PR の本文に調べを書く。直すのは別の PR
