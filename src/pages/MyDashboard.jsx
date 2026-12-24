import { useEffect, useRef, useState } from "react";
import { usePackRows } from "../hooks/usePackRows.js";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import Header from "../components/Header";
import { MyTodayOuterAlertPart, MyTodayRookiePart } from "../components/my/MyTodayAi.jsx";
import { MyDigestNigePart, MyDigestMakuriPart, MyDigestNigashiPart } from "../components/my/MyDigestParts.jsx";
import { MySuijinsaiPart } from "../components/my/MySuijinsai.jsx";
import MyAddSheet from "../components/my/MyAddSheet.jsx";
import MyPartFrame from "../components/my/MyPartFrame.jsx";
import MyVenueTrendTodayPart from "../components/my/MyVenueTrendToday.jsx";
import MyRaceBoard, { MyBoardTabs } from "../components/my/MyRaceBoard.jsx";
import { useMinWidth } from "../hooks/useMinWidth.js";
import { useMyTabs } from "../hooks/useMyTabs.js";
import {
  MyFavoriteRunsPart, MyFormRankingPart, MyGradeRacesTodayPart, MyTodayInCautionPart, MyUpcomingDeadlinePart,
  MyFavoriteVenuesTodayPart, MyRacePinsPart, MyRacerCourseStatsPart, MyVenueCourseFirstRatePart, MyVenuesTodayPart,
} from "../components/my/MyTodayParts.jsx";
import Toast, { useToast } from "../components/Toast.jsx";
import { cellStyle, partCell, useGridLayoutEdit } from "../hooks/useGridLayoutEdit.js";
import { useIndicatorLayout } from "../hooks/useIndicatorLayout.js";
import { TOAST_MS, useLayoutActions } from "../hooks/useMyBoardEdit.js";
import { useRobotsMeta } from "../hooks/useRobotsMeta";
import { itemKey } from "../pure/indicatorLayout.js";
import { MyVenueTechniquePart, MyVenueWindPart, MyVenueMeetMotorsPart, MyVenueMeetPart } from "../components/my/MyVenueParts.jsx";
import { MyRacerRankPart, MyRacerMeetStandingPart, MyRacerPeriodTrendPart, MyRacerRecentRunsPart, MyRacerFormPart, MyRacerNewsPart } from "../components/my/MyRacerParts.jsx";
import { MY_CATALOG, MY_PART_PICS, MY_PARTS, MY_SCENE, todayGroupOf } from "../pure/myParts.js";
import { MY_RACE_CATALOG, MY_RACE_SCENE, myPartsCount } from "../pure/myRaceParts.js";
import { todaySizing } from "../pure/todaySizing.js";
import { trackEvent, trackMyEffect } from "../utils/analytics.js";
import "./MyDashboard.css";

/**
 * /my マイボードの今日のボード（docs/design/my-dashboard/ screens §1〜2・spec §6）。
 * 並べ方の保存は useIndicatorLayout。状態ごとに描く物を分ける（既定は帯つき・新しい版は帯だけ替える・空の状態）。
 * ⋯ の「上へ・下へ・外す」と外した後の「元に戻す」、空の状態の「最初の並びに戻す」。並べ替えはいつでもドラッグ
 * （PC は ⠿ をつかむ、スマホは ⠿ の長押し）と ⠿ のキー（Space で掴み、矢印で動かす）。動かしている間は保存せず、落とした時に move を1回。
 * 部品の中身は T3b（今は仮の1行）。入口（ヘッダ等）は T5a まで出さないので、URL で直接開く時だけ見える
 */
const EDITABLE = new Set(["default", "saved", "empty"]);
// 主語の要らない部品の元のページ（spec §2）。主語のある部品の行き先は T4 で足す
const DETAIL_PATH = {
  "my.upcomingDeadline": "/",
  "my.todayInCaution": "/today",
  "my.favoriteRuns": "/",
  "my.formRanking": "/winning-technique?tab=formranking",
  "my.gradeRacesToday": "/",
  "my.venuesToday": "/",
  "my.digestNige": "/today",
  "my.digestMakuri": "/today",
  "my.digestNigashi": "/today",
  "my.aiOuterAlert": "/today#outer-alert",
  "my.aiRookie": "/today#outer-rookie",
};

