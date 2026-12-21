/**
 * /api/page-html の CDN の HTML を、入力が変わったときだけ札で捨てる（docs/design/raw-html-body/design.md §12.2・§12.4、段3）。
 * 5分ごとの cron（api/cron/page-html-purge.js）が呼ぶ。書き手ごとに捨てると漏れる（欠場は結果の取り込み・中止は複数の書き手）ので、
 * 入力の指紋（今日の朝の予想の件数と generated_at・中止と欠場の race_id の集合・今日の開催場）を作り、前回（scrape_job_state.cursor）と
 * 違えば捨てる。配備の後の最初の回（VERCEL_DEPLOYMENT_ID が前回と違う）も捨てる（古い HTML が消えたファイルを指す窓を縮める、§12.4）。
 * - 捨て方は dangerouslyDeleteByTag（消す）。invalidateByTag は古い物を1回返すので、日付の境・配備では壊れ方になる
 * - 捨てる API は Vercel の外では黙って何もしない。成功の確かめ（捨てた後に応答の指紋が替わったか）は照合の段（段5）で行う
 * - 日付は指紋に入れる。JST の0時をまたぐと指紋が替わり、前日の HTML を捨てる
 * - shadow は捨てず、cursor も進めない（live にしたとき、shadow が進めた指紋のせいで捨て損ねない）。off は wrapper が何もしない
 * - 読めない・形が違うは error（捨てない＝今の HTML を残す。s-maxage の上限 900秒が最後の歯止め）
 */
import { createHash } from "node:crypto";
import { dangerouslyDeleteByTag } from "@vercel/functions";
import { isCancellationConfirmed } from "./cancellationStatus.js";

export const PURGE_TAG = "page-html";
const ABSENT_MARK = "欠"; // race_start_timings.finish_mark（画面・api/_lib/pageHtmlData.js と同じ）

/** 入力の指紋。順に依らない（集合は整列）。内容が同じなら同じ、1つでも替われば替わる */
export function inputsFingerprint({ date, predictions, cancelledIds, absentIds, venues }) {
  const sorted = (xs) => [...xs].map(String).sort();
  const body = JSON.stringify({
    date,
    n: predictions.length,
    gen: sorted(predictions.map((p) => p.generated_at ?? "")).at(-1) ?? null, // 最も新しい generated_at（作り直しを拾う）
    cancelled: sorted(cancelledIds),
    absent: sorted(absentIds),
    venues: [...new Set(venues)].sort((a, b) => a - b),
  });
  return createHash("sha256").update(body).digest("hex").slice(0, 16);
}

/** 捨てるかとその理由。前回が無い（初回）・指紋が違う・配備が違う、のどれか */
export function decidePurge({ prev, fingerprint, deploymentId }) {
  if (!prev || typeof prev.fp !== "string") return { purge: true, reason: "first" };
  if (prev.fp !== fingerprint) return { purge: true, reason: "inputs" };
  if (deploymentId && prev.deploy !== deploymentId) return { purge: true, reason: "deploy" };
  return { purge: false, reason: "same" };
}

const must = ({ data, error }, what) => {
  if (error) throw new Error(`${what} を読めなかった: ${error.message}`);
  if (!Array.isArray(data)) throw new Error(`${what} の応答が配列でない`);
  return data;
};

/** 今日の入力を読む（cron の client＝Supabase。DB は読み取りだけ）。1日の行は最大 288 で、1000行の上限の内側 */
export async function readInputs(client, date) {
  const like = `${date}-%`;
  const [predictions, races, absent] = await Promise.all([
    client.from("outer_alert_predictions").select("race_id,generated_at").eq("race_date", date),
    client.from("races").select("race_id,venue_code,cancellation_status").like("race_id", like),
    client.from("race_start_timings").select("race_id").eq("finish_mark", ABSENT_MARK).like("race_id", like),
  ]);
  const raceRows = must(races, "races");
  const predRows = must(predictions, "outer_alert_predictions");
  if (predRows.length >= 1000 || raceRows.length >= 1000) throw new Error("1日の行が1000行に達した（切られた疑い）");
  return {
    date,
    predictions: predRows,
    cancelledIds: raceRows.filter((r) => isCancellationConfirmed(r.cancellation_status)).map((r) => r.race_id),
    absentIds: must(absent, "race_start_timings").map((r) => r.race_id),
    venues: raceRows.map((r) => r.venue_code),
  };
}

const jstDate = (now) => new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** scrape cron の run(ctx)。read・purge・env は試験で差し替える */
export function createPageHtmlPurgeRun({ read = readInputs, purge = dangerouslyDeleteByTag, env = process.env } = {}) {
  return async (ctx) => {
    const fingerprint = inputsFingerprint(await read(ctx.client, jstDate(ctx.now())));
    const deploymentId = String(env.VERCEL_DEPLOYMENT_ID ?? "") || null;
    const decision = decidePurge({ prev: ctx.state?.cursor ?? null, fingerprint, deploymentId });
    const report = { fingerprint, reason: decision.reason, deploy: deploymentId?.slice(0, 16) ?? null, mode: ctx.mode };
    if (!decision.purge) return { rowsWritten: 0, report, cursor: { fp: fingerprint, deploy: deploymentId } };
    if (ctx.mode !== "live") return { report: { ...report, wouldPurge: PURGE_TAG } };
    await purge(PURGE_TAG);
    return { rowsWritten: 0, report: { ...report, purged: PURGE_TAG }, cursor: { fp: fingerprint, deploy: deploymentId } };
  };
}
