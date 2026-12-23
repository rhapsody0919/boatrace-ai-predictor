/**
 * ＋パネルの板の下書き（足す予定 add・外す予定 removed・並べ替え order）。決定までは保存に書かない（MyAddSheet.jsx）。
 * 純粋な計算だけ（画面・保存を知らない）
 */
import { itemKey } from "./indicatorLayout.js";

/** 下書きの並びの要約「外す n・並べ替え」。何も変えていなければ "" */
export const draftSummary = (t, added, removed, reordered) =>
  [added > 0 && t("myBoard.add.board.addedN", { n: added }), removed > 0 && t("myBoard.add.board.removedN", { n: removed }), reordered && t("myBoard.add.board.reordered")]
    .filter(Boolean).join(t("myBoard.add.board.sep"));

/** 下書きを今の保存の並びに当てた形: seq（外す予定も含む並び）・kept（決定後に残る並び）・reordered・変えたか */
export function analyzeDraft(items, catalog, draft) {
  const live = items.map((it) => itemKey(it, catalog));
  const seq = [...draft.order.filter((k) => live.includes(k)), ...live.filter((k) => !draft.order.includes(k))];
  const kept = seq.filter((k) => !draft.removed.includes(k));
  const base = live.filter((k) => !draft.removed.includes(k));
  const reordered = kept.some((k, i) => k !== base[i]);
  return { live, seq, kept, base, reordered, changed: reordered || draft.add.length > 0 || draft.removed.some((k) => live.includes(k)) };
}
// add: 足す予定の item・stars: セットで選んだ主語の☆（{ kind: "racer"|"venue", id }）。どちらも決定まで保存に書かない
// sets: 押したセット（{ id, subjectId }。もう一度押すと取り消せるよう覚える）
export const EMPTY_DRAFT = { order: [], removed: [], add: [], stars: [], sets: [] };

/**
 * /my 今日のボードの「自分好みのダッシュボードを作ろう」の4つのセット（docs/design/my-dashboard/sets.md §2、名前はオーナー決定 2026-12-22）。
 * 表だけ（画面・保存を知らない）。subject は選んでもらう主語（racer＝選手1人・venue＝会場1つ・null＝要らない）。
 * 気になるレース（race.pins）は、足す時に1件以上のレースが要る（params が無いと isValid で落ちる）ので表に入れない
 */
export const MY_SETS = Object.freeze([
  { id: "axis", subject: null, judgement: true, cards: ["my.upcomingDeadline", "my.todayInCaution", "my.formRanking", "my.venueTrendToday", "my.digestNige"] },
  // 逃がしやすい選手（digestNigashi）は鉄板寄りで荒れ筋に入れない（docs/knowledge/glossary.md）
  { id: "upset", subject: null, judgement: true, cards: ["my.todayInCaution", "my.aiOuterAlert", "my.digestMakuri", "my.venueTrendToday", "my.upcomingDeadline"] },
  { id: "racer", subject: "racer", judgement: false, cards: ["my.favoriteRuns", "racer.meetStanding", "racer.recentRuns", "racer.periodTrend", "racer.news"] },
  { id: "venue", subject: "venue", judgement: false, cards: ["my.favoriteVenuesToday", "venue.meet", "venue.meetMotors", "venue.wind", "venue.courseFirstRate"] },
]);

const paramsKey = { racer: "racerId", venue: "venueCode" };

/** セットの部品を、足す予定の item の並びにする。主語の要る部品（card が racer.・venue. で始まる）だけ params を付ける */
export function setItems(set, subjectId) {
  const key = paramsKey[set.subject];
  return set.cards.map((card) => (key && /^(racer|venue)\./.test(card) ? { card, params: { [key]: subjectId } } : { card }));
}

/** 選んだ主語の☆（足す時に付ける）。主語の要らないセットは null */
export const setStar = (set, subjectId) => (set.subject ? { kind: set.subject, id: subjectId } : null);

/**
 * セットのカードを押した時の下書き。押していなければ足す予定に入れ（もう入っている部品は入れない）、押していれば取り消す
 * （ほかに押したセットも入れる部品は残す）。haveKeys は今のボードの部品の鍵、keyOf は item → 鍵。→ { draft, added, skipped }
 */
export function toggleSetDraft(draft, set, subjectId, haveKeys, keyOf) {
  const itemsOf = (s, sid) => setItems(s, sid).filter((it) => !haveKeys.has(keyOf(it)));
  const picked = draft.sets.find((x) => x.id === set.id);
  const same = (a, b) => a && b && a.kind === b.kind && a.id === b.id;
  if (picked) {
    const rest = draft.sets.filter((x) => x !== picked);
    const keep = new Set(rest.flatMap((x) => itemsOf(MY_SETS.find((s) => s.id === x.id), x.subjectId).map(keyOf)));
    const drop = new Set(itemsOf(set, picked.subjectId).map(keyOf).filter((k) => !keep.has(k)));
    const star = setStar(set, picked.subjectId);
    return { draft: { ...draft, sets: rest, add: draft.add.filter((it) => !drop.has(keyOf(it))), stars: draft.stars.filter((x) => !same(x, star)) }, added: 0, skipped: 0 };
  }
  const list = itemsOf(set, subjectId);
  const have = new Set(draft.add.map(keyOf));
  const star = setStar(set, subjectId);
  const stars = star && !draft.stars.some((x) => same(x, star)) ? [...draft.stars, star] : draft.stars;
  return {
    draft: { ...draft, add: [...draft.add, ...list.filter((it) => !have.has(keyOf(it)))], stars, sets: [...draft.sets, { id: set.id, subjectId }] },
    added: list.length, skipped: set.cards.length - list.length,
  };
}
