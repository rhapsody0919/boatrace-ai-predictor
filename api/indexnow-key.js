/**
 * IndexNow の鍵ファイル（https://www.boat-ai.jp/{key}.txt）。鍵は repo に置かず、環境変数 INDEXNOW_KEY から返す。
 * vercel.json の rewrite（/:key.txt → /api/indexnow-key?key=:key）はオーナーが足す（手順はこの機能の PR 本文）。
 * 要求の key が環境変数と一致したときだけ、本文に鍵だけを UTF-8 のテキストで返す（仕様: Option 1）。
 */
import { KEY_PATTERN } from "../scripts/lib/indexNow.js";

export default function handler(req, res) {
  const expected = process.env.INDEXNOW_KEY ?? "";
  const asked = new URL(req.url, "https://www.boat-ai.jp").searchParams.get("key") ?? "";
  if (!KEY_PATTERN.test(expected) || asked !== expected) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("not found");
    return;
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.end(expected);
}
