import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useFavorites } from "../../hooks/useFavorites.js";
import { commitBatch } from "../../hooks/useIndicatorLayout.js";
import { previewOrder, useDragOrder } from "../../hooks/useMyBoardEdit.js";
import { useMinWidth } from "../../hooks/useMinWidth.js";
import { itemKey } from "../../pure/indicatorLayout.js";
import { trackEvent } from "../../utils/analytics.js";
import { repackByOrder } from "../../pure/layoutRepack.js";
import { MY_CATALOG, MY_PART_PICS as PICS, MY_SCENE } from "../../pure/myParts.js";
import { MY_RACE_CATALOG, MY_RACE_SCENE } from "../../pure/myRaceParts.js";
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
  // 今日のデータ一覧の3節（/today 由来。元の画面が ja だけなので ja だけ）
  { key: "digest", cards: ["my.digestNige", "my.digestMakuri", "my.digestNigashi"] },
  // 新人の水神祭（デビュー後の初1着。公式の用語でなく ja だけ）
  { key: "rookie", cards: ["my.suijinsai"] },
  { key: "ai", cards: ["my.aiOuterAlert", "my.aiRookie"] },
];
const JA_ONLY_GROUPS = new Set(["ai", "digest", "rookie"]); // 元の画面が ja だけなので、ja 以外では板に出さない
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

const BOARD_TOAST_MS = 6000;
/** 下書きの並びの要約「外す n・並べ替え」。何も変えていなければ "" */
const draftSummary = (t, added, removed, reordered) =>
  [added > 0 && t("myBoard.add.board.addedN", { n: added }), removed > 0 && t("myBoard.add.board.removedN", { n: removed }), reordered && t("myBoard.add.board.reordered")]
    .filter(Boolean).join(t("myBoard.add.board.sep"));

/** 下書きを今の保存の並びに当てた形: seq（外す予定も含む並び）・kept（決定後に残る並び）・reordered・変えたか */
function analyzeDraft(items, catalog, draft) {
  const live = items.map((it) => itemKey(it, catalog));
  const seq = [...draft.order.filter((k) => live.includes(k)), ...live.filter((k) => !draft.order.includes(k))];
  const kept = seq.filter((k) => !draft.removed.includes(k));
  const base = live.filter((k) => !draft.removed.includes(k));
  const reordered = kept.some((k, i) => k !== base[i]);
  return { live, seq, kept, base, reordered, changed: reordered || draft.add.length > 0 || draft.removed.some((k) => live.includes(k)) };
}
const EMPTY_DRAFT = { order: [], removed: [], add: [] }; // add: 足す予定の item（決定まで保存に書かない）

/**
 * 板の上の「いまのボードの並び」（design.md §3）。⠿ のドラッグ（長押し）・キーで並べ替え・✕ で外すは下書きで、下の帯の「決定」で1回だけ保存する
 * （足すは今までどおり押すとすぐ足す。決定までは localStorage に書かない）。PC（1200px 以上）は置き場（pc）で並ぶので ↑↓ は出さない
 */
