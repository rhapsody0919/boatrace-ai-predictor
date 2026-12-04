// 潮位（気象庁の推算）の検証の共通の部品（data-gaps plan.md §3.3、J2）。DB に繋がない
// 会場と地点の対応・潮位表の1行の読み・締切の時刻の潮位と位相・写しの日の読み。判定は tide-check-review.mjs（data-scientist の審査、2026-12-04）
// 最初の版の台本（素の差と「レース番号×四半期」の層の差を出す）は、審査の後の判定に置き換えたので外した。素の差の数字は読み物 tide-effect.md に残す
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/** 会場 → 推算の地点（plan.md §5）。sub は代用の地点 */
export const VENUE_STATION = {
  3: { st: "TK" }, 4: { st: "TK" }, 6: { st: "MI" }, 14: { st: "KM", sub: true }, 15: { st: "TX" }, 16: { st: "J8" },
  17: { st: "Q8" }, 18: { st: "QA" }, 19: { st: "CF" }, 20: { st: "N0", sub: true }, 22: { st: "QF" }, 24: { st: "NS", sub: true },
};
export const FROM = "2020-02-01";
export const TO = "2025-12-03"; // kb の期間の終わり（含まない）
export const SPLIT = "2023-01-01"; // 前後の期間の境
export const EXTREME_MIN = 30; // 満潮・干潮の前後この分は high・low（目安、根拠なし）

/** 潮位表の1行（readme: 1〜72桁 毎時、73〜78 年月日、79〜80 地点、81〜108 満潮 時刻4桁＋潮位3桁×4、109〜136 干潮） */
export function parseTideLine(line) {
  const hourly = Array.from({ length: 24 }, (_, h) => Number(line.slice(h * 3, h * 3 + 3)));
  const ymd = line.slice(72, 78).replace(/ /g, "0");
  const date = `20${ymd.slice(0, 2)}-${ymd.slice(2, 4)}-${ymd.slice(4, 6)}`;
  const ext = (from) => Array.from({ length: 4 }, (_, i) => line.slice(from + i * 7, from + i * 7 + 4))
    .filter((t) => t.trim() !== "9999" && t.trim() !== "")
    .map((t) => Number(t.slice(0, 2).trim()) * 60 + Number(t.slice(2, 4)));
  return { date, station: line.slice(78, 80), hourly, highs: ext(80), lows: ext(108) };
}

/** 締切の分（0〜1439）での潮位（毎時の値を直線で補う）と位相 */
export function tideAt(day, next, minute) {
  const h = Math.floor(minute / 60);
  const a = day.hourly[h];
  const b = h < 23 ? day.hourly[h + 1] : next?.hourly[0];
  if (b == null || Number.isNaN(a) || Number.isNaN(b)) return null;
  const cm = a + ((b - a) * (minute - h * 60)) / 60;
  const near = (ts) => ts.some((t) => Math.abs(t - minute) <= EXTREME_MIN);
  let phase;
  if (near(day.highs)) phase = "high";
  else if (near(day.lows)) phase = "low";
  else phase = b > a ? "rising" : "falling";
  return { cm, phase };
}


/** 写しの日の json を、期間 [FROM, TO) の分だけ順に読む（tide-check-review.mjs も使う） */
export function* readDays(archive) {
  for (const m of fs.readdirSync(archive).sort()) {
    const dir = path.join(archive, m);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir).sort().filter((x) => x.endsWith(".json.gz"))) {
      const day = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f))));
      if (day.date >= FROM && day.date < TO) yield day;
    }
  }
}
