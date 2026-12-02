/**
 * verify-manifest-retired-wording.js - PWA の manifest の説明に、廃止した機能の名前（展開予測、2026-11-27 #3622 で画面から撤去）と根拠の無い精度の語を出さない。
 * public/manifest.json を JSON として読むだけ。ネットワークにも DB にも接続しない。
 * 背景: manifest の description はホーム画面への追加・一部の検索の表示に使われ、画面の中身と食い違うと誤認の元になる
 * （マーケティング戦略 v0.2 の C11・OD-08、オーナー 2026-12-02 承認）。「AI予想」の語の扱いは別の判断なので、ここでは見ない。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "public/manifest.json"), "utf8"));
const RETIRED = ["展開予測", "高精度"];
const fields = { name: manifest.name, short_name: manifest.short_name, description: manifest.description };
const hits = Object.entries(fields).flatMap(([k, v]) => RETIRED.filter((w) => String(v ?? "").includes(w)).map((w) => `${k} に「${w}」`));
if (!manifest.description) hits.push("description が空");
if (hits.length) {
  console.error(`❌ manifest に廃止した機能・根拠の無い精度の語: ${hits.join("、")}`);
  process.exit(1);
}
console.log("✅ manifest の説明に廃止した機能の名前・精度の語は無い");