function BoardDraft({ items, kind, catalog, draft, setDraft }) {
  const pcGrid = useMinWidth(1200); // 置き場（格子）があるのは 1200px 以上。それ未満では PC の話の案内を出さない
  const { t } = useTranslation();
  const byKey = new Map(items.map((it) => [itemKey(it, catalog), it]));
  const { seq, live, reordered } = analyzeDraft(items, catalog, draft);
  const allGone = live.length > 0 && live.every((k) => draft.removed.includes(k));
  const label = (it) => {
    const name = t(kind.name(it.card));
    if (it.params?.venueCode) return `${name}（${t(`venues.${it.params.venueCode}`)}）`;
    if (it.params?.racerId) return `${name}（${t("myBoard.racerIdOnly", { racerId: it.params.racerId })}）`;
    return name;
  };
  const toggle = (k) => setDraft({ ...draft, order: seq, removed: draft.removed.includes(k) ? draft.removed.filter((x) => x !== k) : [...draft.removed, k] });
  const [holdHint, setHoldHint] = useState(false);
  // from を to の位置へ（ドラッグの落とし先・キーの1つ隣。ボードの useDragOrder と同じ操作）
  const moveTo = (from, to) => setDraft({ ...draft, order: previewOrder(seq, from, to) });
  const { drag, grabbed, order, gripProps } = useDragOrder(seq, moveTo, () => setHoldHint(true), "row");

  return (
    <section className="my-add-sheet__board" data-testid="my-add-board">
      <div className="my-add-sheet__grouphead">
        <h4 className="my-add-sheet__board-title">{t("myBoard.add.board.title")}</h4>
        {live.length > 0 && (
          <button type="button" className="my-add-sheet__bulk" onClick={() => setDraft({ ...draft, order: seq, removed: allGone ? [] : [...live] })}>
            {t(allGone ? "myBoard.add.board.restoreAll" : "myBoard.add.board.removeAll")}
          </button>
        )}
      </div>
      <ol className="my-add-sheet__board-list">
        {order.map((k, i) => {
          const gone = draft.removed.includes(k);
          const cls = ["my-add-sheet__board-row", gone && "my-add-sheet__board-row--gone", drag?.key === k && "my-add-sheet__board-row--lifted"].filter(Boolean).join(" ");
          return (
            <li key={k} className={cls} data-key={k} data-row-key={k}>
              <button type="button" className="my-add-sheet__grip" aria-label={t("myBoard.add.board.grip")} aria-describedby={`my-add-board-${i} my-add-board-key`}
                aria-pressed={grabbed === k} {...gripProps(k, i)}>⠿</button>
              <span className="my-add-sheet__board-name" id={`my-add-board-${i}`} translate="no">{label(byKey.get(k))}</span>
              {gone && <small>{t("myBoard.add.board.willRemove")}</small>}
              <button type="button" aria-label={t(gone ? "myBoard.add.board.restore" : "myBoard.add.board.remove")} aria-describedby={`my-add-board-${i}`} onClick={() => toggle(k)}>
                {gone ? t("myBoard.add.board.restore") : "✕"}
              </button>
            </li>
          );
        })}
      </ol>
      <span id="my-add-board-key" className="my-add-sheet__sr">{t("myBoard.add.board.gripKey")}</span>
      <p className="my-add-sheet__hint" role={holdHint ? "status" : undefined}>{t(holdHint ? "myBoard.toast.holdHint" : "myBoard.add.board.gripNote")}</p>
      {reordered && pcGrid && <p className="my-add-sheet__hint" role="status">{t("myBoard.add.board.repackNote")}</p>}
    </section>
  );
}

