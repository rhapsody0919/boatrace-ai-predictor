/**
 * 再訪の基準値（戦略4、docs/proposal/pv-goal-strategy-2026-11.md の4）の取得の部品。google-detail-collect.js が毎朝使う。
 * visit_day（src/utils/analytics.js。端末ごとに JST の1日1回）の数を、カスタム ディメンション customEvent:active_days_7d
 * （今日を含む直近7日に来た日数、1〜7）別に日ごとに取る。eventCount は「その日に来た端末の数」、totalUsers は GA4 の人数。
 *
 * - 登録の確かめ: 2026-11-29 に getMetadata で customEvent:active_days_7d がプロパティにあること、値が 2026-11-22（visit_day の送り始め）から入っていることを確かめた
 * - 読み方の注意: 端末の記録は 2026-11-22 から始まるので、直近7日の数が切れずに揃うのは 2026-11-28（JST）以降の日（FULL_FROM）。それより前の日は 7 に届かない
 * - 保存: 日付の置き場の ga4_visit_day.json と、台帳（設定の visitDayLedger。~/.config/ryujin/private/ の下を指す）。
 *   台帳は日ごとに置き換える（同じ日を取り直すと、その日の行を新しい取得で差し替える）ので、再実行で二重にならない
 * 実数は repo に入れない。GA4 のプロパティの時間帯は Asia/Tokyo（2026-11-29 の runReport の metadata）
 */
import fs from "node:fs";
import path from "node:path";

export const VISIT_DAY = Object.freeze({ dimension: "customEvent:active_days_7d", startDate: "2026-11-22", fullFrom: "2026-11-28" });

/** runReport の要求（visit_day だけ、[date, active_days_7d]） */
export function visitDayQuery() {
  return {
    dimensions: ["date", VISIT_DAY.dimension],
    metrics: ["eventCount", "totalUsers"],
    dimensionFilter: { filter: { fieldName: "eventName", stringFilter: { matchType: "EXACT", value: "visit_day" } } },
  };
}

/** 取得の窓。始まりは visit_day の送り始めより前にしない。末日が始まりより前なら null（取る日が無い） */
export function visitDayWindow(startDate, endDate) {
  const from = startDate < VISIT_DAY.startDate ? VISIT_DAY.startDate : startDate;
  return from > endDate ? null : { name: "visit_day", startDate: from, endDate };
}

/** GA4 の行（flattenGa4Rows の形）を台帳の行に。日付は YYYY-MM-DD、active_days_7d は数（"(not set)" は null のまま残す） */
export function toVisitDayRows(rows) {
  return rows.map((r) => {
    const date = /^\d{8}$/.test(r.date) ? `${r.date.slice(0, 4)}-${r.date.slice(4, 6)}-${r.date.slice(6)}` : r.date;
    const n = Number(r[VISIT_DAY.dimension]);
    return {
      date,
      active_days_7d: Number.isInteger(n) && n >= 1 && n <= 7 ? n : null,
      devices: r.eventCount,
      users: r.totalUsers,
      full_7d: date >= VISIT_DAY.fullFrom,
    };
  });
}

/**
 * 台帳に重ねる。取得の窓の日（window の両端を含む）の行は全部消して新しい行に置き換え、窓の外の日は残す。
 * 日付・active_days_7d の順に並べる
 */
export function mergeLedger(prevRows, freshRows, window) {
  const inWindow = (r) => r.date >= window.startDate && r.date <= window.endDate;
  const key = (r) => `${r.date} ${String(r.active_days_7d ?? 99).padStart(2, "0")}`;
  return [...prevRows.filter((r) => !inWindow(r)), ...freshRows].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

/** 台帳のファイルを読み、重ねて書く（無ければ作る）。書いた行の数を返す */
export function writeLedger(file, freshRows, window, now) {
  const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).rows : [];
  const rows = mergeLedger(prev, freshRows, window);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const meta = { updated_at: now.toISOString(), dimension: VISIT_DAY.dimension, full_from: VISIT_DAY.fullFrom, note: "devices は visit_day の数（端末×JST の日）。users は GA4 の totalUsers" };
  fs.writeFileSync(file, `${JSON.stringify({ meta, rows }, null, 2)}\n`);
  return rows.length;
}

/**
 * 価値の指標「再来の端末（日）」（OD-01、2026-12-02 オーナー承認）: その日に来た端末（visit_day）のうち active_days_7d が2以上の数。
 * 台帳の行から日ごとに。active_days_7d が "(not set)"（null）の端末は再来に数えず unknown_devices に出す。
 * full_7d が false の日（FULL_FROM より前）は直近7日が切れているので小さく出る（比べない）
 */
export function returningDevicesByDay(rows) {
  const byDate = new Map();
  for (const r of rows) {
    const d = byDate.get(r.date) ?? { date: r.date, returning_devices: 0, devices: 0, unknown_devices: 0, full_7d: r.full_7d };
    d.devices += r.devices;
    if (r.active_days_7d === null) d.unknown_devices += r.devices;
    else if (r.active_days_7d >= 2) d.returning_devices += r.devices;
    byDate.set(r.date, d);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}
