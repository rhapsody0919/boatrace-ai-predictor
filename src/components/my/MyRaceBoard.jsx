import { sizeOf } from "../../pure/layoutSize.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import InlineFetchError from "../InlineFetchError";
import InCautionBadge from "../race/InCautionBadge";
import MyAddSheet from "./MyAddSheet.jsx";
import { MyRaceAiAlertPart, MyRaceAiFinishPart, MyRaceAiFirstSecondPart } from "./MyRaceAi.jsx";
import MyPartFrame from "./MyPartFrame.jsx";
import MyRacePicker from "./MyRacePicker.jsx";
import MyRaceMeetSt from "./MyRaceMeetSt.jsx";
import MyRaceBetSimTop from "./MyRaceBetSimTop.jsx";
import MyRaceBetManshu from "./MyRaceBetManshu.jsx";
import MyRaceBetTicket from "./MyRaceBetTicket.jsx";
import MyEntryTable from "./MyEntryTable.jsx";
import MyRaceOdds from "./MyRaceOdds.jsx";
import { MyEntryRowsButton } from "./MyEntryRowSheet.jsx";
import { ENTRY_ROW_KEYS, ENTRY_TABLE_CARD, selectedRowKeys } from "../../pure/myEntryRows.js";
import {
  MyRaceBeforePart, MyRaceBeforeStartPart, MyRaceBeforeWaterPart, MyRaceMeetScorePart, MyRaceMotorTop2RatePart, MyRaceMotorTop3RatePart, MyRacePeriodAvgStPart, MyRacePeriodTop2RatePart, MyRacePeriodTop3RatePart,
  MyRaceCourseAvgStPart, MyRaceCourseFirstRatePart, MyRaceCourseStatsPart, MyRaceCourseTop2RatePart, MyRaceCourseTop3RatePart,
  MyRacePeriodWinRatePart, MyRaceRecent10Part,
} from "./MyRaceParts.jsx";
import RacePinButton from "./RacePinButton.jsx";
import { HHMM_JST, neighborRaces, raceStateLabel } from "./myRaceState.js";
import { useNowHHMM } from "../../hooks/useNowHHMM";
import { parseRaceId } from "../../pure/raceId.js";
import { getPredictions } from "../../services/predictionQueries2.js";
import { cachedAt, clearCache } from "../../services/core.js";
import { getTodayJST } from "../../utils/dateUtils";
import { useIndicatorLayout } from "../../hooks/useIndicatorLayout.js";
import { useDragOrder, useLayoutActions } from "../../hooks/useMyBoardEdit.js";
import { useGridDrag, useWideScreen } from "../../hooks/useGridDrag.js";
import { COLS, ROW_PX, drawOrder, posOf, resolvePositions } from "../../pure/layoutPos.js";
import { GAP_PX } from "../../pure/layoutGrid.js";
import { moveTo as movePos, resizeTo } from "../../pure/layoutMove.js";
import { itemKey } from "../../pure/indicatorLayout.js";
import { MY_RACE_CATALOG, MY_RACE_SCENE, myPartsCount } from "../../pure/myRaceParts.js";
import { trackEvent } from "../../utils/analytics.js";

// card の id の「.」は i18next の区切りなので、訳のキーでは「_」にする
const raceNameKey = (card) => `myBoard.raceParts.${card.replaceAll(".", "_")}`;

// card の id → 中身（MyRaceParts.jsx）。props は { raceId, item }（item は保存の1部品。出走表は選んだ行を持つ）。ここに無い部品は仮の1行
const RACE_PART_BODIES = Object.freeze({
  "myRace.before": MyRaceBeforePart,
  "myRace.before.start": MyRaceBeforeStartPart,
  "myRace.before.water": MyRaceBeforeWaterPart,
  "myRace.recent10": MyRaceRecent10Part,
  "myRace.period.winRate": MyRacePeriodWinRatePart,
  "myRace.period.top2Rate": MyRacePeriodTop2RatePart,
  "myRace.period.top3Rate": MyRacePeriodTop3RatePart,
  "myRace.period.avgSt": MyRacePeriodAvgStPart,
  "myRace.meet.score": MyRaceMeetScorePart,
  "myRace.meet.st": MyRaceMeetSt,
  "myRace.motor.top2Rate": MyRaceMotorTop2RatePart,
  "myRace.motor.top3Rate": MyRaceMotorTop3RatePart,
  "myRace.bet.similarTop": MyRaceBetSimTop,
  "myRace.bet.manshu": MyRaceBetManshu,
  "myRace.bet.ticket": MyRaceBetTicket,
  "myRace.entryTable": MyEntryTable,
  "myRace.ai.finish": MyRaceAiFinishPart,
  "myRace.ai.firstSecond": MyRaceAiFirstSecondPart,
  "myRace.ai.alert": MyRaceAiAlertPart,
  "myRace.course.stats": MyRaceCourseStatsPart,
  "myRace.course.firstRate": MyRaceCourseFirstRatePart,
  "myRace.course.top2Rate": MyRaceCourseTop2RatePart,
  "myRace.course.top3Rate": MyRaceCourseTop3RatePart,
  "myRace.course.avgSt": MyRaceCourseAvgStPart,
  "myRace.odds": MyRaceOdds,
});