/** 下の帯: 足す・外す・並べ替えの合計と「やめる」「決定」。決定で1回だけ保存し、「元に戻す」は足しも外しも1回で戻す */
function DraftBar({ items, catalog, scene, draft, setDraft, onClose, onAdded, toastApi }) {
  const { t } = useTranslation();
  const byKey = new Map(items.map((it) => [itemKey(it, catalog), it]));
  const { kept, base, reordered } = analyzeDraft(items, catalog, draft);
  const removedNow = draft.removed.filter((k) => byKey.has(k));
  const summary = draftSummary(t, draft.add.length, removedNow.length, reordered);
  if (!summary) return null;
  const commit = () => {
    // 並びが変わった所から後ろは、外して新しい順に足し直す（外す → 足すの順。PC は置き場 pc で位置が決まるので、新しい順に左上から詰め直す。幅・高さは保つ）
    const first = kept.findIndex((k, i) => k !== base[i]);
    const batch = first < 0 ? { remove: removedNow, add: draft.add }
      : { remove: [...removedNow, ...kept], add: [...repackByOrder(kept.map((k) => byKey.get(k))), ...draft.add] };
    const { result, undo } = commitBatch(scene, catalog, batch);
    if (result === "unchanged") return onClose(true);
    if (result !== "batched") {
      const key = result === "storage_full" ? "storageFull" : result === "locked" ? "locked" : "saveFailed";
      return toastApi.showToast(t(`myBoard.toast.${key}`), "error");
    }
    for (const it of draft.add) trackEvent("my_part_add", { part_type: it.card, my_entry: "my_page" });
    if (draft.add.length) onAdded?.();
    onClose(true);
    return toastApi.showToast(t("myBoard.add.board.done", { summary }), "success", {
      duration: BOARD_TOAST_MS,
      action: {
        label: t("myBoard.toast.undo"),
        onClick: () => {
          toastApi.hide();
          if (undo() === "conflict") toastApi.showToast(t("myBoard.add.board.conflict"), "error");
        },
      },
    });
  };
  return (
    <div className="my-add-sheet__bar" role="group">
      <span>{summary}</span>
      <button type="button" onClick={() => setDraft(EMPTY_DRAFT)}>{t("myBoard.add.board.cancel")}</button>
      <button type="button" className="my-add-sheet__bar-ok" onClick={commit}>{t("myBoard.add.board.commit")}</button>
    </div>
  );
}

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

/** 足す予定のチェック（22px の箱を44pxの押す所の中に置く）。入っている行・主語の要る行は箱を出さず、空の場所だけ残す */
function Check({ on, none, name, onToggle }) {
  if (none) return <span className="my-add-sheet__chk" />;
  return (
    <label className="my-add-sheet__chk">
      <input type="checkbox" className="my-add-sheet__sr" aria-label={name} checked={on} onChange={onToggle} />
      <b>{on ? "✓" : ""}</b>
    </label>
  );
}

