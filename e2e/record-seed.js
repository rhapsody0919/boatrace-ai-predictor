/**
 * 撮り直しの種まき（ADR-0077）: 今の録画の応答を record のキャッシュに入れ、無い通信だけを本番に取りに行かせる。
 * recordThrough（fixtures.js）はキャッシュにあれば取りに行かないので、古い応答が勝つ
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { canonicalUrl, harKey, LOCAL_ORIGIN_PLACEHOLDER } from "./har-merge.js";

/**
 * 録画のエントリ（本文は埋め込み済み）を、キャッシュに置くファイル名と中身にする（純関数）。
 * - 鍵は record と同じ組。/api の URL は録画では localhost:0 なので、今回の配り先に戻す
 * - 4xx は種にしない（適用前の 404・列なしの 400 が、撮り足しでは永久に残るため。取り直す）
 */
export function seedFiles(entries, baseOrigin) {
  return entries
    .filter((entry) => entry.response.status < 400)
    .map((entry) => {
      const url = entry.request.url.replace(
        LOCAL_ORIGIN_PLACEHOLDER,
        baseOrigin,
      );
      const request = { ...entry.request, url };
      const key = harKey(
        request.method,
        canonicalUrl(url),
        request.postData?.text,
      );
      return {
        name: `${createHash("sha1").update(key).digest("hex")}.har`,
        har: { log: { entries: [{ ...entry, request }] } },
      };
    });
}

/**
 * 種をキャッシュに書く。0件と、接続先が録画と違うとき（/rest の種が全部外れ、黙って全部撮り直しになる）は止める
 */
export function seedRecordCache({ entries, meta, env, baseOrigin, cacheDir }) {
  const origin = env.VITE_SUPABASE_URL && new URL(env.VITE_SUPABASE_URL).origin;
  if (origin && meta.supabaseOrigin && origin !== meta.supabaseOrigin)
    throw new Error(
      `今の録画の接続先（${meta.supabaseOrigin}）と VITE_SUPABASE_URL（${origin}）が違う。全部撮り直すなら E2E_RECORD_FRESH=1`,
    );
  const files = seedFiles(entries, baseOrigin);
  if (files.length === 0)
    throw new Error(
      "種にできる応答が今の録画に1件も無い。全部撮り直すなら E2E_RECORD_FRESH=1",
    );
  mkdirSync(cacheDir, { recursive: true });
  for (const { name, har } of files)
    writeFileSync(path.join(cacheDir, name), JSON.stringify(har));
  return files.length;
}
