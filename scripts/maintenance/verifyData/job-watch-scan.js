/**
 * job-watch-scan.js - scripts/watch/job-watch.js の scan（定期の job の見回り）を、偽の GitHub API で1回回して確かめる（verify の部品）。
 * 本文の字は読まず、scan が GitHub に問い合わせた道（どの一覧・どの run の job・どの YAML）と、Issue に書いた項目（印）で見る。
 *
 * globalThis.fetch を偽（下の github）に差し替える。偽は api.github.com の道ごとに場面の値を返し、知らない道は 404 にする
 * （scan はそこで fail＝process.exit(1) するので、process.exit も差し替えて例外にする）。本物の GitHub には繋がない。
 * check は呼ぶ verify の check(label, pass, detail)。
 */
import { readFileSync } from "node:fs";

const CONFIG = JSON.parse(
  readFileSync(new URL("../../watch/job-watch.json", import.meta.url), "utf8"),
);
const REPO = "o/r";
const WATCHED = ".github/workflows/e2e-live.yml";
// scan の「今」を固定する。実時刻で「n分前」の run を作ると、JST 0時の直後は前の日の run になり、同じ日だけの rerun の確かめが赤になる
const NOW = Date.parse("2026-10-20T03:00:00Z"); // JST 12:00
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [NOW]));
  }
  static now() {
    return NOW;
  }
}
const iso = (minAgo) => new Date(NOW - minAgo * 60_000).toISOString();
const YAML = "jobs:\n  e2e-live:\n    timeout-minutes: 60\n";
const MARK = (id, kind) => `<!-- job-watch:${kind}:${id}:1 -->`;

/** run の行（GitHub の workflow_runs の形） */
const run = (id, conclusion, extra = {}) => ({
  id,
  name: "E2E Live",
  run_number: id,
  run_attempt: 1,
  path: WATCHED,
  head_branch: "master",
  head_sha: `sha${id}`,
  head_repository: { full_name: REPO },
  event: "schedule",
  status: "completed",
  conclusion,
  created_at: iso(120 - id),
  html_url: `https://example.invalid/runs/${id}`,
  ...extra,
});
/** job の行（started_at から minutes 分で終わった） */
const job = (id, conclusion, minutes) => ({
  id,
  name: "e2e-live",
  conclusion,
  started_at: iso(200),
  completed_at: iso(200 - minutes),
});

/** Issue も毎晩の表も無い場面の欄 */
const emptyIssues = () => ({ closed: {}, comments: {}, workflows: [] });

/** 場面: 時間切れの cancelled・置き換えの cancelled・push の失敗・PR の失敗・閉じた Issue に印のある失敗・毎晩の表が古い */
function scene() {
  return {
    runs: [
      run(1, "cancelled"),
      run(2, "cancelled"),
      run(3, "failure", { event: "push" }),
      run(4, "failure", { event: "pull_request" }),
      run(5, "failure"),
      run(6, "success", { path: ".github/workflows/key-canary.yml" }),
    ],
    jobs: {
      1: [job(11, "cancelled", 60.3)],
      2: [job(21, "cancelled", 2.8)],
      3: [job(31, "failure", 4)],
      5: [job(51, "failure", 4)],
    },
    closed: {
      "job-watch-failure": [{ number: 90, body: "閉じた" }],
    },
    comments: { 90: [{ body: `- 前に書いた\n${MARK(5, "failure")}` }] },
    workflows: [
      {
        path: ".github/workflows/e2e-nightly.yml",
        created_at: iso(60 * 24 * 30),
      },
    ],
  };
}

const respond = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () =>
    typeof body === "string" ? body : body == null ? "" : JSON.stringify(body),
});