// card の id → 「詳しく →」の行き先（元の画面がある部品だけ。類似レースの中身は思考アシストで見る。ファン評価 P2）
const RACE_PART_DETAIL = Object.freeze({
  "myRace.bet.similarTop": (raceId) => `/race/${raceId}/assist`,
  "myRace.bet.manshu": (raceId) => `/race/${raceId}/assist`,
  "myRace.bet.ticket": (raceId) => `/race/${raceId}/assist`,
  "myRace.ai.finish": (raceId) => `/race/${raceId}?tab=aiPrediction`,
  "myRace.ai.firstSecond": (raceId) => `/race/${raceId}?tab=aiPrediction`,
  "myRace.ai.alert": (raceId) => `/race/${raceId}?tab=aiPrediction`,
});

/** タブの行（今日／レース）。children は行の右端（screens §3 の「＋部品」。今日のタブだけ） */
export function MyBoardTabs({ tab, onPick, children }) {
  const { t } = useTranslation();
  return (
    <div className="my-dashboard__tabs" role="tablist" aria-label={t("myBoard.tabs.label")}>
      {["today", "race"].map((key) => (
        <button key={key} type="button" role="tab" aria-selected={tab === key}
          className={`my-dashboard__tab${tab === key ? " my-dashboard__tab--on" : ""}`} onClick={() => onPick(key)}>
          {t(`myBoard.tabs.${key}`)}
        </button>
      ))}
      {children}
    </div>
  );
}

/** その日の予測（light、30分のキャッシュ。今日のボードの「気になるレース」と同じ鍵）を取る。at はキャッシュに入った（取った）時刻、refresh は鍵を消して取り直す */
function useRaceDay(date) {
  const [state, setState] = useState({ status: "loading", races: null, date });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const key = `predictions-light-${date}`;
    getPredictions(date, { light: true }).then(
      (data) => {
        // 失敗を「このレースは無い」にしない（useDatePredictions と同じ fetchFailed の印）
        if (!alive) return;
        setState(data?.fetchFailed ? { status: "failed", races: null, date } : { status: "ready", races: data?.races ?? [], date, at: new Date(cachedAt(key) ?? Date.now()) });
      },
      (error) => {
        console.error("レースボードの札の取得に失敗:", error);
        if (alive) setState({ status: "failed", races: null, date });
      },
    );
    return () => {
      alive = false;
    };
  }, [date, attempt]);
  const retry = () => setAttempt((n) => n + 1);
  const refresh = () => {
    clearCache(`predictions-light-${date}`);
    retry();
  };
  return state.date === date ? { ...state, retry, refresh } : { status: "loading", races: null, retry, refresh };
}

/** 前・次の R の矢印（同じ場。無い側は押せない札） */
function RaceArrow({ race, dir }) {
  const { t } = useTranslation();
  const mark = dir === "prev" ? "‹" : "›";
  if (!race) return <span className="my-race-head__arrow my-race-head__arrow--off" aria-hidden="true">{mark}</span>;
  return (
    <Link className="my-race-head__arrow" to={`/my?race=${race.raceId}`} aria-label={t(`myBoard.race.${dir}`, { race: race.raceNumber })}>
      {mark}<br />{race.raceNumber}R
    </Link>
  );
}

/**
 * レースボードの上の札（race-board.md §2、R1b）: 場・R・締切・状態・イン崩れ注意度と断り・「＋気になる」（今日のレースだけ）・
 * 「レース詳細へ」・前後の R。材料はその日の予測（light）だけ。前の日のレースは日付も出し、締切は過ぎた扱い
 */
