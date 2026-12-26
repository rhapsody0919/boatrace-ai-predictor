/**
 * 規則の文書の削りが古くないかを見る（読むだけ）。案と経緯は docs/proposal/harness-rule-prune-2026-12-22.md の M3。
 * 前回の日は docs/proposal/harness-rule-prune-*.md の頭の「削りの日: YYYY-MM-DD」の行から読む。
 * 検証: scripts/maintenance/verify-harness-prune.js
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const DOC_DIR = "docs/proposal";
const RULE_FILES = ["AGENTS.md", ".claude/CLAUDE.md", ".claude/skills/owner-session/SKILL.md"];
/** 目安（根拠なし） */
export const HARNESS_PRUNE_STALE_DAYS = 30;

/** 削りの文書の本文の一覧から、最も新しい「削りの日」を返す。無ければ null */
export function latestPruneDate(texts) {
  const dates = texts.flatMap((t) => t.match(/^削りの日: (\d{4}-\d{2}-\d{2})/m)?.[1] ?? []);
  return dates.sort().at(-1) ?? null;
}

/** 行・バイト・日付つきの行の数 */
export function ruleFileStats(file, text) {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  return {
    file,
    lines: lines.length,
    bytes: Buffer.byteLength(text, "utf8"),
    datedLines: lines.filter((l) => /20\d\d-\d\d-\d\d/.test(l)).length,
  };
}

/** 前回の削りの日と今日（JST の暦日）から古さを判定する（純関数） */
export function judgeHarnessPrune(latestDate, files, now = new Date()) {
  if (!latestDate) return { stale: null, error: `${DOC_DIR} の削りの文書から「削りの日」を読めない` };
  const todayJst = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
  const ageDays = Math.round((Date.parse(todayJst) - Date.parse(latestDate)) / 86400000);
  const stale = ageDays >= HARNESS_PRUNE_STALE_DAYS;
  return {
    latestDate,
    ageDays,
    stale,
    staleThresholdDays: HARNESS_PRUNE_STALE_DAYS,
    files: stale ? files : undefined,
  };
}

export async function checkHarnessPrune(now = new Date()) {
  try {
    const read = (rel) => fs.readFile(path.join(ROOT, rel), "utf8");
    const docs = (await fs.readdir(path.join(ROOT, DOC_DIR))).filter((n) => /^harness-rule-prune-.*\.md$/.test(n));
    const latest = latestPruneDate(await Promise.all(docs.map((n) => read(`${DOC_DIR}/${n}`))));
    const files = await Promise.all(RULE_FILES.map(async (f) => ruleFileStats(f, await read(f))));
    return judgeHarnessPrune(latest, files, now);
  } catch (error) {
    return { stale: null, error: `規則の文書の削りの古さを読めない: ${error.message}` };
  }
}
