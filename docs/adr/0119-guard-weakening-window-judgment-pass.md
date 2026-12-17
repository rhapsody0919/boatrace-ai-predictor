# ADR 0119: 試験の期待の書き換えによる guard-weakening の赤は、窓口の判断で通す

## ステータス

採用（2026-12-18）。オーナーが窓口の会話で直接決めた:「今は試験の期待を書き換えるのも私の判断が必要になっているが不要です」。運用の審査（system-architect）は「条件つきで推す」。実装は `WINDOW_GUARD_PASS=1`（`scripts/maintenance/windowPrRules.js`・`window-pr.js`）。

関係する ADR: [ADR-0118](./0118-guard-weakening-not-required-owner-approved-pass.md)（決定2をこの ADR で改める）、[ADR-0112](./0112-guard-weakening-warning-outcomes.md)。

## 背景

ADR-0118 の決定2は、guard-weakening の赤を窓口が通すのをオーナーのチャットの承認（`OWNER_APPROVED=1`）に限った。決めた方針に沿って試験の期待を書き換える PR（締切時刻の反転、試験の移動、決まりの変更に伴う verify の書き換え）でも、毎回オーナーの承認が要り、窓口が待つ。オーナーはこの承認を不要と決めた。

ただし今の `classify`（`windowPrRules.js`）は check の名前しか見ない。`OWNER_APPROVED=1` を付けると【分けよ】【弱め】や skip の増加も通る。委任をそのまま `OWNER_APPROVED` に広げると、弱めの赤まで窓口の一存で通る。

## 決定

1. 委任の範囲: 試験の期待の書き換えのうち、下の「許す型」だけを窓口の判断で通す。オーナーの承認は要らない
2. 印 `WINDOW_GUARD_PASS=1` を足す。効くのは guard-weakening の赤だけ。ファン評価・`.claude/` と AGENTS.md の承認・ほかの check の赤・衝突・GitHub の Approve 待ちは飛ばさない。`OWNER_APPROVED` の動きは変えない（付けば今までどおり全部通す）
3. 型の照らし合わせは機械が行う。`land` が guard-weakening の job の注記（`::error::`）を GitHub の check-run の annotations から読み、許す型だけのときに通す。注記が読めない・空・1つでも外の型があれば止める（止める側に倒す）
4. 記録の文を分ける。オーナー承認は「guard-weakening の赤をオーナー承認で通した」、窓口の判断は「guard-weakening の赤を窓口の判断で通した（オーナー 2026-12-18 の委任）」

### 許す型・許さない型

| 判定器の赤 | 扱い |
|---|---|
| e2e の「試験名が消えた」（他の spec へ移った物を含む）・「spec を消した」・「expect が減った」（`spec_guard.py`） | 許す |
| verify の `rule_change`（【決まりの変更: 人が見る】、`verify_guard.py`） | 許す。ただし「確かめの形の数が旧より弱い側へ動いた」（static_fewer）が付く物は許さない |
| skip・fixme・only・fail が増えた（③） | 許さない |
| 許可リスト（ALLOW）の増加・形の表に無い物 | 許さない |
| 【弱め】（weakened）・【分けよ】（split）・【揺れる verify】（flaky_new）・new_red・【比べられない】・判定器の例外 | 許さない |

### 窓口の確かめの条件（5つ全部）

1. 赤が許す型だけで、ほかの check は緑
2. PR 本文に、変えた試験ごとに理由と、その確かめを引き継ぐ PR 内の試験の名前がある
3. 製品の変更が先にマージ済みか、同じ PR にある
4. 変えた試験が、日付と出典のある決定を指している
5. 通す前に、作り手とは別のサブエージェントで差分を審査し、結果を PR のコメントに残す

## 守りが弱まる所

- `WINDOW_GUARD_PASS=1` も環境変数で、誰でも付けられる。機械が確かめるのは型だけで、上の確かめの条件 2〜5 は窓口の運用による。信頼の根は窓口（ADR-0118 と同じモデル）
- ADR-0118 の弱まる所（窓口を通らないマージ・Codex と hq の経路）はそのまま残る
- 型の読みは判定器の注記の文頭に頼る。判定器の文言が変わると許す型が空振りする（止める側に倒れる）。`verify-window-guard-pass.js` が文頭の形を固定する。ただし判定器の本物の出力との突き合わせは自動では無く、最初の運用で実際の注記を確かめる（未検証）
- 手元の `guard-pr-merge.js` は変えない（AGENTS.md の変えてはならない物）。窓口の `land` は名義の App で入れるので、その関門を通らない

## ADR-0118 の決定2との関係

決定2「オーナーがチャットで承認したときだけ `OWNER_APPROVED=1` で通す」を、次のとおり改める。

- 許す型だけの赤: 窓口の判断（`WINDOW_GUARD_PASS=1`）でも通す
- それ以外の赤（許さない型・読めない注記）: 今までどおりオーナーのチャットの承認（`OWNER_APPROVED=1`）が要る

## 戻し方

`windowPrRules.js` の `classify` から `guardPass` の分岐（`passVerdict`・`GUARD_PASS_NOTE`）を外し、`window-pr.js` から `WINDOW_GUARD_PASS`・`guardErrorsOf` を外す。`verify-window-guard-pass.js` を消す。`docs/operation/guard-weakening-unrequire-owner-steps.md` の窓口の判断の節と owner-session の記述を戻す。
