---
name: knowledge-consolidate
description: 週1回、オーナーの発言と知見の正本を突き合わせて漏れを足し、重複・古い決まり・大きくなりすぎたファイルをまとめる手順。オーナーが「知見を集約して」「漏れがないか確認して」と頼んだとき、週の集約の予定が来たときに読む
---

# 知見の集約（週1回。決定は docs/adr/0121）

## 1. 漏れを拾う

1. 前回の日付を `~/.config/ryujin/private/knowledge/last-done.txt` から取る（無ければ7日前。その旨を報告に書く）
2. `node scripts/maintenance/owner-utterances.js --since <前回の日付> --out ~/.config/ryujin/private/knowledge/owner-<今日>.md`
3. マージした PR の候補を集める: `gh pr list --state merged --limit 1000 --search "merged:>=<前回の日付>" --json number,title,body` の本文から「知見の候補」の節を抜く。1000本に届いたら期間を割る
4. 発言と候補から「次も効く物」だけを抜く（決まり・却下と理由・好み・方針）。その場限りの指示と返事は捨てる
5. 項目ごとに正本を引き、ある・別の文書にだけある・無い・食い違う、に分ける。件数が多ければサブエージェントに分ける。食い違いは日付の新しい方が勝つ
6. 無い物を正本に足す。置き場は `docs/knowledge/README.md` の表、SNS と非公開の物は `~/.config/ryujin/private/<話題>/`

## 2. まとめる（1回に多くて3ファイル）

- 選ぶ順: 食い違いが見つかったファイル → 審査役が読むファイルで目安の 15KB を超えた物（`wc -c docs/knowledge/*.md ~/.config/ryujin/private/sns/owner-judgments.md`）
- 同じ趣旨の行を1行にし、根拠の日付と出典は全部残す。上書きされた行は消し、残る行に「（日付の『…』を置き換え）」と書く
- 今のコードに無い機能・ファイルを指す行は、実物を確かめてから消す
- オーナーの原文の行は消さない。機械にできる決まりは、ノートに書き足さず verify の票にする

## 3. 出す

- repo の分は `claude/` の枝で PR。原文・非公開の数字を diff に入れない
- メモリの索引（`MEMORY.md`）は上限 200行・25KB。済んだ行を外す
- 全部終えたら `last-done.txt` に今回の期間の終わりの日付（YYYY-MM-DD）を書く。途中で止めた回は書かない（次の回が同じ期間からやり直す）
- 報告は、足した物・まとめた物・食い違いの件数と、オーナーが決める物だけ