// card の id の「.」は i18next の区切りなので、訳のキーでは「_」にする
const nameKey = (card) => `myBoard.parts.${card.replace(".", "_")}`;

/** 部品の題。会場の部品は「◯◯の進入コース別1着率」（screens §5。「コース別1着率」と単独で書かない）。会場の部品は全部、題に会場名を入れる */
const partName = (item, t) => {
  if (MY_PARTS[item.card].subject === "venue")
    return t(`myBoard.partsOf.${item.card.replace(".", "_")}`, { venue: t(`venues.${item.params.venueCode}`) });
  // 選手の部品は題を1行に収めるため「選手の」を外す（選手名は本文の1行目、screens §2）
  if (item.card === "racer.courseStats") return t("myBoard.partsOf.racer_courseStats");
  return t(nameKey(item.card));
};

// 選手の部品の「詳しく →」の先（選手ページの同じ節。今節は節の印が無いのでページの頭）
const RACER_ANCHOR = {
  "racer.rank": "#racer-rank", "racer.meetStanding": "", "racer.periodTrend": "#racer-official",
  "racer.recentRuns": "#racer-race-list", "racer.form": "#racer-stats", "racer.news": "#racer-news",
};


/** 「詳しく →」の行き先。主語のある部品はその主語のページ */
const detailPath = (item) => {
  // 会場ページの「コース別成績と特徴」の節へ（VENUE_COURSE_SECTION_ID。ファン評価 #4236 の P2）
  if (item.card === "venue.courseFirstRate") return `/venue/${item.params.venueCode}#venue-course-section`;
  // 会場ページの同じ節へ（決まり手は進入コースの節の中、風は #wind、今節のモーターは #venue-meet-motors。今節の得点率は節ページの初日が要るので会場ページの頭）
  if (item.card === "venue.technique") return `/venue/${item.params.venueCode}#venue-course-section`;
  if (item.card === "venue.wind") return `/venue/${item.params.venueCode}#wind`;
  if (item.card === "venue.meetMotors") return `/venue/${item.params.venueCode}#venue-meet-motors`;
  if (item.card === "venue.meet") return `/venue/${item.params.venueCode}`;
  // 選手ページの「進入コース別成績（公式）」の節へ（選手ページの RACER_COURSE_SECTION_ID。ファン評価 T4b P3）
  if (item.card === "racer.courseStats") return `/racer/${item.params.racerId}#racer-course-section`;
  const racerAnchor = RACER_ANCHOR[item.card];
  if (racerAnchor !== undefined) return `/racer/${item.params.racerId}${racerAnchor}`;
  return DETAIL_PATH[item.card];
};

/** my_parts_count（spec §6）: 既定を描いた時は default、ほかは並びの数の幅 */

/** 1表示に1回（spec §6）。入口は前のページが state で渡し、送ったら消す（再読みで2回数えない。?race= は落とさない） */
// my_open は今日のタブを初めて出した時に1回（spec §6。レースのタブは MyRaceBoard の my_race_open）
function useMyOpen(status, count, active) {
  const location = useLocation();
  const navigate = useNavigate();
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || status === "unread" || !active) return;
    opened.current = true;
    const entry = location.state?.myEntry ?? "direct";
    trackEvent("my_open", { my_parts_count: myPartsCount(status, count), my_entry: entry });
    trackMyEffect("open", { entry });
    if (location.state?.myEntry) {
      navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
    }
  });
}


// card id → 中身の部品（spec §2）。表に無い card は仮の1行（後のタスクで足す）
const PART_COMPONENTS = {
  "my.digestNige": MyDigestNigePart,
  "my.digestMakuri": MyDigestMakuriPart,
  "my.digestNigashi": MyDigestNigashiPart,
  "my.suijinsai": MySuijinsaiPart,
  "my.aiOuterAlert": MyTodayOuterAlertPart,
  "my.aiRookie": MyTodayRookiePart,
  "my.upcomingDeadline": MyUpcomingDeadlinePart,
  "my.todayInCaution": MyTodayInCautionPart,
  "my.favoriteRuns": MyFavoriteRunsPart,
  "my.formRanking": MyFormRankingPart,
  "my.gradeRacesToday": MyGradeRacesTodayPart,
  "my.venuesToday": MyVenuesTodayPart,
  "my.venueTrendToday": MyVenueTrendTodayPart,
  "race.pins": MyRacePinsPart,
  "venue.courseFirstRate": MyVenueCourseFirstRatePart,
  "venue.technique": MyVenueTechniquePart,
  "venue.wind": MyVenueWindPart,
  "venue.meetMotors": MyVenueMeetMotorsPart,
  "venue.meet": MyVenueMeetPart,
  "my.favoriteVenuesToday": MyFavoriteVenuesTodayPart,
  "racer.courseStats": MyRacerCourseStatsPart,
  "racer.rank": MyRacerRankPart,
  "racer.meetStanding": MyRacerMeetStandingPart,
  "racer.periodTrend": MyRacerPeriodTrendPart,
  "racer.recentRuns": MyRacerRecentRunsPart,
  "racer.form": MyRacerFormPart,
  "racer.news": MyRacerNewsPart,
};

