import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Header from "../components/Header";
import Breadcrumb from "../components/Breadcrumb";
import DataFetchError from "../components/DataFetchError";
import MeetLoading from "../components/meet/MeetLoading.jsx";
import MeetBody from "../components/meet/MeetBody.jsx";
import { getMeetPage } from "../services/meetQueries3.js";
import { useLocalizedPath } from "../hooks/useLocalizedPath";
import { useRobotsMeta } from "../hooks/useRobotsMeta";
import { getTodayJST } from "../utils/dateUtils";
import { GRADE_CONFIG } from "../constants/gradeConfig";
import "./MeetPage.css";
import { pickMeetWinner } from "../pure/meetWinner.js";

const md = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/** 節タイトルの全角数字等を半角にそろえる（会場ページの title・SG帯と同じ） */
const normalizeTitle = (title) =>
  title ? title.normalize("NFKC").trim() || null : null;

/**
 * 節ページ `/venue/:venueCode/meet/:startDate`（BOA-682）。
 *
 * 節の全選手の得点率ランキング・準優ボーダー・勝ち上がりを1ページで出す。
 * 設計: docs/design/meet-page/{spec,screens,plan}.md
 */
function MeetPage() {
  const { venueCode: venueParam, startDate } = useParams();
  const venueCode = Number(venueParam);
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const validParams =
    Number.isInteger(venueCode) &&
    venueCode >= 1 &&
    venueCode <= 24 &&
    /^\d{4}-\d{2}-\d{2}$/.test(startDate ?? "");
  const key = `${venueCode}-${startDate}`;
  const isNoindex = (valid, p) =>
    !valid ||
    (p && (["preOpen", "notFound", "outOfScope"].includes(p.state) || !p.knownMeet));
  // 取得結果は節のキーとセットで持つ（URL だけ変わったときに前の節が混ざらない）
  const [loaded, setLoaded] = useState({ key: null, page: null });
  const [failedKey, setFailedKey] = useState(null);

  useEffect(() => {
    if (!validParams) return undefined;
    let cancelled = false;
    getMeetPage(venueCode, startDate, getTodayJST())
      .then((page) => {
        if (!cancelled) setLoaded({ key, page });
      })
      .catch((err) => {
        console.error("節ページの取得に失敗", err);
        if (!cancelled) setFailedKey(key);
      });
    return () => {
      cancelled = true;
    };
  }, [key, validParams, venueCode, startDate]);
  const page = loaded.key === key ? loaded.page : null;
  const failed = failedKey === key;
  const state = page?.state;
  const venueName = validParams ? t(`venues.${venueCode}`) : "";
  // 宣言的な <meta> は index.html の静的 robots と重複するので DOM を書き換える
  useRobotsMeta(Boolean(isNoindex(validParams, page)));
  const backToVenue = (
    <Link to={localize(`/venue/${venueCode}`)} className="meet-page__back">
      {t("meetPage.backToVenue", { venue: venueName })}
    </Link>
  );
  let body;
  if (!validParams || state === "notFound") {
    body = (
      <div className="meet-page__message">
        <p>{t("meetPage.notFound")}</p>
        {validParams && backToVenue}
      </div>
    );
  } else if (failed) {
    body = <DataFetchError />;
  } else if (!page) {
    body = <MeetLoading venueName={venueName} startDate={startDate} />;
  } else if (state === "outOfScope") {
    body = (
      <div className="meet-page__message">
        <p>{t("meetPage.outOfScope")}</p>
        {backToVenue}
      </div>
    );
  } else if (state === "preOpen") {
    body = (
      <div className="meet-page__message">
        <p>
          {t("meetPage.preOpen", {
            month: Number(startDate.slice(5, 7)),
            day: Number(startDate.slice(8, 10)),
          })}
        </p>
        {backToVenue}
      </div>
    );
  } else {
    body = <MeetBody page={page} />;
  }

  return (
    <MeetPageView
      validParams={validParams}
      failed={failed}
      venueCode={venueCode}
      venueName={venueName}
      startDate={startDate}
      page={page}
      body={body}
    />
  );
}

