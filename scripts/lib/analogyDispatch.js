/**
 * BOA-271 アナロジー・ファインダー: GitHub Actions の workflow_dispatch を Vercel Cron から起動する（学習側 T10-7）。
 * GitHub Actions の schedule は遅れ・欠落が常態なので使わない（train-analogy.yml の冒頭と同じ判断）。
 *
 * - train: 週次の学習（train-analogy.yml）。日曜 JST 4:00
 * - v16_morning: v16 の朝のバッチ（analogy-v16-morning.yml、BOA-271 T2-5b）。JST 7:10・9:40・13:40 に起動し、
 *   7:40 は出走表の段（racecard の snapshot）が無い今日のレースがあるときだけ起動する（拾い直し。plan「朝のバッチ」）
 * - in_caution_nightly: BOA-822 イン崩れ注意度の夜の表（in-caution-nightly.yml、ADR-0095）。JST 2:30
 * - db_apply_reconcile: ADR-0097 db-apply の定期の突き合わせ（db-apply.yml の mode=reconcile）。毎時17分
 * - e2e_rerecord: E2E の録画の撮り直し（e2e-rerecord.yml、BOA-929）。JST 10:23・12:47・14:37・16:13。gate=true で、
 *   その日に採用済み・JST19時以降なら撮らない（schedule と同じ判定。e2e-recording.js gate）
 * - key_canary: 定期の job の鍵のカナリア（key-canary.yml、BOA-917）。30分ごと（7・37分）
 * レースごとの寄与度の日次の特徴量ジョブは廃止した（Q2、#1242）ので起動しない。
 *
 * 失敗（トークン未設定・dispatch の HTTP 失敗）は outcome:"error" で返す。レジストリの failureAlertAfter: 1 により、
 * scrape-monitor が1回目の失敗から Slack に出す。shadow は起動せず、起動するはずだったかだけを返す。
 */
export const GITHUB_REPO = "rhapsody0919/boatrace-ai-predictor";

/** JST の分（0〜1439） */
const jstMinutes = (d) => {
  const j = new Date(d.getTime() + 9 * 3600 * 1000);
  return j.getUTCHours() * 60 + j.getUTCMinutes();
};

/**
 * 朝のバッチの inputs（純粋関数）。07:00〜07:30 JST の起動（07:10 の枠）だけ quiet_on_failure="true" を渡し、
 * 失敗を Slack に出さない（07:40 の拾い直しがある。結果の欠けは data_health の確かめが拾う）。
 * ほかの枠・手動の回は何も渡さない（既定＝鳴らす）。
 * 注意: analogy-v16-morning.yml に quiet_on_failure の入力が無い間に渡すと GitHub が HTTP 422 で拒み朝のバッチが
 * 起動しない。workflow を先にマージしてから、これを出す
 */
export function morningInputs(now) {
  const m = jstMinutes(now);
  return m >= 7 * 60 && m < 7 * 60 + 30 ? { quiet_on_failure: "true" } : {};
}

export const DISPATCH_WORKFLOWS = Object.freeze({
  // inputs は workflow の on.workflow_dispatch.inputs に無いキーを入れると 422 になる
  train: { workflow: "train-analogy.yml", inputs: {} },
  // inputs は枠で変わる（inputsFor が優先。inputs は宣言の確かめ用の既定）
  v16_morning: {
    workflow: "analogy-v16-morning.yml",
    inputs: {},
    inputsFor: morningInputs,
  },
  // 毎晩は直近14日だけ（full・force は手動の workflow_dispatch で付ける）
  in_caution_nightly: { workflow: "in-caution-nightly.yml", inputs: {} },
  // ADR-0097 db-apply の定期の突き合わせ（scripts/lib/dbApplyDispatch.js が見張りを足して使う）
  db_apply_reconcile: {
    workflow: "db-apply.yml",
    inputs: { mode: "reconcile" },
  },
  // gate は boolean の入力。dispatch の API には文字列で渡す（workflow 側は github.event.inputs.gate == 'true' で見る）
  e2e_rerecord: { workflow: "e2e-rerecord.yml", inputs: { gate: "true" } },
  key_canary: { workflow: "key-canary.yml", inputs: {} },
  // 5号艇・6号艇アラートの朝のジョブ（JST 07:40・08:10。起動の日付は workflow が今日に固定する、ops-draft §1）
  outer_alert_morning: { workflow: "outer-alert-morning.yml", inputs: {} },
});

const MIN_MINUTES_BEFORE_DEADLINE = 10; // v16_morning.py の select_targets と同じ

