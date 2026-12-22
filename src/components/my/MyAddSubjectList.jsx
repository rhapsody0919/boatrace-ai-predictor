import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useFavorites } from "../../hooks/useFavorites.js";
import { getAllRacersLite } from "../../services/racerQueries.js";

const SUBJECT_KIND = (card) => (card.startsWith("racer.") ? "racer" : "venue");
const keyOf = (card) => card.replace(".", "_");
const ALL_VENUES = Array.from({ length: 24 }, (_, i) => i + 1);

/** 足す予定のチェック（22px の箱を44pxの押す所の中に置く）。入っている行・主語の要る行は箱を出さず、空の場所だけ残す */
export function Check({ on, none, name, onToggle }) {
  if (none) return <span className="my-add-sheet__chk" />;
  return (
    <label className="my-add-sheet__chk">
      <input type="checkbox" className="my-add-sheet__sr" aria-label={name} checked={on} onChange={onToggle} />
      <b>{on ? "✓" : ""}</b>
    </label>
  );
}

/**
 * ☆の選手・会場から主語を選ぶ一覧。もう置いてある主語は「✓ 入っている」。選んだ主語は足す予定に入り、下の帯の「決定」で足す
 * （選手は行頭の箱、会場のタイルは押すと「✓」。☆が2件以上なら「☆の N 件を全部選ぶ」）。選手の☆0 は案内とリンク。
 * 会場は☆を先に、その下の「ほかの会場」で24会場のどれでも選べる（☆0 の人も足せる。オーナー 2026-12-04 案A）
 */
export function SubjectList({ card, items, isPicked, onToggle, onBack }) {
  const { t } = useTranslation();
  const { racers, venues } = useFavorites();
  const [names, setNames] = useState(null);
  const isRacer = SUBJECT_KIND(card) === "racer";
  useEffect(() => {
    if (!isRacer) return;
    getAllRacersLite().then(
      (list) => setNames(new Map(list.map((r) => [r.racer_id, r.name?.replace(/[\s\u3000]+/g, " ")]))),
      (error) => console.error("選手名の取得に失敗:", error),
    );
  }, [isRacer]);
  const ids = isRacer ? racers : venues;
  const others = isRacer ? [] : ALL_VENUES.filter((code) => !venues.includes(code));
  const itemOf = (id) => ({ card, params: isRacer ? { racerId: id } : { venueCode: id } });
  const has = (id) => items.some((it) => it.card === card && (isRacer ? it.params?.racerId === id : it.params?.venueCode === id));
  // 名前が取れない間・取れなかったときも、/my の部品と同じ「登録番号 N」で誰かを示す（ファン評価 T4c-2 P2）
  const racerLabel = (id) => (names?.get(id) ? `${names.get(id)}（${id}）` : t("myBoard.racerIdOnly", { racerId: id }));
  const label = (id) => (isRacer ? racerLabel(id) : t(`venues.${id}`));
  const row = (id) => {
    const btn = (
      <button key={id} type="button" disabled={has(id)} aria-pressed={has(id) ? undefined : isPicked(itemOf(id))}
        className={`my-add-sheet__opt my-add-sheet__opt--subject${isRacer ? "" : " my-add-sheet__opt--venue"}`}
        onClick={() => onToggle([itemOf(id)])}>
        <span translate="no">{label(id)}</span>
        <span className="my-add-sheet__state">{has(id) ? t("myBoard.add.has") : isPicked(itemOf(id)) ? "✓" : isRacer ? "" : t("myBoard.add.add")}</span>
      </button>
    );
    return !isRacer ? btn : (
      <div key={id} className="my-add-sheet__optrow">
        <Check on={isPicked(itemOf(id))} none={has(id)} name={label(id)} onToggle={() => onToggle([itemOf(id)])} />
        {btn}
      </div>
    );
  };
  const favAll = ids.filter((id) => !has(id)).map(itemOf); // ☆のうち、まだ入っていない主語
  const favAllBtn = favAll.length > 1 && (
    <>
      <button type="button" className="my-add-sheet__bulk" onClick={() => onToggle(favAll)}>
        {favAll.every(isPicked) ? t("myBoard.add.board.selectNone") : t("myBoard.add.board.pickFavAll", { n: favAll.length })}
      </button>
      <p className="my-add-sheet__favnote">{t("myBoard.add.board.favNote")}</p>
    </>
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
      {isRacer && favAllBtn}
      {isRacer && ids.map(row)}
      {/* 会場は格子に並べる（縦一列だと 375px で24会場に約2画面半かかった）。☆の段には「☆の会場」の見出し */}
      {!isRacer && ids.length > 0 && (
        <>
          <h4 className="my-add-sheet__group">{t("myBoard.add.group.venues")}</h4>
          {favAllBtn}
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
