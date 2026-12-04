import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useFavorites } from "../../hooks/useFavorites.js";
import { LAYOUT_LIMIT } from "../../pure/indicatorLayout.js";
import { getAllRacersLite } from "../../services/racerQueries.js";
import "./MyAddSheet.css";

/**
 * 「部品を足す」の板（docs/design/my-dashboard/screens.md §3）。スマホは下から、PC（768px〜）は右から出る。
 * 3つのまとまりに、各行の形の見本（56×40）・名前・何が分かるかの1行を並べる。置いてある部品は「✓ 入っている」で選べない。
 * 気になるレースは選ぶと「レース詳細の『＋気になる』で加える」の案内。主語の要る部品（選手・会場のコース別）は
 * 「お気に入りから選ぶ ›」で☆の一覧を出す（選手名は getAllRacersLite）。☆0 なら☆の付け方の案内とリンクだけ
 */
const GROUPS = [
  { key: "today", cards: ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.formRanking", "my.venuesToday", "race.pins"] },
  { key: "racers", cards: ["my.favoriteRuns", "racer.courseStats"] },
  { key: "venues", cards: ["my.favoriteVenuesToday", "venue.courseFirstRate"] },
];
// 形の見本の棒の高さ（%）。中身の図の形を静止画で示すだけ（試作の見本と同じ）
const PICS = {
  "my.upcomingDeadline": [40, 60, 50, 70],
  "my.todayInCaution": [80, 50, 30],
  "my.gradeRacesToday": [70, 50, 60],
  "my.formRanking": [90, 75, 60, 50, 40],
  "my.venuesToday": [50, 50, 50, 50, 50, 50],
  "race.pins": [30, 70, 50],
  "my.favoriteRuns": [60, 40, 70],
  "my.favoriteVenuesToday": [60, 40, 80],
  "racer.courseStats": [90, 50, 40, 30, 20, 10],
  "venue.courseFirstRate": [95, 35, 25, 20, 12, 6],
};
const SUBJECT = { "racer.courseStats": "racer", "venue.courseFirstRate": "venue" };

const keyOf = (card) => card.replace(".", "_");

/** ☆の選手・会場から主語を選ぶ一覧。もう置いてある主語は「✓ 入っている」。☆0 は案内とリンク */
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
  const paramOf = (id) => (isRacer ? { racerId: id } : { venueCode: id });
  const has = (id) => items.some((it) => it.card === card && (isRacer ? it.params?.racerId === id : it.params?.venueCode === id));
  // 名前が取れない間・取れなかったときも、/my の部品と同じ「登録番号 N」で誰かを示す（ファン評価 T4c-2 P2）
  const racerLabel = (id) => (names?.get(id) ? `${names.get(id)}（${id}）` : t("myBoard.racerIdOnly", { racerId: id }));
  const label = (id) => (isRacer ? racerLabel(id) : t(`venues.${id}`));
  return (
    <section>
      <button type="button" className="my-add-sheet__back" onClick={onBack}>{t("myBoard.add.back")}</button>
      <h4 className="my-add-sheet__group">{t(`myBoard.parts.${keyOf(card)}`)}</h4>
      {ids.length === 0 ? (
        <p className="my-add-sheet__hint">
          {t(isRacer ? "myBoard.add.noFavRacers" : "myBoard.add.noFavVenues")}{" "}
          <Link to={isRacer ? "/racers" : "/"}>{t(isRacer ? "myBoard.add.findRacers" : "myBoard.add.findVenues")}</Link>
        </p>
      ) : (
        ids.map((id) => (
          <button key={id} type="button" className="my-add-sheet__opt my-add-sheet__opt--subject" disabled={has(id)}
            onClick={() => onAdd({ card, params: paramOf(id) })}>
            <span translate="no">{label(id)}</span>
            <span className="my-add-sheet__state">{t(has(id) ? "myBoard.add.has" : "myBoard.add.add")}</span>
          </button>
        ))
      )}
    </section>
  );
}

function Option({ card, has, onPick }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="my-add-sheet__opt" disabled={has} onClick={() => onPick(card)}>
      <span className="my-add-sheet__pic" aria-hidden="true">
        {PICS[card].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}
      </span>
      <span>
        {t(`myBoard.parts.${keyOf(card)}`)}
        <small>{t(`myBoard.add.desc.${keyOf(card)}`)}</small>
      </span>
      <span className="my-add-sheet__state">
        {t(SUBJECT[card] ? "myBoard.add.pick" : has ? "myBoard.add.has" : "myBoard.add.add")}
      </span>
    </button>
  );
}

export default function MyAddSheet({ items, onAdd, onClose }) {
  const { t } = useTranslation();
  const [pinsHint, setPinsHint] = useState(false);
  const [subject, setSubject] = useState(null); // 主語を選んでいる部品の card
  const closeRef = useRef(null);
  const cards = new Set(items.map((it) => it.card));

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pick = (card) => {
    if (card === "race.pins") return setPinsHint(true);
    if (SUBJECT[card]) return setSubject(card);
    return onAdd({ card });
  };

  return (
    <>
      <div className="my-add-sheet__dim" onClick={onClose} aria-hidden="true" />
      <div className="my-add-sheet" role="dialog" aria-modal="true" aria-labelledby="my-add-sheet-title">
        <div className="my-add-sheet__head">
          <h3 id="my-add-sheet-title">{t("myBoard.add.title", { count: items.length, max: LAYOUT_LIMIT })}</h3>
          <button type="button" ref={closeRef} className="my-add-sheet__close" aria-label={t("myBoard.add.close")} onClick={onClose}>✕</button>
        </div>
        {pinsHint && <p className="my-add-sheet__hint" role="status">{t("myBoard.add.pinsHint")}</p>}
        {subject && <SubjectList card={subject} items={items} onAdd={onAdd} onBack={() => setSubject(null)} />}
        {!subject && GROUPS.map((g) => (
          <section key={g.key}>
            <h4 className="my-add-sheet__group">{t(`myBoard.add.group.${g.key}`)}</h4>
            {g.cards.map((card) => <Option key={card} card={card} has={!SUBJECT[card] && cards.has(card)} onPick={pick} />)}
          </section>
        ))}
      </div>
    </>
  );
}
