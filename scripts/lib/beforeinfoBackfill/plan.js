/**
 * 直前情報（beforeinfo）の過去分の取り込み（段3）の判断を決める純関数（DB・取得先に接続しない）。
 * 設計: docs/design/past-data-backfill/beforeinfo-backfill.md §4〜§6。ADR-0101 の追記 2026-12-08。
 * 夜の窓・段・今夜の残り・まるごと空・失敗の続きは段1（oritenBackfillPlan.js）の関数に、この policy を渡して使う。
 */
import { createHash } from "node:crypto";
import { KB_FIRST_DATE, KB_LAST_DATE } from "../kbArchiveBoundary.js";

export const BEFOREINFO_BACKFILL_SOURCE = "beforeinfo";
export const BEFOREINFO_BLOCK_PATH = "/owpc/pc/race/beforeinfo";

/** 値は全て目安（根拠なし）。段1（ORITEN_BACKFILL_POLICY）と同じ名で持ち、段1の関数がそのまま読める */
export const BEFOREINFO_BACKFILL_POLICY = Object.freeze({
  // JST 22:00〜00:55（2026-12-09 オーナー「推奨通りでよい」: 01:00〜04:50 は段4・段2a に渡す。ADR-0101 の追記 2026-12-09。段4・段2a が済んだら
  // 04:50 に戻す PR を出す）。元は 22:00〜04:50（案B、オーナー 2026-12-08）で、05:00 の races_init・05:30 の motor_pretest の前に終える。22:00 の point_rank・
  // 22:30 の race_notices は重なるが、本番の1分の最大（22時台22・23時台25、2026-12 の fetch_counts_minute）と過去分の30を足して目安60の内。
  // racer_profiles の朝（毎月2日、5・11月は9日・16日も、03:00〜05:50）は 03:00 で切る（profileMorningEndMin）
  windowStartMin: 22 * 60,
  windowEndMin: 55,
  profileMorningEndMin: 3 * 60,
  // 1夜の上限の段。null は窓で取れるだけ（120件×82起動≒9,800）。最初の 1,000 は 2026-10-26 の 403（1日1,874回の後）より下
  nightlyCaps: [1000, 3000, 6000, null],
  // 段ごとのリクエストの間隔（ms）。案B は全段2秒（約30件/分）
  intervalsMs: [2000, 2000, 2000, 2000],
  cleanNightsToStepUp: 2,
  perRunLimit: 120,
  runDeadlineSec: 240,
  maxAttempts: 3,
  emptyDayMinTargets: 24,
  emptyDaysToStop: 2,
  errorStreakToStop: 3,
  // 取る順は新しい日から（lastDate → firstDate）。研究の評価の 2024〜2025 と学びの 2022〜2023 が先にそろう（案B）
  firstDate: KB_FIRST_DATE,
  lastDate: KB_LAST_DATE,
  // V0 で落ちた列（本体の列名でなく kb_archive_extra の列名）。書かずに明示の NULL で書く（行ごとにキーの集合を変えない）
  nullColumns: [],
});

/** racer_profiles の朝か（JST の日付。毎月2日、5・11月は9日・16日も。vercel.json の racer_profiles の行） */
export function isProfileMorning(now) {
  const jst = new Date(now.getTime() + 9 * 3600000);
  const d = jst.getUTCDate();
  return d === 2 || ([5, 11].includes(jst.getUTCMonth() + 1) && (d === 9 || d === 16));
}

/** その起動の窓の policy（racer_profiles の朝は 03:00 で切る）。段1の nightWindow に渡す */
export function windowPolicyFor(now, policy = BEFOREINFO_BACKFILL_POLICY) {
  // 窓の終わりが 03:00 より前なら延ばさない（どちらも日をまたいだ朝の分なので小さい方）
  return isProfileMorning(now) ? { ...policy, windowEndMin: Math.min(policy.windowEndMin, policy.profileMorningEndMin) } : policy;
}

/** 今の段のリクエストの間隔 */
export const intervalOf = (ramp, policy = BEFOREINFO_BACKFILL_POLICY) => policy.intervalsMs[ramp?.stage ?? 0] ?? policy.intervalsMs[0];

/** race_id（YYYY-MM-DD-JJ-RR）の beforeinfo の URL（raceInfoFetch.js と同じ形） */
export function beforeinfoUrl(raceId) {
  const m = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})$/.exec(String(raceId));
  if (!m) throw new Error(`race_id の形式が不正です: ${raceId}`);
  const [, y, mo, d, jcd, rr] = m;
  return `https://www.boatrace.jp/owpc/pc/race/beforeinfo?rno=${Number(rr)}&jcd=${jcd}&hd=${y}${mo}${d}`;
}

