import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import Header from "../components/Header";
import MyAddSheet from "../components/my/MyAddSheet.jsx";
import MyPartFrame from "../components/my/MyPartFrame.jsx";
import MyRaceBoard, { MyBoardTabs } from "../components/my/MyRaceBoard.jsx";
import { useMyTabs } from "../hooks/useMyTabs.js";
import {
  MyFavoriteRunsPart, MyFormRankingPart, MyGradeRacesTodayPart, MyTodayInCautionPart, MyUpcomingDeadlinePart,
  MyFavoriteVenuesTodayPart, MyRacePinsPart, MyRacerCourseStatsPart, MyVenueCourseFirstRatePart, MyVenuesTodayPart,
} from "../components/my/MyTodayParts.jsx";
import Toast, { useToast } from "../components/Toast.jsx";
import { useIndicatorLayout } from "../hooks/useIndicatorLayout.js";
import { useRobotsMeta } from "../hooks/useRobotsMeta";
import { itemKey, LAYOUT_LIMIT } from "../pure/indicatorLayout.js";
import { MY_CATALOG, MY_PART_PICS, MY_PARTS, MY_SCENE } from "../pure/myParts.js";
import { myPartsCount } from "../pure/myRaceParts.js";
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
const TOAST_MS = 6000;
const LONG_PRESS_MS = 400; // 目安・根拠なし（screens §3）
const MOVE_CANCEL_PX = 8; // 長押しの間にこれより動いたらスクロールとみなす
const FAILED = {
  save_failed: "myBoard.toast.saveFailed",
  storage_full: "myBoard.toast.storageFull",
  locked: "myBoard.toast.locked",
};
// 主語の要らない部品の元のページ（spec §2）。主語のある部品の行き先は T4 で足す
const DETAIL_PATH = {
  "my.upcomingDeadline": "/",
  "my.todayInCaution": "/today",
  "my.favoriteRuns": "/",
  "my.formRanking": "/winning-technique?tab=formranking",
  "my.gradeRacesToday": "/",
  "my.venuesToday": "/",
};

// card の id の「.」は i18next の区切りなので、訳のキーでは「_」にする
const nameKey = (card) => `myBoard.parts.${card.replace(".", "_")}`;

/** 部品の題。会場の部品は「◯◯の進入コース別1着率」（screens §5。「コース別1着率」と単独で書かない） */
const partName = (item, t) => {
  if (item.card === "venue.courseFirstRate")
    return t("myBoard.partsOf.venue_courseFirstRate", { venue: t(`venues.${item.params.venueCode}`) });
  // 選手の部品は題を1行に収めるため「選手の」を外す（選手名は本文の1行目、screens §2）
  if (item.card === "racer.courseStats") return t("myBoard.partsOf.racer_courseStats");
  return t(nameKey(item.card));
};

/** 「詳しく →」の行き先。主語のある部品はその主語のページ */
const detailPath = (item) => {
  // 会場ページの「コース別成績と特徴」の節へ（VENUE_COURSE_SECTION_ID。ファン評価 #4236 の P2）
  if (item.card === "venue.courseFirstRate") return `/venue/${item.params.venueCode}#venue-course-section`;
  // 選手ページの「進入コース別成績（公式）」の節へ（選手ページの RACER_COURSE_SECTION_ID。ファン評価 T4b P3）
  if (item.card === "racer.courseStats") return `/racer/${item.params.racerId}#racer-course-section`;
  return DETAIL_PATH[item.card];
};

/** my_parts_count（spec §6）: 既定を描いた時は default、ほかは並びの数の幅 */
/** ドラッグ中の見かけの並び（from を over の位置へ。落とすと moveItem が同じ並びにする） */
const previewOrder = (keys, from, over) => {
  const next = keys.filter((k) => k !== from);
  next.splice(keys.indexOf(over), 0, from);
  return next;
};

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

