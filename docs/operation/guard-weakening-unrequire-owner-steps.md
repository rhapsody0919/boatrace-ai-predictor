# guard-weakening を ruleset の必須から外す（オーナーの手順、2026-12-17 決定 B）

オーナーが承認した試験の期待の反転でも、guard-weakening の赤は必須 check なので Approve があっても BLOCKED になり、越えるのは管理者の bypass だけだった。
2026-12-17 にオーナーが「B で進める」と決めた: **guard-weakening を必須から外し、窓口の land と手元の関門で止める**。これはその手順と決定の記録。

## 1. オーナーの手作業（窓口がこの手順を渡す）

Settings → Rules → Rulesets → master-guard（または master-checks。必須の check を持つ方）

1. 「Require status checks to pass」の一覧から `guard-weakening` を外す（`verify`・`e2e`・`ml-tests` は残す）
2. 「Save changes」
3. Claude に「外した」と返す。Claude が `gh api repos/rhapsody0919/boatrace-ai-predictor/rulesets/24693068` を読み取りで確かめる

戻し方（必須へ戻す）: 同じ画面で `guard-weakening` を足し、右の欄で GitHub Actions（integration_id 15368）を選ぶ。戻す前に 4 の前提を直す。

## 2. 外した後の運用

- guard-weakening の job は PR で回り続ける。赤は PR の check に残るが、GitHub のマージは止めない（mergeState は UNSTABLE）
- 窓口の `window-pr.js land` は、guard-weakening の赤の PR を既定で止める（verdict red）。オーナーがチャットでその PR の反転を承認したときだけ `OWNER_APPROVED=1` で通し、出力に「guard-weakening の赤をオーナー承認で通した」と1行出す。ほかの check の赤は `OWNER_APPROVED=1` でも止める
- 手元の `guard-pr-merge.js`（`gh pr merge` の PreToolUse）も同じ。コマンドの頭に `OWNER_APPROVED=1` があるときだけ guard-weakening の赤を通す。gh で check が赤・実行中のときも JSON を読む。読めないとき止める側へ直す案は、`verify-merge-order-guard.js` の (b) の期待の変更を伴うので別の PR
- 窓口は、赤を通した PR を日次の報告にまとめる

## 3. 守りが弱まる所（承知のうえの決定）

- 窓口を通らないマージ（GitHub の画面・`PUT /pulls/N/merge` の REST・ryujin-maker のトークン・`--auto`）は guard-weakening の赤で止まらなくなる。止めるのは窓口と guard-pr-merge.js だけ
- `OWNER_APPROVED=1` は環境変数・コマンドの文字で、誰でも付けられる。機械は「オーナーが承認した」を確かめない。信頼の根は窓口の運用（`.claude/`・AGENTS.md と同じモデル）
- guard-pr-merge.js は Claude の PreToolUse でしか効かず、`gh pr merge` の文字しか見ない。Codex・hq の経路は通らない
- 2026-11-26 に必須へ上げたのは、2026-12-16 の CODEOWNERS 縮小の前提だった。その前提が薄くなる

## 4. 必須へ戻すときの前提（審査 2026-12-17 の指摘。今は後回し）

1. ruleset の `guard-weakening` に integration_id 15368（GitHub Actions）が付いていない。どの発行元の緑でも通る見込み（未実測）。戻すときに付ける
2. `.github/workflows/guard-weakening.yml` の自己試験の段が、判定より前に PR 版の python を回す。`$GITHUB_PATH`・`$GITHUB_ENV` から判定を差し替えられる。試験の段を判定の後ろ（できれば別 job）へ移す
3. 作り手の gh にオーナーの資格（PAT・keyring の gho）があり、admin の bypass も残る（`identity-separation-owner-steps.md` の 8 の節）。外すまでは「作り手が承認を偽れない」とは言えない
4. 承認の仕組みを作るなら、user.id と commit_id で照らし、レビュー本文の印を要る形にする（別の目的の Approve が弱まりの容認に数えられないように）