/** 部品の中身 */
function PartBody({ card, params }) {
  const { t } = useTranslation();
  const Part = PART_COMPONENTS[card];
  return Part ? <Part params={params} /> : <p className="my-dashboard__placeholder">{t("myBoard.placeholder")}</p>;
}

// 帯の見本に出す部品。帯は既定（6つ）の人にだけ出るので、既定に入らない部品から選ぶ（既定と重なる候補では
// いつも1枚になった。ファン評価 T4c-3 P1）。主語の要る2つは押すと足す板の☆の選びを開く。
// 気になるレースは「＋気になる」で加えるので出さない。お気に入り会場の今日は中身の部品が入るまで出さない
// （足すと「中身は次の版で出す」の枠になる。ファン評価 T4c-3 2周目 P1。足す板には残す）
const SAMPLE_CARDS = ["racer.courseStats", "venue.courseFirstRate"];
const needsSubject = (card) => MY_PARTS[card].subject === "racer" || MY_PARTS[card].subject === "venue";
const SAMPLE_MAX = 4;

// /my を初めて開いた人に1回、板の上に出す1行の案内（オーナー 2026-12-24「保存はこのブラウザの中だけ」）。
// X・LINE 等のアプリの中のブラウザで組んだ並び・☆・気になるは、普段の Safari・Chrome に残らない。UA では見分けない（アプリの中のブラウザの UA は Safari と同じ場合がある）。
// 閉じたことを端末に残す。boatai-user: はキャッシュの全削除（boatai:*）で消えない名前空間
const DISMISSED_KEY = "boatai-user:my-save-notice-dismissed";

// 読めないとき（プライベートの窓・保存の拒否）は「閉じていない」とみなし、案内を出す側に倒す
const readDismissed = () => {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
};

function MySaveNotice() {
  const { t } = useTranslation();
  // 閉じた記録は最初の描画の前に同期で読む（後から消すと下の中身が動く）
  const [dismissed, setDismissed] = useState(readDismissed);
  if (dismissed) return null;
  const close = () => {
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // 保存できなくても、この表示の間は閉じる（次の読み込みでまた出る）
    }
    setDismissed(true);
  };
  return (
    <div className="my-save-notice" data-testid="my-save-notice" role="note">
      <p className="my-save-notice__text">{t("myBoard.saveNotice.text")}</p>
      <button type="button" className="my-save-notice__close" onClick={close} aria-label={t("myBoard.saveNotice.close")}>
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}

/** 既定の帯の中の見本（screens §3「何を足せるかを物で見せる」）。まだ入っていない部品を4つまで横に流し、押せばその場で足す */
function SampleStrip({ items, onAdd, onPickSubject }) {
  const { t } = useTranslation();
  const has = new Set(items.map((it) => it.card));
  const cards = SAMPLE_CARDS.filter((c) => needsSubject(c) || !has.has(c)).slice(0, SAMPLE_MAX);
  if (cards.length === 0) return null;
  return (
    <div className="my-dashboard__samples">
      {cards.map((card) => (
        <div key={card} className="my-dashboard__sample">
          <span className="my-dashboard__sample-pic" aria-hidden="true">
            {MY_PART_PICS[card].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}
          </span>
          <b>{t(nameKey(card))}</b>
          <button type="button" onClick={() => (needsSubject(card) ? onPickSubject(card) : onAdd({ card }))}>
            {t(MY_PARTS[card].subject === "venue" ? "myBoard.add.pickVenue" : needsSubject(card) ? "myBoard.add.pick" : "myBoard.add.sampleAdd")}
          </button>
        </div>
      ))}
    </div>
  );
}

