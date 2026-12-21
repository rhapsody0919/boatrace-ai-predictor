// /x/today の転送が、朝の投稿の札 m1〜m4 と今の札 a・b・c の utm_content を残し、形の違う札は捨てる（docs/design/morning-post-rebuild/plan.md §7）
// middleware 関数を直に呼ぶ。外部接続なし
import assert from "node:assert/strict";
import middleware from "../../middleware.js";

const redirected = async (d) => {
  const res = await middleware(new Request(`https://www.boat-ai.jp/x/today?d=${encodeURIComponent(d)}`));
  assert.equal(res.status, 302, `${d}: 302 でない`);
  return new URL(res.headers.get("location"));
};

for (const d of ["2026-12-23-m1", "2026-12-23-m2", "2026-12-23-m3", "2026-12-23-m4", "2026-12-23-a", "2026-12-23-b", "2026-12-23-c"]) {
  const to = await redirected(d);
  assert.equal(to.pathname, "/today");
  assert.equal(to.searchParams.get("utm_campaign"), "today_digest");
  assert.equal(to.searchParams.get("utm_content"), d, `${d}: utm_content が残らない`);
}
for (const d of ["2026-12-23-m0", "2026-12-23-m5", "2026-12-23-m", "2026-12-23-d", "2026-12-23-m1x", "x2026-12-23-m1"]) {
  const to = await redirected(d);
  assert.equal(to.searchParams.get("utm_content"), null, `${d}: 形の違う札が残った`);
}
console.log("verify-x-today-redirect-m: OK");
