/**
 * 締切2分前と1分前の3連単オッズを取る、Cron の job 'odds_near' のハンドラー（オーナー 2027-01-01）。
 *
 * race_odds に窓を足さず、専用の表 race_odds_near に置く（race_odds を「最新の1行」で読む読み手が壊れるため）。
 * スロットの offset（締切の3分前・2分前が期限）が、2分前・1分前の行になる。Cron の起動の秒は選べないので、
 * 期限の1分後（締切の120秒前・60秒前）まで関数の中で待ってから取る。1回の起動で取るスロットは、すべて同じ瞬間を
 * 待つため、レジストリでは concurrency を claimLimit と同じにする（順番待ちにすると狙いを過ぎる）。
 *
 * 書くのは、締切より前に受け取った発売中のページだけ。票0（0.0）は 0 のまま残す（parseLiveOddsPage）。
 * 取り逃し（狙いを過ぎた・締切時オッズの表示・受け取りが締切以後）は no_values にして、許容幅の後に expired で
 * 監視に出す（完了にすると、通知にも窓内取得率の分母にも入らない）。
 * 依存（締切の読み取り・書き込み・待ち）は引数、現在時刻は ctx.now で差し替えられる
 * （scripts/maintenance/verify-near-odds-job.js）。
 */
import { liveOddsUrl, parseLiveOddsPage } from "../liveOdds.js";
import { raceStartInstant } from "./time.js";

export const NEAR_ODDS_TABLE = "race_odds_near";

// スロットの offset（分）→ 締切の何分前のオッズか
const MINUTES_BEFORE = { [-3]: 2, [-2]: 1 };
// 待つ上限。起動が分の頭ちょうどで、関数の時計が DB より少し遅れていても待てるように、60秒に5秒を足す
const MAX_WAIT_MS = 65_000;
// 狙いの時刻をこれより過ぎたら取らない（「N分前」と呼べる範囲。起動が1回抜けたときに当たる）
const MAX_LATE_MS = 40_000;

const RACE_ID_RE = /^(\d{4}-\d{2}-\d{2})-(\d{2})-(\d{2})$/;

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function defaultLoadStartTime(client, raceId) {
  const { data, error } = await client
    .from("races")
    .select("start_time")
    .eq("race_id", raceId)
    .maybeSingle();
  if (error) {
    throw new Error(`締切の読み取りに失敗しました（${raceId}）: ${error.message}`);
  }
  if (!data?.start_time) throw new Error(`締切がありません（${raceId}）`);
  return data.start_time;
}

async function defaultSave(client, row) {
  const { error } = await client
    .from(NEAR_ODDS_TABLE)
    .upsert(row, { onConflict: "race_id,minutes_before" });
  if (error) {
    throw new Error(
      `締切前オッズの書き込みに失敗しました（${row.race_id}）: ${error.message}`,
    );
  }
}

/** スロット → 取る対象と、締切・狙いの時刻 */
async function planSlot(slot, client, loadStartTime) {
  const m = RACE_ID_RE.exec(String(slot.race_id));
  if (!m) throw new Error(`race_id の形式が不正です: ${String(slot.race_id)}`);
  const minutesBefore = MINUTES_BEFORE[slot.offset_min];
  if (!minutesBefore) throw new Error(`未知の offset: ${slot.offset_min}`);
  const startTime = await loadStartTime(client, slot.race_id);
  const deadline = raceStartInstant(m[1], startTime);
  return {
    page: { date: m[1], venue: Number(m[2]), raceNo: Number(m[3]), page: "3t" },
    minutesBefore,
    deadline,
    deadlineHhmm: startTime.slice(0, 5),
    target: deadline.getTime() - minutesBefore * 60_000,
  };
}

