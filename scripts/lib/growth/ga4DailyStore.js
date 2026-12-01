/**
 * GA4 の日別（チャネル別の PV・sessions・ユーザー、ページの型ごとの PV、google の自然検索の着地）を growth_ga4_daily の行にする
 * （PV の日次の取り込み。設計 docs/design/ga4-daily/db-draft.md）。
 *
 * 要求の型と正規表現は ga4Daily.js（手元の ga4_daily.json と同じ物差し）をそのまま使い、ここではチャネルの全指標と
 * サイトの合計（ユーザー数はチャネルの和にならない）を足すだけ。公開のリポジトリの Actions で動くので、
 * ログに出してよいのは日付・系列の数・行数だけ（数字の値は出さない）。
 */
import { diffRows } from "../unchangedRows.js";
import { PAGE_TYPES, ga4Date, ga4DailyQueries } from "./ga4Daily.js";
import { chunk, safeError } from "./gscDaily.js";

export const TABLE = "growth_ga4_daily";
export const KEY_COLUMNS = ["date", "series", "channel"];
const METRIC_COLUMNS = { screenPageViews: "page_views", sessions: "sessions", activeUsers: "active_users", newUsers: "new_users" };
const ALL_METRICS = Object.keys(METRIC_COLUMNS);
// 日付だけで取る系列の channel の値（主キーに NULL を置かない）
export const NO_CHANNEL = "(all)";
export const OTHER_TYPE = "その他";
// 毎回取り直す窓（GA4 の相対の日付。プロパティの時間帯で数えるので、時間帯をここに書かない）。
// 7日は目安・根拠なし。GA4 は処理に24〜48時間かかり、その間の日の値が動く
export const DAILY_WINDOW = Object.freeze({ from: "7daysAgo", to: "yesterday" });
/** runReport の要求の一覧。ga4DailyQueries に、サイトの合計（date）とチャネル別（date × channel）の4指標を足す */
export function storeQueries(host) {
  const hostOnly = { filter: { fieldName: "hostName", stringFilter: { matchType: "EXACT", value: host } } };
  return [
    { name: "site", dimensions: ["date"], metrics: ALL_METRICS, dimensionFilter: hostOnly },
    { name: "channel", dimensions: ["date", "sessionDefaultChannelGroup"], metrics: ALL_METRICS, dimensionFilter: hostOnly },
    ...ga4DailyQueries(host),
  ];
}

/** 行に出てきた日付（古い順）。GA4 が何も返さない日は書きも消しもしない */
export const datesOf = (rows) => [...new Set(rows.map((r) => r.date))].sort();

/** runReport の応答の行を表の行にする。列の集合を全行で同じにする（バルク upsert で欠けた列を NULL で上書きしない） */
export function toRows(query, apiRows, fetchedAt) {
  return apiRows.map((r) => {
    const dims = r.dimensionValues.map((d) => d.value);
    const metric = (name) => {
      const i = query.metrics.indexOf(name);
      if (i < 0) return null;
      const v = Number(r.metricValues[i]?.value);
      // 欠けた値を黙って NULL（JSON の NaN）にしない
      if (!Number.isFinite(v)) throw new Error(`GA4 の ${query.name} の ${name} が数でない`);
      return Math.round(v);
    };
    return {
      date: ga4Date(dims[0]),
      series: query.name,
      channel: query.dimensions.length > 1 ? dims[1] : NO_CHANNEL,
      ...Object.fromEntries(ALL_METRICS.map((m) => [METRIC_COLUMNS[m], metric(m)])),
      fetched_at: fetchedAt,
    };
  });
}

/**
 * ja の「その他」の PV（date × channel）＝ pv_total − ja 以外 − 6つの型。型の正規表現は互いに重ならない。
 * 負になった組（GA4 の閾値の処理等）は作らず、その数を返す（ログに組の数だけ出す）
 */
export function otherRows(rows, fetchedAt) {
  const key = (r) => `${r.date}\u0000${r.channel}`;
  const sub = new Map();
  for (const r of rows) {
    if (r.series === "pv_non_ja" || PAGE_TYPES.some((t) => r.series === `pv:${t.name}`)) {
      sub.set(key(r), (sub.get(key(r)) ?? 0) + r.page_views);
    }
  }
  const out = [];
  let negative = 0;
  for (const r of rows.filter((x) => x.series === "pv_total")) {
    const v = r.page_views - (sub.get(key(r)) ?? 0);
    if (v < 0) negative += 1;
    else if (v > 0) out.push({ ...r, series: `pv:${OTHER_TYPE}`, sessions: null, active_users: null, new_users: null, page_views: v, fetched_at: fetchedAt });
  }
  return { rows: out, negative };
}

