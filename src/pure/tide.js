/**
 * 気象庁の潮位表（推算）の読みと、締切の時刻の潮位・位相（docs/design/data-gaps/db-draft.md §2）。
 * 取得の Cron（tide_station_daily に書く）・facts の書き手・出走表と直前情報の画面が、同じこの関数を使う。
 * 規則を変えたら RACE_FACTS_RULE_VERSION を上げる（上げないと facts が作り直されず、画面と黙ってずれる）。
 * 値だけを返し、効き目の判定は持たない（効き目は江戸川のまくりだけが検証を通った、analysis/tide-auc.md）。
 *
 * 潮位表の1行（気象庁の readme）: 1〜72桁が毎時（0〜23時）の3桁の cm、73〜78桁が年月日（YYMMDD、空白詰め）、79〜80桁が地点記号、
 * 81〜108桁が満潮の時刻（4桁）と潮位（3桁）×4、109〜136桁が干潮の同じ形×4。予測されない回は 9999／999
 */

export const TIDE_PHASES = Object.freeze(["rising", "falling", "high", "low"]);
/** 満潮・干潮の前後この分は high・low（検証の値。画面の境としては根拠なし、モックで決める） */
export const EXTREME_MINUTES = 30;
const LINE_LENGTH = 136;

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2).trim()) * 60 + Number(hhmm.slice(2, 4));

function extremes(line, from) {
  const out = [];
  for (let i = 0; i < 4; i += 1) {
    const t = line.slice(from + i * 7, from + i * 7 + 4);
    if (t.trim() === "9999" || t.trim() === "") continue;
    out.push({ minute: toMinutes(t), cm: Number(line.slice(from + i * 7 + 4, from + i * 7 + 7)) });
  }
  return out;
}

/**
 * 潮位表の1行を読む。書式が違えば throw（構造の変更とみなし、何も書かない）
 * @param {string} line
 * @returns {{ date: string, station: string, hourly: number[], highs: {minute: number, cm: number}[], lows: {minute: number, cm: number}[] }}
 */
export function parseTideLine(line) {
  if (line.length < LINE_LENGTH) throw new Error(`潮位表の行が短い（${line.length}桁）`);
  const hourly = Array.from({ length: 24 }, (_, h) => line.slice(h * 3, h * 3 + 3));
  if (hourly.some((v) => v.trim() === "" || v.trim() === "999" || !/^-?\d+$/.test(v.trim()))) throw new Error(`毎時の潮位が欠けている: ${line.slice(72, 80)}`);
  const ymd = line.slice(72, 78).replace(/ /g, "0");
  const station = line.slice(78, 80);
  if (!/^\d{6}$/.test(ymd) || !/^[A-Z0-9]{2}$/.test(station)) throw new Error(`年月日・地点の書式が違う: ${line.slice(72, 80)}`);
  return {
    date: `20${ymd.slice(0, 2)}-${ymd.slice(2, 4)}-${ymd.slice(4, 6)}`,
    station,
    hourly: hourly.map((v) => Number(v)),
    highs: extremes(line, 80),
    lows: extremes(line, 108),
  };
}

/**
 * 締切の時刻の潮位（毎時の値を直線で補う）と位相。23時台は翌日の0時の値が要り、翌日が無ければ null
 * @param {{ hourly: number[], highs: {minute: number}[], lows: {minute: number}[] }} day その日の行
 * @param {{ hourly: number[] }|null|undefined} nextDay 翌日の行
 * @param {number} minute 締切の分（0〜1439）
 * @returns {{ cm: number, phase: string }|null}
 */
export function tideAtMinute(day, nextDay, minute) {
  if (!day || !(minute >= 0 && minute < 1440)) return null;
  const h = Math.floor(minute / 60);
  const a = day.hourly[h];
  const b = h < 23 ? day.hourly[h + 1] : nextDay?.hourly?.[0];
  if (a == null || b == null) return null;
  const cm = a + ((b - a) * (minute - h * 60)) / 60;
  const near = (xs) => xs.some((x) => Math.abs(x.minute - minute) <= EXTREME_MINUTES);
  if (near(day.highs)) return { cm, phase: "high" };
  if (near(day.lows)) return { cm, phase: "low" };
  return { cm, phase: b > a ? "rising" : "falling" };
}

const hms = (minute) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}:00`;
const minuteOf = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };

/** 読んだ1行 → tide_station_daily の行（time[] は PostgREST が返す "HH:MM:SS" の形で送る） */
export function toStationDailyRow(parsed) {
  return {
    station_code: parsed.station,
    tide_date: parsed.date,
    hourly_cm: parsed.hourly,
    high_times: parsed.highs.map((x) => hms(x.minute)),
    high_cm: parsed.highs.map((x) => x.cm),
    low_times: parsed.lows.map((x) => hms(x.minute)),
    low_cm: parsed.lows.map((x) => x.cm),
    source: "jma_suisan",
  };
}

/** tide_station_daily の行 → tideAtMinute の入力の形 */
export function fromStationDailyRow(row) {
  if (!row) return null;
  return {
    hourly: row.hourly_cm,
    highs: (row.high_times ?? []).map((t, i) => ({ minute: minuteOf(t), cm: row.high_cm?.[i] ?? null })),
    lows: (row.low_times ?? []).map((t, i) => ({ minute: minuteOf(t), cm: row.low_cm?.[i] ?? null })),
  };
}
