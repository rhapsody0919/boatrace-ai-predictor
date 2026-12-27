# ADR 0075: マージのゲートはGitHubのブランチ保護ではなくローカルのPreToolUseフックで行う

## ステータス

採用（2026-09-25）

## 背景

「別セッションで実装中のバグが多い。モデルが原因か設計が原因か分からない」という問いを受け、2026-08-15以降のfixコミット169件を全件分類した。

### 実測

| 指標 | 値 |
|---|---|
| 実装完了後に実行時・本番で発覚したfix | 147件（レビューで捕捉したのは18〜24件、ユーザー指摘3件） |
| そのうち「防ぐ仕組みが無かった」 | 142件（96.6%） |
| 「仕組みはあったが動いていなかった」 | 5件（3.4%） |
| **CIで止まった例** | **0件** |
| モデル能力に帰せられるもの | 最大38件（25.9%）、厳しく見て約10件（6.8%） |

再発しているバグはほぼ全てプロセス起因で、再発していないバグにモデル起因が偏る。「取得失敗が『データなし』に化ける」は6週間でフロント・バッチ・監視・CIの4層に再発した（ADR-0069で既定値を反転させて決着）。

ADR-0072でPRごとに `npm run verify:ci`（tier=ci、54本）が走るようになったが、**masterにブランチ保護もrulesetも無いため、赤でもマージできる**。実際に直近100マージPRのうち3件がe2e=failureのままマージされている。

### ブランチ保護が使えない理由（2026-09-25に実測）

まず素直にブランチ保護を設定した。

```
gh api -X PUT .../branches/master/protection
  required_status_checks: { strict: false, contexts: ["verify"] }
  enforce_admins: true
```

設定自体は通るが、**必須ステータスチェックはPRのマージだけでなくブランチへの直接pushにも効く**。このリポジトリでは次の8ワークフローが `GITHUB_TOKEN` で master へ直接 push している（いずれも `scripts/maintenance/push-with-retry.sh` 経由、BOA-360）。

`update-sitemap` / `collect-racer-news` / `scrape-venue-motor-stats` / `scrape-venue-entry-course-stats` / `scrape-racer-season-stats` / `train-sherlock` / `train-poirot` / `train-moriarty`

`GITHUB_TOKEN` は管理者ではないため `enforce_admins` の設定に関わらず対象になり、これらが全部落ちる。

GitHub Actions をバイパス対象に指定できるのは ruleset だが、個人所有のリポジトリでは拒否される。

```
POST .../rulesets
  bypass_actors: [{ actor_id: 15368, actor_type: "Integration" }]
→ 422 "Actor GitHub Actions integration must be part of the ruleset source or owner organization"
```

つまり「PRのマージだけを止めて、ワークフローの直接pushは通す」は、Organizationに移さない限りGitHub側の機能では実現できない。

## 決定

マージを実行する側をローカルで止める。このリポジトリでマージを実行するのは実質すべてClaudeなので、PreToolUseフックで `gh pr merge` を検査する。

`.claude/hooks/guard-pr-merge.sh` → `scripts/maintenance/guard-pr-merge.js`

1. **品質ゲート**: `verify` が SUCCESS 以外なら deny、実行中なら ask、結果がまだ無ければ ask。`e2e` が赤い場合は ask に留める（本番Supabaseに直結していてDBの状態で落ちる既知のフレークがあるため、止めはしない）
2. **worktreeごと消えるデータ**: `--delete-branch` を含む場合、そのブランチのworktreeに `scripts/lib/preciousPaths.js` のパスか未コミット変更があれば deny

判定できない場合（PR番号が読めない、ghが応答しない、nodeが無い）は素通しする。ゲートの不調で作業を止める方が、止めるべきものを見逃すより害が大きいため。

### 併せて決めたこと

- **取り直しの効かないデータの定義を1箇所に置く**（`scripts/lib/preciousPaths.js`）。`.gitignore` との整合は `verify-guard-pr-merge.js` が検査する
- **セッション開始時に作業前提を見せる**（`scripts/maintenance/check-git-hygiene.js`、SessionStartフックから呼ぶ）。origin との乖離、worktree の本数、worktree内の保護対象データ。問題が無ければ何も出さない
- **worktree の棚卸しは分類だけ行い、削除はしない**（`npm run check:worktrees`）。「片付けてよい / 触らない / 作業中」に分け、削除コマンドを提示するだけに留める

### 追記: マージ順の台帳（2026-09-28）

並行セッションが同時に複数のPRを出すと、「#901 は #902 の後に入れないと壊れる」という順序が生じる。これまではオーケストレーション役のセッションが各セッションに口頭で伝えるだけで、守られたかを確かめる手段が無かった。これも散文ではなくフックに落とす。

