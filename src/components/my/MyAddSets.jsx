import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ALL_VENUE_CODES } from "../../constants";
import { useFavorites } from "../../hooks/useFavorites.js";
import { MY_SETS, setItems, setLeft, toggleSetDraft } from "../../pure/addSheetDraft.js";
import { MY_PART_PICS as PICS } from "../../pure/myParts.js";
import { getAllRacersLite } from "../../services/racerQueries.js";
import { trackEvent } from "../../utils/analytics.js";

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
          const none = !on && left[set.id] === 0;
          return (
            <button key={set.id} type="button" className="my-add-sets__card" data-set={set.id} disabled={none} aria-pressed={none ? undefined : on} onClick={() => onPick(set)}>
              <b>{on ? "✓ " : ""}{t(`myBoard.add.sets.${set.id}Name`)}</b>
              <span>{t(`myBoard.add.sets.${set.id}Desc`)}</span>
              <small>{on ? t("myBoard.add.sets.picked") : none ? t("myBoard.add.sets.allHave") : t("myBoard.add.sets.parts", { n: left[set.id] })}</small>
            </button>
          );
        })}
      </div>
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
    <button key={id} type="button" className={`my-add-sheet__opt my-add-sheet__opt--subject${isRacer ? "" : " my-add-sheet__opt--venue"}`} onClick={() => onPick(set, id, label)}>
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

const keyOf = (card) => card.replace(".", "_");

/** セットを押した後、足す予定に入れる前に「できるボード」を見せる段。部品の行は板と同じ形で、もう入っている物は「✓ 入っている」 */
export function MySetPreview({ set, subjectId, label, haveKeys, queuedKeys, keyOfItem, onAdd, onBack }) {
  const { t } = useTranslation();
  const list = setItems(set, subjectId);
  const n = list.filter((it) => !haveKeys.has(keyOfItem(it)) && !queuedKeys.has(keyOfItem(it))).length;
  return (
    <section data-testid="my-set-preview">
      <button type="button" className="my-add-sheet__back" onClick={onBack}>{t("myBoard.add.back")}</button>
      <h4 className="my-add-sheet__group"><span translate="no">{t(`myBoard.add.sets.${set.id}Name`)}{label ? `：${label}` : ""}</span>{t("myBoard.add.sets.previewTitle")}</h4>
      {list.map((it) => (
        <div key={it.card} className="my-add-sheet__opt" data-card={it.card}>
          <span className="my-add-sheet__pic" aria-hidden="true">{PICS[it.card].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</span>
          <span>{t(`myBoard.parts.${keyOf(it.card)}`)}<small>{t(`myBoard.add.desc.${keyOf(it.card)}`)}</small></span>
          <span className="my-add-sheet__state">{t(haveKeys.has(keyOfItem(it)) ? "myBoard.add.has" : queuedKeys.has(keyOfItem(it)) ? "myBoard.add.sets.queued" : "myBoard.add.add")}</span>
        </div>
      ))}
      {set.judgement && <p className="my-add-sheet__favnote">{t("myBoard.add.sets.disclaimer")}</p>}
      <button type="button" className="my-add-sets__go" disabled={n === 0} onClick={onAdd}>{t("myBoard.add.sets.previewAdd", { n })}</button>
    </section>
  );
}

/**
 * ＋パネルの板の「セットの段」。view は null（カードの段）・{ step: "subject", set }（主語を選ぶ）・{ step: "preview", set, subjectId, label }（できるボードを見せる）。
 * カードを押すと、押した物は取り消し、まだなら主語を選んで（要る物だけ）一覧を見せ、「足す予定に入れる」で下書き（draft）に入る
 */
export function MySets({ show, view, setView, draft, setDraft, items, cards, keyOfItem }) {
  const haveKeys = new Set(items.map(keyOfItem));
  const toggle = (set, subjectId) => {
    const picked = draft.sets.some((x) => x.id === set.id);
    const r = toggleSetDraft(draft, set, subjectId, haveKeys, keyOfItem);
    setDraft(r.draft);
    if (!picked) trackEvent("my_set_add", { set_type: set.id, added_count: r.added, skipped_count: r.skipped });
    setView(null);
  };
  const pick = (set) => {
    if (draft.sets.some((x) => x.id === set.id)) return toggle(set);
    return set.subject ? setView({ step: "subject", set }) : setView({ step: "preview", set });
  };
  if (view?.step === "subject") {
    return <MySetSubject set={view.set} onBack={() => setView(null)} onPick={(set, subjectId, label) => setView({ step: "preview", set, subjectId, label })} />;
  }
  if (view) {
    return <MySetPreview {...view} haveKeys={haveKeys} queuedKeys={new Set(draft.add.map(keyOfItem))} keyOfItem={keyOfItem} onAdd={() => toggle(view.set, view.subjectId)} onBack={() => setView(null)} />;
  }
  if (!show) return null;
  return <MySetCards left={Object.fromEntries(MY_SETS.map((set) => [set.id, setLeft(set, cards, draft.add)]))} picked={draft.sets.map((x) => x.id)} onPick={pick} />;
}