/**
 * 1つのレースの応答をどう扱うか（設計 §4）。
 *   off        403（パスのブレーカーが開いた・素の 403）。ジョブ自身を off
 *   stop_night 429・503・ホストのブレーカー。台帳を変えず今夜を止める
 *   error      5xx・時間切れ。台帳を変えずこの起動を止める（続けば off）
 *   no_file    200 で艇が0（データの無いページ）。台帳を no_file にして続ける（起動を止めない。審査の P2-4）
 *   retry      200 だが艇が1〜5。台帳を retry（3回で failed）にして続ける
 *   done       書いて済み
 * @param {{status?: number|null, breakerKey?: string|null, timedOut?: boolean, boats?: number|null}} res
 */
export function classifyResponse({ status = null, breakerKey = null, timedOut = false, boats = null }) {
  if (breakerKey) return breakerKey.endsWith(BEFOREINFO_BLOCK_PATH) ? "off" : "stop_night";
  if (status === 403) return "off";
  if (status === 429 || status === 503) return "stop_night";
  if (timedOut || status !== 200) return "error";
  if (boats === 6) return "done";
  return boats === 0 ? "no_file" : "retry";
}

/** 台帳（backfill_progress）の1行。全ての行が同じ列を持つ */
export function nextProgressRow(prev, { raceId, decision, httpStatus, error = null, nowIso }, policy = BEFOREINFO_BACKFILL_POLICY) {
  if (!["done", "retry", "no_file"].includes(decision)) throw new Error(`台帳に書かない判断です: ${decision}`);
  const attempts = (prev?.attempts ?? 0) + 1;
  const status = decision !== "retry" ? decision : attempts >= policy.maxAttempts ? "failed" : "retry";
  return {
    source: BEFOREINFO_BACKFILL_SOURCE, unit_id: raceId, target_date: raceId.slice(0, 10), status, attempts,
    http_status: httpStatus, last_error: decision === "done" ? null : (error ?? `HTTP ${httpStatus}`),
    last_attempt_at: nowIso, updated_at: nowIso,
  };
}

/** 艇の値（exhibition_data の extended の列と同じ意味。preRaceRows.js の buildExhibitionRows） */
const boatValues = (b) => ({
  exhibition_course: b.exhibition_course,
  exhibition_start_timing: b.start_timing,
  exhibition_start_flag: b.start_flag,
  tilt: b.tilt,
  parts_changed: b.parts_changed.length > 0 ? [...b.parts_changed] : null,
  propeller_change: b.propeller_text,
  today_weight: b.weight_kg,
  adjustment_weight: b.adjustment_weight,
  is_absent: b.is_absent,
});

/** 解析した値のハッシュ（取り直したときに変わっていないかを見る。艇の順にそろえる） */
export function computeBeforeinfoHash(parsed) {
  const boats = [...parsed.boats].sort((a, b) => a.boat_number - b.boat_number)
    .map((b) => ({ boat_number: b.boat_number, racer_id: b.racer_id, exhibition_time: b.exhibition_time, ...boatValues(b) }));
  return createHash("sha256").update(JSON.stringify(boats)).digest("hex");
}

/**
 * kb の期間の kb_archive_extra の行（db-draft.md §3.2）。レースの行（boat 0、元の情報）と艇の行は列の集合が違うので別々に返す。
 * @param {ReturnType<import("../beforeInfoParser.js").parseBeforeInfoPage>} parsed
 * @param {{raceId: string, fetchedAt: string}} p
 */
export function buildKbExtraRows(parsed, { raceId, fetchedAt }, policy = BEFOREINFO_BACKFILL_POLICY) {
  const raceDate = String(raceId).slice(0, 10);
  beforeinfoUrl(raceId);
  if (raceDate > policy.lastDate) throw new Error(`kb の期間の外です（${raceId}、kb は ${policy.lastDate} まで）`);
  if (parsed.boats.length !== 6) throw new Error(`6艇を読めていません（${raceId}、${parsed.boats.length}艇）`);
  const base = { race_id: raceId, source: BEFOREINFO_BACKFILL_SOURCE, race_date: raceDate, fetched_at: fetchedAt };
  return {
    race: { ...base, boat_number: 0, content_hash: computeBeforeinfoHash(parsed), parser_version: parsed.parser_version },
    boats: parsed.boats.map((b) => ({
      ...base, boat_number: b.boat_number, ...boatValues(b), ...Object.fromEntries(policy.nullColumns.map((c) => [c, null])),
    })),
  };
}

