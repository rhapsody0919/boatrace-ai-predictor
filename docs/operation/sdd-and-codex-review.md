# SDD開発フロー・別ベンダーによる審査

## 使い分け: 既存フロー vs SDD

| フロー | 対象 | 始め方 |
|--------|------|------|
| 既存（Linear チケット直接実装） | 仕様が明確で小〜中規模のチケット | チケットから直接実装する |
| SDD（仕様書駆動） | 仕様に曖昧さが残る・設計判断が重要な大規模機能 | 下の順で `docs/design/{slug}/` に書く |

迷ったら「仕様を書き下さないと設計判断を誤りそうか」で判断する。ほとんどの機能追加・改修は既存フローで十分。

## SDD の手順

```
1. docs/design/{slug}/spec.md     仕様（Linear チケットがあれば番号を書く）
2. docs/design/{slug}/screens.md  画面（UI機能のみ）
3. docs/design/{slug}/plan.md     システム設計
4. docs/design/{slug}/tasks.md    タスク分解（この後に design-reviewer の審査）
5. tasks.md の次の未完タスクを実装（繰り返し）
（手順を流す commands /step1-spec〜/step4・/implement は使われていなかったので 2026-11-30 に消した）
```

- `{機能slug}` は kebab-case（例: `venue-comparison-widget`）
- 成果物は `docs/design/{slug}/` にまとまる。機能が実装・マージされたら `docs/design/` の既存ルール（採用済み設計書の置き場）にそのまま従う
- 重要な技術判断は `docs/adr/` にも ADR として残す（`docs/adr/0000-template.md` をコピー、`0001-` から採番）
- SDD は機能単位で使う。プロジェクト全体の立ち上げ文書は置かない

## 別ベンダーによる審査（Claude と Codex）

作った側と別のベンダーのモデルが審査する。Claude と Codex に共通する規約の正本は `AGENTS.md`。Codex がリポジトリのルート直下を読むので、`AGENTS.md` はルートに置く。

| PR | 作る側 | 審査する側 | 審査の手段 |
|---|---|---|---|
| Claude の PR（`claude/*` 等） | Claude | Codex（正） | GitHub の `@codex review`。観点は `AGENTS.md` の「Review guidelines」「Code Review Rules」 |
| Codex の PR（`codex/*`） | Codex | review.yml（Anthropic） | hq の `codex-pr.py` が出した PR を review.yml が審査する。Codex の自己検証の結果は合否の根拠にしない（Codex の開発は 2026-11-06 の D1 で止めた） |

- Claude のセルフレビュー（`/code-review`）は、Codex の審査の前に行う
- `second-opinion-reviewer`（`.claude/agents/`）は、後戻りしにくい意思決定・分析の結論の検証に使う（PR の審査には使わない。手順は `.claude/skills/owner-session/SKILL.md`）
- Codex に回す範囲は `docs/operation/codex-backlog.md`「回すもの・回さないもの」（2026-10-24）。`src/` の画面の作業も回す。`codex/*` には Vercel Preview が無いので、画面の確認は窓口が手元で撮る
- マージは、機械と審査役が CI の見張り・再実行（1回まで）・審査を済ませた PR を、窓口が行う。手順と段階は `.claude/skills/owner-session/SKILL.md`「マージしてよい範囲」に従う
- 手元で Codex に diff を審査させる旧方式（`/codex-review`）は削除した

## レビュー系コマンドの使い分け

| コマンド | 対象 | 用途 |
|---------|------|------|
| `/code-review` | 自分の作業ブランチの diff | Claude のセルフレビュー（必須） |
| `@codex review`（GitHub の PR コメント） | Claude の PR | Codex による別ベンダーの審査 |

## 既知の制約

- `.claude/hooks/block-secrets.sh` はファイル名（basename）のみで判定する。`credentials/` ディレクトリ配下でもファイル名自体に `.env`/`.pem`/`credentials` を含まないファイルは保護対象外
- Codex は `AGENTS.md` だけを読む。Claude と Codex に共通する規約は `AGENTS.md` を正本にし、`.claude/` には Claude に固有のもの（サブエージェント・フック・アプリ）だけを置く
