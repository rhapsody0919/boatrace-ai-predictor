import { useTranslation } from "react-i18next";

/**
 * /my のレースボードの部品の中身（docs/design/my-dashboard/race-board.md §3〜§5）。
 * 部品ごとに関数を1つ置き、R1c・R2・R3b・R4 を別々の枝で並べて書けるようにしてある（オーナー 2026-12-12「並列にできるものは並列に」）。
 * 各枝は自分の関数の中身と、訳の `myBoard.raceBody.<枠>` の中だけを変える。込み入るなら自分の部品の新しいファイルへ出し、ここはそれを呼ぶ1行にする。
 * card の id と中身の対応は MyRaceBoard.jsx の RACE_PART_BODIES（react-refresh の決まりで部品でない物はここから出さない）。
 * 表に無い部品（公開の後に足す R2〜R5 の残り）は呼び手が仮の1行を出す
 */

/** R1c: 直前情報（展示タイム・展示 ST・部品交換） */
export function MyRaceBeforePart() {
  const { t } = useTranslation();
  return <p className="my-dashboard__placeholder">{t("myBoard.raceBody.before.placeholder")}</p>;
}

/** R1c: 直近10走の着順 */
export function MyRaceRecent10Part() {
  const { t } = useTranslation();
  return <p className="my-dashboard__placeholder">{t("myBoard.raceBody.recent10.placeholder")}</p>;
}

/** R2: 期別の勝率（線は src/components/common/TrendLegend.jsx） */
export function MyRacePeriodWinRatePart() {
  const { t } = useTranslation();
  return <p className="my-dashboard__placeholder">{t("myBoard.raceBody.period.placeholder")}</p>;
}

/** R3b: 今節の得点率と準優の目安（R3a の日ごとの順位の純関数の後） */
export function MyRaceMeetScorePart() {
  const { t } = useTranslation();
  return <p className="my-dashboard__placeholder">{t("myBoard.raceBody.meet.placeholder")}</p>;
}

/** R4: モーター2連率の推移（公式の累積） */
export function MyRaceMotorTop2RatePart() {
  const { t } = useTranslation();
  return <p className="my-dashboard__placeholder">{t("myBoard.raceBody.motor.placeholder")}</p>;
}