/** V0（設計 §6）の線。値は目安（根拠なし）。段1の V0 と同じ線（300・99%） */
export const V0_POLICY = Object.freeze({
  fullFrom: "2026-10-01", // 本体の全列がそろう期間（2026-12-08 の claude_ro の月ごとの数）
  fullTo: "2026-11-30",
  fullPerDay: 5,
  stFrom: "2026-03-15", // 展示ST と展示タイムだけがそろう期間。4日に1日・1レース
  stEvery: 4,
  kbDays: ["11", "25"],
  kbPerDay: 2,
  minBoats: 300,
  passRate: 0.99,
  maxMismatches: 20,
  perRunLimit: 60,
  nightlyCap: 1000,
});

/** 並びから k 件を端から端まで均等に選ぶ（k=1 は真ん中） */
export function pickSpread(rows, k) {
  if (rows.length <= k) return [...rows];
  if (k === 1) return [rows[Math.floor(rows.length / 2)]];
  return Array.from({ length: k }, (_, i) => rows[Math.round((i * (rows.length - 1)) / (k - 1))]);
}

const addDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

/** (a) の抜き取りの日と1日のレースの数（古い順） */
export function v0StoredDays(p = V0_POLICY) {
  const out = [];
  for (let d = p.stFrom, i = 0; d < p.fullFrom; d = addDay(d), i++) if (i % p.stEvery === 0) out.push({ date: d, k: 1 });
  for (let d = p.fullFrom; d <= p.fullTo; d = addDay(d)) out.push({ date: d, k: p.fullPerDay });
  return out;
}

/** (b) の抜き取りの日（kb の期間に月に2日。古い順） */
export function v0KbDays(p = V0_POLICY, policy = BEFOREINFO_BACKFILL_POLICY) {
  const out = [];
  for (let m = policy.firstDate.slice(0, 7); m <= policy.lastDate.slice(0, 7); ) {
    for (const d of p.kbDays) if (`${m}-${d}` <= policy.lastDate) out.push({ date: `${m}-${d}`, k: p.kbPerDay });
    const [y, mo] = m.split("-").map(Number);
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  }
  return out;
}

const partsKey = (v) => (v && v.length ? [...v].sort().join("|") : null);
/** 本体の列 → 解析の値。nullMeaningful は「NULL が意味を持つ」列（本体の進入が入った艇だけで比べ、NULL 同士を一致に数える） */
export const V0_COLUMNS = Object.freeze([
  { col: "exhibition_time", now: (b) => b.exhibition_time },
  { col: "start_timing", now: (b) => b.start_timing },
  { col: "exhibition_course", now: (b) => b.exhibition_course },
  { col: "tilt", now: (b) => b.tilt },
  { col: "today_weight", now: (b) => b.weight_kg },
  { col: "adjustment_weight", now: (b) => b.adjustment_weight },
  { col: "start_flag", now: (b) => b.start_flag, nullMeaningful: true },
  { col: "propeller_change", now: (b) => b.propeller_text, nullMeaningful: true },
  { col: "parts_changed", now: (b) => partsKey(b.parts_changed), stored: (r) => partsKey(r.parts_changed), nullMeaningful: true },
  { col: "is_absent", now: (b) => b.is_absent, nullMeaningful: true },
]);

const same = (a, b) => (typeof a === "number" || typeof b === "number" ? Number(a) === Number(b) : a === b);

/** 1艇の1列の分け: match・mismatch・filled（保存 NULL・今は値）・lost（保存は値・今は NULL）・bothNull・skip */
export function compareCell(spec, storedRow, nowBoat) {
  const s = spec.stored ? spec.stored(storedRow) : (storedRow[spec.col] ?? null);
  const n = nowBoat ? (spec.now(nowBoat) ?? null) : null;
  if (spec.nullMeaningful) {
    if (storedRow.exhibition_course == null) return "skip";
    return same(s, n) ? "match" : "mismatch";
  }
  if (s === null) return n === null ? "bothNull" : "filled";
  if (n === null) return "lost";
  return same(s, n) ? "match" : "mismatch";
}

