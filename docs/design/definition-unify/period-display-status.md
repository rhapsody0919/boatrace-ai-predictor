# 集計期間の見せ方（案B）の適用状況（2026-12-03）

<!-- inventory: what=集計期間の見せ方（案B）の画面ごとの適用状況と、棚卸しが古かった所; key=画面; as-of=2026-12-03 -->

[period-display-inventory.md](period-display-inventory.md)・[-2](period-display-inventory-2.md) の352行に対し、画面ごとにどこまで案B（札＋「?」の頭の「集計期間: …」＋20字ほどの注）を当てはめたかを書く。棚卸しの表は 2026-11-30 の時点の物で、行ごとの列は足さない（棚卸し後に他のレーンが「?」へ移した行があり、古い行が混ざる。下の「棚卸しが古かった所」）。値の正しさ（期間が実物と合うか）は過去分の取り込みの後に確かめる（[suspect list](#未確認の所)）。

## 画面ごとの状態

| 画面 | 状態 | PR・理由 |
|---|---|---|
| 「?」ヒント（共通） | 済 | #3827（period 欄）、#3840（`.period-tag`）、#3848（推移の「?」） |
| 分析 モータ | 一部済 | #3862（コース別成績）、#3875・#3896（会場内順位の注）。`periodClippedNote`・`officialSourceNote` は既存の検査が文を固定しており、検査の置き換え（H5）が要るので未着手。`usageHistoryNote` はレーン E |
| レース詳細 枠情報 | 済 | #3873（全期間）、#3874（最新の集計） |
| レース詳細 基本情報（選手） | 済 | #3876 → #3909（事故率）、#3877（期ごとの勝率） |
| 選手ページ | 済（一部を除く） | #3933（会場別）、#4036（枠番別）、#4101（条件別の注）、#4102（決まり手傾向）、#4125・#4127（条件別の矢印→符号つきの差。PR 中）。`RacerOfficialStats.jsx` は意味づけの持ち分。推移の図の見出しは e2e が見出しの期間と横軸の始まりを固定しており（`e2e/racer-history-st.spec.js:82`）、置き換え（H5）の判断待ち |
| 分析 案内文 | 適用しない | `analysisPage.info.*` は説明のパネルで、値の横の注ではない（畳む先が無い） |
| 分析 会場・選手 | 未着手 | 説明の段落が多い。着手するときは1部品ずつ |
| レース詳細 AI予想（ソナー） | 適用しない | 変えない（決定済み） |
| レース詳細 今節タブ | 適用しない（一部） | `trendChartRange`（横軸の日付）は実際の範囲を1行で示す物で、`e2e/smoke/race-detail-meet-1.spec.js:245` が全文を固定。`trendStAvgNote` の「未検証」は `e2e/smoke/race-detail-meet-trend.spec.js:51` が表示を固定しており、オーナーの「注は「?」へ」との食い違いを朝に聞く |
| レース詳細 直前情報 | 保留 | 「?」の段のレーン（#4115 系）が同じタブを直している。落ち着いてから |
| 会場ページ | 適用しない（一部） | `venueSummary.course1*` は期間を文中に置く形で、ボット向け HTML と同じ関数（`src/utils/venueSummary.js`）。「?」へ畳むと JS を回さないクローラーに期間が届かない（[seo-architecture-constraints](../../reference/seo-architecture-constraints.md)）。`VenueCharacteristicsCard` は意味づけの持ち分 |

## 棚卸しが古かった所

- `beforeInfo.meetFormNote`（`MeetFormTrendCard`）は既に「?」へ移って使われていない
- `meetTab.compareTrendRange`・`analysisPage.info.weather.dataView` は `src` から参照が無い（棚卸しは「動的参照・未特定」）
- 代わりに使われなくなった古い訳キー（`wakuInfo.venueStatsAsOfToday`・`basicInfo.accidentTitle`・`basicInfo.accidentTitleOpen`）は残してある。掃除は別の票

## 未確認の所

期間の文が実物と食い違っていそうな所（直さず記録）は、共有ノートの `period-suspect-list.md`（札「2025/12〜」が直書きでバックフィル後にずれうる、決まり手傾向の凡例に母数が無い、など）。過去分の取り込みの後にまとめて確かめる。