/** 書く操作と、その知らせ（書けなかった・外した後の「元に戻す」） */
function useLayoutActions(layout, keys, { showToast, hide }, t) {
  const report = (result) => {
    if (FAILED[result]) showToast(t(FAILED[result]), "error", { duration: TOAST_MS });
    return result;
  };
  const moveTo = (fromKey, toKey) => report(layout.move(fromKey, toKey));

  const removePart = (i) => {
    const item = layout.items[i];
    const key = keys[i];
    const nextKey = keys[i + 1] ?? null;
    if (report(layout.remove(key)) !== "removed") return;
    trackEvent("my_part_remove", { part_type: item.card, my_entry: "my_page" });
    // 元に戻す: 末に足してから、外す前に後ろにいた部品の位置へ戻す
    const undo = () => {
      hide();
      if (report(layout.add(item)) === "added" && nextKey) report(layout.move(key, nextKey));
    };
    showToast(t("myBoard.toast.removed", { name: t(nameKey(item.card)) }), "success", {
      duration: TOAST_MS,
      action: { label: t("myBoard.toast.undo"), onClick: undo },
    });
  };

  const resetDefaults = () => {
    if (!window.confirm(t("myBoard.resetConfirm"))) return;
    for (const it of MY_CATALOG.defaults) if (report(layout.add(it)) !== "added") return;
  };
  // 部品を足す（板から）。足せたら板を閉じる（my_part_add・効きの記録 spec §6）
  // 足せたら「◯◯を足した」と「見る」（足したパネルは末尾に入り、スマホでは画面の外になる。ファン評価 P2）。
  // 結果を返し、板は上限を板の中に出す（トーストは板の下に隠れた）
  const addPart = (item, done) => {
    const result = report(layout.add(item));
    if (result !== "added") return result; // 上限は板の中に出す（トーストと二重に読まれない）
    trackEvent("my_part_add", { part_type: item.card, my_entry: "my_page" });
    trackMyEffect("add");
    done();
    const key = itemKey(item, MY_CATALOG);
    const show = () => document.querySelector(`[data-part-key="${CSS.escape(key)}"]`)?.scrollIntoView({ block: "center" });
    showToast(t("myBoard.toast.added", { name: partName(item, t) }), "success",
      { duration: TOAST_MS, action: { label: t("myBoard.toast.show"), onClick: show } });
    return result;
  };
  return { moveTo, removePart, resetDefaults, addPart };
}

/** ⠿ のドラッグとキー。動かしている間は見かけの並び（order）だけを替え、落とした時に moveTo を1回呼ぶ */
function useDragOrder(keys, moveTo, onHoldHint) {
  const [drag, setDrag] = useState(null); // { key, over }
  const [grabbed, setGrabbed] = useState(null); // キーボードで掴んだ部品の鍵
  const press = useRef(null);
  const grips = useRef(new Map());

  // キーで動かした後も ⠿ に留まる（並べ替えで部品の DOM が動くと focus が外れるため）
  useEffect(() => {
    if (grabbed) grips.current.get(grabbed)?.focus();
  }, [grabbed, keys.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const startDrag = (key) => setDrag({ key, over: key });

  // 掴んだ後は window で受ける（並びが替わると ⠿ の DOM が動き、pointer の捕まえが外れて離した事象が届かないため）
  useEffect(() => {
    if (!drag) return undefined;
    const onMove = (e) => {
      e.preventDefault();
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-part-key]")?.dataset.partKey;
      // 掴んだ部品自身の上では落とす先を変えない（見かけの並びで自身が指の下に来ると、元の位置へ戻ってしまう）
      if (over && over !== drag.key && over !== drag.over && keys.includes(over)) setDrag({ ...drag, over });
    };
    const onUp = (e) => {
      setDrag(null);
      if (e.type === "pointerup" && drag.over !== drag.key) moveTo(drag.key, drag.over);
    };
    const noScroll = (e) => e.preventDefault();
    const opts = { passive: false };
    window.addEventListener("pointermove", onMove, opts);
    window.addEventListener("touchmove", noScroll, opts);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove, opts);
      window.removeEventListener("touchmove", noScroll, opts);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [drag, keys, moveTo]);

  // ⠿ を押す。マウスはすぐ掴み、タッチは長押しで掴む（長押しの間に動いたらスクロールとみなす）
  const gripProps = (key, i) => ({
    ref: (el) => (el ? grips.current.set(key, el) : grips.current.delete(key)),
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (e.pointerType === "mouse") return startDrag(key);
      const timer = setTimeout(() => {
        press.current = null;
        startDrag(key);
      }, LONG_PRESS_MS);
      press.current = { timer, x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e) => {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_CANCEL_PX) {
        clearTimeout(p.timer);
        press.current = null;
      }
    },
    onPointerUp: () => {
      if (!press.current) return;
      clearTimeout(press.current.timer);
      press.current = null;
      onHoldHint();
    },
    onPointerCancel: () => {
      if (press.current) clearTimeout(press.current.timer);
      press.current = null;
    },
    onKeyDown: (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setGrabbed((g) => (g === key ? null : key));
        return;
      }
      if (e.key === "Escape") setGrabbed(null);
      if (grabbed !== key) return;
      const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[
        e.key
      ];
      if (!step || !keys[i + step]) return;
      e.preventDefault();
      moveTo(key, keys[i + step]);
    },
  });

  const order = drag ? previewOrder(keys, drag.key, drag.over) : keys;
  return { drag, grabbed, order, gripProps };
}

