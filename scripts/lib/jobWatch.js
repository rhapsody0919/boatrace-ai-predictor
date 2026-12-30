/**
 * 定期の job の見張り（.github/workflows/job-watch.yml、ADR-0097 の追記「定期の job の見張り」）の純粋関数。
 * 事実（GitHub の run・ログ・Issue）の取得は scripts/watch/job-watch.js が行い、ここは分類と判定だけをする。
 * 分類は規則で行う（LLM は使わない）。
 */

/**
 * 失敗のログを分類する
 * - config: 鍵・設定の誤り。rerun しても直らない。鍵の Issue に集める
 * - external-block: 公式サイト等の外部が 403・429・503 を返した。ADR-0067 で取得を止める決まりなので rerun しない
 * - transient: Supabase・GitHub 等の 5xx・時間切れ・通信の失敗。許可の一覧の workflow だけ1回 rerun する
 * - other: 上のどれでもない（コードの誤り等）。rerun しない
 *
 * @param {string} text 失敗した job のログ（末尾の一部でよい）
 * @returns {"config" | "external-block" | "transient" | "other"}
 */
export function classifyLog(text) {
  const t = String(text ?? "");
  if (
    /Invalid API key|invalid_api_key|Bad credentials|JWT (?:expired|malformed)|invalid JWT|No API key found|supabase(?:Key|Url) is required|HTTP 401\b|status(?: code)?:? 401\b|\b401 Unauthorized|が無い（Environment|secret .{0,40}(?:not set|未設定)/i.test(
      t,
    )
  ) {
    return "config";
  }
  if (
    /(?:boatrace\.jp|kyoteibiyori|official).{0,200}\b(?:403|429|503)\b|\b(?:403|429|503)\b.{0,200}(?:boatrace\.jp|kyoteibiyori)/is.test(
      t,
    )
  ) {
    return "external-block";
  }
  if (
    /\b403 Forbidden\b|HTTP 403\b|permission denied for (?:table|schema|relation)/i.test(
      t,
    )
  ) {
    return "config";
  }
  if (
    /(?:supabase|github|vercel|linear)[^\n]{0,40}\b50[0234]\b|ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|socket hang up|fetch failed|upstream connect error|\b50[0234]\b.{0,80}(?:supabase|github|vercel|Bad Gateway|Service Unavailable|Gateway Time-?out|Internal Server Error)|exceeded the maximum execution time|canceling statement due to statement timeout|The operation was canceled/i.test(
      t,
    )
  ) {
    return "transient";
  }
  return "other";
}

const LOG_TAIL = 200_000;

/**
 * 失敗した job のログ（末尾）を読んで分類する。時間切れの job は cancelled になる（BOA-1162）ので、時間切れと分かった run だけ
 * cancelled の job のログも読む。ログが残っていない job（fetchLog が null）は logMissing にして、知らせる側に残す
 * @param {{ id: number, conclusion: string | null }[]} jobs
 * @param {{ timedOut: boolean, fetchLog: (jobId: number) => Promise<string | null> }} opts
 */
export async function classifyFailedJobs(jobs, { timedOut, fetchLog }) {
  const texts = [];
  let logMissing = false;
  for (const j of jobs.filter(
    (x) =>
      x.conclusion === "failure" ||
      x.conclusion === "timed_out" ||
      (timedOut && x.conclusion === "cancelled"),
  )) {
    const text = await fetchLog(j.id);
    if (text === null) logMissing = true;
    else texts.push(text.slice(-LOG_TAIL));
  }
  return { category: classifyLog(texts.join("\n")), logMissing };
}

/** GitHub の job の既定の上限（timeout-minutes を書かないとき） */
const DEFAULT_TIMEOUT_MINUTES = 360;

/**
 * workflow の YAML から、job ごとの name と timeout-minutes を読む（jobs: の下の2字下げの key と、その直下の4字下げの行だけ）。
 * 書いていない job は既定の360分。式（${{ }}）で書いた timeout-minutes は読めないので既定のまま
 * @param {string} yamlText
 * @returns {{ key: string, name: string | null, timeout: number }[]}
 */
