import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useFavorites } from "../../hooks/useFavorites.js";
import { MY_PART_PICS as PICS } from "../../pure/myParts.js";
import { getAllRacersLite } from "../../services/racerQueries.js";
import "./MyAddSheet.css";

/**
 * 「部品を足す」の板（docs/design/my-dashboard/screens.md §3）。スマホは下から、PC（768px〜）は右から出る。
 * 3つのまとまりに、各行の形の見本（56×40）・名前・何が分かるかの1行を並べる。置いてある部品は「✓ 入っている」で選べない。
 * 気になるレースは選ぶと「レース詳細の『＋気になる』で加える」の案内。主語の要る部品（選手・会場のコース別）は
 * 「お気に入りから選ぶ ›」で☆の一覧を出す（選手名は getAllRacersLite）。☆0 なら☆の付け方の案内とリンクだけ
 */
const GROUPS = [
  { key: "today", cards: ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.formRanking", "my.venuesToday", "my.venueTrendToday", "race.pins"] },
  { key: "racers", cards: ["my.favoriteRuns", "racer.courseStats", "racer.rank", "racer.meetStanding", "racer.periodTrend", "racer.recentRuns", "racer.form", "racer.news"] },
  { key: "venues", cards: ["my.favoriteVenuesToday"] },
  // 会場の進入コース別1着率は☆が無くても24会場から選べるので、「☆の会場」の下に置かない（ファン評価 T4c-3 P2）
  { key: "venueData", cards: ["venue.courseFirstRate", "venue.technique", "venue.wind", "venue.meetMotors", "venue.meet"] },
  // AI予想は種類ごとに別の部品で、既定の並びに入れない。ja だけ（下の AI_GROUP）
  { key: "ai", cards: ["my.aiOuterAlert", "my.aiRookie"] },
];
const AI_GROUP = "ai"; // 元の画面が ja だけなので、ja 以外では板に出さない
const SUBJECT = {
  "racer.courseStats": "racer", "racer.rank": "racer", "racer.meetStanding": "racer", "racer.periodTrend": "racer",
  "racer.recentRuns": "racer", "racer.form": "racer", "racer.news": "racer", "venue.courseFirstRate": "venue",
  "venue.technique": "venue", "venue.wind": "venue", "venue.meetMotors": "venue", "venue.meet": "venue",
};

const keyOf = (card) => card.replace(".", "_");

// 板の種類（訳のキー・形の見本・上の1行・分母）。レースボードの物は MyRaceBoard が渡す
const TODAY_KIND = {
  title: "myBoard.add.titleToday", name: (c) => `myBoard.parts.${keyOf(c)}`, desc: (c) => `myBoard.add.desc.${keyOf(c)}`,
  group: "myBoard.add.group", pics: PICS, note: null, max: null,
};

const ALL_VENUES = Array.from({ length: 24 }, (_, i) => i + 1);

/**
 * ☆の選手・会場から主語を選ぶ一覧。もう置いてある主語は「✓ 入っている」。選手の☆0 は案内とリンク。
 * 会場は☆を先に、その下の「ほかの会場」で24会場のどれでも選べる（☆0 の人も足せる。オーナー 2026-12-04 案A）
 */
function SubjectList({ card, items, onAdd, onBack }) {
  const { t } = useTranslation();
  const { racers, venues } = useFavorites();
  const [names, setNames] = useState(null);
  const isRacer = SUBJECT[card] === "racer";
  useEffect(() => {
    if (!isRacer) return;
    getAllRacersLite().then(
      (list) => setNames(new Map(list.map((r) => [r.racer_id, r.name?.replace(/[\s\u3000]+/g, " ")]))),
      (error) => console.error("選手名の取得に失敗:", error),
    );
  }, [isRacer]);
  const ids = isRacer ? racers : venues;
  const others = isRacer ? [] : ALL_VENUES.filter((code) => !venues.includes(code));
  const paramOf = (id) => (isRacer ? { racerId: id } : { venueCode: id });
  const has = (id) => items.some((it) => it.card === card && (isRacer ? it.params?.racerId === id : it.params?.venueCode === id));
  // 名前が取れない間・取れなかったときも、/my の部品と同じ「登録番号 N」で誰かを示す（ファン評価 T4c-2 P2）
  const racerLabel = (id) => (names?.get(id) ? `${names.get(id)}（${id}）` : t("myBoard.racerIdOnly", { racerId: id }));
  const label = (id) => (isRacer ? racerLabel(id) : t(`venues.${id}`));
  const row = (id) => (
    <button key={id} type="button" disabled={has(id)}
      className={`my-add-sheet__opt my-add-sheet__opt--subject${isRacer ? "" : " my-add-sheet__opt--venue"}`}
      onClick={() => onAdd({ card, params: paramOf(id) })}>
      <span translate="no">{label(id)}</span>
      <span className="my-add-sheet__state">{t(has(id) ? "myBoard.add.has" : "myBoard.add.add")}</span>
    </button>
  );
  return (
    <section>
      <button type="button" className="my-add-sheet__back" onClick={onBack}>{t("myBoard.add.back")}</button>
      <h4 className="my-add-sheet__group">{t(`myBoard.parts.${keyOf(card)}`)}</h4>
      {isRacer && ids.length === 0 && (
        <p className="my-add-sheet__hint">
          {t("myBoard.add.noFavRacers")} <Link to="/racers">{t("myBoard.add.findRacers")}</Link>
        </p>
      )}
      {isRacer && ids.map(row)}
      {/* 会場は格子に並べる（縦一列だと 375px で24会場に約2画面半かかった）。☆の段には「☆の会場」の見出し */}
      {!isRacer && ids.length > 0 && (
        <>
          <h4 className="my-add-sheet__group">{t("myBoard.add.group.venues")}</h4>
          <div className="my-add-sheet__venue-grid">{ids.map(row)}</div>
        </>
      )}
      {others.length > 0 && (
        <>
          {ids.length > 0 && <h4 className="my-add-sheet__group">{t("myBoard.add.otherVenues")}</h4>}
          <div className="my-add-sheet__venue-grid">{others.map(row)}</div>
        </>
      )}
    </section>
  );
}

function Option({ card, has, onPick, kind }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="my-add-sheet__opt" data-card={card} disabled={has} onClick={() => onPick(card)}>
      <span className="my-add-sheet__pic" aria-hidden="true">
        {kind.pics[card].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}
      </span>
      <span>
        {t(kind.name(card))}
        {kind.desc && <small>{t(kind.desc(card))}</small>}
      </span>
      <span className="my-add-sheet__state">
        {t(card === "race.pins" ? "myBoard.add.fromRace"
          : SUBJECT[card] === "venue" ? "myBoard.add.pickVenue" : SUBJECT[card] ? "myBoard.add.pick" : has ? "myBoard.add.has" : "myBoard.add.add")}
      </span>
    </button>
  );
}

