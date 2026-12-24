// 録画の撮り足しの種が、record の引く鍵と一致し、4xx と接続先違いを持ち込まないことを守る（ADR-0077）
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { mergeHarLogs } from "../../e2e/har-merge.js";
import { seedFiles, seedRecordCache } from "../../e2e/record-seed.js";

const BASE = "http://localhost:4321";
const DB = "https://x.supabase.co";
const entry = (
  url,
  status = 200,
  startedDateTime = "2026-12-05T00:00:00Z",
) => ({
  startedDateTime,
  request: { method: "GET", url },
  response: { status, content: { text: "e30=", encoding: "base64" } },
});
const sha1 = (s) => createHash("sha1").update(s).digest("hex");

const files = seedFiles(
  [
    entry("http://localhost:0/api/a"),
    entry(`${DB}/rest/v1/t?id=in.(1,2)`),
    entry(`${DB}/rest/v1/missing`, 404),
    entry(`${DB}/rest/v1/bad`, 400),
  ],
  BASE,
);
assert.deepEqual(
  files.map((f) => f.name),
  [
    `${sha1(`GET ${BASE}/api/a `)}.har`,
    `${sha1(`GET ${DB}/rest/v1/t?id=in.(1,2) `)}.har`,
  ],
  "record の引く鍵（今の配り先の URL）と同じ名前になり、4xx は種にしない",
);

// 束ねると localhost:0 に戻り、同じ鍵の後から取った応答より種が勝つ
const merged = mergeHarLogs([
  { entries: [entry(`${BASE}/api/a`, 201, "2026-12-25T00:00:00Z")] },
  files[0].har.log,
]).har.log.entries;
assert.deepEqual(
  merged.map((e) => [e.request.url, e.response.status]),
  [["http://localhost:0/api/a", 200]],
);

const dir = mkdtempSync(path.join(tmpdir(), "e2e-seed-"));
try {
  const options = {
    entries: [entry(`${DB}/rest/v1/t`)],
    meta: { supabaseOrigin: DB },
    env: { VITE_SUPABASE_URL: `${DB}/` },
    baseOrigin: BASE,
    cacheDir: dir,
  };
  assert.equal(seedRecordCache(options), 1);
  const [name] = readdirSync(dir);
  const saved = JSON.parse(readFileSync(path.join(dir, name), "utf8"));
  assert.equal(saved.log.entries[0].response.content.text, "e30=");
  assert.throws(
    () =>
      seedRecordCache({
        ...options,
        env: { VITE_SUPABASE_URL: "https://y.supabase.co" },
      }),
    /違う/,
  );
  assert.throws(
    () => seedRecordCache({ ...options, entries: [] }),
    /1件も無い/,
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log("OK: E2E 録画の種まき");
