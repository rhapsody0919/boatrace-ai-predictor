# 棚卸し・台帳の索引

> 機械生成（`scripts/maintenance/generate-inventory-index.js`）。手で直さない。PR に含めず、master へのマージの後に CI が作り直す（ADR-0078）。
>
> 載せ方: 文書の頭か節の頭に `<!-- inventory: what=何を数えたか; key=行のキー; as-of=YYYY-MM-DD -->` を1行置く。新しい棚卸しを始める前にここを引く。

37件。

| ファイル | 節 | 何を数えたか | 行のキー | 時点 |
|---|---|---|---|---|
| [docs/design/analogy-finder/sonar-tab/text-inventory.md](../../docs/design/analogy-finder/sonar-tab/text-inventory.md) | （文書の全体） | 龍神ソナーの文（別タブ化の前） | 内部タブ×場所 | 2026-10-08 |
| [docs/design/data-cdn-cache/design.md](../../docs/design/data-cdn-cache/design.md) | 2. 棚卸し | 画面が Supabase に出す問い合わせの画面ごとの本数・パス別の割合・同じ URL の繰り返し | PostgREST のパス | 2026-12-02 |
| [docs/design/dead-code/inventory.md](../../docs/design/dead-code/inventory.md) | （文書の全体） | 死にコード候補4件の呼び手 | 対象のファイル | 2026-11-10 |
| [docs/design/definition-unify/inventory.md](../../docs/design/definition-unify/inventory.md) | （文書の全体） | 同じ名前で定義が違う指標（レーン E の5件） | 族（F-xxx） | 2026-11-28 |
| [docs/design/definition-unify/period-display-inventory-2.md](../../docs/design/definition-unify/period-display-inventory-2.md) | （文書の全体） | 集計期間の見せ方（続き、行151〜352） | 部品:行×訳のキー | 2026-11-30 |
| [docs/design/definition-unify/period-display-inventory.md](../../docs/design/definition-unify/period-display-inventory.md) | （文書の全体） | 集計期間の見せ方（訳のキー・JSX の直書き、行1〜150） | 部品:行×訳のキー | 2026-11-30 |
| [docs/design/definition-unify/period-display-status.md](../../docs/design/definition-unify/period-display-status.md) | （文書の全体） | 集計期間の見せ方（案B）の画面ごとの適用状況と、棚卸しが古かった所 | 画面 | 2026-12-03 |
| [docs/design/definition-unify/windows-inventory.md](../../docs/design/definition-unify/windows-inventory.md) | （文書の全体） | 部品と指標の集計期間（窓） | 族（F-xxx）×行ID（race-・racer-・tool-・venue-・list-・acc-） | 2026-11-29 |
| [docs/design/e2e-inventory/design.md](../../docs/design/e2e-inventory/design.md) | （文書の全体） | e2e の spec・試験の数と、消す候補の機械の判定 | spec のパス | 2026-12-16 |
| [docs/design/in-collapse-caution/inventory.md](../../docs/design/in-collapse-caution/inventory.md) | （文書の全体） | 展開予測・イン崩れ指数の計算・保存・読み手 | 節（計算と保存 等）×コードの場所 | 2026-10-13 |
| [docs/design/indicator-parts/catalog-2.md](../../docs/design/indicator-parts/catalog-2.md) | （文書の全体） | 指標の族（6〜10の大分類・そろえるべき別計算・ユースケース×族） | 族（F-xxx） | 2026-11-23 |
| [docs/design/indicator-parts/catalog.md](../../docs/design/indicator-parts/catalog.md) | （文書の全体） | 指標の族（1〜5の大分類） | 族（F-xxx） | 2026-11-23 |
| [docs/design/indicator-parts/inventory/hints-1.md](../../docs/design/indicator-parts/inventory/hints-1.md) | （文書の全体） | 「?」と画面の注釈の説明文 | 指標の棚卸しの行ID（無ければ hint-） | 2026-11-30 |
| [docs/design/indicator-parts/inventory/hints-2.md](../../docs/design/indicator-parts/inventory/hints-2.md) | （文書の全体） | 「?」と画面の注釈の説明文 | 指標の棚卸しの行ID（無ければ hint-） | 2026-11-30 |
| [docs/design/indicator-parts/inventory/hints-3.md](../../docs/design/indicator-parts/inventory/hints-3.md) | （文書の全体） | 「?」と画面の注釈の説明文 | 指標の棚卸しの行ID（無ければ hint-） | 2026-11-30 |
| [docs/design/indicator-parts/inventory/race-1.md](../../docs/design/indicator-parts/inventory/race-1.md) | （文書の全体） | 部品化の指標（レース詳細 1/4） | 行ID（race-xxx） | 2026-11-23 |
| [docs/design/indicator-parts/inventory/race-2.md](../../docs/design/indicator-parts/inventory/race-2.md) | （文書の全体） | 部品化の指標（レース詳細 2/4） | 行ID（race-xxx） | 2026-11-23 |
| [docs/design/indicator-parts/inventory/race-3.md](../../docs/design/indicator-parts/inventory/race-3.md) | （文書の全体） | 部品化の指標（レース詳細 3/4） | 行ID（race-xxx） | 2026-11-23 |
| [docs/design/indicator-parts/inventory/race-4.md](../../docs/design/indicator-parts/inventory/race-4.md) | （文書の全体） | 部品化の指標（レース詳細 4/4） | 行ID（race-xxx） | 2026-11-23 |
| [docs/design/indicator-parts/inventory/racer-tools.md](../../docs/design/indicator-parts/inventory/racer-tools.md) | （文書の全体） | 部品化の指標（選手ページ・分析ツール・モーター） | 行ID（racer-・tool-） | 2026-11-23 |
| [docs/design/indicator-parts/inventory/venue-list-accuracy.md](../../docs/design/indicator-parts/inventory/venue-list-accuracy.md) | （文書の全体） | 部品化の指標（会場・一覧・ホーム・実績・お気に入り） | 行ID（venue-・list-・acc-） | 2026-11-23 |
| [docs/design/my-dashboard/fan-questions.md](../../docs/design/my-dashboard/fan-questions.md) | （文書の全体） | ファンのタイプ×時間帯の疑問とサイトの答えの場所 | Q番号 | 2026-12-01 |
| [docs/design/my-dashboard/sets.md](../../docs/design/my-dashboard/sets.md) | （文書の全体） | /my 今日のボードの使い方別セット（軸派・穴党・推し活・ひいき場）の中身と入れ方 | セット名 | 2026-12-22 |
| [docs/design/onboarding-guide-revamp/tasks.md](../../docs/design/onboarding-guide-revamp/tasks.md) | フェーズ3: 用語「?」ヒント（B-2） | 用語「?」ヒントの対象語句と説明文案 | 語句 | 2026-09-01 |
| [docs/design/period-units/spec.md](../../docs/design/period-units/spec.md) | （文書の全体） | 画面に出る集計の期間の単位と、その取得・負荷・キャッシュ | 指標の族（A〜E）×取得の経路 | 2026-12-22 |
| [docs/design/racer-nightly-tables/inventory.md](../../docs/design/racer-nightly-tables/inventory.md) | （文書の全体） | getRacerScopedRaceStats（選手の730日の走）から端末で数えて画面に出す数字と切り口 | 画面の札×式の置き場 | 2026-12-18 |
| [docs/design/scraping-vercel-consolidation/data-catalog.md](../../docs/design/scraping-vercel-consolidation/data-catalog.md) | （文書の全体） | 公式サイト等の全データと取得の現状の突き合わせ | データの項目 | 2026-09-20 |
| [docs/design/scraping-vercel-consolidation/job-inventory.md](../../docs/design/scraping-vercel-consolidation/job-inventory.md) | （文書の全体） | データ取得の全ジョブと時系列 | ジョブ（表の行） | 2026-09-19 |
| [docs/design/sns-pdca-loop/auto-send-exceptions.md](../../docs/design/sns-pdca-loop/auto-send-exceptions.md) | （文書の全体） | SNS の自動送信の例外8種の条件 | 型の名（format・kind） | 2026-12-22 |
| [docs/design/supabase-data-split/inventory.md](../../docs/design/supabase-data-split/inventory.md) | （文書の全体） | supabaseDataService.js の参照と領域の分け方 | 参照元のファイル | 2026-11-10 |
| [docs/design/today-results/design.md](../../docs/design/today-results/design.md) | 1. 節の棚卸し（`MorningDataDigest.jsx` の描く順） | /today の朝の紹介の節（MorningDataDigest.jsx）の描く順と各節の結果の有無 | 節の名前 | 2026-12-15 |
| [docs/design/x-post/material-catalog.md](../../docs/design/x-post/material-catalog.md) | （文書の全体） | X の機能紹介に使える龍神の強み・機能 | 行ID（indicator-parts の ID か「新」＋部品名） | 2026-12-03 |
| [docs/operation/window-patrol.md](../../docs/operation/window-patrol.md) | （文書の全体） | 窓口が毎回見る定時の作業の確認の手順 | 見回りの項目 | 2026-12-22 |
| [docs/proposal/claude-code-dev-retro-2026-12-21.md](../../docs/proposal/claude-code-dev-retro-2026-12-21.md) | （文書の全体） | Claude Code を使った開発の進め方の改善点（作り直し・手直し・規則と検査の膨張・管理の手間） | 改善点×根拠 | 2026-12-21 |
| [docs/proposal/competitor-kyoteibiyori/race-tab-item-inventory.md](../../docs/proposal/competitor-kyoteibiyori/race-tab-item-inventory.md) | （文書の全体） | 日和の出走表ページ全タブの項目（網羅の基準） | タブ×項目 | 2026-09-28 |
| [docs/proposal/dev-hygiene-audit-2026-12-14.md](../../docs/proposal/dev-hygiene-audit-2026-12-14.md) | （文書の全体） | 開発の衛生の5観点（記憶の索引・worktree・綺麗さ・決まりの守り・効率）の測定 | 観点×指標 | 2026-12-14 |
| [docs/proposal/harness-rule-prune-2026-12-22.md](../../docs/proposal/harness-rule-prune-2026-12-22.md) | 2. 棚卸し（ブロックごと。根拠つき） | owner-session・AGENTS.md の決まりのブロックごとの分類 | S番号・A番号 | 2026-12-22 |
