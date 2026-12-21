/**
 * 5号艇・6号艇アラートのモデル（manifest の models の全部。C1 で8本）を Supabase Storage（poirot バケットの models/outer_alert/<版>/）から落とし、
 * manifest.json の sha256 と照らす（docs/design/outer-boats-alert/plan.md §1 の手順1・§3）。
 * 無い・sha256 が違えば throw（違うモデルで値を固定しない）。storage-models.js（欠けても続く・sha256 を見ない）は使わない。
 *   node scripts/ml/outer_alert/download.js
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { supabase } from "../../lib/supabaseClient.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUCKET = "poirot";

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** manifest の models（{ ファイル名: { sha256 } }）を、落とす先と照らす値の一覧にする（純関数） */
export function modelEntriesOf(manifest) {
  const version = manifest?.version;
  const models = manifest?.models;
  if (!/^v\d+$/.test(version ?? "") || !models || typeof models !== "object") throw new Error("manifest.json に version（v1 等）と models が無い");
  const entries = Object.entries(models).map(([file, m]) => {
    if (!/^[\w.-]+$/.test(file) || !/^[0-9a-f]{64}$/.test(m?.sha256 ?? "")) throw new Error(`manifest の ${file} の名前か sha256 が不正`);
    return { file, sha256: m.sha256, storagePath: `models/outer_alert/${version}/${file}`, localPath: path.join("scripts/ml/models/outer_alert", version, file) };
  });
  if (entries.length === 0) throw new Error("manifest の models が空");
  return entries;
}

/** 落とした中身を照らす（純関数）。違えば throw */
export function assertSha(entry, buf) {
  const got = sha256(buf);
  if (got !== entry.sha256) throw new Error(`${entry.file} の sha256 が manifest と違う（${got.slice(0, 12)}… ≠ ${entry.sha256.slice(0, 12)}…）`);
}

async function main() {
  if (!supabase) throw new Error("Supabase の環境変数が無い");
  const manifest = JSON.parse(readFileSync(path.join(HERE, "manifest.json"), "utf8"));
  for (const entry of modelEntriesOf(manifest)) {
    const { data, error } = await supabase.storage.from(BUCKET).download(entry.storagePath);
    if (error || !data) throw new Error(`${BUCKET}/${entry.storagePath} を落とせない: ${error?.message ?? "中身が空"}`);
    const buf = Buffer.from(await data.arrayBuffer());
    assertSha(entry, buf);
    mkdirSync(path.dirname(entry.localPath), { recursive: true });
    writeFileSync(entry.localPath, buf);
    console.log(`${entry.file}: ${buf.length} バイト・sha256 一致 → ${entry.localPath}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  });
}
