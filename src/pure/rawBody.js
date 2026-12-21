/**
 * 生の HTML の本文（トップ・/today・会場ページ）のモデルを組む純関数（docs/design/raw-html-body/design.md §12.1、段1b）。
 * IO・時計なし。文字は全てここで決め、HTML への描画（エスケープ・`data-raw-body`）は後の段（api/_lib）が行う。
 *
 * - 見出し・導き文・断り・リンク文は画面と同じ定数（src/pure/todayAiPicks.js の PICKS_*）と、呼び手が渡す画面と同じ訳の文字を使う。文字を二重に持たない
 * - 出すのは時刻・会場・R・艇番と%（いちばん高い艇だけ）・リンクだけ。選手名・オッズ・払戻・着順は出さない（ADR-0089 決定7）
 * - 4件目から `hidden`（画面の畳みと同じ。締切後の畳みは時刻で変わるので入れない＝モデルは締切の順の静的な並び）
 * - トップは全レースを置かず、会場ごとの件数と /venue/N・/today へのリンクだけ（§12.1）
 */
import { ADULT_NOTE, PICKS_HEADING, PICKS_LEAD, PICKS_MORE_LINK, PICKS_TOP_OPEN } from "./todayAiPicks.js";

export const RAW_BODY_KINDS = Object.freeze(["top", "today", "venue"]);

/** トップの導き（画面に同じ文は無い。「{会場} {n}レース」が番号でなく件数だと分かるように） */
const TOP_LEAD = "会場ごとの AI予想の件数です。押すと会場ページへ進みます。";
const raceHref = (id) => `/race/${id}?tab=aiPrediction`;

/** 1レースの1行。艇番と%は、いちばん高い艇だけ（画面の枠の艇と同じ。同率は小さい艇番） */
function raceItem(it, venueName, index) {
  const fav = it.shown[it.fav - 1];
  return {
    href: raceHref(it.race_id),
    text: `${it.start_time ?? "—"} ${venueName(it.venue_code)} ${it.race_number}R 1着の見込みが最も高いのは${it.fav}号艇（${fav}%）`,
    hidden: index >= PICKS_TOP_OPEN,
  };
}

/**
 * @param {{
 *   kind: "top"|"today"|"venue",
 *   date: string,               // JST の今日（YYYY-MM-DD）。middleware が今日と違えば使わない
 *   h1: string,                 // 画面の h1 と同じ文
 *   picks: ReturnType<import("./todayAiPicks.js").listPicks>,  // 締切の早い順（venue はその会場の分だけを渡してよい。ここでも絞る）
 *   venueCode?: number,         // kind=venue のとき
 *   venueName: (code: number) => string,  // 画面と同じ訳（ja の venues.N）
 *   disclaimer: string,         // 画面と同じ断り（ja の home.disclaimer）。20歳以上の文は呼び手が adultNote で足す
 *   adultNote?: string,
 *   picksReady?: boolean,       // 朝の予想が出ているか。false なら AI の見込みの節を出さない（偽の「予想なし」を出さない）
 * }} input
 * @returns {{kind: string, date: string, h1: string, sections: {heading: string, lead?: string, items: {href: string, text: string, hidden: boolean}[]}[], links: {href: string, text: string}[], disclaimer: string}}
 */
export function buildRawBodyModel({ kind, date, h1, picks, venueCode, venueName, disclaimer, picksReady = true }) {
  if (!RAW_BODY_KINDS.includes(kind)) throw new Error(`rawBody: 未知の kind「${kind}」`);
  if (kind === "venue" && !Number.isInteger(venueCode)) throw new Error("rawBody: venue には venueCode（整数）が要る");
  const scoped = kind === "venue" ? picks.filter((it) => it.venue_code === venueCode) : picks;
  const sections = [];
  if (picksReady && scoped.length > 0) {
    if (kind === "top") {
      const counts = new Map();
      for (const it of scoped) counts.set(it.venue_code, (counts.get(it.venue_code) ?? 0) + 1);
      sections.push({
        heading: PICKS_HEADING,
        lead: TOP_LEAD,
        items: [...counts.entries()].sort(([a], [b]) => a - b).map(([code, n]) => ({ href: `/venue/${code}`, text: `${venueName(code)} ${n}レース`, hidden: false })),
      });
    } else {
      sections.push({ heading: PICKS_HEADING, lead: PICKS_LEAD, items: scoped.map((it, i) => raceItem(it, venueName, i)) });
    }
  }
  const links = [{ href: "/ai-prediction", text: PICKS_MORE_LINK }];
  if (kind !== "today") links.push({ href: "/today", text: "今日のデータ ›" });
  return { kind, date, h1, sections, links, disclaimer: `${disclaimer}。${ADULT_NOTE}` };
}
