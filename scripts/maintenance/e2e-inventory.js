#!/usr/bin/env node
/**
 * e2e の棚卸し: 無意味・不要の「消す候補」を出す。読み取り専用（試験は消さない・書き換えない）。
 *   node scripts/maintenance/e2e-inventory.js [--report=e2e-results.json] [--json]
 * 判定は scripts/lib/e2eInventory.js。消す PR は候補ごとに別にして guard_weakening を通す。
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inventory, slowest, toMarkdown } from "../lib/e2eInventory.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const e2eDir = path.join(root, "e2e");
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);

const files = readdirSync(e2eDir, { recursive: true })
  .map((f) => String(f).split(path.sep).join("/"))
  .filter((f) => f.endsWith(".spec.js"))
  .sort();
const specs = files.map((f) => ({ path: f, source: readFileSync(path.join(e2eDir, f), "utf8") }));

const resolveExists = (specPath, rel) => {
  const base = path.resolve(e2eDir, path.dirname(specPath), rel);
  return [base, `${base}.js`, `${base}.json`, `${base}.mjs`, path.join(base, "index.js")].some(existsSync);
};

const result = inventory(specs, { resolveExists });
const reportPath = arg("report");
const slow = reportPath ? slowest(JSON.parse(readFileSync(reportPath, "utf8"))) : [];
console.log(process.argv.includes("--json") ? JSON.stringify({ ...result, slow }, null, 1) : toMarkdown(result, slow));
