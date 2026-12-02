import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import Header from "../components/Header";
import MyPartFrame from "../components/my/MyPartFrame.jsx";
import { useIndicatorLayout } from "../hooks/useIndicatorLayout.js";
import { useRobotsMeta } from "../hooks/useRobotsMeta";
import { itemKey } from "../pure/indicatorLayout.js";
import { MY_CATALOG, MY_SCENE } from "../pure/myParts.js";
import { trackEvent, trackMyEffect } from "../utils/analytics.js";
import "./MyDashboard.css";

/**
 * /my マイボードの今日のボード（docs/design/my-dashboard/ screens §1〜2・spec §6）。
 * 並べ方の保存は useIndicatorLayout。状態ごとに描く物を分ける（既定は帯つき・新しい版は帯だけ替える・空の状態）。
 * 部品の中身は T3b（今は仮の1行）。並べ替え・外すは後の PR。入口（ヘッダ等）は T5a まで出さないので、URL で直接開く時だけ見える
 */
const EDITABLE = new Set(["default", "saved", "empty"]);
// 主語の要らない部品の元のページ（spec §2）。主語のある部品の行き先は T4 で足す
const DETAIL_PATH = {
  "my.upcomingDeadline": "/",
  "my.todayInCaution": "/today",
  "my.favoriteRuns": "/",
  "my.formRanking": "/winning-technique?tab=formranking",
  "my.favoriteVenuesToday": "/",
};

// card の id の「.」は i18next の区切りなので、訳のキーでは「_」にする
const nameKey = (card) => `myBoard.parts.${card.replace(".", "_")}`;

/** my_parts_count（spec §6）: 既定を描いた時は default、ほかは並びの数の幅 */
const partsCount = (status, n) => {
  if (!EDITABLE.has(status) || status === "default") return "default";
  if (n === 0) return "0";
  if (n <= 2) return "1-2";
  return n <= 5 ? "3-5" : "6+";
};

/** 1表示に1回（spec §6）。入口は前のページが state で渡し、送ったら消す（再読みで2回数えない。?race= は落とさない） */
function useMyOpen(status, count) {
  const location = useLocation();
  const navigate = useNavigate();
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || status === "unread") return;
    opened.current = true;
    const entry = location.state?.myEntry ?? "direct";
    trackEvent("my_open", { my_parts_count: partsCount(status, count), my_entry: entry });
    trackMyEffect("open", { entry });
    if (location.state?.myEntry) {
      navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
    }
  });
}

function MyBanner({ status }) {
  const { t } = useTranslation();
  if (status === "newer") return <div className="my-dashboard__banner">{t("myBoard.newer")}</div>;
  if (status !== "default") return null;
  return (
    <div className="my-dashboard__banner">
      <b>{t("myBoard.bannerLead")}</b>
      {t("myBoard.bannerRest")}
    </div>
  );
}

export default function MyDashboard() {
  const { t } = useTranslation();
  const { status, items } = useIndicatorLayout(MY_SCENE, MY_CATALOG);
  useRobotsMeta(true);
  useMyOpen(status, items.length);

  return (
    <>
      <title>{t("myBoard.pageTitle")}</title>
      <Header />
      <div className="my-dashboard">
        <h1 className="my-dashboard__title">{t("myBoard.title")}</h1>
        <p className="my-dashboard__subtitle">{t("myBoard.subtitle")}</p>
        <MyBanner status={status} />
        {status === "empty" ? (
          <div className="my-dashboard__empty">
            <p>{t("myBoard.empty")}</p>
          </div>
        ) : (
          <div className="my-dashboard__parts">
            {items.map((item) => {
              const key = itemKey(item, MY_CATALOG);
              return (
                <MyPartFrame key={key} partKey={key} name={t(nameKey(item.card))} detailTo={DETAIL_PATH[item.card]}
                  onDetail={() => trackEvent("my_part_click", { part_type: item.card })}>
                  <p className="my-dashboard__placeholder">{t("myBoard.placeholder")}</p>
                </MyPartFrame>
              );
            })}
          </div>
        )}
        <p className="my-dashboard__age">{t("home.aiIntro.ageNotice")}</p>
      </div>
    </>
  );
}