export function jobTimeouts(yamlText) {
  const jobs = [];
  let inJobs = false;
  let cur = null;
  for (const line of String(yamlText ?? "").split("\n")) {
    if (/^jobs:\s*$/.test(line)) {
      inJobs = true;
      continue;
    }
    if (/^[A-Za-z_]/.test(line)) inJobs = false;
    if (!inJobs) continue;
    // 行末の注釈（ #...）は読み飛ばす（scrape-racer-season-stats.yml の `timeout-minutes: 330 # ...`）
    const key = line.match(/^ {2}([\w-]+):\s*(?:#.*)?$/);
    if (key) {
      cur = { key: key[1], name: null, timeout: DEFAULT_TIMEOUT_MINUTES };
      jobs.push(cur);
      continue;
    }
    if (!cur) continue;
    const name = line.match(
      /^ {4}name:\s*(?:(['"])(.*?)\1|(.+?))\s*(?:\s#.*)?$/,
    );
    if (name) cur.name = name[2] ?? name[3];
    const timeout = line.match(/^ {4}timeout-minutes:\s*(\d+)\s*(?:#.*)?$/);
    if (timeout) cur.timeout = Number(timeout[1]);
  }
  return jobs;
}

/**
 * API の job の名前（matrix は「key (値)」か、name の式を解いたもの）に当たる YAML の job の上限。
 * 当たらなければ、その workflow の中で最も短い上限（時間切れを見落とさない側に倒す）
 */
const findJob = (apiName, jobs) => {
  const prefixOf = (name) =>
    name?.includes("${{") ? name.slice(0, name.indexOf("${{")) : "";
  return jobs.find(
    (j) =>
      apiName === j.key ||
      apiName === j.name ||
      apiName.startsWith(`${j.key} (`) ||
      (prefixOf(j.name) !== "" && apiName.startsWith(prefixOf(j.name))),
  );
};

function timeoutFor(apiName, jobs) {
  const hit = findJob(apiName, jobs);
  if (hit) return hit.timeout;
  return jobs.length > 0
    ? Math.min(...jobs.map((j) => j.timeout))
    : DEFAULT_TIMEOUT_MINUTES;
}

/**
 * 結論が cancelled の run が、GitHub の時間切れ（timeout-minutes）で止まったものか（BOA-1162）。
 * GitHub は時間切れの job を timed_out でなく cancelled にする（run の結論も cancelled）。ログはどちらも
 * 「The operation was canceled.」で、時間切れの文言は check run の annotation にしか出ない（見張りの token は checks を読めない）。
 * そこで、取り消された job が、その job の上限の分まで動いていたかで見分ける（2026-10-26 の実測: 上限 60分で 60.3分、15分で 15.3分）。
 * - job が1つも無い: 待ちの間に concurrency で後の run に置き換えられた → 時間切れでない
 * - 上限より短く取り消された: 動いている間に concurrency で置き換えられたか、人が取り消した → 時間切れでない
 * 上限の分まで動いた後に置き換え・人の取り消しが来たものは時間切れに数える（知らせる側に倒す）
 *
 * @param {{ name: string, conclusion: string | null, started_at: string | null, completed_at: string | null }[]} apiJobs
 * @param {string} yamlText その run の SHA の workflow の YAML
 */
export function cancelledByTimeout(apiJobs, yamlText) {
  const jobs = jobTimeouts(yamlText);
  return apiJobs.some(
    (j) =>
      j.conclusion === "cancelled" &&
      Boolean(j.started_at && j.completed_at) &&
      // started_at は秒の丸めで実際の開始より少し後になりうるので、0.5分の余裕を見る
      (Date.parse(j.completed_at) - Date.parse(j.started_at)) / 60_000 >=
        timeoutFor(j.name, jobs) - 0.5,
  );
}

/** workflow の YAML を、jobs の下の key ごとの本文に割る（jobTimeouts と同じ切り方）。字下げが崩れていれば空 */
function jobBlocks(yamlText) {
  const blocks = [];
  let inJobs = false;
  let cur = null;
  for (const line of String(yamlText ?? "").split("\n")) {
    if (/^jobs:\s*$/.test(line)) {
      inJobs = true;
      continue;
    }
    if (/^[A-Za-z_]/.test(line)) inJobs = false;
    if (!inJobs) continue;
    const key = line.match(/^ {2}([\w-]+):\s*(?:#.*)?$/);
    if (key) {
      cur = { key: key[1], name: null, text: "" };
      blocks.push(cur);
      continue;
    }
    if (!cur) continue;
    cur.text += `${line}\n`;
    const name = line.match(
      /^ {4}name:\s*(?:(['"])(.*?)\1|(.+?))\s*(?:\s#.*)?$/,
    );
    if (name) cur.name = name[2] ?? name[3];
  }
  return blocks;
}

/**
 * workflow が `${{ secrets.X }}` で使う鍵の名前のうち、カナリア（key-canary.yml）の YAML に無いもの。
 * カナリアが見る鍵の一覧は写しを持たず、カナリアの YAML から読む。GITHUB_TOKEN は自動で渡る物なので数えない。
 * コメント行の中の書き方は数えない。
 * jobNames（失敗した job の名前）を渡すと、その job の段と jobs より前（workflow の env）だけで数える。
 * 段が読めない（字下げが崩れた等）・どの段にも当たらない・jobNames が空のときは、workflow の全体で数える（閉じない側に倒す）
 * @param {string} workflowYaml
 * @param {string} canaryYaml
 * @param {string[] | null} [jobNames]
 * @returns {string[]} 名前の順
 */
export function secretsOutsideCanary(
  workflowYaml,
  canaryYaml,
  jobNames = null,
) {
  const yaml = String(workflowYaml ?? "");
  const blocks = jobBlocks(yaml);
  const hits = (jobNames ?? []).map((n) => findJob(n, blocks));
  const scope =
    hits.length > 0 && hits.every(Boolean)
      ? [yaml.split(/^jobs:\s*$/m)[0], ...hits.map((h) => h.text)].join("\n")
      : yaml;
  const names = (t) =>
    new Set(
      [
        ...String(t ?? "")
          .replace(/^\s*#.*$/gm, "")
          .matchAll(/\$\{\{\s*secrets\.([A-Za-z_]\w*)\s*\}\}/g),
      ].map((m) => m[1]),
    );
  const covered = names(canaryYaml);
  return [...names(scope)]
    .filter((n) => n !== "GITHUB_TOKEN" && !covered.has(n))
    .sort();
}

/**
 * 鍵の誤りの run について、カナリアが見ない鍵（失敗した job の段だけ）と、直ったか（同じ workflow の後の run で、失敗した job と
 * 同じ名前の job が success。skipped は数えない）を調べる関数を作る。YAML と run の jobs は同じ物を1回だけ取る
 * @param {{ fetchYaml: (path: string, ref: string) => Promise<string>, fetchJobs: (runId: number) => Promise<object[]>, canaryPath: string }} io
 */
export function keyScope({ fetchYaml, fetchJobs, canaryPath }) {
  const memo = (fn) => {
    const cache = new Map();
    return (...a) => {
      const k = a.join("@");
      if (!cache.has(k)) cache.set(k, fn(...a));
      return cache.get(k);
    };
  };
  const yamlAt = memo(fetchYaml);
  const jobsOf = memo(fetchJobs);
  const failedNames = async (r) =>
    (await jobsOf(r.id))
      .filter((j) =>
        ["failure", "timed_out", "cancelled"].includes(j.conclusion),
      )
      .map((j) => j.name);
  return {
    outsideCanaryOf: async (r) =>
      secretsOutsideCanary(
        await yamlAt(r.path, r.head_sha),
        await yamlAt(canaryPath, "master"),
        await failedNames(r),
      ),
    recovered: async (r, runs) => {
      const names = new Set(await failedNames(r));
      const later = runs
        .filter(
          (o) =>
            o.path === r.path &&
            o.status === "completed" &&
            Date.parse(o.created_at) > Date.parse(r.created_at),
        )
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      for (const o of later) {
        const jobs = await jobsOf(o.id);
        if (jobs.some((j) => names.has(j.name) && j.conclusion === "success"))
          return true;
      }
      return false;
    },
  };
}

/**
 * 鍵の誤りの run のうち、カナリアが見ない鍵の誤りで、まだ直ったと言えない物
 * @param {{ path: string, created_at: string, category: string, outsideCanary?: string[] }[]} classified
 * @param {object[]} runs
 * @param {ReturnType<typeof keyScope>} scope
 */
export async function uncoveredKeyRuns(classified, runs, scope) {
  const out = [];
  for (const r of classified.filter((x) => x.category === "config")) {
    const outsideCanary = r.outsideCanary ?? (await scope.outsideCanaryOf(r));
    if (outsideCanary.length > 0 && !(await scope.recovered(r, runs)))
      out.push({ ...r, outsideCanary });
  }
  return out;
}

/**
 * 範囲外の鍵の run が残る間も、範囲内の run は rerun する。そのコメント（run ごとの印 recovered）
 * @param {{ id: number, attempt: number }[]} fresh
 * @param {boolean} dryRun
 * @param {(run: object, reason: string) => string} lineOf
 */
export function recoveredComment(fresh, dryRun, lineOf) {
  const head = dryRun
    ? "試運転なので rerun していない。rerun するはずだったもの"
    : "鍵が直った範囲の失敗を1回ずつ rerun する";
  return `${head}:\n${fresh
    .map((r) => `${lineOf(r, "")}\n${runMarker(r.id, r.attempt, "recovered")}`)
    .join("\n")}`;
}

/**
 * 鍵の Issue に書く、カナリアの範囲外の鍵の run が残っているというコメント。書いていない run（印が無い）が無ければ null
 * （1時間ごとの見回りで同じコメントを重ねない）
 * @param {{ id: number, attempt: number, outsideCanary: string[] }[]} uncovered
 * @param {Set<string>} done 既に書いた印
 * @param {(run: object, reason: string) => string} lineOf run を1行にする
 */
export function uncoveredComment(uncovered, done, lineOf) {
  const fresh = uncovered.filter(
    (r) => !done.has(runMarker(r.id, r.attempt, "uncovered")),
  );
  if (fresh.length === 0) return null;
  const keys = [...new Set(uncovered.flatMap((r) => r.outsideCanary))];
  return [
    `カナリアは成功したが、カナリアが見ない鍵の誤りで落ちた run が残っている。カナリアの範囲外の鍵: ${keys.join("・")}。手で確かめて閉じる（同じ workflow の後の run が成功すれば自動で閉じる。rerun もしない）。`,
    ...fresh.map(
      (r) => `${lineOf(r, "")}\n${runMarker(r.id, r.attempt, "uncovered")}`,
    ),
  ].join("\n");
}

/** JST の日付（YYYY-MM-DD） */
export const jstDate = (iso) =>
  new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(0, 10);

/**
 * 1本の失敗した run をどう扱うかを決める
 *
 * @param {{ id: number, path: string, attempt: number, createdAt: string, category: string,
 *           newerRun: boolean, outsideCanary?: string[], logMissing?: boolean }} run newerRun は、同じ workflow の後の run が成功済みか動いているか。
 *   logMissing は、失敗した job のログに読めない物がある（rerun しない）。
 *   outsideCanary は、その workflow が使う鍵のうちカナリアが見ない物（secretsOutsideCanary）
 * @param {{ rerunAllowed: Set<string>, now: Date, canaryOkAfter?: boolean }} ctx
 *   canaryOkAfter は、この run より後にカナリアが成功しているか（鍵は正しい）
 * @returns {{ action: "rerun" | "key-issue" | "key-issue-uncovered" | "failure-issue", reason: string }}
 */
export function decideRun(run, { rerunAllowed, now, canaryOkAfter = false }) {
  if (run.category === "config") {
    // カナリアが見ない鍵の誤りは、カナリアが緑でも直ったと言えない（閉じない・rerun しない）
    if (run.outsideCanary?.length > 0)
      return {
        action: "key-issue-uncovered",
        reason: `鍵・設定の誤り。カナリアが見ない鍵（${run.outsideCanary.join("・")}）を使う workflow なので、カナリアが緑でも直ったとは言えない`,
      };
    if (canaryOkAfter)
      return {
        action: "failure-issue",
        reason:
          "鍵・設定の誤りに見える失敗だが、カナリアは緑（prod-jobs の鍵は正しい）。workflow の env の渡し忘れか試験の側",
      };
    return { action: "key-issue", reason: "鍵・設定の誤り" };
  }
  const why = rerunBlockers(run, { rerunAllowed, now });
  // 読めなかったログに、rerun してはいけない失敗（外部の 403・429 等）があるかもしれない
  if (run.logMissing) why.push("ログが読めない job がある");
  if (run.category === "transient" && why.length === 0) {
    return { action: "rerun", reason: "一時的な失敗（1回だけ rerun）" };
  }
  const label =
    {
      transient: "一時的な失敗",
      "external-block": "外部が 403・429・503（ADR-0067、rerun しない）",
      other: "コード・その他の失敗",
    }[run.category] ?? run.category;
  return {
    action: "failure-issue",
    reason:
      why.length > 0 && run.category === "transient"
        ? `${label}。rerun しない: ${why.join("・")}`
        : label,
  };
}

/** rerun してはいけない理由（空なら rerun してよい） */
export function rerunBlockers(run, { rerunAllowed, now }) {
  const why = [];
  if (!rerunAllowed.has(run.path)) why.push("許可の一覧に無い");
  if (run.attempt !== 1)
    why.push(`${run.attempt}回目の実行（rerun は1回まで）`);
  // 日付を実行時に決める job は、日をまたいで rerun すると別の日を処理する（rerun は元の SHA のまま動く）
  if (jstDate(run.createdAt) !== jstDate(now.toISOString()))
    why.push("日をまたいだ");
  if (run.newerRun) why.push("同じ workflow の後の run が成功済みか動いている");
  return why;
}

/**
 * 鍵が直ったとき（開いた鍵の Issue より後のカナリアが成功）、鍵の誤りで落ちた run のうち rerun してよいもの
 * @param {{ id: number, path: string, attempt: number, createdAt: string, category: string, newerRun: boolean }[]} runs
 */
export function recoveryReruns(runs, { rerunAllowed, now }) {
  return runs.filter(
    (r) =>
      r.category === "config" &&
      rerunBlockers(r, { rerunAllowed, now }).length === 0,
  );
}

/** Issue のコメントに入れる、同じ run を2回書かないための印 */
export const runMarker = (runId, attempt, kind) =>
  `<!-- job-watch:${kind}:${runId}:${attempt} -->`;

/** Issue の本文・コメントから、既に書いた印を集める */
export function handledMarkers(texts) {
  const set = new Set();
  for (const t of texts) {
    for (const m of String(t ?? "").matchAll(
      /<!-- job-watch:[a-z-]+:\d+:\d+ -->/g,
    ))
      set.add(m[0]);
  }
  return set;
}

/** 毎晩の網羅の表（e2e-nightly.yml が作る artifact e2e-coverage-map）をこの日数より古いままにしない */
export const NIGHTLY_MAX_AGE_DAYS = 7;
/** workflow が master に入ってからこの日数までは、run が無くても知らせない（最初の日の誤報を避ける） */
export const NIGHTLY_FIRST_RUN_GRACE_DAYS = 8;

const DAY_MS = 86_400_000;

/**
 * 毎晩の網羅の表が古いか（docs/design/ci-minutes-reduction/design.md 12章。PR の選別が古い表で選ばないための見張り）
 * - master で成功した最新の run が NIGHTLY_MAX_AGE_DAYS より古い → 古い
 * - 成功した run がまだ無い → workflow が master に入ってから NIGHTLY_FIRST_RUN_GRACE_DAYS を過ぎたときだけ古い。
 *   入った時刻が分からない（workflow が無い）ときは知らせない
 *
 * @param {{ now: Date, lastSuccessAt: string | null, workflowCreatedAt: string | null }} input ISO の時刻
 * @returns {{ stale: boolean, reason: string }}
 */
export function nightlyTableStale({ now, lastSuccessAt, workflowCreatedAt }) {
  if (lastSuccessAt) {
    const days = (now.getTime() - Date.parse(lastSuccessAt)) / DAY_MS;
    return days > NIGHTLY_MAX_AGE_DAYS
      ? {
          stale: true,
          reason: `毎晩の網羅の表（E2E Nightly）の最後の成功が ${jstDate(lastSuccessAt)}（${Math.floor(days)}日前）。${NIGHTLY_MAX_AGE_DAYS}日を超えた。PR の選別が古い表で選ばないよう、E2E Nightly の失敗を直す`,
        }
      : { stale: false, reason: "" };
  }
  if (!workflowCreatedAt) return { stale: false, reason: "" };
  const days = (now.getTime() - Date.parse(workflowCreatedAt)) / DAY_MS;
  return days > NIGHTLY_FIRST_RUN_GRACE_DAYS
    ? {
        stale: true,
        reason: `毎晩の網羅の表（E2E Nightly）が master で一度も成功していない（workflow が入ってから ${Math.floor(days)}日）`,
      }
    : { stale: false, reason: "" };
}

/**
 * 毎晩の網羅の表の見張りの項目（job-watch-failure に書く1行と印）。古くない、または同じ最後の成功の分を書いた後なら null。
 * GitHub への問い合わせは gh（scripts/watch/job-watch.js の gh と同じ形）で受け取る。
 * workflow は一覧（per_page=100、2026-11-09 時点で46本）から探すので、まだ入っていなくても 404 で止まらない
 *
 * @param {{ gh: Function, repo: string, now: Date, done: Set<string>, file?: string }} input
 * @returns {Promise<{ text: string, marker: string } | null>}
 */
export async function nightlyFailureItem({
  gh,
  repo,
  now,
  done,
  file = "e2e-nightly.yml",
}) {
  const { workflows } = await gh(
    "GET",
    `/repos/${repo}/actions/workflows?per_page=100`,
  );
  const wf = workflows.find((w) => w.path === `.github/workflows/${file}`);
  const runs = wf
    ? (
        await gh(
          "GET",
          `/repos/${repo}/actions/workflows/${file}/runs?branch=master&status=success&per_page=1`,
        )
      ).workflow_runs
    : [];
  const last = runs[0] ?? null;
  const stale = nightlyTableStale({
    now,
    lastSuccessAt: last?.created_at ?? null,
    workflowCreatedAt: wf?.created_at ?? null,
  });
  if (!stale.stale) return null;
  const marker = runMarker(last?.id ?? 0, 1, "stale");
  return done.has(marker) ? null : { text: `- ${stale.reason}`, marker };
}
