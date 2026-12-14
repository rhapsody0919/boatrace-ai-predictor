/**
 * コメント順位（AI）の原文の表（comment_rank_raw_comments）へ書く行を、場の出走表のページの解析結果から作る純関数と、
 * 既存の版から {挿入, 戻り} を決める純関数（取得・DB に触れない）。
 *
 * 行は選手コメントの文だけ。印・記者の評価は持たない（ADR-0067 の追記 2026-12-13）。
 * 鍵は 場・選手・文の日付。徳山はページの日を文の日付にし、同じ選手の文がレースのページで違えば若い R を採る
 * （評価の makeDayReader と同じ）。三国は日付つきの履歴の1件ずつを行にする（同じ日付が重なれば若い R）。
 * sha256 はパーサーの decode の後の文の UTF-8。DB の check と同じ計算。
 * 設計: docs/design/comment-ashi-rank/db-draft.md の段1。
 */
import crypto from "node:crypto";
import { VENUE_YOSOU_STATUSES } from "./venueYosouPageParser.js";

export const COMMENT_RANK_VENUES = Object.freeze({ tokuyama: 18, mikuni: 10 });
export const MAX_COMMENT_CHARS = 1000;

export const sha256Hex = (text) => crypto.createHash("sha256").update(text, "utf8").digest("hex");

const keyOf = (r) => `${r.venue_code}/${r.racer_id}/${r.comment_date}`;

/** 1艇から文の候補（文の日付と本文）を出す */
function textsOf(venueCode, pageDate, boat) {
  if (venueCode === COMMENT_RANK_VENUES.tokuyama) return boat.comment ? [{ date: pageDate, text: boat.comment }] : [];
  if (venueCode === COMMENT_RANK_VENUES.mikuni) return (boat.history ?? []).filter((h) => h.text);
  throw new Error(`コメント順位の対象でない場: ${venueCode}`);
}

/**
 * @param {{ venueCode: number, pageDate: string, pages: { race: number, url: string, parsed: { status: string, boats: object[], anomalies: string[] } }[] }} p
 * @returns {{ rows: object[], anomalies: string[], conflicts: number }}
 */
export function buildRawRows({ venueCode, pageDate, pages }) {
  const anomalies = [];
  const byKey = new Map();
  let conflicts = 0;
  for (const page of [...pages].sort((a, b) => a.race - b.race)) {
    const { status, boats, anomalies: pageAnomalies } = page.parsed;
    if (status === VENUE_YOSOU_STATUSES.noData) continue;
    if (status !== VENUE_YOSOU_STATUSES.ok) {
      anomalies.push(`${page.race}R: ${pageAnomalies.join(" / ") || status}`);
      continue;
    }
    for (const boat of boats) {
      for (const { date, text } of textsOf(venueCode, pageDate, boat)) {
        if (text.length > MAX_COMMENT_CHARS) {
          anomalies.push(`${page.race}R ${boat.boat}号艇: 文が ${MAX_COMMENT_CHARS} 字を超える`);
          continue;
        }
        const row = {
          venue_code: venueCode,
          racer_id: Number(boat.racerId),
          comment_date: date,
          text_sha256: sha256Hex(text),
          comment_text: text,
          source_url: page.url,
        };
        const prev = byKey.get(keyOf(row));
        if (!prev) byKey.set(keyOf(row), row);
        else if (prev.text_sha256 !== row.text_sha256) conflicts += 1;
      }
    }
  }
  return { rows: [...byKey.values()], anomalies, conflicts };
}

/**
 * 既存の版と取ってきた行から、書く物を決める。新しい sha256 は挿入、前に見た sha256 が今の最新でなければ戻り
 * （became_latest_at の更新）、今の最新と同じなら書かない。
 * @param {{ venue_code: number, racer_id: number, comment_date: string, text_sha256: string, became_latest_at: string }[]} existing
 * @param {object[]} rows buildRawRows の rows（鍵ごとに1件）
 * @returns {{ inserts: object[], returns: { venue_code: number, racer_id: number, comment_date: string, text_sha256: string }[] }}
 */
export function planRawWrites(existing, rows) {
  const versions = new Map();
  for (const e of existing) {
    const k = keyOf(e);
    if (!versions.has(k)) versions.set(k, []);
    versions.get(k).push(e);
  }
  const inserts = [];
  const returns = [];
  for (const row of rows) {
    const vs = versions.get(keyOf(row)) ?? [];
    if (!vs.some((v) => v.text_sha256 === row.text_sha256)) {
      inserts.push(row);
      continue;
    }
    const latest = vs.reduce((a, b) => (Date.parse(b.became_latest_at) > Date.parse(a.became_latest_at) ? b : a));
    if (latest.text_sha256 !== row.text_sha256) {
      const { venue_code, racer_id, comment_date, text_sha256 } = row;
      returns.push({ venue_code, racer_id, comment_date, text_sha256 });
    }
  }
  return { inserts, returns };
}