function Option({ card, has, picked, onPick, onToggle, kind, children }) {
  const { t } = useTranslation();
  const name = t(kind.name(card));
  return (
    <div className="my-add-sheet__optrow">
      <Check on={picked} none={has || SUBJECT[card] || card === "race.pins"} name={name} onToggle={onToggle} />
      <button type="button" className="my-add-sheet__opt" data-card={card} disabled={has} onClick={() => onPick(card)}>
        <span className="my-add-sheet__pic" aria-hidden="true">
          {kind.pics[card].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}
        </span>
        <span>
          {name}
          {kind.desc && <small>{t(kind.desc(card))}</small>}
        </span>
        <span className="my-add-sheet__state">
          {picked ? "" : t(card === "race.pins" ? "myBoard.add.fromRace"
            : SUBJECT[card] === "venue" ? "myBoard.add.pickVenue" : SUBJECT[card] ? "myBoard.add.pick" : has ? "myBoard.add.has" : "myBoard.add.add")}
        </span>
      </button>
      {children}
    </div>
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
export default function MyAddSheet({ items, onAdd, onAdded, onClose, toastApi, initialSubject = null, groups = GROUPS, kind = TODAY_KIND }) {
  const { t, i18n } = useTranslation();
  const shown = i18n.resolvedLanguage === "ja" ? groups : groups.filter((g) => !JA_ONLY_GROUPS.has(g.key));
  const [pinsHint, setPinsHint] = useState(false);
  const [subject, setSubject] = useState(initialSubject); // 主語を選んでいる部品の card（帯の見本からはその段で開く）
  const closeRef = useRef(null);
  const sheetRef = useRef(null);
  const onCloseRef = useRef(onClose);
  // 下書き（足す・外す・並べ替え）。決定までは保存に書かない。変えたまま閉じるときは確かめる
  const isToday = kind === TODAY_KIND;
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const catalog = isToday ? MY_CATALOG : MY_RACE_CATALOG;
  const changed = analyzeDraft(items, catalog, draft).changed;
  // 下書きがある間は板を閉じない（黙って捨てない）。箱で選んだ部品を行の押しで足したら足す予定から外す（帯の数が食い違わないように）
  const add = (item) => {
    const rest = { ...draft, add: draft.add.filter((x) => itemKey(x, catalog) !== itemKey(item, catalog)) };
    setDraft(rest);
    onAdd(item, analyzeDraft(items, catalog, rest).changed);
  };
  const keyOfItem = (it) => itemKey(it, catalog), isPicked = (it) => draft.add.some((x) => keyOfItem(x) === keyOfItem(it));
  // 足す予定の切り替え。list が全部選ばれていれば全部やめ、そうでなければ足りない分を足す（行の1件も「すべて選ぶ」も同じ）
  const pickItems = (list) => setDraft((d) => {
    const keys = new Set(d.add.map(keyOfItem));
    const every = list.every((it) => keys.has(keyOfItem(it)));
    const drop = new Set(list.map(keyOfItem));
    return { ...d, add: every ? d.add.filter((x) => !drop.has(keyOfItem(x))) : [...d.add, ...list.filter((it) => !keys.has(keyOfItem(it)))] };
  });
  // 決定の後（saved）は確かめずに閉じる
  const close = (saved = false) => {
    if (saved !== true && changed && !window.confirm(t("myBoard.add.board.discard"))) return;
    onClose();
  };
  useEffect(() => {
    onCloseRef.current = () => close();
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
      <div className="my-add-sheet__dim" onClick={() => close()} aria-hidden="true" />
      <div ref={sheetRef} className="my-add-sheet" role="dialog" aria-modal="true" aria-labelledby="my-add-sheet-title">
        <div className="my-add-sheet__head">
          <h3 id="my-add-sheet-title">{t(kind.title, { count: items.length, max: kind.max })}</h3>
          <button type="button" ref={closeRef} className="my-add-sheet__close" aria-label={t("myBoard.add.close")} onClick={() => close()}>✕</button>
        </div>
        {kind.note && <p className="my-add-sheet__hint">{t(kind.note)}</p>}
        {!subject && toastApi && (
          <BoardDraft items={items} kind={kind} catalog={catalog} draft={draft} setDraft={setDraft} />
        )}
        {subject && <SubjectList card={subject} items={items} onAdd={add} onBack={() => setSubject(null)} />}
        {!subject && shown.map((g) => {
          const bulk = g.cards.filter((c) => !SUBJECT[c] && c !== "race.pins" && !cards.has(c)).map((c) => ({ card: c })); // 「すべて選ぶ」は主語の要る部品・気になるレース・入っている部品を除く
          return (
          <section key={g.key}>
            <div className="my-add-sheet__grouphead">
              <h4 className="my-add-sheet__group">{t(`${kind.group}.${g.key}`)}</h4>
              {bulk.length > 1 && (
                <button type="button" className="my-add-sheet__bulk" onClick={() => pickItems(bulk)}>
                  {t(bulk.every(isPicked) ? "myBoard.add.board.selectNone" : "myBoard.add.board.selectAll")}
                </button>
              )}
            </div>
            {g.cards.map((card) => (
              <Option key={card} card={card} kind={kind} has={!SUBJECT[card] && cards.has(card)} picked={isPicked({ card })} onPick={pick} onToggle={() => pickItems([{ card }])}>
                {card === "race.pins" && pinsHint && (
                  <p className="my-add-sheet__hint" role="status">
                    {t("myBoard.add.pinsHint")} <Link to="/" onClick={onClose}>{t("myBoard.add.findRaces")}</Link>
                  </p>
                )}
              </Option>
            ))}
          </section>
          );
        })}
        {toastApi && (
          <DraftBar items={items} catalog={catalog} scene={isToday ? MY_SCENE : MY_RACE_SCENE} draft={draft} setDraft={setDraft}
            onClose={close} onAdded={onAdded} toastApi={toastApi} />
        )}
      </div>
    </>
  );
}