// card id → 中身の部品（spec §2）。表に無い card は仮の1行（後のタスクで足す）
const PART_COMPONENTS = {
  "my.upcomingDeadline": MyUpcomingDeadlinePart,
  "my.todayInCaution": MyTodayInCautionPart,
  "my.favoriteRuns": MyFavoriteRunsPart,
  "my.formRanking": MyFormRankingPart,
  "my.gradeRacesToday": MyGradeRacesTodayPart,
  "my.venuesToday": MyVenuesTodayPart,
  "race.pins": MyRacePinsPart,
  "venue.courseFirstRate": MyVenueCourseFirstRatePart,
  "my.favoriteVenuesToday": MyFavoriteVenuesTodayPart,
  "racer.courseStats": MyRacerCourseStatsPart,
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

export default function MyDashboard() {
  const { t } = useTranslation();
  const layout = useIndicatorLayout(MY_SCENE, MY_CATALOG);
  const toastApi = useToast();
  const { toast, showToast, hide, hold, release } = toastApi;
  const { status, items } = layout;
  const editable = EDITABLE.has(status);
  const keys = items.map((it) => itemKey(it, MY_CATALOG));
  useRobotsMeta(true);
  // 今日／レースのタブ（race-board.md §2、R1a）
  const { tab, pick, raceId, entry } = useMyTabs(() => showToast(t("myBoard.race.invalid"), "error", { duration: TOAST_MS }));
  const today = tab === "today";
  useMyOpen(status, items.length, today);
  const { moveTo, removePart, resetDefaults, addPart } = useLayoutActions(layout, keys, toastApi, t);
  // 足す板。subject があれば、その部品の☆の選びの段から開く（帯の見本の主語の要る部品）
  const [sheet, setSheet] = useState(null); // null | { subject }
  const full = items.length >= LAYOUT_LIMIT;
  // 「＋部品を足す」（ページの末・空の状態・2列で奇数の時の空き）。12個では押せず「12個まで。1つ外すと足せる」
  const addButton = (className) =>
    editable && (
      <button type="button" className={className} disabled={full} onClick={() => setSheet({ subject: null })}>
        {full ? t("myBoard.add.full") : t("myBoard.add.open", { count: items.length, max: LAYOUT_LIMIT })}
      </button>
    );
  const { drag, grabbed, order, gripProps } = useDragOrder(keys, moveTo, () =>
    showToast(t("myBoard.toast.holdHint"), "success", { duration: 4000 }));
  const byKey = new Map(items.map((it, i) => [keys[i], it]));

  return (
    <>
      <title>{t("myBoard.pageTitle")}</title>
      <Header />
      <div className={`my-dashboard${drag ? " my-dashboard--dragging" : ""}`}>
        <div className="my-dashboard__head">
          <h1 className="my-dashboard__title">{t("myBoard.title")}</h1>
        </div>
        <p className="my-dashboard__subtitle">{t("myBoard.subtitle")}</p>
        <MyBoardTabs tab={tab} onPick={pick}>
          {/* 上の入口（screens §3 のタブの行の右端）。スマホではページの末の入口が約3画面下になった（ファン評価 P2）。
              見出しの横に置くと 375px で折り返し、レースのタブでタブの行が 48px 跳ねた */}
          {today && status !== "empty" && editable && (
            // 12個でも押せる。板の頭に「12個まで。1つ外すと足せる」を出す（薄いだけでは理由が分からない。ファン評価 P2）
            <button type="button" className="my-dashboard__add-top" onClick={() => setSheet({ subject: null })}>
              {t("myBoard.add.openShort")}
            </button>
          )}
        </MyBoardTabs>
        {!today && <MyRaceBoard raceId={raceId} entry={entry} />}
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
          <div className="my-dashboard__parts">
            {order.map((key) => {
              const item = byKey.get(key);
              const i = keys.indexOf(key);
              return (
                <MyPartFrame key={key} partKey={key} name={partName(item, t)} detailTo={detailPath(item)}
                  onDetail={() => trackEvent("my_part_click", { part_type: item.card })}
                  editable={editable} canUp={i > 0} canDown={i < keys.length - 1}
                  onUp={() => moveTo(key, keys[i - 1])} onDown={() => moveTo(key, keys[i + 1])}
                  onRemove={() => removePart(i)} lifted={drag?.key === key} grabbed={grabbed === key}
                  gripProps={gripProps(key, i)}>
                  <PartBody card={item.card} params={item.params} />
                </MyPartFrame>
              );
            })}
            {items.length % 2 === 1 && addButton("my-dashboard__addcard")}
          </div>
        )}
        {today && status !== "empty" && addButton("my-dashboard__add")}
        {today && sheet && (
          <MyAddSheet items={items} initialSubject={sheet.subject} onClose={() => setSheet(null)}
            onAdd={(item) => addPart(item, () => setSheet(null))} />
        )}
        <p className="my-dashboard__age">{t("home.aiIntro.ageNotice")}</p>
        {createPortal(<Toast {...toast} onClose={hide} onHold={hold} onRelease={release} />, document.body)}
      </div>
    </>
  );
}
