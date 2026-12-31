/**
 * 出走表（racelist）の取り直し（段4）の判断を決める純関数（DB・取得先に接続しない）。
 * 設計: docs/design/past-data-backfill/weather-racelist-backfill.md §3〜§6。ADR-0101 の追記 2026-12-09。
 * 段・今夜の残り・失敗の続きは段1（oritenBackfillPlan.js）の関数に、この policy を渡して使う。
 * 窓は日をまたがない（01:00〜03:00）ので、段1の nightWindow（日をまたぐ窓だけを扱う）でなく sameDayWindow を使う。
 */
import { compareCell, pickSpread, v0Verdicts } from "../beforeinfoBackfill/plan.js";
import { buildRacelistUrl } from "../racelistBackfillRows.js";

export const RACELIST_BACKFILL_SOURCE = "racelist";
export const RACELIST_BLOCK_PATH = "/owpc/pc/race/racelist";
/** 書く列（固定）。is_absent・3連率・出身地は書かない（設計 §5） */
export const FILL_COLUMNS = Object.freeze(["weight_kg", "branch", "f_count", "l_count"]);

/** 値は全て目安（根拠なし）。段1（ORITEN_BACKFILL_POLICY）と同じ名で持ち、段1の関数がそのまま読める */
export const RACELIST_BACKFILL_POLICY = Object.freeze({
  // JST 01:00〜03:00（オーナー 2026-12-09「推奨通りでよい」）。本番の結果（07:00〜00:59）・result-catchup（23:50・00:30）と重ねず、
  // 05:00 の races_init・race_info（racelist が元）の前に余りを残して切る
  windowStartMin: 60,
  windowEndMin: 180,
  // 1夜の上限は 3,000 で据え置く（3.5万件と小さく、racelist の 403 は races_init に響く）
  nightlyCaps: [1000, 3000],
  intervalsMs: [2000, 2000],
  cleanNightsToStepUp: 2,
  perRunLimit: 120,
  runDeadlineSec: 240,
  maxAttempts: 3,
  errorStreakToStop: 3,
  // 本体の期で欠けのある範囲。新しい日から取る
  firstDate: "2025-12-03",
  lastDate: "2026-09-30",
  // V0 で落ちた列。書かない（列の集合からも外す）。体重は 2026-12-31 の照合で 1,800艇中25が不一致（98.6% < 99%）
  nullColumns: ["weight_kg"],
});

const JST_MS = 9 * 3600000;

/** 日をまたがない窓（start < end）。nightId は JST の日付、nightStart はその日の窓の始まり（段1の nightStartOf と同じ値） */
export function sameDayWindow(now, policy = RACELIST_BACKFILL_POLICY) {
  if (!(policy.windowStartMin < policy.windowEndMin)) throw new Error("sameDayWindow は日をまたがない窓だけを扱う");
  const jst = new Date(now.getTime() + JST_MS);
  const minutes = jst.getUTCHours() * 60 + jst.getUTCMinutes();
  if (minutes < policy.windowStartMin || minutes >= policy.windowEndMin) return { inWindow: false, nightStart: null, nightId: null };
  const nightId = jst.toISOString().slice(0, 10);
  return { inWindow: true, nightId, nightStart: new Date(Date.parse(`${nightId}T00:00:00Z`) + policy.windowStartMin * 60000 - JST_MS).toISOString() };
}

export const intervalOf = (ramp, policy = RACELIST_BACKFILL_POLICY) => policy.intervalsMs[ramp?.stage ?? 0] ?? policy.intervalsMs[0];

export const racelistUrl = (raceId) => buildRacelistUrl(raceId);

/**
 * 1つのレースの応答をどう扱うか（設計 §6）。off（403・パスのブレーカー）・stop_night（429・503・ホストのブレーカー）・
 * error（5xx・時間切れ）・parsed（6艇を読めた。書くかは fillDecision）・retry（艇が0〜5）
 */
export function classifyResponse({ status = null, breakerKey = null, timedOut = false, entries = null }) {
  if (breakerKey) return breakerKey.endsWith(RACELIST_BLOCK_PATH) ? "off" : "stop_night";
  if (status === 403) return "off";
  if (status === 429 || status === 503) return "stop_night";
  if (timedOut || status !== 200) return "error";
  return entries === 6 ? "parsed" : "retry";
}

export const writeColumns = (policy) => FILL_COLUMNS.filter((c) => !policy.nullColumns.includes(c));

/**
 * 1レースの書く行。欠けのある艇だけ、全行が同じ列（race_id・boat_number・書く列）を持ち、既存の値は持ち回る
 * （列ごとに集合を変えると、既存の行が読めないときに NULL で上書きする道が残る。2026-09-27 の 1,729 行、unchangedRows.js）。
 * @param {Array<Record<string, unknown>>} existingRows race_entries の行（race_id・boat_number・FILL_COLUMNS）
 * @param {Array<Record<string, unknown>>} entries raceListParser.js の entries
 */
export function buildFixedFillRows(existingRows, entries, policy = RACELIST_BACKFILL_POLICY) {
  const cols = writeColumns(policy);
  const byBoat = new Map(entries.map((e) => [e.boat_number, e]));
  const rows = [];
  const unmatched = [];
  let needed = 0;
  let filledCells = 0;
  for (const ex of existingRows) {
    if (!cols.some((c) => ex[c] == null)) continue;
    needed += 1;
    const entry = byBoat.get(ex.boat_number);
    if (!entry) {
      unmatched.push(ex.boat_number);
      continue;
    }
    const row = { race_id: ex.race_id, boat_number: ex.boat_number };
    for (const c of cols) {
      row[c] = ex[c] ?? entry[c] ?? null;
      if (ex[c] == null && entry[c] != null) filledCells += 1;
    }
    rows.push(row);
  }
  const want = ["race_id", "boat_number", ...cols].sort().join(",");
  for (const r of rows) if (Object.keys(r).sort().join(",") !== want) throw new Error("書く列の集合が違う行があります（NULL 上書きを防ぐため中止）");
  return { rows, needed, unmatched, filledCells };
}