const keyOf = (r) => JSON.stringify(KEY_COLUMNS.map((c) => r[c]));

/**
 * 1日ぶんの書き込みの計画。変わらない行は書かない。サイトの合計の行があった日（GA4 が処理済みの日）だけ、
 * 今回の取得に無い既存の行を消す（ある経路の値が消えた日に古い値を残さない）。
 * 消すのは、今回の範囲で1行以上返した系列（seriesSeen）の行だけ。成功して空で返った要求（絞りの誤り等）の系列を消さない
 */
export function planDay(existingRows, incomingRows, seriesSeen) {
  const { toWrite, stats } = diffRows(existingRows, incomingRows, { keyColumns: KEY_COLUMNS, ignoreColumns: ["fetched_at"] });
  const keys = new Set(incomingRows.map(keyOf));
  const complete = incomingRows.some((r) => r.series === "site");
  const stale = complete
    ? existingRows.filter((r) => seriesSeen.has(r.series) && !keys.has(keyOf(r))).map((r) => Object.fromEntries(KEY_COLUMNS.map((c) => [c, r[c]])))
    : [];
  return { toWrite, stale, unchanged: stats.unchanged };
}

/** 範囲の全系列を取る（1系列1要求、日付を次元に持つので窓の全日が1回で返る）。ページングで上限に切られない */
export async function fetchRange(analyticsData, propertyId, host, from, to, fetchedAt) {
  const rows = [];
  for (const query of storeQueries(host)) {
    const got = [];
    for (;;) {
      const res = await analyticsData.properties.runReport({
        property: `properties/${propertyId}`,
        requestBody: {
          dateRanges: [{ startDate: from, endDate: to }],
          dimensions: query.dimensions.map((name) => ({ name })),
          metrics: query.metrics.map((name) => ({ name })),
          dimensionFilter: query.dimensionFilter,
          limit: 100000,
          offset: got.length,
        },
      });
      const batch = res.data.rows ?? [];
      got.push(...batch);
      if (batch.length === 0 || got.length >= Number(res.data.rowCount ?? 0)) break;
    }
    rows.push(...toRows(query, got, fetchedAt));
  }
  const other = otherRows(rows, fetchedAt);
  return { rows: [...rows, ...other.rows], negativeOther: other.negative };
}

/** 範囲の行を日ごとに書く。日ごとの行数・書いた数だけをログに出す */
export async function writeRange({ readExisting, upsert, deleteRows }, dates, rows, log) {
  const byDate = Map.groupBy(rows, (r) => r.date);
  const seriesSeen = new Set(rows.map((r) => r.series));
  const written = [];
  for (const date of dates) {
    const incoming = byDate.get(date) ?? [];
    const plan = planDay(await readExisting(date), incoming, seriesSeen);
    await upsert(date, plan.toWrite);
    if (plan.stale.length > 0) await deleteRows(date, plan.stale);
    log(`${date}: ${incoming.length}行（書いた${plan.toWrite.length}・変更なし${plan.unchanged}・消した${plan.stale.length}）`);
    if (incoming.length > 0) written.push(date);
  }
  return written;
}

/** growth_ga4_daily への口。db は supabase-js の client。1日は約100行なので読みは1000行の .range() の輪で足りる */
export function dbDeps(db) {
  return {
    async readExisting(date) {
      const out = [];
      for (;;) {
        const { data, error } = await db
          .from(TABLE)
          .select("date,series,channel,page_views,sessions,active_users,new_users")
          .eq("date", date)
          .order("series")
          .order("channel")
          .range(out.length, out.length + 999);
        if (error) throw new Error(`既存の行の読みの失敗（${date}）: ${safeError(error)}`);
        out.push(...data);
        if (data.length < 1000) return out;
      }
    },
    async upsert(date, rows) {
      for (const part of chunk(rows, 1000)) {
        const { error } = await db.from(TABLE).upsert(part, { onConflict: KEY_COLUMNS.join(",") });
        if (error) throw new Error(`upsert の失敗（${date}）: ${safeError(error)}`);
      }
    },
    async deleteRows(date, keys) {
      for (const k of keys) {
        const { error } = await db.from(TABLE).delete().eq("date", k.date).eq("series", k.series).eq("channel", k.channel);
        if (error) throw new Error(`古い行の削除の失敗（${date}）: ${safeError(error)}`);
      }
    },
  };
}
