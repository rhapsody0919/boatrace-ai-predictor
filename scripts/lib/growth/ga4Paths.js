/**
 * 入口からの動き（検索で来た人がどの型のページへ移るか）の GA4 の要求と、行をページの型に畳む純関数
 * （google-detail-collect.js が ga4_paths.json に書く。設計 measurement-planner 2026-12-23、オーナー 2026-12-23「実装まで進めて」）。
 *
 * 取り方: moves は [date, landingPage, pageReferrer, pagePath, channel, newVsReturning] の PV、landings は [date, landingPage, channel] の
 *   sessions・engagedSessions・PV。SPA の2ページ目から page_referrer に前のページが入る（#935、2026-09-29〜）ので 2026-10-01 から取る。
 * 畳み方: 生の URL は保存せず、ga4Daily.js の PAGE_TYPES の型（当たらなければ「その他」）にする。pageReferrer は自分の host なら
 *   パスの型、ほかは「外」。"(not set)"（空を含む）と "(other)" は型にせずそのまま残す。同じ型の中の移り（レース詳細→レース詳細 等）は
 *   前と今が同じ型の行として残り、meta.same_type_views に合計を出す（別の型への移りと混ぜて読まない）。
 * 読み方: Cookie に同意した人だけ。人数の指標は取らない（dims ごとに足せない）。数字は手元のファイルだけに出す。
 * 検証: scripts/maintenance/verify-ga4-paths.js
 */
import { ga4PvBreaksWithin } from "../ga4MeasurementBreaks.js";
import { ga4Date, pageTypeOf } from "./ga4Daily.js";

export const PATHS_FROM = "2026-10-01";
export const OUTSIDE = "外";
export const REST = "その他";
export const NOT_SET = "(not set)";
export const OTHER_ROW = "(other)";

const DAY = 86400000;
const isDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(`${d}T00:00:00Z`));
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const bare = (host) => host.replace(/^www\./, "");

/** runReport の要求（moves・landings）。どちらも hostName で絞る（Preview 等の別の host を除く） */
export function ga4PathsQueries(host) {
  const dimensionFilter = { filter: { fieldName: "hostName", stringFilter: { matchType: "EXACT", value: host } } };
  return {
    moves: { dimensions: ["date", "landingPage", "pageReferrer", "pagePath", "sessionDefaultChannelGroup", "newVsReturning"], metrics: ["screenPageViews"], dimensionFilter },
    landings: { dimensions: ["date", "landingPage", "sessionDefaultChannelGroup"], metrics: ["sessions", "engagedSessions", "screenPageViews"], dimensionFilter },
  };
}

/** from〜to（両端を含む）を days 日ずつの窓に（生の URL の行が多いので、分けて取ってその場で畳む） */
export function pathsChunks(from, to, days = 7) {
  if (!isDate(from) || !isDate(to)) throw new Error(`入口からの動きの窓は YYYY-MM-DD: ${from}〜${to}`);
  if (from > to) throw new Error(`入口からの動きの窓の頭 ${from} が末日 ${to} より後`);
  const end = Date.parse(`${to}T00:00:00Z`);
  const out = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= end; t += days * DAY)
    out.push({ name: `paths ${iso(t)}`, startDate: iso(t), endDate: iso(Math.min(t + (days - 1) * DAY, end)) });
  return out;
}