function MyRaceHeader({ raceId }) {
  const { t } = useTranslation();
  const { date } = parseRaceId(raceId);
  const today = getTodayJST();
  const nowHHMM = useNowHHMM(date === today);
  const { status, races, retry, refresh, at } = useRaceDay(date);
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-race-head my-part-loading" aria-hidden="true" />;
  const race = races.find((r) => r.raceId === raceId);
  if (!race) return <p className="my-race-head__none" data-testid="my-race-none">{t("myBoard.race.none")}</p>;
  const { prev, next } = neighborRaces(races, race);
  const [, m, d] = date.split("-").map(Number);
  // 前の日のレースは "24:00"（どの締切より後）で締切済にする。先の日は時刻で比べない
  const now = date < today ? "24:00" : date === today ? nowHHMM : null;
  const level = race.inCaution?.level;
  return (
    <div className="my-race-head" data-testid="my-race-head">
      <RaceArrow race={prev} dir="prev" />
      <div className="my-race-head__mid">
        <b className="my-race-head__name" translate="no">{t(`venues.${race.venueCode}`)} {race.raceNumber}R</b>
        {date !== today && <span>{t("myBoard.race.date", { m, d })}</span>}
        <span>{t("myBoard.pins.deadline", { time: String(race.startTime).slice(0, 5) })}</span>
        {/* 札の状態（展示・中止・注意度）は30分のキャッシュなので、取った時刻と更新を状態の札のすぐ横に1つのまとまりで置き、更新は「状態を更新」と書く。
            下の部品（直前情報等）は別の取得で、この更新では変わらない。時点が見出しの行全体に付いて読めないように（ファン評価 P2） */}
        <span className="my-race-head__state">
          <span className="my-race-head__tag">{raceStateLabel(race, now, t)}</span>
          {date === today && at && (
            <>
              <span className="my-race-head__tag-at">{t("myBoard.pins.at", { time: HHMM_JST.format(at) })}</span>
              <button type="button" className="my-pins__refresh" onClick={refresh}>{t("myBoard.race.refreshState")}</button>
            </>
          )}
        </span>
        {level && <InCautionBadge level={level} />}
        <span className="my-race-head__acts">
          {date === today && <RacePinButton raceId={raceId} />}
          <Link className="my-race-head__btn" to={`/race/${raceId}`}>{t("myBoard.race.detail")}</Link>
        </span>
        {level && <p className="my-race-head__disc">{t("myBoard.race.cautionNote")}</p>}
      </div>
      <RaceArrow race={next} dir="next" />
    </div>
  );
}

// 足す板のまとまり（race-board.md §5）。中身のある部品だけを出す（中身の無い部品は「次の版で出す」の枠になる）。
// 買い目は材料を見終えた後に見るので最後（ファン評価）。中身を RACE_PART_BODIES に入れると板にも出る
const ADD_GROUPS = [
  // 出走表は直前の情報でないので、まとまりを分けて頭に置く（ファン評価 12/19 P3、取りまとめ 12/19 案 b）
  { key: "entry", cards: ["myRace.entryTable"] },
  { key: "before", cards: ["myRace.before", "myRace.before.start", "myRace.before.water", "myRace.recent10"] },
  { key: "period", cards: ["myRace.period.winRate", "myRace.period.top2Rate", "myRace.period.top3Rate", "myRace.period.avgSt"] },
  { key: "meet", cards: ["myRace.meet.score", "myRace.meet.st", "myRace.meet.rank"] },
  { key: "motor", cards: ["myRace.motor.top2Rate", "myRace.motor.top3Rate"] },
  { key: "course", cards: ["myRace.course.stats", "myRace.course.firstRate", "myRace.course.top2Rate", "myRace.course.top3Rate", "myRace.course.avgSt"] },
  { key: "odds", cards: ["myRace.odds"] },
  // AI予想は種類ごとに別の部品で、既定の並びに入れない。ja だけ。買い目を最後のまとまりに保つため手前に置く（MyAddSheet が ja 以外では板から外す）
  { key: "ai", cards: ["myRace.ai.finish", "myRace.ai.firstSecond", "myRace.ai.alert"] },
  { key: "bet", cards: ["myRace.bet.similarTop", "myRace.bet.manshu", "myRace.bet.ticket"] },
].map((g) => ({ ...g, cards: g.cards.filter((card) => RACE_PART_BODIES[card]) })).filter((g) => g.cards.length > 0);
const ADD_COUNT = ADD_GROUPS.reduce((n, g) => n + g.cards.length, 0);
// 板の行の形の見本（棒の高さ %、myParts.js の MY_PART_PICS と同じ形）。推移は右上がり、表・升は平ら
const PICS = {
  "myRace.entryTable": [55, 55, 55, 55, 55, 55], "myRace.before": [60, 60, 60, 60, 60, 60], "myRace.before.start": [40, 55, 30, 70, 45, 60], "myRace.before.water": [50, 50, 50], "myRace.recent10": [50, 50, 50, 50, 50, 50],
  "myRace.bet.similarTop": [90, 60, 45, 30], "myRace.bet.manshu": [30, 85], "myRace.bet.ticket": [50, 50, 50, 50, 50, 50],
  "myRace.ai.finish": [80, 50, 40, 25, 15, 10], "myRace.ai.firstSecond": [60, 60, 60, 60], "myRace.ai.alert": [78, 38],
};
const TREND_PIC = [40, 55, 50, 70, 65];
// 足せるのは中身のある部品の数まで（同じ部品は1つ）。分母を保存の上限12にすると届かない数になる（ファン評価）
const raceKind = (count) => ({
  title: "myBoard.add.raceTitle", name: (c) => raceNameKey(c), desc: null, group: "myBoard.add.raceGroup",
  pics: Object.fromEntries(ADD_GROUPS.flatMap((g) => g.cards).map((c) => [c, PICS[c] ?? TREND_PIC])), note: "myBoard.race.shared", max: Math.max(ADD_COUNT, count),
});
// 出走表の見出し: 右に「行を選ぶ」、行を絞った時だけ題の下に「13行中6行」（visual-designer 12/15 P2。全部の行のときは出さない）
const entryHead = (t, item) => {
  if (item.card !== ENTRY_TABLE_CARD) return {};
  const keys = selectedRowKeys(item);
  return {
    headExtra: <MyEntryRowsButton item={item} />,
    sub: keys === null ? undefined : t("myBoard.raceBody.entry.rows.sub", { shown: keys.size, total: ENTRY_ROW_KEYS.length }),
  };
};
const EDITABLE = new Set(["default", "saved", "empty"]); // 新しい版・壊れた保存では編集させない（ADR-0108 決定2）

