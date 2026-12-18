/**
 * 5号艇・6号艇アラートの前日の要約を outer_alert_daily に書く（docs/design/outer-boats-alert/plan.md §1 の手順5・§4・§5、db-draft）。
 * 画面（anon）は race_facts を RLS で読めないので、昨日の結果の全件（alerts）・直近30日と普段の率の元（boats）・
 * /holmes の較正（calib）・新人の月の平均（rookie_day・rookie_monthly_avg）を朝のジョブが service_role で作る。
 *
 * - 除くレース（boats・alerts・calib）: 結果の無いレース・返還の艇のあるレース・1〜3着がそろわないレース（研究の alert.py の prep と同じ）。
 *   alerts には excluded=true で残し、n に数えない
 * - boats の all_nonrookie_n・all_nonrookie_top3: 新人（下の線）の艇を除いた普段の率の母数（/ai-prediction の「普段の率」）
 * - 新人: 登番 > 5069 で、その日に最初の走（RPC の first、無ければその日が初出）から730日以内。rookie_day は has_result のレースの走を
 *   全部数え（着なしを含む）、top3 は finish_order の頭3つ
 * - 冪等: race_date の1行を upsert（07:40 と 08:10 の2回とも書き、後の回が前日の結果の訂正を拾う）。月の平均は前日より前の直近の行から引き継ぐ
 * - 新人ごとの要約（rookie_daily）: 今日の出走表の新人ごとに1行（最初の走の日・前日までの走の数・月ごとの3着内・今日のレース）を upsert
 * - 節目（rookie_milestones）: 直近7日（前日まで）を毎回数え直し、窓の中の節目を上書きで書いてから、結果がそろったまま節目でなくなった行を消す
 *   （取り逃した日・後からの訂正を次の朝に取り直す。書くのが先なので、途中で落ちても行は欠けない）。組み立ては scripts/lib/rookieDaily.js
 *   （純関数）、数え方は過去分の CLI と同じ rookieMilestones.js。過去の日の回し直し（窓より後の節目がある）は止める
 *   node scripts/daily/generate-rookie-daily.js [--date=YYYY-MM-DD]（--date は今日。要約するのはその前日）
 */
import { fileURLToPath } from "node:url";
import { supabase, fetchAll } from "../lib/supabaseClient.js";
import { getTodayDateJST, parseDateArg, addDaysToDateString } from "../lib/dateUtils.js";
import { isColumnMissingError, stripColumns } from "../lib/optionalColumns.js";
import { picksOfDay } from "../../src/pure/aiTabPicks.js";
import { MILESTONE_WINDOW_DAYS, planMilestones, rookieDailyRows, runsByRacer } from "../lib/rookieDaily.js";

export const ALERT_BOATS = Object.freeze([5, 6]);
export const ROOKIE_MIN = 5069;
const ROOKIE_DAYS = 730;
const MONTHS = 24;
/** RPC の1回の人数（export.js と同じ。100人・25人では冷えた朝に 8 秒の上限に掛かった、2026-12-10） */
const RPC_CHUNK = 10;

/** そのレースを数えないか（純関数） */
export function isExcluded(f) {
  if (!f.has_result || !Array.isArray(f.finish_order)) return true;
  if (Array.isArray(f.refund_boats) && f.refund_boats.length > 0) return true;
  return f.finish_order.slice(0, 3).some((b) => b == null);
}

/** 艇の着（finish_order の中の位置）。無ければ null */
const posOf = (f, boat) => {
  const i = Array.isArray(f?.finish_order) ? f.finish_order.indexOf(boat) : -1;
  return i >= 0 ? i + 1 : null;
};
const within = (pos, k) => pos != null && pos <= k;

/** 0.1 刻みの10の帯に、見込みと当たりを数える（lo ≤ p < hi、最後の帯だけ hi を含む。純関数） */
export function calibBins(pairs) {
  const bins = Array.from({ length: 10 }, (_, i) => ({ lo: i / 10, hi: (i + 1) / 10, n: 0, hit: 0 }));
  for (const [p, hit] of pairs) {
    if (typeof p !== "number" || !Number.isFinite(p)) continue;
    const b = bins[Math.min(9, Math.max(0, Math.floor(p * 10)))];
    b.n += 1;
    b.hit += hit ? 1 : 0;
  }
  return bins;
}

/**
 * 較正（純関数）。top3 は6艇すべて C1 の p_top3（画面の表と同じ値。新人の艇も、オーナー 12/10「C1 にそろえる」・12/14 の承認）。
 * p_top3_rookie（新人の成長モデル）は新人の印にだけ使う。top2・win は新人の艇を除く
 */
