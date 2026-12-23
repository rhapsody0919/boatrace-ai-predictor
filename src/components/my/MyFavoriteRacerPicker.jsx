import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFavorites } from "../../hooks/useFavorites";
import { getAllRacersLite } from "../../services/racerQueries.js";
import { RACER_LIMIT } from "../../pure/favorites.js";
import { trackEvent } from "../../utils/analytics";
import "./MyFavoriteVenuePicker.css";
import "./MyFavoriteRacerPicker.css";

const SHOWN_MAX = 30;
const nameOf = (r) => `${r.name?.replace(/[\s\u3000]+/g, " ")}（${[r.racer_id, r.branch].filter(Boolean).join("・")}）`;
// ひらがなもカタカナとして探せるようにそろえる（スマホで読みにくい漢字を打たずに探す。＋パネルの選手の検索と同じ）
const fold = (s) => `${s ?? ""}`.normalize("NFKC").replace(/[\s\u3000]+/g, "").replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

/**
 * ☆の選手を、部品の中でその場で付け外しする（決定なし。☆は選手・会場のページと同じ「押せば付き、もう一度で外れる」。オーナー 2026-12-23、会場は MyFavoriteVenuePicker）。
 * 検索の欄が空なら開いている間に☆だった選手だけ（外しても行は残り、押し間違いを付け直せる）、名前・かな・登録番号を打つとその一致（30人まで、☆が先）。付け外しは useFavorites にその場で保存する
 */
function MyFavoriteRacerPicker() {
  const { t } = useTranslation();
  const { racers: favIds, toggleRacer } = useFavorites();
  const [list, setList] = useState([]);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [note, setNote] = useState(null);
  const [first] = useState(() => new Set(favIds)); // 開いた時点の☆。並び（☆が先）はこれで固定し、押しても行を動かさない
  const [seen, setSeen] = useState(() => new Set(favIds)); // 開いている間に☆だった選手。外しても行を残し、押し間違いをその場で付け直せる
  useEffect(() => {
    getAllRacersLite().then(setList, (error) => {
      console.error("選手名の取得に失敗:", error);
      setFailed(true);
    });
  }, []);
  const word = fold(q);
  const shown = list
    .filter((r) => (word ? fold(r.name).includes(word) || fold(r.name_kana).includes(word) || String(r.racer_id).startsWith(word) : seen.has(r.racer_id) || favIds.includes(r.racer_id)))
    .sort((a, b) => first.has(b.racer_id) - first.has(a.racer_id))
    .slice(0, SHOWN_MAX);
  const toggle = (r) => {
    const on = favIds.includes(r.racer_id);
    const result = toggleRacer(r.racer_id);
    if (result === "save_failed") return setNote(t("myBoard.favPicker.saveFailed"));
    if (result === "limit") return setNote(t("favorites.toast.racerLimit", { max: RACER_LIMIT }));
    setNote(null);
    setSeen((prev) => new Set(prev).add(r.racer_id));
    trackEvent("my_part_click", { part_type: "my.favoriteRuns", action: on ? "unstar_racer" : "star_racer" });
  };
  return (
    <div className="my-fav-racer" data-testid="my-fav-racer-picker">
      <input type="search" className="my-fav-racer__search" value={q} placeholder={t("myBoard.add.sets.search")} aria-label={t("myBoard.add.sets.search")} onChange={(e) => setQ(e.target.value)} />
      {note && <p className="my-fav-picker__error" role="alert">{note}</p>}
      <div className="my-fav-racer__list">
        {shown.map((r) => {
          const on = favIds.includes(r.racer_id);
          const name = nameOf(r);
          return (
            <button key={r.racer_id} type="button" className={`my-fav-picker__tile my-fav-racer__row${on ? " my-fav-picker__tile--on" : ""}`} data-testid="fav-racer-pick"
              aria-pressed={on} aria-label={on ? t("favorites.star.ariaRemove", { name }) : t("myBoard.favPicker.add", { venue: name })} onClick={() => toggle(r)}>
              <span className="my-fav-picker__star" aria-hidden="true">{on ? "★" : "☆"}</span>
              <span translate="no">{name}</span>
            </button>
          );
        })}
      </div>
      {failed && <p className="my-fav-picker__error" role="alert">{t("myBoard.add.sets.loadFail")}</p>}
      {!failed && word && shown.length === 0 && <p className="my-add-sheet__hint">{t("myBoard.add.sets.noMatch")}</p>}
    </div>
  );
}

/** 部品の上の「＋ お気に入りに追加」。押すと選手を探す欄と☆の選手が開く（＋パネルを開かない）。☆0でも出す */
export default function MyFavoriteRacerMore() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className="my-fav-picker__more">
      <button type="button" className="my-fav-picker__toggle" data-testid="fav-racer-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? `× ${t("myBoard.add.close")}` : `＋ ${t("favorites.star.add")}`}
      </button>
      {open && <MyFavoriteRacerPicker />}
    </div>
  );
}