function MyBanner({ status, items, onAdd, onPickSubject }) {
  const { t } = useTranslation();
  if (status === "newer") return <div className="my-dashboard__banner">{t("myBoard.newer")}</div>;
  if (status !== "default") return null;
  return (
    <div className="my-dashboard__banner">
      <b>{t("myBoard.bannerLead")}</b>
      {t("myBoard.bannerRest")}
      <span className="my-dashboard__hint">{t("myBoard.bannerHint")}</span>
      <SampleStrip items={items} onAdd={onAdd} onPickSubject={onPickSubject} />
    </div>
  );
}

// 題が「今日の…」で始まる部品は札が重なるので出さない（オーナー 2026-12-23）
const NO_TODAY_TAG = new Set(["my.todayInCaution", "my.gradeRacesToday", "my.venuesToday", "my.venueTrendToday"]);
const todayTag = (card, t) => {
  const group = NO_TODAY_TAG.has(card) ? null : todayGroupOf(card);
  return group ? { text: t(`myBoard.tag.today.${group}`) } : undefined;
};

/** 今日の部品の枠の並び（PC は格子、狭い幅は縦並び）。grid は useGridLayoutEdit の返り値 */
function TodayParts({ grid, boardRef, items, keys, editable, onRemove, extra }) {
  const { t } = useTranslation();
  const { seq, drag, grabbed, order, gripProps, wide, gridOn, gridDrag, positions } = grid;
  usePackRows(boardRef, wide && !gridOn); // 保存の無い PC の板は中身の高さで積む（案A）
  const byKey = new Map(items.map((it, i) => [keys[i], it]));
  return (
    <div ref={boardRef} data-testid="my-today-board"
      className={`my-dashboard__parts${gridOn ? " my-dashboard__parts--grid" : " my-dashboard__parts--packed"}${gridDrag ? " my-dashboard--grid-dragging" : ""}`}>
      {gridDrag?.mode === "move" && <div className="my-part__ghost" style={cellStyle(gridDrag.next[keys.indexOf(gridDrag.key)])} aria-hidden="true" />}
      {order.map((key) => {
        const item = byKey.get(key);
        const i = seq.indexOf(key);
        const k = keys.indexOf(key);
        const held = gridDrag?.key === key;
        return (
          <MyPartFrame key={key} partKey={key} name={partName(item, t)} detailTo={detailPath(item)} tag={todayTag(item.card, t)}
            onDetail={() => trackEvent("my_part_click", { part_type: item.card })}
            editable={editable} canUp={i > 0} canDown={i < seq.length - 1}
            onUp={() => grid.reorder(key, seq[i - 1])} onDown={() => grid.reorder(key, seq[i + 1])}
            onTop={() => grid.reorder(key, seq[0])} onBottom={() => grid.reorder(key, seq[seq.length - 1])}
            onRemove={() => onRemove(k)} lifted={drag?.key === key || held} grabbed={grabbed === key}
            onGridSize={wide && editable ? (dw, dh) => grid.resizeBy(key, dw, dh) : undefined}
            gridSize={wide && editable ? { ...positions[k], ...todaySizing(item.card) } : undefined}
            gripProps={wide ? { ...gripProps(key, i), ...grid.moveProps(key) } : gripProps(key, i)}
            resizeProps={wide && editable ? grid.resizeProps(key) : undefined}
            gridStyle={gridOn ? partCell(positions, gridDrag, k, held) : undefined}>
            <PartBody card={item.card} params={item.params} />
          </MyPartFrame>
        );
      })}
      {extra}
    </div>
  );
}

/** タブの行の「＋ パネル」を出すか。今日は空の状態でなく編集できる時、レースはレースを選び編集できる時 */
const showTopAdd = ({ today, status, editable, raceId, raceEditable }) =>
  today ? status !== "empty" && editable : Boolean(raceId) && raceEditable;

