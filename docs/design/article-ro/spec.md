# article_ro: 記事の書き手の読み取り専用ロール（設計）

決定は ADR-0120。SQL の案は `db-draft.md`（未審査）。オーナー承認: 2026-12-18（窓口の会話。マーケの案 E）。

## 目的

定時の記事の書き手（seo-article）が、公式の成績の表だけでなく龍神が公開している集計・AI 予想も自分で集計し、独自の視点の分析記事を書けるようにする。今は本番に繋がらないので、既存の手元の資料の範囲でしか書けない。

## 全体の流れ

```
書き手（無人・作業ツリー）
  1. data/analysis/articles/<id>/query.sql を書く
  2. node --env-file=$HOME/.config/ryujin/private/article-ro.env scripts/db/ro-query.js ... （別 PR で article_ro を受ける形にする）
  3. result.json（sql_sha256・窓・取った時刻・role=article_ro・件数・行）を置く
  4. 記事の PR に query.sql・result.json を入れる
        ↓
関門 content-pr-gate（.sql・.json だけ許す。.js は許さない）が sha256・role・件数・窓を照らす
```

## 権限（claude_ro との比較）

| | claude_ro（166） | article_ro |
|---|---|---|
| RLS | BYPASSRLS | 効く（NOBYPASSRLS） |
| 表 | public の全表（既定で将来の表も） | 一覧の約76表を1つずつ GRANT。ALTER DEFAULT PRIVILEGES 無し |
| 接続数 | 2 | 1 |
| 末尾の検査 | 書き込み・DEFINER・CREATE・設定の秘密 | 同じ＋「RLS の表に article_ro へ効く policy が無ければ例外」 |
| 読めない | sns_oauth_tokens | 利用者の入力・growth_*・sns_*・非公開モデルと賭け・運用・場と記者の談話の本文・記者名・選手のニュース・鍵（談話の2表は本文・記者名を除く列だけ入れる） |

表の一覧は審査（system-architect、2026-12-18）で確定した。要点: 案のまま GRANT すると76表のうち58表が0行になる（policy が anon・authenticated 向けだけか、無い）。58表に article_ro 専用の policy を足す。`race_pit_comments`（comment_text 以外）・`race_pit_reports`（記者名・内部の列以外）は、オーナー決定（2026-12-18）で列単位で入れた。`venue_rules`・`racer_news_pending`・`comment_rank_raw_comments`・`racer_news` は外し、`outer_alert_daily.calib` は列を外す。`predictions` は `is_shadow = false` の policy が効く。詳細は `db-draft.md`。

## 順序（1 PR 1 関心事）

1. この PR: 設計と ADR と SQL の案
2. 契約と関門: `docs/operation/content-pr-contract.md`・`content-pr-gate.json`・`contentPrGate.js` を `data/analysis/articles/<id>/` に広げる
3. 数え方の正本: `docs/knowledge/data-definitions.md`
4. `scripts/db/ro-query.js`・`scripts/lib/roQuery.js` が article_ro を受ける（守りの本体。オーナー承認の PR）

## オーナーの手

| 手 | いつ |
|---|---|
| 新しい ADR-0120 の承認・ADR-0096 l.100 の追記・ADR-0113 決定4 への追記 | 1 の PR の後 |
| AGENTS.md 安全の #2 の例外を1行（article_ro の読みは記事の書き手だけ） | 4 の前 |
| マイグレーションの適用: SQL の審査の後に窓口が db-apply を頼む | 審査の後 |
| 鍵: ro-setup.js を article_ro に対応させて回し、`~/.config/ryujin/private/article-ro.env`（600、`ARTICLE_RO_DB_URL` の1行）を作る | 適用の後 |

ロールが使える段（適用と鍵が済んだ後）になったら、マーケの取りまとめ（local_f6f74bb6-39b7-4c03-9137-81f02ef1549d）が書き手の prompt と SKILL.md を直す。

## P1: ro-db.env（claude_ro）が同じ Mac の無人の書き手から読める

事実（値は読まずに確認）: `~/.config/ryujin/private/ro-db.env` は 600・所有者は作業者本人。seo-article の SKILL.md は `~/.config/ryujin/private/routines/seo-article-prompt.md` を読む作りで、無人の書き手も同じユーザーで動く。つまり OS の権限では分けられず、守りは文の運用だけ（ADR-0096 の 12-05 追記と同じ）。claude_ro は BYPASSRLS で `site_feedback` 等まで読めるので、article_ro で表を絞る意味が、この穴で消える。

案の効き目:

| 案 | 効く相手 | 効かない所 |
|---|---|---|
| ディレクトリごとの deny | 無理。書き手が private/routines を読む必要がある | - |
| ro-db.env 1ファイルを権限の deny（Read） | Read ツールだけ | Bash の cat・node が通る。穴のまま |
| 無人のタスクの sandbox で ro-db.env を denyRead | OS（Seatbelt）が Bash の子まで止める。本物の境界になりうる | 定期の作業の実行系が sandbox を使えるかは未検証 |
| Keychain へ移す（ACL を「毎回確認」） | 無人は確認の画面で止まり読めない | 同じユーザーの `security` を、確認を押せる人が居る間に呼べば通る。窓口の読みも毎回確認になる。確認の挙動は未検証 |
| 別の macOS ユーザーで無人を回す | 完全 | 費用が大きい（git・gh の鍵・worktree の移行） |

推奨（順に）:
1. article_ro を適用して、無人の書き手には article_ro だけを渡す。書き手の通常の経路は article_ro になり、claude_ro は窓口の読みだけに戻せる。ただし ro-db.env が読める穴は残る（2・3 で塞ぐ）。
2. ro-db.env を Keychain へ移し、取得は窓口の読みの1か所だけに絞る。ファイルは消す。無人のタスクは Keychain の確認で止まる。
3. 無人のタスクに sandbox の denyRead を足せるか、使い捨ての定期の作業 1 回で `test -r`（値は読まない）を確かめる。効けば2より軽いので、これを先にする手もある。

無人のタスクが claude_ro の鍵を読めた事実は確認されていない（読める作りであることだけ確認）。

## 次に指摘されそうな点

- 58本の policy は、ADR-0096 が claude_ro で退けた案（表ごとの policy・書き忘れると0行）と同じ形。許可した表を名指しする前提と DO ブロックで違いを説明する（ADR-0120）
- 分けているのは env ファイルの置き方という運用だけ（P1）
- 表の作り直しのマイグレーションは GRANT と policy を消す（エラーになり、黙って0行にはならない）
- schema-snapshot.json は 2026-10-27 の写しで、SQL Editor で直に当てた policy は写しに出ない。適用の前に claude_ro で読み直す