export function calibOf(counted, predictionOf) {
  const pairs = { top3: [], top2: [], win: [] };
  for (const f of counted) {
    const p = predictionOf.get(f.race_id);
    if (!p) continue;
    for (let i = 0; i < 6; i += 1) {
      const pos = posOf(f, i + 1);
      const rookie = p.p_top3_rookie?.[i] != null;
      pairs.top3.push([p.p_top3?.[i], within(pos, 3)]);
      if (rookie) continue;
      pairs.top2.push([p.p_top2?.[i], within(pos, 2)]);
      pairs.win.push([p.p_win?.[i], pos === 1]);
    }
  }
  return { top3: calibBins(pairs.top3), top2: calibBins(pairs.top2), win: calibBins(pairs.win) };
}

/**
 * 前日の要約（純関数）
 * @param {{ facts: object[], predictions: object[] }} input facts は race_facts（race_id・has_result・finish_order・refund_boats）、
 *   predictions は outer_alert_predictions（帯と p_*）
 */
export function summarizeDay({ facts, predictions }) {
  const factOf = new Map(facts.map((f) => [f.race_id, f]));
  const counted = facts.filter((f) => !isExcluded(f));
  const alerts = predictions
    .flatMap((p) => ALERT_BOATS.filter((b) => p[`alert${b}_band`] != null).map((boat) => {
      const f = factOf.get(p.race_id);
      return { race_id: p.race_id, boat, band: p[`alert${boat}_band`], pos: posOf(f, boat), excluded: !f || isExcluded(f) };
    }))
    .sort((a, b) => (a.race_id === b.race_id ? a.boat - b.boat : a.race_id < b.race_id ? -1 : 1));
  const boats = Object.fromEntries(ALERT_BOATS.map((boat) => {
    const mine = alerts.filter((a) => a.boat === boat && !a.excluded);
    return [String(boat), {
      all_n: counted.length,
      all_top3: counted.filter((f) => within(posOf(f, boat), 3)).length,
      alert_n: mine.length,
      alert_top3: mine.filter((a) => within(a.pos, 3)).length,
    }];
  }));
  return { boats, alerts, calib: calibOf(counted, new Map(predictions.map((p) => [p.race_id, p]))) };
}

/**
 * AI予想タブの朝の見込みの当たりの日ごとの件数（outer_alert_daily.picks、純関数）。数えるのは予想の行があり、isExcluded でないレース。
 * 定義は src/pure/aiTabPicks.js。predictions は outer_alert_predictions（p_win・p_top2・p_top3・p_trifecta）。p_trifecta が欠けた行は RangeError（黙って0にしない）
 */
export function picksOf({ facts, predictions }) {
  const predictionOf = new Map(predictions.map((p) => [p.race_id, p]));
  const races = facts.filter((f) => !isExcluded(f) && predictionOf.has(f.race_id)).map((f) => ({ finishOrder: f.finish_order, prediction: predictionOf.get(f.race_id) }));
  return picksOfDay(races);
}

/**
 * その日に新人か（純関数）。登番 > ROOKIE_MIN で、最初の走（firstRun、無ければその日が初出）から730日以内。
 * アラートの推論の is_rookie（scripts/ml/outer_alert/predict.py。初出が 2019-07-01 より前は新人でない）と同じ線
 */
export function isRookieOn(rid, firstRun, day) {
  return rid > ROOKIE_MIN && (firstRun.get(rid) ?? day) >= addDaysToDateString(day, -ROOKIE_DAYS);
}

/**
 * 新人を除いた普段の率の母数（純関数）。除くレースは boats と同じ isExcluded、艇の選手がその日に新人なら数えない
 * （選手の分からない艇は新人でないとして数える。rookieDayOf と同じ）。boats の艇ごとに all_nonrookie_n・all_nonrookie_top3 を足して返す
 */
export function withNonrookieBase(boats, facts, firstRun, day) {
  const counted = facts.filter((f) => !isExcluded(f));
  return Object.fromEntries(ALERT_BOATS.map((boat) => {
    const mine = counted.filter((f) => !isRookieOn(f.racer_ids?.[boat - 1], firstRun, day));
    return [String(boat), { ...boats[String(boat)], all_nonrookie_n: mine.length, all_nonrookie_top3: mine.filter((f) => within(posOf(f, boat), 3)).length }];
  }));
}

/** その日の新人の走（純関数）。firstRun は登番 → 最初の走の日（無ければその日が初出） */
export function rookieDayOf(facts, firstRun, day) {
  const out = { n: 0, top3: 0 };
  for (const f of facts.filter((x) => x.has_result)) {
    (f.racer_ids ?? []).forEach((rid, i) => {
      if (!isRookieOn(rid, firstRun, day)) return;
      out.n += 1;
      out.top3 += within(posOf(f, i + 1), 3) ? 1 : 0;
    });
  }
  return out;
}

