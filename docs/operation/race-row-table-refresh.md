# 展開の材料「外からのまくり系の1着」の表の作り直し（四半期）

設計: [race-row.md](../design/race-tenkai-materials/race-row.md)。画面は `src/data/tenkaiRaceCells.json`（静的な表）を引く。DB は読まない。

## なぜ定期にするか
全体の率が年に約0.3〜0.5pt 上がり、表が古いと縦線と棒が直近より低く出る（最後の1年の hold-out で −0.9pt）。表の asOf は画面の「?」に出る。verify は時刻に依らせられないので、古さは機械で検知できない。人が思い出す仕組みが要る。

## 手順（四半期ごと。1・4・7・10月の初め）
1. Linear に次回（3か月後）の票を先に立てる
2. 公式の K・B の写し（手元 `~/boatrace-archive-backup/kb-archive/parsed`）を最新にする（`kb-backfill.js` の置き場は別なので、パスを引数で渡す）
3. `scripts/analysis/wall-race-level/` の作成の台本で表を作り直し、`tenkaiRaceCells.json` を差し替える（asOf を更新）
4. 最後の1年を除いた表で最後の1年を測り、ECE・傾き・予測の平均と実際の差を `data/analysis/wall-race-level/` に足す。事前登録の G1〜G4 を見直し、外れたら画面の段を外す
5. 台本と表の一致（手元で再実行した結果）を PR 本文に書く
