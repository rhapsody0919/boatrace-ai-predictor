// /holmes のモデル（Watson・Mycroft・Poirot V1/V2）の単勝・3連単1点の回収率を、イン崩れ注意度の段で分けて区間つきで出す。
// 事前の登録は docs/design/holmes-in-caution-roi/README.md。本番は claude_ro の ro-query.js だけで読む（1回1文・30秒・5000行）。
//   node --env-file=<.env.local の場所> scripts/analysis/holmes-in-caution-roi/run.js   # 読んで集計し result.json を書く
//   node scripts/analysis/holmes-in-caution-roi/run.js --summarize                       # レースの行の写しから集計だけやり直す
// レースの行（約1.8万）は repo に入れず RACES_OUT（既定 ~/.config/ryujin/private/ai-prediction/holmes-in-caution-races.json）に置く
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { getRaceStageCategory } from "../../../src/pure/raceStageConfig.js";

/** src/utils/inCautionLevel.js の roundOf と同じ（scripts から src/utils は読めないので、src/pure の分類から作る） */
const roundOf = (raceStage) => {
  const key = getRaceStageCategory(raceStage)?.key;
  return key === "semifinal" ? "junyu" : key === "final" ? "yusho" : "other";
};

const OUT = "data/analysis/holmes-in-caution-roi/result.json";
const RACES_OUT = process.env.RACES_OUT ?? `${homedir()}/.config/ryujin/private/ai-prediction/holmes-in-caution-races.json`;
const STAKE = 100;
const Z = 2.87; // 4モデル×2券種×3段 = 24 の Bonferroni（両側 0.05/24）
const FROM = "2026-08-11";
const TO = "2026-12-04";
const MODELS = ["watson", "mycroft", "poirot_v2", "poirot_v1", "lane1"];

/** 帯 → 段。保存済みの inCaution（10/14〜）の対応のまま（gapband-r-v1）。無い組は「出さない」 */
export function levelOfCell(round, band) {
  if (round === "other") return band <= -4 ? "high" : band <= -1 ? "mid" : "low";
  if (round === "junyu") return band >= -5 && band <= -4 ? "mid" : band >= -3 && band <= 3 ? "low" : "none";
  if (round === "yusho") return band >= -5 && band <= -3 ? "mid" : band >= -2 && band <= 2 ? "low" : "none";
  return "none";
}

/** レースの行 → 段（src/scripts/lib/inCaution.js の computeInCaution と同じ入口の判定） */
export function levelOfRace(r) {
  if (r.b1_absent || r.b1 == null || r.n_absent >= 2 || r.top == null) return "none";
  const gap = Math.round(Number(r.b1) * 100) - Math.round(Number(r.top) * 100);
  const band = Math.min(Math.max(Math.floor(gap / 50), -8), 6);
  return levelOfCell(roundOf(r.race_stage), band);
}

/** 1点の払戻（返還は100円） */
export function payoutOf(r, kind, picks) {
  const ref = r.ref ?? [];
  if (kind === "win") {
    if (ref.includes(picks[0])) return STAKE;
    return picks[0] === r.win ? Number(r.payout_win) : 0;
  }
  if (picks.some((b) => ref.includes(b)) || r.payout_3tan == null) return STAKE; // 不成立（払戻なし）は全額返還
  return picks.join("-") === r.combo_3tan ? Number(r.payout_3tan ?? 0) : 0;
}

/** 当たり（返還を除く） */
export function isHit(r, kind, picks) {
  if (kind === "win") return picks[0] === r.win && !(r.ref ?? []).includes(picks[0]);
  return picks.join("-") === r.combo_3tan;
}

const jstDate = (iso) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10);

/** そのレースのモデルの上位3艇。漏れ（学習がレースの日より後）・欠けは null */
export function picksOf(r, model) {
  if (model === "lane1") return [1, 2, 3];
  if (model === "watson" || model === "mycroft") {
    const order = r[`${model}_order`];
    const trained = r[`${model}_trained`];
    if (!order || !trained || jstDate(trained) > r.race_date) return null;
    return order.slice(0, 3);
  }
  const p = r[model];
  return p && p.every((b) => b != null) ? p : null;
}

/** 回収率と区間（1点買いなので分散はレースの払戻そのもの） */
export function roiOf(pays, hits) {
  const n = pays.length;
  if (n === 0) return null;
  const mean = pays.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(pays.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(n - 1, 1));
  const se = sd / Math.sqrt(n) / STAKE;
  const roi = mean / STAKE;
  return { n, roi, lo: roi - Z * se, hi: roi + Z * se, hit: hits / n };
}

/** 同じレースでの差（モデルの払戻 − 1号艇の単勝の払戻）の区間 */
export function pairedDiff(diffs) {
  const n = diffs.length;
  const mean = diffs.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(diffs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(n - 1, 1));
  const se = sd / Math.sqrt(n) / STAKE;
  return { diff: mean / STAKE, diffLo: mean / STAKE - Z * se, diffHi: mean / STAKE + Z * se };
}

/** 1つの (モデル, 券種, 段) の集計。予想が1件も無ければ null */
function cellOf(races, model, kind, level) {
  const pays = [];
  const base = [];
  let hits = 0;
  for (const r of races) {
    const picks = level === "all" || r.level === level ? picksOf(r, model) : null;
    if (!picks) continue;
    pays.push(payoutOf(r, kind, picks));
    base.push(payoutOf(r, "win", [1]));
    if (isHit(r, kind, picks)) hits++;
  }
  const s = roiOf(pays, hits);
  if (!s) return null;
  const judged = model !== "lane1" && ["low", "mid", "high"].includes(level);
  const verdict = !judged ? "参考" : s.roi >= 1 && s.lo >= 0.9 ? "候補（前向きの記録へ）" : "越えない";
  const paired = model === "lane1" || kind === "tri" ? {} : pairedDiff(pays.map((p, i) => p - base[i]));
  return { model, kind, level, ...s, lane1Same: roiOf(base, 0).roi, ...paired, verdict };
}