// 部品ごとの最小・既定・最大（列・段）。案で根拠なし、撮りで見て直す（part-sizes-draft、取りまとめ 2026-12-19）
// 直前情報は 6号艇まで切れない 8段（visual-designer 2026-12-20 P1）、期別は図・級・注記で 9段（最小も）
const WIDE_PART = { minW: 6, minH: 6, defH: 8, maxW: 12, maxH: 12 };
const raceSizing = (card) => {
  if (card === "myRace.before") return { ...WIDE_PART, minH: 8, maxW: 8 }; // 4列の表は全幅にしても右が空くだけ（ファン評価 P3）
  // スタートは表＋スタート展示の図で約 830px（52h−12px ≥ 中身 → 16段。visual-designer 12/21 P1。defH 10・maxH 12 では図が入らなかった）
  if (card === "myRace.before.start") return { ...WIDE_PART, minH: 8, defH: 16, maxW: 8, maxH: 16 };
  // 水面は 4列まで縮めると気象の5枚が折り返して高さを超えるので minW 5
  if (card === "myRace.before.water") return { minW: 5, minH: 6, defH: 6, maxW: 8, maxH: 10 };
  if (card.startsWith("myRace.period.")) return { minW: 4, minH: 9, defH: 9, maxW: 8, maxH: 12 }; // 4列×8段では注記が半分切れた（4b の審査）
  if (card.startsWith("myRace.meet.")) return { ...WIDE_PART, minW: 4, minH: 4, defH: 7 };
  if (card === "myRace.odds") return { ...WIDE_PART, minW: 6, minH: 10, defW: 12, defH: 14, maxW: 12, maxH: 24 };
  if (card === ENTRY_TABLE_CARD) return { ...WIDE_PART, minW: 8, defH: 10, maxH: 16 };
  return WIDE_PART;
};

/**
 * 並びと編集（今日のボードと同じ操作、race-board.md §5）。知らせは呼び手のトースト。
 * PC（1200px 以上）で置き場（pc）を一度書いた板は格子（ADR-0108 の追記 2026-12-17）: 並びは (y, x) の順で、
 * ⋯ の上へ・下へと ⠿ のキーは隣の部品と置き場を入れ替える。置き場の無い板と狭い幅は今までどおり（並びの順）
 */