/** 偽の api.github.com。道と query で場面の値を返し、呼ばれた道と書いた本文を requests に積む */
function fakeGithub(s, requests) {
  return async function github(url, init = {}) {
    const u = new URL(url);
    const method = init.method ?? "GET";
    const q = u.searchParams;
    const p = u.pathname.replace(`/repos/${REPO}`, "");
    requests.push({
      method,
      path: p,
      query: u.search,
      body: init.body ? JSON.parse(init.body) : null,
    });
    if (method !== "GET") return respond(201, { number: 100 });
    if (p === "/actions/runs")
      return respond(200, {
        workflow_runs: q.get("page") === "1" ? s.runs : [],
      });
    if (p === "/issues" && q.get("state") === "open")
      return respond(200, s.open?.[q.get("labels")] ?? []);
    if (p === "/issues" && q.get("state") === "closed")
      return respond(200, s.closed[q.get("labels")] ?? []);
    let m = /^\/issues\/(\d+)\/comments$/.exec(p);
    if (m)
      return respond(
        200,
        q.get("page") === "1" ? (s.comments[m[1]] ?? []) : [],
      );
    m = /^\/actions\/runs\/(\d+)\/jobs$/.exec(p);
    if (m) return respond(200, { jobs: s.jobs[m[1]] ?? [] });
    m = /^\/actions\/jobs\/(\d+)\/logs$/.exec(p);
    if (m)
      return respond(
        s.logStatus?.[m[1]] ?? 200,
        s.logs?.[m[1]] ?? "Error: something broke",
      );
    if (p.startsWith("/contents/"))
      return respond(200, s.contents?.[p.slice("/contents/".length)] ?? YAML);
    if (p === "/actions/workflows")
      return respond(200, { workflows: s.workflows });
    if (p === "/actions/workflows/e2e-nightly.yml/runs")
      return respond(200, { workflow_runs: [] });
    return respond(404, { message: "Not Found" });
  };
}

/** scan を場面 s で1回回し、{ requests, posts（Issue・コメントの本文）, error } を返す */
async function runScan(s) {
  const requests = [];
  const saved = {
    fetch: globalThis.fetch,
    exit: process.exit,
    log: console.log,
    error: console.error,
    env: { ...process.env },
  };
  Object.assign(process.env, {
    GITHUB_TOKEN: "fake-token",
    GITHUB_REPOSITORY: REPO,
  });
  delete process.env.GITHUB_OUTPUT;
  globalThis.fetch = fakeGithub(s, requests);
  globalThis.Date = FixedDate;
  const errors = [];
  console.log = () => {};
  console.error = (...a) => errors.push(a.map(String).join(" "));
  process.exit = (code) => {
    throw new Error(`process.exit(${code}): ${errors.join(" / ")}`);
  };
  let error = null;
  try {
    const { scan } = await import("../../watch/job-watch.js");
    await scan();
  } catch (e) {
    error = e.message;
  } finally {
    globalThis.fetch = saved.fetch;
    globalThis.Date = RealDate;
    process.exit = saved.exit;
    console.log = saved.log;
    console.error = saved.error;
    for (const k of ["GITHUB_TOKEN", "GITHUB_REPOSITORY", "GITHUB_OUTPUT"]) {
      if (saved.env[k] === undefined) delete process.env[k];
      else process.env[k] = saved.env[k];
    }
  }
  const posts = requests
    .filter((r) => r.method === "POST")
    .map((r) => r.body?.body ?? "")
    .join("\n");
  return { requests, posts, error };
}

/**
 * 場面: 鍵の Issue が開いていて、カナリアは緑、落ちた run（job collect）は HTTP 401（鍵の誤り）。
 * workflow は gate（SLACK_WEBHOOK_URL、カナリアの範囲外）と collect（secret）の2つの job。数えるのは失敗した job collect の段だけ。
 * later は、その後の同じ workflow の run の job: success は collect が success、gate-only は gate が success で collect が skipped
 * （growth-gsc-daily は10時台以外 gate だけ動き run 全体が success になる）。rerun は、許可の一覧の workflow の範囲内の失敗を足す
 */
function keyIssueScene({ secret, later = null, rerun = false }) {
  const canary = ".github/workflows/key-canary.yml";
  const allowed = CONFIG.rerunAllowed[0];
  const wf = (key) =>
    `jobs:\n  gate:\n    steps:\n      - env:\n          S: \${{ secrets.SLACK_WEBHOOK_URL }}\n  collect:\n    steps:\n      - env:\n          K: \${{ secrets.${key} }}\n`;
  const collect = (id, conclusion) => ({
    ...job(id, conclusion, 4),
    name: "collect",
  });
  return {
    runs: [
      run(7, "failure", { created_at: iso(12) }),
      run(8, "success", { path: canary, created_at: iso(2) }),
      ...(later ? [run(9, "success", { created_at: iso(6) })] : []),
      ...(rerun
        ? [run(10, "failure", { path: allowed, created_at: iso(11) })]
        : []),
    ],
    jobs: {
      7: [collect(71, "failure")],
      9:
        later === "success"
          ? [collect(91, "success")]
          : [
              { ...job(92, "success", 1), name: "gate" },
              collect(93, "skipped"),
            ],
      10: [collect(101, "failure")],
    },
    logs: {
      71: "::error::Supabase が HTTP 401 を返した（Invalid API key）",
      101: "::error::Supabase が HTTP 401 を返した（Invalid API key）",
    },
    open: {
      "job-watch-key": [
        { number: 200, created_at: iso(10), body: "鍵の Issue" },
      ],
    },
    contents: {
      [WATCHED]: wf(secret),
      [allowed]: wf("SUPABASE_URL"),
      [canary]: "env:\n  S: ${{ secrets.SUPABASE_URL }}\n",
    },
    ...emptyIssues(),
  };
}