/** 直近の日ごとの rookie_day を月で足し上げる（純関数。古い月から） */
export function monthlyAvgOf(rows) {
  const byMonth = new Map();
  for (const { race_date: d, rookie_day: r } of rows) {
    const m = d.slice(0, 7);
    const acc = byMonth.get(m) ?? { m, n: 0, top3: 0 };
    byMonth.set(m, { m, n: acc.n + (r?.n ?? 0), top3: acc.top3 + (r?.top3 ?? 0) });
  }
  return [...byMonth.values()].sort((a, b) => (a.m < b.m ? -1 : 1));
}

/** その日までの直近 MONTHS か月の月の平均（純関数。rows は日ごとの rookie_day の行。day より後の行は使わない） */
export function windowAvgOf(rows, day) {
  const from = `${addDaysToDateString(day, -MONTHS * 31).slice(0, 7)}-01`;
  return monthlyAvgOf(rows.filter((r) => r.race_date >= from && r.race_date <= day)).slice(-MONTHS);
}

/**
 * 前の行の月の平均を引き継ぎ、その日の走を足す（純関数）。prevAvg は day より前の直近の行の rookie_monthly_avg。
 * 行の rookie_day だけから積み直すと、過去分の CLI（backfill-outer-alert-rookie-avg.js）で埋めた月が次の朝に消えるので引き継ぐ
 */
export function carryMonthlyAvg(prevAvg, day, rookieDay) {
  const prev = (prevAvg ?? []).map((x) => ({ race_date: `${x.m}-01`, rookie_day: x }));
  return windowAvgOf([...prev, { race_date: day, rookie_day: rookieDay }], day);
}

/**
 * 引き継ぎの鎖の切れ（純関数）。前の行が day の前日でない（行の抜けた日の新人の走が月の値から抜ける）か、
 * day より後の行がある（過去の日の回し直しで後の行が古いまま）なら、直し方の文を返す。アラートの行は止めないので throw しない
 */
export function chainWarning(day, prevDate, laterDate) {
  const fix = (from) => `node scripts/maintenance/backfill-outer-alert-rookie-avg.js --from=${from} --apply`;
  if (laterDate) return `${day} より後の行（${laterDate}〜）の rookie_monthly_avg は古いまま。直すには ${fix(day)}`;
  if (prevDate && prevDate !== addDaysToDateString(day, -1)) return `前の行が ${prevDate}（${day} の前日でない）。間の日の新人の走が月の値から抜ける。直すには ${fix(addDaysToDateString(prevDate, 1))}`;
  return null;
}

/** RPC から選手ごとの最初の走の日と、新人の走（p_before の前日まで） */
export async function historyOf(rids, before) {
  const first = new Map();
  const rookieRuns = [];
  for (let i = 0; i < rids.length; i += RPC_CHUNK) {
    const { data, error } = await supabase.rpc("outer_alert_racer_history", { p_racer_ids: rids.slice(i, i + RPC_CHUNK), p_before: before, p_rookie_min: ROOKIE_MIN });
    if (error) throw new Error(`outer_alert_racer_history: ${error.message}`);
    for (const [rid, v] of Object.entries(data.first)) if (v.run) first.set(Number(rid), v.run);
    rookieRuns.push(...data.rookie_runs);
  }
  return { first, runs: runsByRacer(rookieRuns) };
}

export const rookieIds = (rows) => [...new Set(rows.flatMap((r) => r.racer_ids ?? [r.racer_id]).filter((r) => r > ROOKIE_MIN))].sort((a, b) => a - b);

/** 窓（from〜前日）の節目を数え直して上書きし、結果がそろったまま節目でなくなった行を消す */
async function writeMilestones(today) {
  const from = addDaysToDateString(today, -MILESTONE_WINDOW_DAYS);
  const facts = await fetchAll("race_facts", "race_id,race_date,has_result,is_final,racer_ids,finish_order", (q) => q.gte("race_id", from).lt("race_id", today).order("race_id"));
  const ids = rookieIds(facts);
  const existing = ids.length ? await fetchAll("rookie_milestones", "racer_id,kind,achieved_on,race_id", (q) => q.in("racer_id", ids).order("racer_id").order("kind")) : [];
  const later = existing.find((m) => m.achieved_on >= today);
  if (later) throw new Error(`${later.achieved_on} の節目がある。過去の日の回し直しは過去分の CLI で（窓より後の行を上書きしない）`);
  const { upsert, remove } = planMilestones({ facts, from, ...(await historyOf(ids, from)), existing });
  if (upsert.length) {
    const { error } = await supabase.from("rookie_milestones").upsert(upsert, { onConflict: "racer_id,kind" });
    if (error) throw new Error(`rookie_milestones の書き込み: ${error.message}`);
  }
  for (const m of remove) {
    const { error } = await supabase.from("rookie_milestones").delete().eq("racer_id", m.racer_id).eq("kind", m.kind).eq("race_id", m.race_id);
    if (error) throw new Error(`rookie_milestones の消し: ${error.message}`);
  }
  return { from, written: upsert.length, removed: remove.length };
}

