/**
 * 公式の札「進入固定」「安定板使用」（race_conditions.race_labels）と、その「?」。
 * labels は 配列（空は札なしを確かめた）・null（未取得）・undefined（読み込み中か取得の失敗）。札が無いときは何も出さず、「札なし」とも書かない。
 * 知らない札は出さない（訳と説明が無い）。色は警告に見えない中立の枠線
 */
import { useTranslation } from "react-i18next";
import RaceCardBadge from "./RaceCardBadge";
import TermHintButton from "./TermHintButton";

const LABELS = [
  { official: "進入固定", key: "fixedEntry", hint: "raceLabelFixedEntry" },
  { official: "安定板使用", key: "stabilizer", hint: "raceLabelStabilizer" },
];

export default function RaceOfficialLabels({ labels }) {
  const { t } = useTranslation();
  return LABELS.filter(({ official }) => labels?.includes(official)).map(({ key, hint }) => (
    // 札と「?」を1つの塊にし、間で折れないようにする。行の高さは札で増やさない
    <span
      key={key}
      data-testid={`race-label-${key}`}
      style={{ display: "inline-flex", flex: "none", alignItems: "center", lineHeight: 1.4 }}
    >
      <RaceCardBadge variant="outline" color="var(--text-secondary)" padding="0 0.4rem" borderRadius="6px">
        {t(`raceCard.officialLabels.${key}`)}
      </RaceCardBadge>
      <TermHintButton termKey={hint} />
    </span>
  ));
}
