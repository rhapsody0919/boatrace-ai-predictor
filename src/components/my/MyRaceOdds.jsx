import { useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import RaceOddsListTab from "../race/RaceOddsListTab";
import { BET_TYPES } from "../race/odds-list/oddsListHelpers";
import { OddsCompactContext } from "../race/odds-list/oddsCompactContext";
import BoatBadge from "../race/BoatBadge";
import { FETCH_FAILED_ERROR, useDatePredictions } from "../../hooks/useDatePredictions";
import { useFetchOnEnter } from "../../hooks/useFetchOnEnter.js";
import { useIndicatorLayout } from "../../hooks/useIndicatorLayout.js";
import { itemKey } from "../../pure/indicatorLayout.js";
import { viewOf } from "../../pure/layoutView.js";
import { MY_RACE_CATALOG, MY_RACE_SCENE } from "../../pure/myRaceParts.js";
import { parseRaceId } from "../../pure/raceId.js";
import "./MyRaceOdds.css";

/**
 * /my のレースボードの部品「オッズ」（design.md §5・§8 の8、レーン C）。中身は /races のオッズ一覧のまま（券種の切り替え・
 * 人気度の色・票なし・取得中の表示は同じ）。3連単は1着ごとのブロックを幅に応じて 6列／3列／1着の切り替え＋2列×10 に並べる。
 * 取るのは画面に入ってから（useFetchOnEnter）。自動の取り直しは足さない（「更新」の押下だけ）。券種の選びは部品の保存の view。
 * 断りは部品の下に固定（結果を保証しない・参考値・投票は日本国内に住む20歳以上だけ。送りの外）
 */
const BET_IDS = Object.freeze(BET_TYPES.map((b) => b.id));
const FIRST_BOATS = [1, 2, 3, 4, 5, 6];

/** 1着の切り替え（幅が狭いときだけ CSS で出す）。選んだ艇のブロックだけを見せる */
function FirstSwitch({ first, onPick }) {
  const { t } = useTranslation();
  return (
    <div className="my-odds__first" role="group" aria-label={t("myBoard.raceBody.odds.firstLabel")}>
      <span className="my-odds__first-label">{t("myBoard.raceBody.odds.first")}</span>
      {FIRST_BOATS.map((n) => (
        <button key={n} type="button" className="my-odds__first-btn" aria-pressed={first === n} onClick={() => onPick(n)}>
          <BoatBadge n={n} size="sm" />
        </button>
      ))}
    </div>
  );
}

function Notes() {
  const { t } = useTranslation();
  return (
    <div className="my-odds__notes">
      <p>{t("oddsList.disclaimer")}</p>
      <p>{t("oddsList.myNotice")}</p>
      <p>{t("home.aiIntro.ageNotice")}</p>
    </div>
  );
}

export default function MyRaceOdds({ raceId, item }) {
  const { t } = useTranslation();
  const [ref, entered] = useFetchOnEnter();
  const { view } = useIndicatorLayout(MY_RACE_SCENE, MY_RACE_CATALOG);
  const key = itemKey(item, MY_RACE_CATALOG);
  const [betTypeId, setBetTypeId] = useState(() => viewOf(item, BET_IDS, BET_IDS[0]));
  const [first, setFirst] = useState(1);
  const { races, loading, error } = useDatePredictions(parseRaceId(raceId)?.date);
  const race = races.find((r) => r.raceId === raceId);
  const pick = (id) => {
    setBetTypeId(id);
    view(key, id);
  };
  let body;
  if (error === FETCH_FAILED_ERROR && !race) body = <InlineFetchError onRetry={() => window.location.reload()} />;
  else if (!entered || !race?.players?.length) {
    body = (
      <p className="my-part-loading my-odds__wait" aria-busy={loading || !entered || undefined}>
        {t(loading || !entered ? "myBoard.raceBody.odds.loading" : "myBoard.raceBody.entry.empty")}
      </p>
    );
  } else {
    body = (
      <OddsCompactContext.Provider value>
        {betTypeId === "trifecta" && <FirstSwitch first={first} onPick={setFirst} />}
        <RaceOddsListTab raceId={raceId} raceStartTime={race.startTime} players={race.players}
          betTypeId={betTypeId} onBetTypeChange={pick} hideDisclaimer resetKey={first} />
      </OddsCompactContext.Provider>
    );
  }
  return (
    <div className="my-odds" ref={ref} data-first={first} data-bet={betTypeId}>
      {body}
      <Notes />
    </div>
  );
}
