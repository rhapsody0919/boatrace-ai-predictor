#!/usr/bin/env node
/**
 * e2e-prerelease-shadow.js - 配備の前の全件 E2E（release_pre_e2e、shadow）を定時ごとに数える（読むだけ。設計 docs/design/e2e-selected-scope/design.md 4章、段 C2-2b）。
 *
 *   node scripts/maintenance/e2e-prerelease-shadow.js [--limit=200] [--json]
 *
 * 材料は gh（読むだけ）: e2e-nightly.yml の workflow_dispatch の run（run-name の sha=）、赤の run の失敗ログの末尾の集計、
 * Production の配備（GitHub Deployments）、compare の commit の本数、e2e-release.yml の run。数え方は scripts/lib/e2ePrereleaseShadow.js。
 * 出す物: 定時ごとの表と (a) 定時に間に合った割合・止めていたはずの回・(c) 続けて止めていたはずの最長。(b) の分けは表の赤の試験を人が見て付ける。
 */
import { execFileSync } from "node:child_process";
import {
  shadowRows,
  shadowSummary,
  summaryTests,
} from "../lib/e2ePrereleaseShadow.js";

const REPO =
  process.env.GITHUB_REPOSITORY ?? "rhapsody0919/boatrace-ai-predictor";

function gh(args) {
  return execFileSync("gh", args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
}
const ghJson = (args) => JSON.parse(gh(args));

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

function fetchRows() {
  const limit = arg("limit", "200");
  const runs = ghJson([
    "run",
    "list",
    "--repo",
    REPO,
    "--workflow",
    "e2e-nightly.yml",
    "--event",
    "workflow_dispatch",
    "--limit",
    limit,
    "--json",
    "databaseId,createdAt,updatedAt,status,conclusion,displayTitle",
  ]).map((r) => ({
    id: r.databaseId,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    status: r.status,
    conclusion: r.conclusion,
    runName: r.displayTitle,
  }));
  for (const r of runs) {
    // 赤の run だけ失敗の job のログを読む（緑の run の揺れは止める判断に効かない）
    if (r.conclusion === "failure")
      Object.assign(
        r,
        summaryTests(
          gh(["run", "view", String(r.id), "--repo", REPO, "--log-failed"]),
        ),
      );
  }
  const deployments = ghJson([
    "api",
    `repos/${REPO}/deployments?environment=Production&per_page=100`,
  ]).map((d) => ({ sha: d.sha, createdAt: d.created_at }));
  const releases = ghJson([
    "run",
    "list",
    "--repo",
    REPO,
    "--workflow",
    "e2e-release.yml",
    "--limit",
    "200",
    "--json",
    "headSha,conclusion,createdAt",
  ]);
  const commitsBetween = (base, head) => {
    try {
      return Number(
        gh([
          "api",
          `repos/${REPO}/compare/${base}...${head}`,
          "--jq",
          ".ahead_by",
        ]).trim(),
      );
    } catch (error) {
      console.warn(
        `compare が読めない（${base}...${head}）: ${error.message.split("\n")[0]}`,
      );
      return null;
    }
  };
  const releaseConclusion = (sha) =>
    releases
      .filter((x) => x.headSha === sha)
      .sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1))[0]?.conclusion ??
    null;
  return shadowRows(runs, deployments, commitsBetween, releaseConclusion);
}

function printTable(rows, summary) {
  console.log(
    "| 定時（UTC） | run | 確かめた sha | 結論 | 間に合った | 止めていたはず | 新しい赤 | 揺れ | 出た sha | 間の commit | 出た後の e2e-release |",
  );
  console.log("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of rows) {
    const cells = [
      r.slot,
      r.runId,
      r.sha.slice(0, 9),
      r.conclusion ?? "未完了",
      r.onTime ? "○" : "×",
      r.wouldBlock ? "●" : "",
      r.newReds.join("<br>"),
      r.flaky.length,
      r.deployedSha?.slice(0, 9) ?? "",
      r.commitsAfter ?? "",
      r.release ?? "",
    ];
    console.log(`| ${cells.join(" | ")} |`);
  }
  console.log(
    `\n定時 ${summary.slots} 回: (a) 間に合った ${summary.onTime}・止めていたはず ${summary.wouldBlock}・(c) 続けて止めていたはずの最長 ${summary.longestBlockStreak}`,
  );
}

function main() {
  const rows = fetchRows();
  const summary = shadowSummary(rows);
  if (process.argv.includes("--json"))
    console.log(JSON.stringify({ summary, rows }, null, 2));
  else printTable(rows, summary);
}

try {
  main();
} catch (error) {
  console.error(`::error::${error.message}`);
  process.exit(1);
}