function useRaceLayoutEdit(toastApi, t, boardRef) {
  const layout = useIndicatorLayout(MY_RACE_SCENE, MY_RACE_CATALOG);
  const keys = layout.items.map((it) => itemKey(it, MY_RACE_CATALOG));
  const actions = useLayoutActions(layout, keys, toastApi, t, {
    catalog: MY_RACE_CATALOG, nameOf: (item) => t(raceNameKey(item.card)), removedKey: "myBoard.race.removed",
  });
  const wide = useWideScreen();
  // 初めて格子に入る時は、今の見た目の高さ（中身の高さ）を段に切り上げて始める（既定の段へ縮んで跳ばない、visual-designer P1）
  const [measured, setMeasured] = useState(null); // card → 段
  const positions = useMemo(() => resolvePositions(layout.items, (card) => {
    const s = raceSizing(card);
    return measured?.[card] ? { ...s, defH: Math.max(s.minH, measured[card]) } : s;
  }), [layout.items, measured]);
  const placed = wide && layout.items.some((it) => posOf(it));
  const seq = placed ? drawOrder(positions).map((i) => keys[i]) : keys;
  const commit = (next) => {
    const result = layout.place(Object.fromEntries(next.map((p, i) => [keys[i], p])));
    if (result !== "placed") toastApi.showToast(t("myBoard.toast.saveFailed"), "error");
  };
  // 格子では2つの部品の左上を入れ替える（大きさは各自のまま。重なれば下へ押して上へ詰める）
  const reorder = (from, to) => {
    if (!placed) return actions.moveTo(from, to);
    const [a, b] = [keys.indexOf(from), keys.indexOf(to)];
    const swapped = positions.slice();
    swapped[b] = { ...positions[b], x: Math.min(positions[a].x, COLS - positions[b].w), y: positions[a].y };
    return commit(movePos(swapped, a, { x: positions[b].x, y: positions[b].y }));
  };
  // ⋯ の幅±・高さ±（1列・1段ずつ。部品ごとの最小・最大で止まる）
  const resizeBy = (key, dw, dh) => {
    const k = keys.indexOf(key);
    const p = positions[k];
    commit(resizeTo(positions, k, { w: p.w + dw, h: p.h + dh }, raceSizing(layout.items[k].card)));
  };
  const dragState = useDragOrder(seq, reorder, () =>
    toastApi.showToast(t("myBoard.toast.holdHint"), "success", { duration: 4000 }));
  const measure = () => {
    if (placed || !boardRef.current) return;
    const parts = [...boardRef.current.querySelectorAll("[data-part-key]")];
    setMeasured(Object.fromEntries(parts.map((el) => [el.dataset.partKey, Math.ceil((el.offsetHeight + GAP_PX) / (ROW_PX + GAP_PX))])));
  };
  const grid = useGridDrag({ boardRef, keys, positions, limitsOf: (i) => raceSizing(layout.items[i].card), onCommit: commit, onPress: measure });
  return {
    ...layout, keys, seq, editable: EDITABLE.has(layout.status), ...actions, ...dragState, reorder, resizeBy, wide, positions, ...grid,
    gridOn: placed || Boolean(grid.gridDrag),
  };
}

/** 格子の置き場 → grid の位置 */
const cellStyle = (p) => ({ gridColumn: `${p.x + 1} / span ${p.w}`, gridRow: `${p.y + 1} / span ${p.h}` });
/** 格子の部品の位置。動かす間、掴んだ部品は元のマスから手に付いて動き、ほかの部品は押された後の置き場（next）へ */
const partCell = (positions, gridDrag, k, held) => {
  const moving = held && gridDrag.mode === "move";
  const style = cellStyle(!gridDrag || moving ? positions[k] : gridDrag.next[k]);
  return moving ? { ...style, transform: `translate(${gridDrag.dx}px, ${gridDrag.dy}px) scale(1.02)` } : style;
};

/**
 * /my の「レース」のタブ（docs/design/my-dashboard/race-board.md §2〜§5、R1a）。
 * レースを選ぶまでは「見るレースを選ぶ」の案内。選んだら並び（scene myRace）の部品の枠を描く。
 * 部品の中身は MyRaceParts.jsx 等の部品ごとの関数。足す板は呼び手のタブの行の「＋ パネル」（sheetOpen）とページの末から開く
 */
