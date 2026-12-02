import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LAYOUT_LIMIT } from "../../pure/indicatorLayout.js";
import "./MyAddSheet.css";

/**
 * 「部品を足す」の板（docs/design/my-dashboard/screens.md §3）。スマホは下から、PC（768px〜）は右から出る。
 * 3つのまとまりに、各行の形の見本（56×40）・名前・何が分かるかの1行を並べる。置いてある部品は「✓ 入っている」で選べない。
 * 気になるレースは選ぶと「レース詳細の『＋気になる』で加える」の案内。主語（☆の選手・会場）を選ぶ部品は後の PR（T4c-2）
 */
const GROUPS = [
  { key: "today", cards: ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.formRanking", "my.venuesToday", "race.pins"] },
  { key: "racers", cards: ["my.favoriteRuns"] },
  { key: "venues", cards: ["my.favoriteVenuesToday"] },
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
};

const keyOf = (card) => card.replace(".", "_");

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
      <span className="my-add-sheet__state">{t(has ? "myBoard.add.has" : "myBoard.add.add")}</span>
    </button>
  );
}

export default function MyAddSheet({ items, onAdd, onClose }) {
  const { t } = useTranslation();
  const [pinsHint, setPinsHint] = useState(false);
  const closeRef = useRef(null);
  const cards = new Set(items.map((it) => it.card));

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pick = (card) => (card === "race.pins" ? setPinsHint(true) : onAdd({ card }));

  return (
    <>
      <div className="my-add-sheet__dim" onClick={onClose} aria-hidden="true" />
      <div className="my-add-sheet" role="dialog" aria-modal="true" aria-labelledby="my-add-sheet-title">
        <div className="my-add-sheet__head">
          <h3 id="my-add-sheet-title">{t("myBoard.add.title", { count: items.length, max: LAYOUT_LIMIT })}</h3>
          <button type="button" ref={closeRef} className="my-add-sheet__close" aria-label={t("myBoard.add.close")} onClick={onClose}>✕</button>
        </div>
        {pinsHint && <p className="my-add-sheet__hint" role="status">{t("myBoard.add.pinsHint")}</p>}
        {GROUPS.map((g) => (
          <section key={g.key}>
            <h4 className="my-add-sheet__group">{t(`myBoard.add.group.${g.key}`)}</h4>
            {g.cards.map((card) => <Option key={card} card={card} has={cards.has(card)} onPick={pick} />)}
          </section>
        ))}
      </div>
    </>
  );
}