/** パス（landingPage・pagePath）の型。クエリと # は見ない */
export function typeOfPath(value) {
  if (value === "" || value === NOT_SET) return NOT_SET;
  if (value === OTHER_ROW) return OTHER_ROW;
  return pageTypeOf(value.split(/[?#]/)[0]) ?? REST;
}

/** pageReferrer の型。自分の host（www の有無は同じ扱い）ならパスの型、ほかの host・URL として読めない物は「外」 */
export function typeOfReferrer(value, host) {
  if (value === "" || value === NOT_SET) return NOT_SET;
  if (value === OTHER_ROW) return OTHER_ROW;
  let url;
  try {
    url = new URL(value);
  } catch {
    return OUTSIDE; // URL でない値は自分のページと言えないので外に数える
  }
  return bare(url.hostname) === bare(host) ? typeOfPath(url.pathname) : OUTSIDE;
}

const SHAPES = {
  moves: {
    dims: ["date", "landingPage", "pageReferrer", "pagePath", "sessionDefaultChannelGroup", "newVsReturning"],
    metrics: { screenPageViews: "views" },
    key: (r, host) => ({ date: ga4Date(r.date), landing_type: typeOfPath(r.landingPage), prev_type: typeOfReferrer(r.pageReferrer, host), page_type: typeOfPath(r.pagePath), channel: r.sessionDefaultChannelGroup, new_vs_returning: r.newVsReturning || NOT_SET }),
  },
  landings: {
    dims: ["date", "landingPage", "sessionDefaultChannelGroup"],
    metrics: { sessions: "sessions", engagedSessions: "engaged_sessions", screenPageViews: "views" },
    key: (r) => ({ date: ga4Date(r.date), landing_type: typeOfPath(r.landingPage), channel: r.sessionDefaultChannelGroup }),
  },
};

/** 畳んだ行を同じキーで足す（[キーの JSON, 行] の Map） */
function sumByKey(rows, metricNames) {
  const out = new Map();
  for (const { key, values } of rows) {
    const id = JSON.stringify(key);
    const cur = out.get(id) ?? { ...key, ...Object.fromEntries(metricNames.map((m) => [m, 0])) };
    for (const m of metricNames) cur[m] += values[m];
    out.set(id, cur);
  }
  return out;
}

/** 1つの窓の flattenGa4Rows の行を型に畳む。応答の形が違えば投げる（黙って空・0 にしない） */
export function foldPart(name, rows, host) {
  const shape = SHAPES[name];
  if (!shape) throw new Error(`入口からの動き: 知らない要求 ${name}`);
  if (!Array.isArray(rows)) throw new Error(`入口からの動き ${name}: 行が配列でない（GA4 の応答の形が想定と違う）`);
  const keyed = rows.map((r) => {
    for (const d of shape.dims) if (typeof r?.[d] !== "string") throw new Error(`入口からの動き ${name}: 行に ${d} が無い（GA4 の応答の形が想定と違う）`);
    for (const m of Object.keys(shape.metrics)) if (!Number.isFinite(r[m]) || r[m] < 0) throw new Error(`入口からの動き ${name}: ${m} が数でない（${r[m]}）`);
    return { key: shape.key(r, host), values: Object.fromEntries(Object.entries(shape.metrics).map(([src, dst]) => [dst, r[src]])) };
  });
  return { name, raw_rows: rows.length, other_rows: rows.filter((r) => shape.dims.some((d) => r[d] === OTHER_ROW)).length, rows: [...sumByKey(keyed, Object.values(shape.metrics)).values()] };
}

/** 応答の metadata の印。1つでも立てば true、metadata の無い応答が混じれば分からないので null（false と書かない） */
function flag(metadatas, pick) {
  if (metadatas.length === 0 || metadatas.some((m) => m === null || typeof m !== "object")) return null;
  return metadatas.some((m) => Boolean(pick(m)));
}

/** foldPart の結果（窓×要求）を1つのファイルの中身に。moves が0行なら投げる（取れていないのに空のファイルを書かない） */
export function buildPaths(parts, { from, to, host, property, collectedAt, metadatas }) {
  if (!isDate(from) || !isDate(to) || !host || !property || !collectedAt || !Array.isArray(metadatas))
    throw new Error("入口からの動き: meta に要る値（from・to・host・property・collectedAt・metadatas）が欠けている");
  const of = (name) => parts.filter((p) => p.name === name);
  const total = (name, field) => of(name).reduce((n, p) => n + p[field], 0);
  const merged = (name) => {
    const names = Object.values(SHAPES[name].metrics);
    const rows = of(name).flatMap((p) => p.rows.map((r) => ({ key: Object.fromEntries(Object.entries(r).filter(([k]) => !names.includes(k))), values: r })));
    return [...sumByKey(rows, names).entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, r]) => r);
  };
  if (total("moves", "raw_rows") === 0) throw new Error(`入口からの動き: ${from}〜${to} の moves が0行（host ${host} の絞り・dims の組を確かめる）`);
  const rows = merged("moves");
  const typed = (t) => ![OUTSIDE, NOT_SET, OTHER_ROW].includes(t);
  const meta = {
    from,
    to,
    collected_at: collectedAt,
    property,
    host,
    measurement_breaks: ga4PvBreaksWithin(from, to).map((b) => b.date),
    subject_to_thresholding: flag(metadatas, (m) => m.subjectToThresholding),
    sampled: flag(metadatas, (m) => (m.samplingMetadatas ?? []).length > 0),
    data_loss_from_other_row: flag(metadatas, (m) => m.dataLossFromOtherRow),
    other_rows: { moves: total("moves", "other_rows"), landings: total("landings", "other_rows") },
    raw_rows: { moves: total("moves", "raw_rows"), landings: total("landings", "raw_rows") },
    same_type_views: rows.filter((r) => typed(r.prev_type) && r.prev_type === r.page_type).reduce((n, r) => n + r.views, 0),
    note: "Cookie に同意した人だけ。engaged でない訪問は1ページ離脱の下限。同じ型の移り（prev_type＝page_type）は別の型への移りと分けて読む",
  };
  return { meta, rows, landing_rows: merged("landings") };
}