/** 節ページの外側（title・canonical・description・見出し・パンくず・本文の枠） */
function MeetPageView({
  validParams,
  failed,
  venueCode,
  venueName,
  startDate,
  page,
  body,
}) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const series = normalizeTitle(page?.title);
  // 日付の形でない URL（validParams が偽）は日付を作らない（「NaN/NaN開幕の節」を出さない）
  const meetLabel =
    series ??
    (validParams
      ? t("meetPage.meetFallback", { date: md(startDate) })
      : t("meetPage.titleFallback", { venue: venueName }));
  const canonicalPath = `/venue/${venueCode}/meet/${startDate}`;
  const metaTitle = t("meetPage.metaTitle", {
    venue: venueName,
    series: meetLabel,
  });
  const metaDescription = t("meetPage.metaDescription", {
    venue: venueName,
    series: meetLabel,
  });
  const breadcrumbItems = [
    { name: t("analysisPage.breadcrumbHome"), url: localize("/") },
    { name: venueName, url: localize(`/venue/${venueCode}`) },
    { name: meetLabel, url: localize(canonicalPath) },
  ];
  return (
    <>
      {/* 取得待ちでも URL から決まる会場・開幕日と canonical を出す。節名は取得後に更新する */}
      <title>{metaTitle}</title>
      <link
        rel="canonical"
        href={`https://www.boat-ai.jp${localize(canonicalPath)}`}
      />
      {(page || failed || !validParams) && (
        <meta name="description" content={metaDescription} />
      )}
      <Header />
      <div className="meet-page">
        <Breadcrumb items={breadcrumbItems} />
        <MeetHeader
          venueName={venueName}
          series={series}
          grade={page?.grade ?? null}
          startDate={startDate}
          endDate={page?.endDate ?? null}
          seriesDay={page?.seriesDayToday ?? null}
          state={page?.state ?? null}
          winner={pickMeetWinner(page)}
        />
        {body}
      </div>
    </>
  );
}


/** 節の見出し（会場・節タイトル・グレード・期間・何日目・段階。spec FR-1.1） */
function MeetHeader({
  venueName,
  series,
  grade,
  startDate,
  endDate,
  seriesDay,
  state,
  winner,
}) {
  const { t } = useTranslation();
  const gradeConfig = grade ? GRADE_CONFIG[grade] : null;
  const showStage = state && !["notFound", "outOfScope"].includes(state);
  return (
    <header className="meet-page__header">
      <div className="meet-page__meta">
        {gradeConfig && (
          <span
            className="meet-page__grade"
            style={{ backgroundColor: gradeConfig.color }}
            translate="no"
          >
            {gradeConfig.label}
          </span>
        )}
        <span>{venueName}</span>
        {startDate && (
          <span>
            {endDate
              ? t("meetPage.period", { start: md(startDate), end: md(endDate) })
              : t("meetPage.periodFrom", { start: md(startDate) })}
          </span>
        )}
        {seriesDay != null && (
          <span>{t("meetPage.dayN", { n: seriesDay })}</span>
        )}
        {showStage && (
          <span className="meet-page__stage">
            {t(`meetPage.stage.${state}`)}
          </span>
        )}
      </div>
      <h1>{series ?? t("meetPage.titleFallback", { venue: venueName })}</h1>
      {/* 節が終わった後に来る人がまず知りたいのは優勝者。勝ち上がり欄は52人の表の
          後ろ（375px）にあるので、見出しの直下にも出す（ファン評価1周目） */}
      {winner && (
        <p className="meet-page__winner">
          {t("meetPage.winnerLabel")}{" "}
          <strong translate="no">{winner.playerName}</strong>{" "}
          {t("meetPage.winnerBoat", { boat: winner.boatNumber })}
        </p>
      )}
    </header>
  );
}


export default MeetPage;