export default function MyRaceBoard({ raceId, entry, toastApi, sheetOpen, onSheet }) {
  const { t } = useTranslation();
  const boardRef = useRef(null);
  const edit = useRaceLayoutEdit(toastApi, t, boardRef);
  const { status, items, keys, seq, editable, drag, grabbed, order, gripProps, wide, gridOn, gridDrag, positions } = edit;
  const opened = useRef(false);
  useEffect(() => {
    if (!raceId || opened.current || status === "unread") return;
    opened.current = true;
    trackEvent("my_race_open", { my_parts_count: myPartsCount(status, items.length), my_entry: entry });
  }, [raceId, status, items.length, entry]);

  if (!raceId) {
    // 承認の試作（12/01）の「見るレースを選ぶ」と会場と R の2つの選び
    return (
      <div className="my-race-board__guide" data-testid="my-race-guide">
        <p className="my-race-board__guide-title">{t("myBoard.race.guideTitle")}</p>
        <MyRacePicker raceId={null} />
        <p className="my-race-board__guide-hint">{t("myBoard.race.guideHint")}</p>
      </div>
    );
  }
  const kind = raceKind(items.length);
  // 足せる部品を全部入れたら押せない（分母と同じ数。同じ部品は1つだけなので、これが置ける数の上限）
  const full = items.length >= kind.max;
  const byKey = new Map(items.map((it, i) => [keys[i], it]));
  // 大きさを1つでも選んだ板だけ格子（段・幅）で並べる。選ばない板は今まで通り（同じ行の部品の高さがそろう、#4993）
  const sized = items.some((it) => Object.values(sizeOf(it)).some((v) => v !== null));
  return (
    <>
      <MyRacePicker raceId={raceId} />
      <MyRaceHeader raceId={raceId} />
      {status === "empty" ? (
        <div className="my-dashboard__empty">
          <p>{t("myBoard.race.empty")}</p>
          <button type="button" className="my-dashboard__reset" onClick={edit.resetDefaults}>{t("myBoard.resetDefaults")}</button>
        </div>
      ) : (
        <div ref={boardRef} data-testid="my-race-board" data-race-id={raceId}
          className={`my-dashboard__parts${gridOn ? " my-dashboard__parts--grid" : sized ? " my-dashboard__parts--sized" : ""}${drag ? " my-dashboard--dragging" : ""}${gridDrag ? " my-dashboard--grid-dragging" : ""}`}>
          {gridDrag?.mode === "move" && <div className="my-part__ghost" style={cellStyle(gridDrag.next[keys.indexOf(gridDrag.key)])} aria-hidden="true" />}
          {order.map((key) => {
            const item = byKey.get(key);
            const i = seq.indexOf(key);
            const k = keys.indexOf(key);
            const held = gridDrag?.key === key;
            const gridStyle = gridOn ? partCell(positions, gridDrag, k, held) : undefined;
            const Body = RACE_PART_BODIES[item.card];
            return (
              <MyPartFrame key={key} partKey={key} name={t(raceNameKey(item.card))} detailTo={RACE_PART_DETAIL[item.card]?.(raceId)} {...entryHead(t, item)}
                editable={editable} canUp={i > 0} canDown={i < seq.length - 1}
                onUp={() => edit.reorder(key, seq[i - 1])} onDown={() => edit.reorder(key, seq[i + 1])}
                onTop={() => edit.reorder(key, seq[0])} onBottom={() => edit.reorder(key, seq[seq.length - 1])}
                onRemove={() => edit.removePart(k)} removeLabel={t("myBoard.race.menuRemove")} item={item}
                onSize={gridOn ? undefined : (size) => edit.sizePart(key, size)} onGridSize={gridOn ? (dw, dh) => edit.resizeBy(key, dw, dh) : undefined}
                gridSize={gridOn ? { ...positions[k], ...raceSizing(item.card) } : undefined} lifted={drag?.key === key || held} grabbed={grabbed === key}
                gripProps={wide ? { ...gripProps(key, i), ...edit.moveProps(key) } : gripProps(key, i)}
                resizeProps={wide && editable ? edit.resizeProps(key) : undefined} gridStyle={gridStyle}>
                {Body ? <Body raceId={raceId} item={item} /> : <p className="my-dashboard__placeholder">{t("myBoard.placeholder")}</p>}
              </MyPartFrame>
            );
          })}
        </div>
      )}
      {editable && (
        <button type="button" className="my-dashboard__add" disabled={full} onClick={() => onSheet(true)}>
          {full ? t("myBoard.race.full") : t("myBoard.add.open", { count: items.length, max: kind.max })}
        </button>
      )}
      {sheetOpen && (
        <MyAddSheet kind={kind} groups={ADD_GROUPS} items={items} onClose={() => onSheet(false)}
          onAdd={(item) => edit.addPart(item, () => onSheet(false))} />
      )}
    </>
  );
}