async function checkKeyIssueClose({ check }) {
  const closed = (r) =>
    r.requests.some(
      (q) =>
        q.method === "PATCH" &&
        q.path === "/issues/200" &&
        q.body?.state === "closed",
    );
  const GSC = "GOOGLE_SERVICE_ACCOUNT_KEY";
  const outside = await runScan(keyIssueScene({ secret: GSC }));
  check(
    "鍵の Issue: カナリアが緑でも、範囲外の鍵（失敗した job の段の GOOGLE_SERVICE_ACCOUNT_KEY）の run が残っていれば閉じず、コメントに範囲外の鍵だけを書く（gate の SLACK_WEBHOOK_URL は書かない）",
    outside.error === null &&
      !closed(outside) &&
      outside.posts.includes(`カナリアの範囲外の鍵: ${GSC}。`) &&
      outside.posts.includes(MARK(7, "uncovered")),
    outside.error ?? outside.posts,
  );
  const inside = await runScan(keyIssueScene({ secret: "SUPABASE_URL" }));
  check(
    "鍵の Issue: 失敗した job の段が範囲内の鍵だけなら（別の job の SLACK_WEBHOOK_URL は数えない）、カナリアが緑のとき従来どおり閉じる",
    inside.error === null && closed(inside),
    inside.error ?? inside.posts,
  );
  const recovered = await runScan(
    keyIssueScene({ secret: GSC, later: "success" }),
  );
  check(
    "鍵の Issue: 範囲外の鍵でも、後の run で失敗した job と同じ名前の job が success なら閉じる",
    recovered.error === null && closed(recovered),
    recovered.error ?? recovered.posts,
  );
  const gateOnly = await runScan(
    keyIssueScene({ secret: GSC, later: "gate-only" }),
  );
  check(
    "鍵の Issue: 後の run が success でも、gate が success で collect が skipped なら（失敗した job が動いていない）閉じない",
    gateOnly.error === null &&
      !closed(gateOnly) &&
      gateOnly.posts.includes(MARK(7, "uncovered")),
    gateOnly.error ?? gateOnly.posts,
  );
}

async function checkKeyIssueRerun({ check }) {
  const pass = await runScan(
    keyIssueScene({ secret: "GOOGLE_SERVICE_ACCOUNT_KEY", rerun: true }),
  );
  const closed = pass.requests.some(
    (q) => q.method === "PATCH" && q.path === "/issues/200",
  );
  check(
    "鍵の Issue: 範囲外の run が残っていても、範囲内の run の rerun は通す（閉じることだけ止める）",
    pass.error === null &&
      !closed &&
      pass.posts.includes(MARK(10, "recovered")) &&
      !pass.posts.includes(MARK(7, "recovered")),
    pass.error ?? pass.posts,
  );
}

/**
 * 場面: 時間切れの cancelled の run 1 は job のログが status を返し、別の run 3 は普通に失敗。
 * run 10 は許可の一覧の workflow で、job 101 のログは一時的な失敗、job 102 のログは status を返す
 */
function missingLogScene(status) {
  const allowed = CONFIG.rerunAllowed[0];
  return {
    ...emptyIssues(),
    runs: [
      run(1, "cancelled"),
      run(3, "failure"),
      run(10, "failure", { path: allowed }),
    ],
    jobs: {
      1: [job(11, "cancelled", 60.3)],
      3: [job(31, "failure", 4)],
      10: [job(101, "failure", 4), job(102, "failure", 4)],
    },
    logs: { 101: "Error: read ECONNRESET" },
    logStatus: { 11: status, 102: status },
  };
}