/** (a) 1レースを数えに足す（新しい集計を返す）。mismatches は列・race_id・艇・保存・今（最大 maxMismatches） */
export function tallyStored(acc, raceId, storedRows, parsed, p = V0_POLICY) {
  const cols = { ...(acc.cols ?? {}) };
  const mismatches = [...(acc.mismatches ?? [])];
  for (const row of storedRows) {
    const boat = parsed.boats.find((b) => b.boat_number === row.boat_number) ?? null;
    for (const spec of V0_COLUMNS) {
      const kind = compareCell(spec, row, boat);
      const c = { match: 0, mismatch: 0, filled: 0, lost: 0, bothNull: 0, skip: 0, ...(cols[spec.col] ?? {}) };
      cols[spec.col] = { ...c, [kind]: c[kind] + 1 };
      if ((kind === "mismatch" || kind === "lost") && mismatches.length < p.maxMismatches) {
        mismatches.push({ col: spec.col, raceId, boat: row.boat_number, stored: row[spec.col] ?? null, now: boat ? (spec.now(boat) ?? null) : null });
      }
    }
  }
  return { races: (acc.races ?? 0) + 1, cols, mismatches };
}

/** 列ごとの一致率と合否（比べた艇が minBoats に届くまで pass は null） */
export function v0Verdicts(cols, p = V0_POLICY) {
  return Object.fromEntries(Object.entries(cols ?? {}).map(([col, c]) => {
    const n = c.match + c.mismatch + c.lost;
    const rate = n ? c.match / n : null;
    return [col, { n, rate, pass: n < p.minBoats ? null : rate >= p.passRate }];
  }));
}

const inc = (cond) => (cond ? 1 : 0);

/** (b) の1艇の K との一致（合否と参考） */
function matchKb(c, b, k) {
  const absent = /^K/.test(k.finish_raw ?? "");
  return {
    ...c,
    etMatch: c.etMatch + inc(same(b.exhibition_time, k.exhibition_time)),
    idMatch: c.idMatch + inc(b.racer_id === k.racer_id),
    courseSame: c.courseSame + inc(b.exhibition_course != null && b.exhibition_course === k.course),
    kAbsent: c.kAbsent + inc(absent),
    kAbsentShown: c.kAbsentShown + inc(absent && b.exhibition_time != null),
  };
}

/** (b) の1艇の年ごとの見張り */
function watchYear(y, b, k) {
  const weighed = b.weight_kg != null && k.weight != null;
  return {
    ...y,
    courseN: y.courseN + inc(b.exhibition_course != null),
    stN: y.stN + inc(b.start_timing != null),
    stSum: y.stSum + (b.start_timing ?? 0),
    f: y.f + inc(b.start_flag === "F"),
    l: y.l + inc(b.start_flag === "L"),
    tiltOut: y.tiltOut + inc(b.tilt != null && (b.tilt < -0.5 || b.tilt > 3)),
    wN: y.wN + inc(weighed),
    wDiffSum: y.wDiffSum + (weighed ? b.weight_kg - Number(k.weight) : 0),
    parts: [...new Set([...y.parts, ...b.parts_changed])].sort(),
  };
}

/**
 * (b) 1レースを K（kb_archive_boats）と比べて数えに足す。登番・展示タイムは合否、ほかは年ごとの見張り（審査 official-data-spec 2026-12-08 の P1）:
 * 展示ST の和と F・L の数、展示の進入が出た艇の 1..n に並ぶか、チルトの範囲の外（-0.5〜3.0）、部品交換の名前、当日体重と B の体重の差の和、
 * K の欠場（K0・K1）の艇のページの形。展示の進入と本番の進入（K の course）の一致は参考（同じ値ではない）
 */
export function tallyKb(acc, kbBoats, parsed, year) {
  let c = { races: 0, boats: 0, etMatch: 0, idMatch: 0, courseSame: 0, badPages: 0, kAbsent: 0, kAbsentShown: 0, years: {}, ...acc };
  let y = { boats: 0, stN: 0, stSum: 0, f: 0, l: 0, courseN: 0, courseBad: 0, tiltOut: 0, wN: 0, wDiffSum: 0, parts: [], ...(c.years[year] ?? {}) };
  const courses = parsed.boats.map((b) => b.exhibition_course).filter((v) => v != null).sort();
  c = { ...c, races: c.races + 1, badPages: c.badPages + inc(parsed.boats.length !== 6 || parsed.anomalies.length > 0) };
  y = { ...y, courseBad: y.courseBad + inc(courses.some((v, i) => v !== i + 1)) };
  for (const k of kbBoats) {
    const b = parsed.boats.find((x) => x.boat_number === k.boat_number);
    c = { ...c, boats: c.boats + 1 };
    y = { ...y, boats: y.boats + 1 };
    if (!b) continue;
    c = matchKb(c, b, k);
    y = watchYear(y, b, k);
  }
  return { ...c, years: { ...c.years, [year]: y } };
}
