import { useTranslation } from "react-i18next";
import { getRaceDetailHeading } from "../../utils/raceDetailHeading.js";

/**
 * レースボードの頭の「節の行」: グレード・何日目・このレースの種別（準優勝戦など）・節の名前。
 * 何日目かを先に置き、長い節の名前は1行で省略する（読む順は日目が先、ファン評価 P2）。
 * 値・文言はレース詳細の見出しと同じ（getRaceDetailHeading）。日目・節名は同じ会場の他のレースの値で補う。
 * 何も分からなければ出さない（空の行を作らない）
 */
export default function MyRaceHeadSeries({ race, venueRaces }) {
  const { t } = useTranslation();
  const { gradeConfig, seriesTitle, seriesDayLabel, stageChip } = getRaceDetailHeading(race, venueRaces, t);
  const items = [seriesDayLabel, stageChip?.label].filter(Boolean);
  if (!gradeConfig && !seriesTitle && items.length === 0) return null;
  return (
    <p className="my-race-head__series" data-testid="my-race-series">
      {gradeConfig && <b className="my-race-head__grade" style={{ background: gradeConfig.color }}>{gradeConfig.label}</b>}
      {items.length > 0 && <span className="my-race-head__series-day" data-testid="my-race-series-day" title={stageChip?.title}>{items.join(" · ")}</span>}
      {seriesTitle && <span className="my-race-head__series-title" title={seriesTitle}>{seriesTitle}</span>}
    </p>
  );
}
