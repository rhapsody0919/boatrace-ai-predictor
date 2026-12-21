# ADR 0118: guard-weakening を ruleset の必須から外し、オーナー承認の反転は窓口と手元の関門が通す

## ステータス

採用（2026-12-17）。オーナーが審査の結論（system-architect・second-opinion-reviewer）を見て「B で進める」と決めた。実装は PR #5061、手順は [guard-weakening-unrequire-owner-steps.md](../operation/guard-weakening-unrequire-owner-steps.md)。

関係する ADR: [ADR-0112](./0112-guard-weakening-warning-outcomes.md)（guard-weakening の判定の結果）。

## 背景

オーナーが承認した試験の期待の反転（例 #5055 締切時刻）でも、guard-weakening は必ず赤になる。必須の check なので Approve があっても BLOCKED になり、越えるのは管理者の bypass だけで、毎回オーナーの手が要った。

## 決定

1. ruleset の必須から `guard-weakening` を外す（オーナーの手作業）。job は PR で回り続け、赤は check に残る
2. 窓口の `window-pr.js land` は guard-weakening の赤を既定で止め、オーナーがチャットで承認したときだけ `OWNER_APPROVED=1` で通す。通したら出力に1行出す。ほかの check の赤は通さない
3. 手元の `guard-pr-merge.js` も同じ。gh で check・差分のファイル一覧を読めないときは止める（素通しをやめた。#5089、2026-12-17）。`verify-merge-order-guard.js` の (b) の期待を「素通し」から「止める」へ変えた。台帳の番号不明・worktree の検査の素通しは残す

## 比べた案

- 元案: オーナーの GitHub Approve を関門が読む。審査は「直して推す」。オーナーが Approve も面倒と言ったため見送り
- A: 窓口だけが鍵を持つ別の App の承認を読む。作り手と窓口が同じ Mac・同じユーザーで、鍵を読めば偽れるため「偽れない」が成り立たない。新しい鍵はオーナーの判断が要る

## 守りが弱まる所

- 窓口を通らないマージ（GitHub の画面・`PUT /pulls/N/merge` の REST・ryujin-maker のトークン・`--auto`）は、試験の弱まりの赤で止まらなくなる
- `OWNER_APPROVED=1` は誰でも付けられる。機械は承認を確かめない。信頼の根は窓口の運用
- guard-pr-merge.js は Claude の PreToolUse のマージ操作の文字だけを見る。Codex・hq の経路は通らない
- 窓口は赤を通した PR を日次の報告にまとめる

## 必須へ戻すときの前提

1. ruleset の guard-weakening に integration_id 15368 を付ける（無いと発行元を問わず緑が通る見込み。未実測）
2. guard-weakening.yml の自己試験の段を判定の後ろへ移す（今は PR 版の python が判定より先に回り、`$GITHUB_PATH`・`$GITHUB_ENV` から判定を差し替えられる）
3. 作り手の gh のオーナーの資格と admin の bypass を外す
4. 承認を読む仕組みなら、user.id と commit_id で照らし、レビュー本文の印を要る形にする

戻し方: ruleset に guard-weakening を足す。コード側は `OWNER_APPROVED` の分岐を外す。
