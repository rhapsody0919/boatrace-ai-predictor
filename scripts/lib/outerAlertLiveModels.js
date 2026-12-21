/**
 * 締切前の再予想（5・6号艇アラート、ADR-0117）の木7本（LightGBM の dump_model() の JSON）を、manifest の sha256 と照らして読む。
 * manifest は scripts/ml/outer_alert/dump_live_models.py が出す形（version・models: {名前: {sha256}}・win_model・cond_models: {s2, s3}）。
 * sha256 が違う・木が欠ければ throw（違う木で値を書かない）。中身の取り出し（Storage か手元の dir）は bytesOf で受け取る。
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compileModel } from "../../src/pure/lgbmTreeEval.js";

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** 1本の木を照らしてから変換する */
export function compileVerified(name, bytes, manifest) {
  const want = manifest?.models?.[name]?.sha256;
  if (!/^[0-9a-f]{64}$/.test(want ?? "")) throw new Error(`締切前の再予想の manifest に ${name} の sha256 が無い`);
  const got = sha256(bytes);
  if (got !== want) throw new Error(`${name} の sha256 が manifest と違う（${got.slice(0, 12)}… ≠ ${want.slice(0, 12)}…）`);
  return compileModel(JSON.parse(Buffer.from(bytes).toString("utf8")));
}

/**
 * manifest の木を全部読む。
 * @param {object} manifest
 * @param {(name: string) => Buffer|Uint8Array} bytesOf 木の名前から中身
 * @returns {{ version: string, win: object, s2: object[], s3: object[] }}
 */
export function liveModelsFrom(manifest, bytesOf) {
  const s2 = manifest?.cond_models?.s2;
  const s3 = manifest?.cond_models?.s3;
  if (!manifest?.version || !manifest?.win_model || !Array.isArray(s2) || !s2.length || !Array.isArray(s3) || !s3.length)
    throw new Error("締切前の再予想の manifest に version・win_model・cond_models（s2・s3）が無い");
  const load = (name) => compileVerified(name, bytesOf(name), manifest);
  return { version: manifest.version, win: load(manifest.win_model), s2: s2.map(load), s3: s3.map(load) };
}

/** 手元の dir（manifest.json と木の JSON）から読む。木の版を変えたときの照合（verify-outer-alert-live-models.js）用 */
export function readLiveModelsDir(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  return { manifest, models: liveModelsFrom(manifest, (name) => readFileSync(join(dir, name))) };
}