const FOCUSABLE = "button:not([disabled]), a[href]";

/**
 * 板のフォーカス（T4c-1 のファン評価 P2）: 開くと ✕ へ、Tab・Shift+Tab は板の中で回し、Esc で閉じ、
 * 閉じたら開いたボタンへ戻す。開いている間は背後のページを動かさない
 */
function useSheetFocus(sheetRef, closeRef, onCloseRef) {
  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") return onCloseRef.current();
      if (e.key !== "Tab" || !sheetRef.current) return undefined;
      const list = [...sheetRef.current.querySelectorAll(FOCUSABLE)];
      if (list.length === 0) return undefined;
      const [first, last] = [list[0], list[list.length - 1]];
      const inside = sheetRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
      return undefined;
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 開いた時に1回だけ（onClose は ref で最新を読む）
}

/** ☆の選びの段に入ったら「‹ 戻る」へ、戻ったら元の行へフォーカスを移す（T4c-2 のファン評価 P2） */
function useSubjectFocus(sheetRef, subject) {
  const prev = useRef(subject);
  useEffect(() => {
    const root = sheetRef.current;
    // 段を移ったら板の頭から見せる（一覧の下の行から入ると、前のスクロールのまま「‹ 戻る」が見出しの下に隠れた）
    if (root && subject) {
      root.scrollTop = 0;
      root.querySelector(".my-add-sheet__back")?.focus();
    }
    else if (root && prev.current) root.querySelector(`[data-card="${prev.current}"]`)?.focus();
    prev.current = subject;
  }, [subject, sheetRef]);
}

/** groups・kind を渡すとレースボードの板（race-board.md §5。主語・気になるレースの段は無い） */
export default function MyAddSheet({ items, onAdd, onClose, initialSubject = null, groups = GROUPS, kind = TODAY_KIND }) {
  const { t, i18n } = useTranslation();
  const shown = i18n.resolvedLanguage === "ja" ? groups : groups.filter((g) => g.key !== AI_GROUP);
  const [pinsHint, setPinsHint] = useState(false);
  const add = onAdd;
  const [subject, setSubject] = useState(initialSubject); // 主語を選んでいる部品の card（帯の見本からはその段で開く）
  const closeRef = useRef(null);
  const sheetRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const cards = new Set(items.map((it) => it.card));
  useSheetFocus(sheetRef, closeRef, onCloseRef);
  useSubjectFocus(sheetRef, subject);

  const pick = (card) => {
    if (card === "race.pins") return setPinsHint(true);
    if (SUBJECT[card]) return setSubject(card);
    return add({ card });
  };

  return (
    <>
      <div className="my-add-sheet__dim" onClick={onClose} aria-hidden="true" />
      <div ref={sheetRef} className="my-add-sheet" role="dialog" aria-modal="true" aria-labelledby="my-add-sheet-title">
        <div className="my-add-sheet__head">
          <h3 id="my-add-sheet-title">{t(kind.title, { count: items.length, max: kind.max })}</h3>
          <button type="button" ref={closeRef} className="my-add-sheet__close" aria-label={t("myBoard.add.close")} onClick={onClose}>✕</button>
        </div>
        {kind.note && <p className="my-add-sheet__hint">{t(kind.note)}</p>}
        {subject && <SubjectList card={subject} items={items} onAdd={add} onBack={() => setSubject(null)} />}
        {!subject && shown.map((g) => (
          <section key={g.key}>
            <h4 className="my-add-sheet__group">{t(`${kind.group}.${g.key}`)}</h4>
            {g.cards.map((card) => [
              <Option key={card} card={card} kind={kind} has={!SUBJECT[card] && cards.has(card)} onPick={pick} />,
              // 気になるレースの案内は、押した行のすぐ下に出す（板の頭だと気づかない。ファン評価 P2）
              card === "race.pins" && pinsHint && (
                <p key="pins-hint" className="my-add-sheet__hint" role="status">
                  {t("myBoard.add.pinsHint")} <Link to="/" onClick={onClose}>{t("myBoard.add.findRaces")}</Link>
                </p>
              ),
            ])}
          </section>
        ))}
      </div>
    </>
  );
}