- 台帳: `$(git rev-parse --git-common-dir)/merge-order.json`（`{"rules":[{"pr":901,"after":[902]}]}`）。全worktreeから同じファイルが見える。コミットしない。順序は数時間で役目を終える運用上の状態で、PRとして往復させるとその間に順序が変わるため
- 更新: `node scripts/maintenance/merge-order.js add 901 --after 902` / `list` / `remove 901`。オーケストレーション役が使う
- 判定: `gh pr merge N` の前に、N の `after` にあるPRの状態を `gh pr view` で確かめ、1つでも MERGED でなければ deny（CLOSED も止める。マージされずに閉じたなら順序の前提が崩れているので、オーケストレーション側で台帳を直す）
- 素通し: 台帳が無い、N が台帳に無い、台帳が壊れている、gh が失敗した。既存の2検査と同じ方針。台帳の破損は `merge-order.js list` が失敗して知らせる
- 検証: `verify-merge-order-guard.js`（tier=ci）。偽の `gh` を PATH の先頭に置いて、フックを実際に起動する。この検査が無かった版では「止める」側の4件が落ちることを確認済み

### 追記: 番号を確定できないときは止める（2026-09-29）

2026-09-29、`for n in 917 918; do gh pr merge $n ...; done` の形で、番号を読めずに素通しし、#918 が先行の #917 より先にマージされた。上の「素通し」は台帳の不調に対するもので、マージ対象そのものが分からない場合まで素通しにすると、台帳が守りたい順序が最も崩れやすい書き方（まとめてマージ）で効かない。

- 台帳に順序の制約（`after` が空でない規則）が1つでもあり、コマンド中の `gh pr merge` のどれか1つでもマージ対象を確定できなければ deny する。理由には「PR番号をリテラルで1件ずつ書いて再実行する」と案内する
- 確定できないもの: 位置引数にシェルの展開（`$n`・`"$PR"`・`$(...)`・バッククォート・`{}`）を含む、xargs・parallel・`find -exec` から起動される、ループ本体の中や `cd`・`git switch`/`checkout` の後で位置引数が無い、ブランチ名や現在のブランチがPRに解決できない
- 確定できるもの（従来どおり）: リテラル番号（引用符で囲んだものを含む）、PRのURL、ブランチ名（`gh pr view <branch>` で解決。従来は現在のブランチのPRで代用していた）、位置引数なし（現在のブランチのPR。フックの入力の `cwd` で引く。従来はフックの置き場所のブランチで引いていた）
- 1コマンドに `gh pr merge` が複数あれば全部を読み、全部に3つの検査をかける（従来は先頭の1件だけ）
- 台帳が空・壊れている・制約の無い規則だけの場合は、確定できなかったものを従来どおり検査せずに通す
- 既知の限界: コミットメッセージやPR本文の中に `gh pr merge $x` のような文字列があると、台帳に制約がある間は止まる（フックはシェルの構文を解析せず、文字列として読むため）。この場合は本文をファイルに書いて `-F` で渡す

## 理由

### なぜ散文のルールを足さないか

`.claude/CLAUDE.md` と `.claude/rules/` は6月の350行から9月の944行へ2.7倍に増え、常時読み込みだけで643行・84.5KBある。ADR-0072が示した通り、「該当する変更をしたら手元で実行する」と7本以上を列挙しても実際には守られず、マイグレーション番号の重複がmasterに入った。

実装セッションからの一次情報も同じことを言っている。`.claude/rules/frontend-data-fetch.md` の「失敗をデータなしに化けさせるな」に違反した実装について、当事者は「読んでいなかったのではなく、実装時に想起できず、自分のcode-reviewで初めて照合された」と報告している。

ルールは増やすほど1件あたりの想起率が下がる。機械的に止められるものはフックに落とす。

### なぜ `gh pr merge --delete-branch` を特別扱いするか

gh のヘルプは「Delete the local and remote branch after merge」としか書かないが、実際には**そのブランチのworktreeディレクトリごと削除する**。しかもworktreeの中から実行した場合は「消せないので手動で」と止まり、外から実行した場合だけ消えるという直感に反する挙動（gh 2.99.0で確認）。

このプロジェクトは「新規タスクは必ずworktreeで隔離する」をルールにしているため、worktree と `--delete-branch` の組み合わせは日常的に起きる。2026-09-25に実際にこれで、公式サイトから数夜かけて取得したK/Bファイル約2,730日分（`data/kb-archive`、gitignore対象）とN19の生HTML 172レース分を失った。本番DBに投入済みのデータは無事だったが、「取り直さなくて済むように置いていた生ファイル」が消えた。

## 結果

### 得られるもの

- verifyが赤いPRのマージが止まる（ADR-0072の品質ゲートが初めて「検知」から「防止」になる）
- worktreeごと消える取り直しの効かないデータが守られる
- セッションが古い前提（23コミット遅れのCLAUDE.mdと古いmaster）で始まっていることに、開始時点で気づける

### 引き受けるトレードオフ

