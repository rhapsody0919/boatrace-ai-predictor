import { useTranslation } from "react-i18next";
import { useNowHHMM } from "../../hooks/useNowHHMM";
import { getNowHHMMJST } from "../../utils/dateUtils";
import { todayJstKey } from "../../pure/racerNewsDate.js";
import { isPastDeadline, officialBeforeInfoUrl } from "../../pure/myBeforePending.js";
import { parseRaceId } from "../../pure/raceId.js";
import "./MyRaceBefore.css";

/**
 * /my の直前情報の部品で、締切前に公式が出す情報がまだ無いときの1行（空白にせず「未発表」と分かる形）。
 * 出る時刻の目安は書かない（当社の取得の中央値はあるが、公式の公開時刻を測った値ではない。data-columns.md）。
 * 締切を過ぎても無いときは「未発表」と言わず「取得できていません」にする。公式の直前情報へのリンクはどちらにも添える（公式の未公開と当社の取得の欠けを区別する。fan-reactions.md）。
 * nameKey: myBoard.beforePending.{exhibition|weather|course|start}
 */
export default function MyBeforePending({ nameKey, raceId, startTime }) {
  const { t } = useTranslation();
  const parsed = parseRaceId(raceId);
  const today = todayJstKey();
  useNowHHMM(parsed?.date === today);
  const closed = isPastDeadline(parsed?.date, startTime, today, getNowHHMMJST());
  const name = t(`myBoard.beforePending.${nameKey}`);
  // 締切前も公式へのリンクを添える（当社の取得が遅れても公式で確かめられる。ファン評価2周目 P2）
  const url = officialBeforeInfoUrl(parsed);
  return (
    <p className="my-before-pending" role="status" data-testid="my-before-pending" data-closed={closed || undefined}>
      <span className="my-before-pending-badge">{t(closed ? "myBoard.beforePending.closedBadge" : "myBoard.beforePending.badge")}</span>
      <span>
        {t(closed ? "myBoard.beforePending.closedMessage" : "myBoard.beforePending.message", { name })}
        {url && <> <a href={url} target="_blank" rel="noopener noreferrer">{t("myBoard.beforePending.officialLink")}</a></>}
      </span>
    </p>
  );
}
