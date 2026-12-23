/**
 * 配備の前の全件 E2E（release_pre_e2e、shadow）を定時ごとに数える純関数（docs/design/e2e-selected-scope/design.md 4章、段 C2-2b）。
 * 関所に e2e を加える（C2-3）前に、次の4つを出す。材料（run・ログ・配備）は呼ぶ側（scripts/maintenance/e2e-prerelease-shadow.js）が渡す。
 *   (a) 定時までに結果が出た回の割合
 *   (b) 止めていたはずの回（基準の run で緑だった試験の赤がある回）と、その赤の試験。本物の壊れ・揺れ・環境の分けは人が付ける
 *   (c) 続けて止めていたはずの回の最長
 *   (d) 確かめた sha と出た先の間のサイトの commit の本数と、出た先の e2e-release の結論
 */

/** 配備の定時（UTC の時:分。ADR-0106、JST 05:45・11:45・17:45） */
export const SLOTS_UTC = [
  [2, 45],
  [8, 45],
  [20, 45],
];

/** run を作った時刻の後の、最初の定時（ms） */
export function slotAfter(createdMs) {
  const d = new Date(createdMs);
  for (let day = 0; day < 2; day += 1) {
    for (const [h, m] of SLOTS_UTC) {
      const t = Date.UTC(
        d.getUTCFullYear(),
        d.getUTCMonth(),
        d.getUTCDate() + day,
        h,
        m,
      );
      if (t > createdMs) return t;
    }
  }
  throw new Error(`定時が見つからない: ${new Date(createdMs).toISOString()}`);
}

/** run-name（E2E Nightly pre-release sha=<sha>）から確かめた sha。配備の前の全件でなければ null */
export function preReleaseSha(runName) {
  return /pre-release sha=([0-9a-f]{7,40})/.exec(String(runName))?.[1] ?? null;
}

/** 試験の鍵: 「[project] › spec › 題」から spec の :行:列 を外した物（spec の行がずれても同じ鍵、e2e-new-reds.js と同じ考え） */
export function testKey(line) {
  return line
    .replace(/\s*─+\s*$/, "")
    .replace(/(\.spec\.js):\d+:\d+/, "$1")
    .trim();
}

/**
 * Playwright の list レポーターの末尾の集計（「N failed」「N flaky」の下の行）から、赤と揺れの試験の鍵を取る。
 * ログの行の頭（job 名・時刻）は外して読む。shard ごとのログをつないで渡してよい
 * @param {string} logText
 * @returns {{ failed: string[], flaky: string[] }}
 */
export function summaryTests(logText) {
  const out = { failed: new Set(), flaky: new Set() };
  let section = null;
  for (const raw of String(logText).split("\n")) {
    const line = raw.replace(/^.*?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, "");
    const head =
      /^\s*\d+ (failed|flaky|passed|skipped|did not run|interrupted)\b/.exec(
        line,
      );
    if (head) {
      section = head[1] === "failed" || head[1] === "flaky" ? head[1] : null;
      continue;
    }
    if (section && /^\s+\[[^\]]+\] › /.test(line))
      out[section].add(testKey(line));
    else section = null;
  }
  return { failed: [...out.failed].sort(), flaky: [...out.flaky].sort() };
}

/**
 * 定時ごとの行を作る。runs は作った順でなくてよい（ここで並べる）。基準は1つ前の完了した run の赤
 * @param {{ id: number, createdAt: string, updatedAt: string, status: string, conclusion: string | null, runName: string,
 *           failed?: string[], flaky?: string[] }[]} runs 配備の前の全件の run（e2e-nightly.yml の workflow_dispatch）
 * @param {{ sha: string, createdAt: string }[]} deployments Production の配備
 * @param {(base: string, head: string) => number | null} commitsBetween base から head までの commit の本数（読めなければ null）
 * @param {(sha: string) => string | null} releaseConclusion 出た先の e2e-release の結論（run が無ければ null）
 */
export function shadowRows(
  runs,
  deployments,
  commitsBetween,
  releaseConclusion,
) {
  const sorted = [...runs]
    .map((r) => ({
      ...r,
      sha: preReleaseSha(r.runName),
      created: Date.parse(r.createdAt),
    }))
    .filter((r) => r.sha)
    .sort((x, y) => x.created - y.created);
  let baseline = null;
  return sorted.map((r) => {
    const slot = slotAfter(r.created);
    const done = r.status === "completed";
    const onTime = done && Date.parse(r.updatedAt) <= slot;
    const failed = r.failed ?? [];
    const newReds = baseline ? failed.filter((k) => !baseline.has(k)) : failed;
    if (done) baseline = new Set(failed);
    const deployed = deployments
      .filter(
        (d) =>
          Date.parse(d.createdAt) >= slot &&
          Date.parse(d.createdAt) < slot + 3600_000,
      )
      .sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt))[0];
    return {
      slot: new Date(slot).toISOString(),
      runId: r.id,
      sha: r.sha,
      conclusion: r.conclusion,
      onTime,
      wouldBlock: onTime && r.conclusion === "failure" && newReds.length > 0,
      newReds,
      flaky: r.flaky ?? [],
      deployedSha: deployed?.sha ?? null,
      commitsAfter: deployed ? commitsBetween(r.sha, deployed.sha) : null,
      release: deployed ? releaseConclusion(deployed.sha) : null,
    };
  });
}

/** 行から (a)・(c) と、止めていたはずの回の数をまとめる */
export function shadowSummary(rows) {
  let streak = 0;
  let longest = 0;
  for (const r of rows) {
    streak = r.wouldBlock ? streak + 1 : 0;
    longest = Math.max(longest, streak);
  }
  return {
    slots: rows.length,
    onTime: rows.filter((r) => r.onTime).length,
    wouldBlock: rows.filter((r) => r.wouldBlock).length,
    longestBlockStreak: longest,
  };
}