async function checkMissingLog({ check }) {
  const r = await runScan(missingLogScene(404));
  const itemOf = (id) =>
    r.posts.split("\n").find((l) => l.includes(`/runs/${id})`)) ?? "";
  check(
    "job のログが 404 でも scan は止まらず、時間切れの run を「ログは読めなかった」と書き、ほかの失敗も書く（ログを読めた run の行には書かない）",
    r.error === null &&
      r.posts.includes(MARK(1, "failure")) &&
      itemOf(1).includes("時間切れ") &&
      itemOf(1).includes("ログは読めなかった") &&
      r.posts.includes(MARK(3, "failure")) &&
      !itemOf(3).includes("ログは読めなかった"),
    r.error ?? r.posts,
  );
  check(
    "一部の job のログが 404 の run は、読めたログが一時的な失敗でも rerun にしない",
    r.error === null &&
      r.posts.includes(MARK(10, "failure")) &&
      !r.posts.includes(MARK(10, "rerun")) &&
      itemOf(10).includes("ログは読めなかった"),
    r.error ?? r.posts,
  );
}

/** 404 の場面の対照（ログが読めれば今どおり）と、404 以外の失敗 */
async function checkLogReadStatus({ check }) {
  const readable = await runScan(missingLogScene(200));
  check(
    "同じ場面でログが全部読めれば、許可の一覧の一時的な失敗は rerun にする",
    readable.error === null && readable.posts.includes(MARK(10, "rerun")),
    readable.error ?? readable.posts,
  );
  for (const status of [401, 403, 500]) {
    const bad = await runScan(missingLogScene(status));
    check(
      `job のログが ${status} なら今どおり scan は失敗し、何も書かない`,
      Boolean(bad.error?.includes(`が ${status} を返した`)) && bad.posts === "",
      bad.error ?? bad.posts,
    );
  }
}

export async function checkJobWatchScan({ check }) {
  // job-watch.js は GITHUB_TOKEN・GITHUB_REPOSITORY を import のときに読むので、最初の import は runScan の中で
  const r = await runScan(scene());
  const { CANARY_PATH } = await import("../../watch/job-watch.js");
  check(
    "job-watch.js のカナリアの path（CANARY_PATH）は .github/workflows/key-canary.yml",
    CANARY_PATH === ".github/workflows/key-canary.yml",
    CANARY_PATH,
  );
  const got = (path) => r.requests.filter((q) => q.path === path);
  const runsList = got("/actions/runs");
  check(
    "scan は偽の GitHub で最後まで回る（知らない道に問い合わせない）",
    r.error === null,
    r.error ?? "",
  );
  check(
    "見回りは master の run だけを一覧で取る（branch=master と、窓の始まり created>=）",
    runsList.length > 0 &&
      runsList.every(
        (q) =>
          new URLSearchParams(q.query).get("branch") === "master" &&
          /^>=\d{4}-\d{2}-\d{2}T/.test(
            new URLSearchParams(q.query).get("created"),
          ),
      ),
    JSON.stringify(runsList),
  );
  check(
    "scan が cancelled を候補に入れ、その run の SHA の YAML の上限（cancelledByTimeout）で時間切れだけを拾う（置き換えの cancelled は書かない）",
    r.posts.includes(MARK(1, "failure")) &&
      !r.posts.includes(":2:1 -->") &&
      got("/contents/.github/workflows/e2e-live.yml")
        .map((q) => q.query)
        .sort()
        .join(",") === "?ref=sha1,?ref=sha2",
    r.posts,
  );
  check(
    "見回りは push で動く見張りの対象も数え、PR（pull_request）の run は数えない",
    r.posts.includes(MARK(3, "failure")) &&
      !r.posts.includes(":4:1 -->") &&
      got("/actions/runs/4/jobs").length === 0,
    r.posts,
  );
  check(
    "scan は閉じた Issue（state=closed・since）の本文・コメントの印も数え、既に書いた run は書き直さず、その job も読み直さない",
    r.requests.some(
      (q) =>
        q.path === "/issues" &&
        new URLSearchParams(q.query).get("state") === "closed" &&
        new URLSearchParams(q.query).get("since"),
    ) &&
      got("/issues/90/comments").length > 0 &&
      !r.posts.includes(MARK(5, "failure")) &&
      got("/actions/runs/5/jobs").length === 0,
    JSON.stringify(r.requests.map((q) => q.path + q.query)),
  );
  check(
    "scan は毎晩の網羅の表が古いときの項目（印 stale）を job-watch-failure に足す",
    r.requests.some(
      (q) =>
        q.method === "POST" &&
        q.body?.labels?.[0] === "job-watch-failure" &&
        q.body.body.includes("<!-- job-watch:stale:0:1 -->"),
    ),
    r.posts,
  );
  await checkKeyIssueClose({ check });
  await checkKeyIssueRerun({ check });
  await checkMissingLog({ check });
  await checkLogReadStatus({ check });
}