- **ユーザーが手でマージする場合は止まらない**。フックはClaude Codeのツール呼び出しにしか効かない。現状マージは実質すべてClaudeが実行しているため許容する
- **フックが壊れても気づきにくい**。判定を純関数に切り出し、`verify-guard-pr-merge.js` で「素通しする側」と「止める側」の両方を検証する（32件）。ADR-0072のランナーが「1本も実行しないまま全て成功と報告する」穴を持っていたのと同じ失敗を避けるため、素通しの確認だけで済ませない
- **ブランチ保護より弱い**。2つのPRが同じ時点のmasterに対して緑になる経路（063の番号重複が入った経路）は防げない。ADR-0072が入れた `push: master` トリガーによる事後検知が引き続き唯一の手当てになる

### この決定を見直す条件

リポジトリをOrganization所有に移した場合、ruleset の bypass_actors で GitHub Actions を指定できるようになるため、本来の形（GitHub側で必須チェック）に戻せる。そのときフックの品質ゲート部分は不要になるが、worktree保護の部分は引き続き要る（GitHubの機能では防げないため）。

## 関連

- ADR-0072（検証スクリプトの台帳とCI実行）— このADRはその品質ゲートを「止められる」ようにするもの
- ADR-0069（Supabaseクエリの取得エラーを既定で例外にする）— 「毎回書く」を「既定でそうなる」に変える同じ発想
- BOA-360（取得系ワークフローのmaster直接push）— ブランチ保護と両立しない制約の出どころ

## 追記（2026-10-12、BOA-769 D）

上記「品質ゲート」の e2e 判定を変更した。

- **変更前**: e2e が RUNNING_STATES（PENDING/QUEUED/IN_PROGRESS等）の間は何もしない（素通し）。走り終わる前にマージできた
- **変更後**: verify と同じく「RUNNING中はask」にする。e2eをshard化（BOA-769 E、#1318）して所要が約33分→約20分に縮み、かつ手元での`npm run test:e2e`全件実行をやめる運用（AGENTS.md「検証・テスト」）に変えたため、このガードだけが「走り終わる前にマージしない」を守る唯一の手当てになった
- e2eが赤い（SUCCESS以外）場合の文言も「本番Supabaseに直結」という古い説明（ADR-0077で録画再生に変わった）から、録画再生＋素通しの説明に更新した

## 追記（2026-12-18、worktree の片付けの決まり）

worktree が約260本、`.claude/worktrees` が約195GB に増えた。`npm run check:worktrees` は分類と削除コマンドを出すだけで何も消さない。上の「削除は人がする」を、次の範囲だけ窓口に任せる。オーナーが 2026-12-18 朝、窓口の会話で「片付けの決まりを、直した案のとおり進めてよい」と承認した。GitHub の「マージ後に枝を自動で消す」は採らない（worktree ごと消える経路を増やすため。上の `--delete-branch` の節と同じ理由）。

案の審査で穴が2つ見つかった。(a) `git worktree remove` は `--force` なしでも git が無視するファイルを消すので、非公開の json や作り直せない分析データが消えうる。(b) `node_modules` を symlink で貸している worktree を消すと、借りている worktree の build・e2e が落ちる。下の条件①②がこの2つを塞ぐ。

### 決まり

- **消すのは窓口だけ**。作り手は自分の枝や worktree を消さない
- 窓口は毎朝の見回りで、`npm run check:worktrees` の「片付けてよい」だけを `git worktree remove`（`--force` なし）で消す。`rm -rf`・`find -delete`・`gh pr merge --delete-branch` は使わない
- 「片付けてよい」の条件は、今の条件（PR マージ済み・未コミット無し・HEAD が24時間以上動いていない・中で動くプロセス無し）に次を足す
  1. git が無視するファイル（`git status --ignored`）が、作り直せる物の決めた一覧（`node_modules`・`dist`・`test-results`・`playwright-report`・`.vite` 等）だけ。一覧に無い無視ファイルがあれば「触らない」
  2. 他の worktree から symlink で借りられていない。借りられていれば「使用中」
  3. 持ち主のセッションがアーカイブ済み。スクリプトでは見られないので、窓口が見る
- 手元の枝は、PR の `headRefOid` と手元の頭が完全に一致する物だけ `git branch -D` で消す
- origin に上流の無い枝は消さない。push もしない（公開 repo に非公開の数字が入る恐れがあるため）
- 消した物は `~/.config/ryujin/private/cleanup/<日付>.tsv` に記録する

①②は `scripts/maintenance/check-worktrees.js` の判定に入れる（別 PR）。③と枝の削除・記録は窓口の手順で、スクリプトは何も消さない。

決定の出典: オーナー 2026-12-18、窓口の会話。

2026-12-27 追記: `check:worktrees` に区分「閉じた PR」（窓口が持ち主のアーカイブを見て判断）と「抜け殻」（ディレクトリが無い、または変更が未ステージの削除だけで追跡ファイルの半分超が消えた登録。割合は目安）を足した。どちらも分類とコマンドを出すだけで消さない。