export default function MyDashboard() {
  const { t } = useTranslation();
  const layout = useIndicatorLayout(MY_SCENE, MY_CATALOG);
  const toastApi = useToast();
  const pcGrid = useMinWidth(1200); // 格子の幅。知らせは左下の角へ寄せ、中央に出して下の段のパネルの中身を隠さない
  const { toast, showToast, hide, hold, release } = toastApi;
  const { status, items } = layout;
  const raceEditable = EDITABLE.has(useIndicatorLayout(MY_RACE_SCENE, MY_RACE_CATALOG).status);
  const editable = EDITABLE.has(status);
  const keys = items.map((it) => itemKey(it, MY_CATALOG));
  useRobotsMeta(true);
  // 今日／レースのタブ（race-board.md §2、R1a）
  const { tab, pick, raceId, entry } = useMyTabs(() => showToast(t("myBoard.race.invalid"), "error", { duration: TOAST_MS }));
  const today = tab === "today";
  useMyOpen(status, items.length, today);
  const { moveTo, removePart, resetDefaults, addPart } = useLayoutActions(layout, keys, toastApi, t, {
    catalog: MY_CATALOG, nameOf: (item) => partName(item, t), removedNameOf: (item) => t(nameKey(item.card)),
    onAdded: () => trackMyEffect("add"),
  });
  // 足す板。subject があれば、その部品の☆の選びの段から開く（帯の見本の主語の要る部品）
  const [sheet, setSheet] = useState(null); // null | { subject }
  // 「＋部品を足す」（ページの末・空の状態・2列で奇数の時の空き）。今日のボードは数の上限を見せない（オーナー 2026-12-17「上限24というのは不要」）
  const addButton = (className) =>
    editable && (
      <button type="button" className={className} onClick={() => setSheet({ subject: null })}>
        {t("myBoard.add.openToday")}
      </button>
    );
  const boardRef = useRef(null);
  const grid = useGridLayoutEdit({ layout, keys, actions: { moveTo }, toastApi, t, boardRef, sizingOf: todaySizing });
  const { drag } = grid;

  return (
    <>
      <title>{t("myBoard.pageTitle")}</title>
      <Header />
      <div className={`my-dashboard${drag ? " my-dashboard--dragging" : ""}`}>
        <div className="my-dashboard__head">
          <h1 className="my-dashboard__title">{t("myBoard.title")}</h1>
        </div>
        <p className="my-dashboard__subtitle">{t("myBoard.subtitle")}</p>
        <MySaveNotice />
        <MyBoardTabs tab={tab} onPick={pick}>
          {/* 上の入口（screens §3 のタブの行の右端）。スマホではページの末の入口が約3画面下になった（ファン評価 P2）。
              見出しの横に置くと 375px で折り返し、レースのタブでタブの行が 48px 跳ねた */}
          {showTopAdd({ today, status, editable, raceId, raceEditable }) && (
            // 部品の数に上限は無い（オーナー 2026-12-17）。いつでも押せる
            <button type="button" className="my-dashboard__add-top" onClick={() => setSheet({ subject: null })}>
              {t("myBoard.add.openShort")}
            </button>
          )}
        </MyBoardTabs>
        {!today && <MyRaceBoard raceId={raceId} entry={entry} toastApi={toastApi}
          sheetOpen={Boolean(sheet)} onSheet={(open) => setSheet(open ? { subject: null } : null)} />}
        {today && <MyBanner status={status} items={items} onAdd={(item) => addPart(item, () => {})}
          onPickSubject={(card) => setSheet({ subject: card })} />}
        {!today ? null : status === "empty" ? (
          <div className="my-dashboard__empty">
            <p>{t("myBoard.empty")}</p>
            {addButton("my-dashboard__add")}
            <button type="button" className="my-dashboard__reset" onClick={resetDefaults}>
              {t("myBoard.resetDefaults")}
            </button>
          </div>
        ) : (
          <TodayParts grid={grid} boardRef={boardRef} items={items} keys={keys} editable={editable} onRemove={removePart}
            extra={!grid.gridOn && items.length % 2 === 1 && addButton("my-dashboard__addcard")} />
        )}
        {today && status !== "empty" && addButton("my-dashboard__add")}
        {today && sheet && (
          <MyAddSheet items={items} initialSubject={sheet.subject} toastApi={toastApi} onClose={() => setSheet(null)}
            onAdded={() => trackMyEffect("add")} />
        )}
        <p className="my-dashboard__age">{t("home.aiIntro.ageNotice")}</p>
        {createPortal(<Toast {...toast} corner={pcGrid} onClose={hide} onHold={hold} onRelease={release} />, document.body)}
      </div>
    </>
  );
}