/** 受け取ったページを保存しない理由（保存できるなら null） */
function rejectReason(parsed, plan, capturedAt) {
  const retry = (outcome, error) => ({ outcome, error });
  if (parsed.final) return retry("no_values", "締切時オッズの表示になっていました");
  if (capturedAt >= plan.deadline) return retry("no_values", "受け取りが締切以後でした");
  if (!parsed.published) return retry("no_values", "オッズがありません（発売前・中止）");
  // ページの締切が races と違う（繰り下げ等）: 「N分前」が狂うので書かない。races が直れば、次の起動で狙い直す
  const official = parsed.deadlineTimes?.[plan.page.raceNo - 1];
  if (!official) console.warn(`⚠️ odds_near: ページの締切の行が読めず、races と照らせません（締切 ${plan.deadlineHhmm}）`);
  if (official && official.padStart(5, "0") !== plan.deadlineHhmm) {
    return retry("no_values", `締切が races（${plan.deadlineHhmm}）と違います: ${official}`);
  }
  // 出ている艇の数 n の全順列（欠場で n=5,4,3 なら 60・24・6通り）がそろわなければ、欠けた応答。
  // 穴: 1艇ぶんの組が丸ごと読めない応答は、欠場と見分けられない
  const combos = Object.keys(parsed.data.trifectaAll);
  const n = new Set(combos.flatMap((key) => key.split("-"))).size;
  if (n < 3 || combos.length !== n * (n - 1) * (n - 2)) {
    return retry("error", `3連単の組がそろいません（${n}艇で${combos.length}通り）`);
  }
  return null;
}

/**
 * @param {Object} [options]
 * @param {typeof defaultLoadStartTime} [options.loadStartTime]
 * @param {typeof defaultSave} [options.save]
 * @param {(ms: number) => Promise<void>} [options.sleep]
 */
export function createNearOddsSlotHandler({
  loadStartTime = defaultLoadStartTime,
  save = defaultSave,
  sleep = sleepMs,
} = {}) {
  return async function handleSlot(slot, ctx) {
    const plan = await planSlot(slot, ctx.client, loadStartTime);
    const base = { rowsWritten: 0, rowsParsed: 0, rowsExpected: 1 };
    const waitMs = plan.target - ctx.now().getTime();
    if (waitMs > MAX_WAIT_MS) {
      // 締切が後ろへ動いた等。試行回数を戻して、狙いの1分前まで戻す
      const retryAt = new Date(plan.target - 60_000);
      return { ...base, outcome: "not_due", releaseAttempt: true, retryAt };
    }
    if (-waitMs > MAX_LATE_MS) {
      const error = `狙いを過ぎたので取りません（${plan.minutesBefore}分前）`;
      console.warn(`⚠️ odds_near: ${slot.race_id} ${error}`);
      return { ...base, outcome: "no_values", error };
    }
    if (waitMs > 0) await sleep(waitMs);

    const requestedAt = ctx.now();
    const response = await ctx.politeFetch(liveOddsUrl(plan.page));
    if (!response.ok) {
      return { ...base, outcome: "error", error: `HTTP ${response.status}` };
    }
    const html = await response.text();
    const capturedAt = ctx.now();
    const parsed = parseLiveOddsPage("3t", html);
    const rejected = rejectReason(parsed, plan, capturedAt);
    if (rejected) {
      console.warn(`⚠️ odds_near: ${slot.race_id} ${plan.minutesBefore}分前: ${rejected.error}`);
      return { ...base, ...rejected };
    }

    const odds = parsed.data.trifectaAll;
    const live = ctx.mode === "live";
    if (live) {
      await save(ctx.client, {
        race_id: slot.race_id,
        minutes_before: plan.minutesBefore,
        trifecta_all: odds,
        official_updated_at: parsed.officialUpdatedAt,
        requested_at: requestedAt.toISOString(),
        captured_at: capturedAt.toISOString(),
        deadline_at: plan.deadline.toISOString(),
      });
    }
    return {
      ...base,
      outcome: "ok",
      rowsParsed: 1,
      rowsWritten: live ? 1 : 0,
      resultDigest: `3t:${Object.keys(odds).length}`,
    };
  };
}