/**
 * 朝のバッチの拾い直しが要るか（純粋関数）: 締切まで10分以上ある中止でない今日のレースのうち、racecard の snapshot が
 * 無いものがあるか
 * @param {{race_id:string, race_date:string, start_time:string|null, cancellation_status:string|null}[]} races
 * @param {Set<string>} withRacecard racecard の snapshot があるレース
 */
export function morningRetryNeeded(races, withRacecard, now) {
  return races.some((r) => {
    if (r.cancellation_status || !r.start_time) return false;
    const deadline = new Date(`${r.race_date}T${r.start_time}+09:00`);
    return (
      deadline.getTime() - now.getTime() >=
        MIN_MINUTES_BEFORE_DEADLINE * 60000 && !withRacecard.has(r.race_id)
    );
  });
}

/**
 * v16 の朝のバッチを起動するか。7:30〜7:50 の起動（7:40 の拾い直し）だけ、出走表の段が無いレースがあるか DB を見る。
 * ほかの起動は常に起動する（朝のバッチ自身が、作り直すレースを選ぶ）
 * @returns {Promise<{dispatch:boolean, reason:string}>}
 */
export async function morningShouldDispatch(ctx) {
  const now = ctx.now();
  const m = jstMinutes(now);
  if (m < 7 * 60 + 30 || m >= 7 * 60 + 50)
    return { dispatch: true, reason: "定時" };
  const date = new Date(now.getTime() + 9 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);
  const { data: races } = await ctx.client
    .from("races")
    .select("race_id,race_date,start_time,cancellation_status")
    .eq("race_date", date)
    .throwOnError();
  const { data: snaps } = await ctx.client
    .from("analogy_v16_snapshots")
    .select("race_id")
    .eq("stage", "racecard")
    .like("race_id", `${date}-%`)
    .throwOnError();
  const need = morningRetryNeeded(
    races ?? [],
    new Set((snaps ?? []).map((s) => s.race_id)),
    now,
  );
  return {
    dispatch: need,
    reason: need ? "出走表の段が無いレースがある" : "全レース作成済み",
  };
}

/** GitHub の REST API の共通のヘッダー（dispatch と、scripts/lib/dbApplyDispatch.js の runs・jobs の読み取り） */
export const githubHeaders = (token) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${token}`,
  "X-GitHub-Api-Version": "2022-11-28",
});

export async function dispatchWorkflow({ fetchImpl, token, workflow, inputs }) {
  const res = await fetchImpl(
    `https://api.github.com/repos/${GITHUB_REPO}/actions/workflows/${workflow}/dispatches`,
    {
      method: "POST",
      headers: { ...githubHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "master", inputs }),
    },
  );
  // 成功は 204（本文なし）。2xx 以外は失敗
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `${workflow} の dispatch が HTTP ${res.status}: ${text.slice(0, 200)}`,
    );
  }
}

/**
 * @param {keyof typeof DISPATCH_WORKFLOWS} target
 * @param {{fetchImpl?: typeof fetch, env?: Record<string, string|undefined>,
 *   shouldDispatch?: (ctx: object) => Promise<{dispatch: boolean, reason: string}>}} [deps]
 *   shouldDispatch を渡すと、起動の前に起動するかを決める（v16 の朝のバッチの 7:40 の拾い直し）
 */
export function createAnalogyDispatchRun(
  target,
  { fetchImpl = fetch, env = process.env, shouldDispatch = null } = {},
) {
  const def = DISPATCH_WORKFLOWS[target];
  if (!def) throw new Error(`不明な dispatch の対象: ${target}`);
  return async (ctx) => {
    const report = { target, workflow: def.workflow };
    if (shouldDispatch) {
      const decision = await shouldDispatch(ctx);
      report.reason = decision.reason;
      if (!decision.dispatch)
        return {
          rowsWritten: 0,
          report: { ...report, dispatched: false },
          body: { ...report, dispatched: false },
        };
    }
    if (ctx.mode !== "live") {
      return {
        rowsWritten: 0,
        report: { ...report, dispatched: false, wouldDispatch: true },
        body: { ...report, wouldDispatch: true },
      };
    }
    const token = env.GITHUB_ACTIONS_DISPATCH_TOKEN;
    if (!token) {
      return {
        outcome: "error",
        error: "GITHUB_ACTIONS_DISPATCH_TOKEN が未設定（Vercel の環境変数）",
      };
    }
    try {
      await dispatchWorkflow({
        fetchImpl,
        token,
        workflow: def.workflow,
        inputs: def.inputsFor ? def.inputsFor(ctx.now()) : def.inputs,
      });
    } catch (error) {
      return { outcome: "error", error: error.message };
    }
    return {
      rowsWritten: 0,
      report: { ...report, dispatched: true },
      body: { ...report, dispatched: true },
    };
  };
}
