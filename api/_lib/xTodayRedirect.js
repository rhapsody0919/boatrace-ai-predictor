/**
 * X の投稿の /x/today?d=… から /today への転送先（utm 付き）。middleware.js が呼ぶ
 * 札は型 a・b と、型 v3 の c（BOA-1314）、朝の投稿の4つの型 m1〜m4（docs/design/morning-post-rebuild）。形の違う札は utm_content に残さない
 * @param {URL} url 届いた URL
 * @returns {URL}
 */
export function xTodayTarget(url) {
  const target = new URL("/today", url);
  target.searchParams.set("utm_source", "x");
  target.searchParams.set("utm_medium", "social");
  target.searchParams.set("utm_campaign", "today_digest");
  const content = url.searchParams.get("d");
  if (/^\d{4}-\d{2}-\d{2}-([abc]|m[1-4])$/.test(content ?? "")) {
    target.searchParams.set("utm_content", content);
  }
  return target;
}