/** 今ある値とページの値が違う列（艇ごとに1つ）。書かずに数える */
export function differingColumns(existingRows, entries, policy = RACELIST_BACKFILL_POLICY) {
  const byBoat = new Map(entries.map((e) => [e.boat_number, e]));
  const differs = (ex, c) => ex[c] != null && byBoat.get(ex.boat_number)?.[c] != null && byBoat.get(ex.boat_number)[c] !== ex[c];
  return existingRows.flatMap((ex) => writeColumns(policy).filter((c) => differs(ex, c)));
}

/** 書いて済みか取り直しか（設計 §6）。欠けがあるのにページからも埋まらない・艇が合わないは retry（黙って done・0件にしない） */
export function fillDecision({ needed, unmatched, filledCells }) {
  if (needed === 0) return "done";
  if (unmatched.length > 0 || filledCells === 0) return "retry";
  return "done";
}

/** 台帳（backfill_progress）の1行。全ての行が同じ列を持つ */
export function nextProgressRow(prev, { raceId, decision, httpStatus, error = null, nowIso }, policy = RACELIST_BACKFILL_POLICY) {
  if (!["done", "retry"].includes(decision)) throw new Error(`台帳に書かない判断です: ${decision}`);
  const attempts = (prev?.attempts ?? 0) + 1;
  const status = decision === "done" ? "done" : attempts >= policy.maxAttempts ? "failed" : "retry";
  return {
    source: RACELIST_BACKFILL_SOURCE, unit_id: raceId, target_date: raceId.slice(0, 10), status, attempts,
    http_status: httpStatus, last_error: decision === "done" ? null : (error ?? `HTTP ${httpStatus}`),
    last_attempt_at: nowIso, updated_at: nowIso,
  };
}

/** V0（設計 §5）。本体の値がそろう 2026-10〜11 を1日5レース。線は段3と同じ（300・99%、目安（根拠なし）） */
export const V0_POLICY = Object.freeze({
  from: "2026-10-01",
  to: "2026-11-30",
  perDay: 5,
  minBoats: 300,
  passRate: 0.99,
  maxMismatches: 20,
  perRunLimit: 60,
  nightlyCap: 1000,
});

/** 取り直しの4列は合否、勝率・モーター番号は値が固まる時刻を推し量る参考（書かない） */
export const V0_COLUMNS = Object.freeze([
  ...FILL_COLUMNS.map((col) => ({ col, now: (e) => e[col] })),
  { col: "win_rate", now: (e) => e.win_rate, reference: true },
  { col: "motor_number", now: (e) => e.motor_number, reference: true },
]);

const addDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

/** V0 の抜き取りの日（古い順） */
export function v0Days(p = V0_POLICY) {
  const out = [];
  for (let d = p.from; d <= p.to; d = addDay(d)) out.push({ date: d, k: p.perDay });
  return out;
}

export { pickSpread };

/** 1レースを数えに足す。F数がページで増えた艇（同じ日のより前のレースの F の疑い）は fUp に分けて数える */
export function tallyV0(acc, raceId, storedRows, entries, p = V0_POLICY) {
  const cols = { ...(acc.cols ?? {}) };
  const mismatches = [...(acc.mismatches ?? [])];
  let fUp = acc.fUp ?? 0;
  for (const row of storedRows) {
    const entry = entries.find((e) => e.boat_number === row.boat_number) ?? null;
    if (fRose(row, entry)) fUp += 1;
    for (const spec of V0_COLUMNS) {
      const kind = compareCell(spec, row, entry);
      const c = { match: 0, mismatch: 0, filled: 0, lost: 0, bothNull: 0, skip: 0, ...(cols[spec.col] ?? {}) };
      cols[spec.col] = { ...c, [kind]: c[kind] + 1 };
      if ((kind === "mismatch" || kind === "lost") && mismatches.length < p.maxMismatches) mismatches.push(mismatchOf(spec, raceId, row, entry));
    }
  }
  return { races: (acc.races ?? 0) + 1, cols, mismatches, fUp };
}

const fRose = (row, entry) => entry != null && row.f_count != null && entry.f_count != null && entry.f_count > row.f_count;

const mismatchOf = (spec, raceId, row, entry) => ({ col: spec.col, raceId, boat: row.boat_number, stored: row[spec.col] ?? null, now: entry ? (spec.now(entry) ?? null) : null });

/** 取り直しの4列の合否（参考の列は合否に入れない） */
export function v0FillVerdicts(cols, p = V0_POLICY) {
  // 数の無い列（cursor の値が null）は合否なしにする（読んで落ちると off にならず alert も出ない）
  return v0Verdicts(Object.fromEntries(Object.entries(cols ?? {}).filter(([col, c]) => c && FILL_COLUMNS.includes(col))), p);
}

/** live の始めの V0 との突き合わせ（ADR-0101 の追記 2026-12-09「V0 に通った列だけ」）。書く列のうち落ちた物と件数不足で合否の無い物。どちらかがあれば書かない */
export function v0Gate(cols, policy = RACELIST_BACKFILL_POLICY) {
  const verdicts = v0FillVerdicts(cols);
  const written = writeColumns(policy);
  return { failed: written.filter((c) => verdicts[c]?.pass === false), pending: written.filter((c) => verdicts[c]?.pass == null) };
}
