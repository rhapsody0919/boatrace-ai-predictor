import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import MyPartFrame from "./MyPartFrame.jsx";
import { useIndicatorLayout } from "../../hooks/useIndicatorLayout.js";
import { itemKey } from "../../pure/indicatorLayout.js";
import { MY_RACE_CATALOG, MY_RACE_SCENE, myPartsCount } from "../../pure/myRaceParts.js";
import { trackEvent } from "../../utils/analytics.js";

// card の id の「.」は i18next の区切りなので、訳のキーでは「_」にする
const raceNameKey = (card) => `myBoard.raceParts.${card.replaceAll(".", "_")}`;

/** タブの行（今日／レース） */
export function MyBoardTabs({ tab, onPick }) {
  const { t } = useTranslation();
  return (
    <div className="my-dashboard__tabs" role="tablist" aria-label={t("myBoard.tabs.label")}>
      {["today", "race"].map((key) => (
        <button key={key} type="button" role="tab" aria-selected={tab === key}
          className={`my-dashboard__tab${tab === key ? " my-dashboard__tab--on" : ""}`} onClick={() => onPick(key)}>
          {t(`myBoard.tabs.${key}`)}
        </button>
      ))}
    </div>
  );
}

/**
 * /my の「レース」のタブ（docs/design/my-dashboard/race-board.md §2〜§5、R1a）。
 * レースを選ぶまでは「見るレースを選ぶ」の案内。選んだら並び（scene myRace）の部品の枠を描く。
 * 部品の中身（R1c〜R5）・上の札（R1b）・並べ替え（今日のボードと同じ操作）は後の PR。今は枠と仮の1行だけ
 */
export default function MyRaceBoard({ raceId, entry }) {
  const { t } = useTranslation();
  const { status, items } = useIndicatorLayout(MY_RACE_SCENE, MY_RACE_CATALOG);
  const opened = useRef(false);
  useEffect(() => {
    if (!raceId || opened.current || status === "unread") return;
    opened.current = true;
    trackEvent("my_race_open", { my_parts_count: myPartsCount(status, items.length), my_entry: entry });
  }, [raceId, status, items.length, entry]);

  if (!raceId) {
    // 承認の試作（12/01）の「見るレースを選ぶ」。会場と R の選び（試作の2つの選び）は R1b で上の札と一緒に足す
    return (
      <div className="my-race-board__guide" data-testid="my-race-guide">
        <p className="my-race-board__guide-title">{t("myBoard.race.guideTitle")}</p>
        <p className="my-race-board__guide-hint">{t("myBoard.race.guideHint")}</p>
      </div>
    );
  }
  return (
    <div className="my-dashboard__parts" data-testid="my-race-board" data-race-id={raceId}>
      {items.map((item) => {
        const key = itemKey(item, MY_RACE_CATALOG);
        return (
          <MyPartFrame key={key} partKey={key} name={t(raceNameKey(item.card))} editable={false}>
            <p className="my-dashboard__placeholder">{t("myBoard.placeholder")}</p>
          </MyPartFrame>
        );
      })}
    </div>
  );
}