/** 今日の新人ごとの要約 */
async function writeRookieDaily(today) {
  const entries = await fetchAll("race_entries", "race_id,racer_id", (q) => q.gte("race_id", today).lt("race_id", addDaysToDateString(today, 1)).order("race_id").order("boat_number"));
  if (entries.length === 0) throw new Error(`${today} の race_entries が0件（出走表の取り込みが止まっている）`);
  const rows = rookieDailyRows({ entries, today, ...(await historyOf(rookieIds(entries), today)), generatedAt: new Date().toISOString() });
  if (rows.length) {
    const { error } = await supabase.from("rookie_daily").upsert(rows, { onConflict: "race_date,racer_id" });
    if (error) throw new Error(`rookie_daily の書き込み: ${error.message}`);
  }
  // 07:40 と 08:10 の間に出走表から外れた選手の行を消す
  let stale = supabase.from("rookie_daily").delete().eq("race_date", today);
  if (rows.length) stale = stale.not("racer_id", "in", `(${rows.map((r) => r.racer_id).join(",")})`);
  const { error } = await stale;
  if (error) throw new Error(`rookie_daily の古い行の消し: ${error.message}`);
  return rows.length;
}

async function main() {
  if (!supabase) throw new Error("Supabase の環境変数が無い");
  const today = parseDateArg() || getTodayDateJST();
  const day = addDaysToDateString(today, -1);
  const byDay = (q) => q.gte("race_id", day).lt("race_id", today).order("race_id");
  const [facts, predictions, history, later] = await Promise.all([
    fetchAll("race_facts", "race_id,has_result,finish_order,refund_boats,racer_ids", byDay),
    fetchAll("outer_alert_predictions", "race_id,alert5_band,alert6_band,p_win,p_top2,p_top3,p_top3_rookie,p_trifecta,model_version", byDay),
    supabase.from("outer_alert_daily").select("race_date,rookie_monthly_avg").lt("race_date", day).order("race_date", { ascending: false }).limit(1),
    supabase.from("outer_alert_daily").select("race_date").gt("race_date", day).order("race_date").limit(1),
  ]);
  for (const r of [history, later]) if (r.error) throw new Error(`outer_alert_daily の前後の行: ${r.error.message}`);
  const warning = chainWarning(day, history.data[0]?.race_date, later.data[0]?.race_date);
  if (warning) console.warn(`⚠️ 新人の月の平均: ${warning}`);
  if (facts.length === 0) throw new Error(`${day} の race_facts が0件（facts の組み立てが止まっている）`);
  const { first } = await historyOf(rookieIds(facts), day);
  const rookieDay = rookieDayOf(facts, first, day);
  const summary = summarizeDay({ facts, predictions });
  const { alerts, calib } = summary;
  const boats = withNonrookieBase(summary.boats, facts, first, day);
  const row = {
    race_date: day, boats, alerts, calib, rookie_day: rookieDay,
    rookie_monthly_avg: carryMonthlyAvg(history.data[0]?.rookie_monthly_avg, day, rookieDay), generated_at: new Date().toISOString(),
  };
  // picks（当たった割合の材料）。予想の行が1つも無い日は書かない（NULL のまま）。列が無い DB（マイグレーション前）は、その列だけ除いて書き直す
  const withPicks = predictions.length > 0 ? { ...row, picks: picksOf({ facts, predictions }) } : row;
  let { error } = await supabase.from("outer_alert_daily").upsert(withPicks, { onConflict: "race_date" });
  if (error && isColumnMissingError(error, ["picks"])) {
    console.warn(`⚠️ outer_alert_daily に picks の列が無い（マイグレーション前）。その列を除いて書き直す: ${error.message}`);
    ({ error } = await supabase.from("outer_alert_daily").upsert(stripColumns([withPicks], ["picks"])[0], { onConflict: "race_date" }));
  }
  if (error) throw new Error(`outer_alert_daily の書き込み: ${error.message}`);
  console.log(`${day}: レース ${facts.length}（数える ${boats["5"].all_n}）・アラート ${alerts.length} 件・新人の走 ${rookieDay.n} → outer_alert_daily`);
  const ms = await writeMilestones(today);
  console.log(`${ms.from}〜${day}: 節目 ${ms.written} 件を数え直して書いた・訂正で消した ${ms.removed} 件 → rookie_milestones`);
  console.log(`${today}: 新人 ${await writeRookieDaily(today)} 人 → rookie_daily`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  });
}
