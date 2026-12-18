# ADR-0120: 記事の書き手の読み取り専用ロール article_ro

- 状態: 承認（オーナー 2026-12-18、窓口の会話で直に。番号は PR を作る時点の最大＋1。重なったら付け直す）
- 日付: 2026-12-18
- 関連: ADR-0096（claude_ro）、ADR-0113 決定4（run_facts）、ADR-0115、ADR-0102

## 背景

記事の書き手は本番に繋がず、公式の成績の表の範囲で書いている。オーナーは 2026-12-18 に「公式の成績の表以外も読めたほうが、独自の視点の分析記事が書ける」と決め、新しいロールを立てることを承認した。ADR-0096 と ADR-0102 は「本番を読む口は claude_ro だけ」と書いている。

## 決定

1. ロール `article_ro` を新設する。claude_ro と別にする理由は、claude_ro が BYPASSRLS で全表を読めるため、記事の書き手に渡すには広すぎるから
2. 権限は表の一覧で1つずつ GRANT する。`ALTER DEFAULT PRIVILEGES` と `BYPASSRLS` は使わない。`CONNECTION LIMIT 1`。一覧と SQL の案は `docs/design/article-ro/`
3. 一覧に入れない: 利用者の入力、`growth_*`・`sns_*`、非公開モデルと賭け、運用、場と記者の談話の本文・記者名、選手のニュース、鍵（談話の2表は本文・記者名を除く列だけ入れる。オーナー決定 2026-12-18）
4. ADR-0096 が claude_ro で退けた「表ごとの policy」案を、article_ro では採る。BYPASSRLS を付けないので、RLS が `TO anon, authenticated` だけの表は0行に化ける。これを防ぐため、許可した表に article_ro 専用の policy を足し、適用の時点で「RLS の表に効く policy が無ければ例外」の検査で止める。claude_ro の場合と違い、許可した表を名指しするので書き忘れは検査が落とす
5. `race_facts`・`run_facts` の policy は ADR-0113 決定4 で1トランザクション1選手に絞っている。article_ro には別名の `USING (true)` を足す（anon には効かない）。決定4 に追記する
6. 書き手は SQL と結果を `data/analysis/articles/<id>/query.sql`・`result.json` に置き、記事の PR に入れる。関門は sha256・ロール名・件数・窓を照らす。.js は許さない
7. 鍵は `~/.config/ryujin/private/article-ro.env`（600、`ARTICLE_RO_DB_URL` の1行）。claude_ro の `ro-db.env` とは分ける
8. AGENTS.md 安全の #2 の例外は、記事の書き手の article_ro の読みだけ。claude_ro の例外は広げない

## 結果

- 良い: 書き手が公開の集計と AI 予想も自分で数えられる。権限が表の名前で見える
- 悪い: 表を足すたびに GRANT と policy が要る。表を DROP して作り直すと消える（エラーで分かる）
- 弱い所: 無人の書き手が同じ Mac・同じユーザーで動くため、`ro-db.env`（claude_ro）が読める。対策は `docs/design/article-ro/spec.md` の P1

## オーナーの手

承認、ADR-0096・ADR-0113・AGENTS.md への追記、db-apply、鍵の用意（`docs/design/article-ro/spec.md`）。