export function summarize(races) {
  const cells = MODELS.flatMap((model) =>
    (model === "lane1" ? ["win"] : ["win", "tri"]).flatMap((kind) =>
      ["all", "low", "mid", "high", "none"].map((level) => cellOf(races, model, kind, level)),
    ),
  );
  return cells.filter(Boolean);
}

const sql = (a, b) => `WITH r AS (
  SELECT race_id, race_date::text AS race_date, payout_win, payout_3tan, combo_3tan, finish_order[1] AS win
  FROM race_facts WHERE race_date BETWEEN DATE '${a}' AND DATE '${b}' AND has_result AND NOT dead_heat
    AND payout_win IS NOT NULL AND finish_order[1] IS NOT NULL
), g AS (
  SELECT race_id,
    max(win_rate) FILTER (WHERE boat_number = 1 AND NOT coalesce(is_absent, false)) AS b1,
    bool_or(boat_number = 1 AND coalesce(is_absent, false)) AS b1_absent,
    max(win_rate) FILTER (WHERE boat_number BETWEEN 2 AND 6 AND NOT coalesce(is_absent, false)) AS top,
    count(*) FILTER (WHERE boat_number BETWEEN 2 AND 6 AND coalesce(is_absent, false)) AS n_absent
  FROM race_entries WHERE race_id >= '${a}' AND race_id < '${b}~' GROUP BY race_id
), f AS (
  SELECT race_id, array_agg(boat_number) FILTER (WHERE finish_code ~ '^(F|L|K)') AS ref
  FROM run_facts WHERE race_date BETWEEN DATE '${a}' AND DATE '${b}' GROUP BY race_id
)
SELECT r.*, c.race_stage, g.b1, g.b1_absent, g.top, g.n_absent, f.ref,
  w.rank_order AS watson_order, w.model_trained_at AS watson_trained,
  m.rank_order AS mycroft_order, m.model_trained_at AS mycroft_trained,
  ARRAY[p2.top_pick, p2.top_2nd, p2.top_3rd] AS poirot_v2, ARRAY[p1.top_pick, p1.top_2nd, p1.top_3rd] AS poirot_v1,
  u.feature_contributions->'inCaution'->>'level' AS stored_level
FROM r LEFT JOIN race_conditions c USING (race_id) LEFT JOIN g USING (race_id) LEFT JOIN f USING (race_id)
  LEFT JOIN watson_predictions w USING (race_id) LEFT JOIN mycroft_predictions m USING (race_id)
  LEFT JOIN poirot_predictions p2 ON p2.race_id = r.race_id AND p2.model_version = 'lgbm-v2'
  LEFT JOIN poirot_predictions p1 ON p1.race_id = r.race_id AND p1.model_version = 'rf-v1'
  LEFT JOIN predictions u ON u.race_id = r.race_id AND u.model_id = 'unified'`;

function chunks() {
  const out = [];
  for (let d = Date.parse(`${FROM}T00:00:00Z`); d <= Date.parse(`${TO}T00:00:00Z`); d += 20 * 86400e3) {
    const a = new Date(d).toISOString().slice(0, 10);
    const b = new Date(Math.min(d + 19 * 86400e3, Date.parse(`${TO}T00:00:00Z`))).toISOString().slice(0, 10);
    out.push([a, b]);
  }
  return out;
}

function query(text) {
  const out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 28 });
  const rows = JSON.parse(out).rows;
  if (rows.length >= 5000) throw new Error("5000行で切れた。期間の区切りを短くする");
  return rows;
}

function main() {
  const races = process.argv.includes("--summarize")
    ? JSON.parse(readFileSync(RACES_OUT, "utf8"))
    : chunks().flatMap(([a, b]) => query(sql(a, b))).map((r) => ({ ...r, level: levelOfRace(r) }));
  const stored = races.filter((r) => r.stored_level);
  const check = { stored: stored.length, same: stored.filter((r) => r.stored_level === r.level).length };
  const summary = summarize(races);
  writeFileSync(RACES_OUT, JSON.stringify(races));
  const rows = summary.map((o) => "    " + JSON.stringify({ ...o, roi: +o.roi.toFixed(4), lo: +o.lo.toFixed(4), hi: +o.hi.toFixed(4), hit: +o.hit.toFixed(4), lane1Same: +o.lane1Same.toFixed(4), ...(o.diff === undefined ? {} : { diff: +o.diff.toFixed(4), diffLo: +o.diffLo.toFixed(4), diffHi: +o.diffHi.toFixed(4) }) })).join(",\n");
  writeFileSync(OUT, `{\n  "generatedAt": "${new Date().toISOString()}",\n  "from": "${FROM}",\n  "to": "${TO}",\n  "levelCheck": ${JSON.stringify(check)},\n  "summary": [\n${rows}\n  ]\n}\n`);
  console.log(`races=${races.length} 段の照合 ${check.same}/${check.stored}`);
  const pct = (x) => (x * 100).toFixed(1);
  for (const o of summary) console.log([o.model, o.kind, o.level, `n=${o.n}`, `的中 ${pct(o.hit)}%`, `回収 ${pct(o.roi)} [${pct(o.lo)}, ${pct(o.hi)}]`, `同じレースの1号艇 ${pct(o.lane1Same)}`, o.diff === undefined ? "" : `差 ${pct(o.diff)} [${pct(o.diffLo)}, ${pct(o.diffHi)}]`, o.verdict].join("\t"));
}

if (import.meta.url === `file://${process.argv[1]}`) main();
