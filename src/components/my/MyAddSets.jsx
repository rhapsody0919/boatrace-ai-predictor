import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ALL_VENUE_CODES } from "../../constants";
import { useFavorites } from "../../hooks/useFavorites.js";
import { MY_SETS } from "../../pure/addSheetDraft.js";
import { getAllRacersLite } from "../../services/racerQueries.js";

/**
 * ＋パネルの板の一番上「自分好みのダッシュボードを作ろう」（docs/design/my-dashboard/sets.md、ja だけ）。
 * 4枚のカードを押すと足す予定（下書き）に入り、下の帯の「決定」で1回だけ保存する。選手・会場のセットは主語を1つ選ぶ（MySetSubject）
 */
export function MySetCards({ left, picked, onPick }) {
  const { t } = useTranslation();
  return (
    <section className="my-add-sets" data-testid="my-add-sets">
      <h4 className="my-add-sheet__group">{t("myBoard.add.sets.title")}</h4>
      <div className="my-add-sets__grid">
        {MY_SETS.map((set) => {
          const on = picked.includes(set.id);
          const none = !on && !set.subject && left[set.id] === 0;
          return (
            <button key={set.id} type="button" className="my-add-sets__card" data-set={set.id} disabled={none} aria-pressed={none ? undefined : on} onClick={() => onPick(set)}>
              <b>{on ? "✓ " : ""}{t(`myBoard.add.sets.${set.id}Name`)}</b>
              <span>{t(`myBoard.add.sets.${set.id}Desc`)}</span>
              <small>{on ? t("myBoard.add.sets.picked") : none ? t("myBoard.add.sets.allHave") : t("myBoard.add.sets.parts", { n: set.subject ? set.cards.length : left[set.id] })}</small>
            </button>
          );
        })}
      </div>
      <p className="my-add-sheet__favnote">{t("myBoard.add.sets.disclaimer")}</p>
    </section>
  );
}

const nameOf = (r) => `${r.name?.replace(/[\s\u3000]+/g, " ")}（${[r.racer_id, r.branch].filter(Boolean).join("・")}）`;
// ひらがなもカタカナとして探せるようにそろえる（スマホで読みにくい漢字を打たずに探す）
const fold = (s) => `${s ?? ""}`.replace(/[\s\u3000]+/g, "").replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

/** セットの主語を1つ選ぶ段。選手は名前か登録番号で探す（☆の選手が先）、会場は24会場の札。選ぶと☆も付く（決定のとき） */
export function MySetSubject({ set, onPick, onBack }) {
  const { t } = useTranslation();
  const { racers, venues } = useFavorites();
  const [list, setList] = useState([]);
  const [q, setQ] = useState("");
  const [failed, setFailed] = useState(false);
  const isRacer = set.subject === "racer";
  useEffect(() => {
    if (!isRacer) return;
    getAllRacersLite().then(setList, (error) => {
      console.error("選手名の取得に失敗:", error);
      setFailed(true);
    });
  }, [isRacer]);
  const word = fold(q);
  const shown = isRacer
    ? [...list].filter((r) => (word ? (fold(r.name).includes(word) || fold(r.name_kana).includes(word)) || String(r.racer_id).startsWith(word) : racers.includes(r.racer_id)))
      .sort((a, b) => racers.includes(b.racer_id) - racers.includes(a.racer_id)).slice(0, 30)
    : [];
  const btn = (id, label) => (
    <button key={id} type="button" className={`my-add-sheet__opt my-add-sheet__opt--subject${isRacer ? "" : " my-add-sheet__opt--venue"}`} onClick={() => onPick(set, id)}>
      <span translate="no">{label}</span>
    </button>
  );
  return (
    <section>
      <button type="button" className="my-add-sheet__back" onClick={onBack}>{t("myBoard.add.back")}</button>
      <h4 className="my-add-sheet__group">{t(`myBoard.add.sets.${set.id}Name`)}：{t(isRacer ? "myBoard.add.sets.pickRacer" : "myBoard.add.sets.pickVenue")}</h4>
      <p className="my-add-sheet__favnote">{t("myBoard.add.sets.star")}</p>
      {isRacer && (
        <>
          <input type="search" className="my-add-sets__search" value={q} placeholder={t("myBoard.add.sets.search")} aria-label={t("myBoard.add.sets.search")} onChange={(e) => setQ(e.target.value)} />
          {shown.map((r) => btn(r.racer_id, nameOf(r)))}
          {failed && <p className="my-add-sheet__hint" role="alert">{t("myBoard.add.sets.loadFail")}</p>}
          {!failed && word && shown.length === 0 && <p className="my-add-sheet__hint">{t("myBoard.add.sets.noMatch")}</p>}
        </>
      )}
      {!isRacer && (
        <div className="my-add-sheet__venue-grid">
          {[...ALL_VENUE_CODES].sort((a, b) => venues.includes(b) - venues.includes(a) || a - b).map((code) => btn(code, t(`venues.${code}`)))}
        </div>
      )}
    </section>
  );
}
