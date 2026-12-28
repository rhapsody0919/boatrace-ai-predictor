/**
 * 会場の攻略ガイドの記事に検索から外す印が付いたら、直に組み立てるリンク（レース詳細の攻略ガイド・会場の格子）が送り先へ向き、
 * 送り先が無ければ会場ページへ向くこと。印の無い会場は今までどおり記事へ向くこと。DB・ネットには繋がず、時計にも依らない。
 */
import assert from "node:assert/strict";
import { createElement } from "react";
import { BLOG_SEARCH_EXCLUSIONS } from "../../src/config/blogSearchExclusions.js";
import { getVenueGuidePath } from "../../src/utils/venueUtils.js";
import { renderJsx } from "../lib/renderJsx.js";

for (const key of Object.keys(BLOG_SEARCH_EXCLUSIONS)) delete BLOG_SEARCH_EXCLUSIONS[key];
const codes = Array.from({ length: 24 }, (_, i) => i + 1);
const before = codes.map((code) => getVenueGuidePath(code));
assert.ok(before.every((path) => path.startsWith("/blog/venue-")), "印が無ければ 24場とも記事");

BLOG_SEARCH_EXCLUSIONS["venue-hamanako"] = { seeInstead: { path: "/venue/6", label: "浜名湖の会場ページ" } };
BLOG_SEARCH_EXCLUSIONS["venue-omura"] = { seeInstead: { path: "/blog/omura-wind-direction-guide", label: "大村の風の記事" } };
BLOG_SEARCH_EXCLUSIONS["venue-miyajima"] = {};
const expected = new Map([
  [6, "/venue/6"],
  [24, "/blog/omura-wind-direction-guide"],
  [17, "/venue/17"],
]);
const after = codes.map((code) => expected.get(code) ?? before[code - 1]);
assert.deepEqual(codes.map((code) => getVenueGuidePath(code)), after);
assert.equal(getVenueGuidePath("06"), "/venue/6", "0埋めの会場コード");

// 会場の格子（/guide の「会場別攻略ガイド」）も同じ行き先
const ROUTER = new URL(import.meta.resolve("react-router-dom"));
const boot = await renderJsx(ROUTER, { children: null }, { exportName: "MemoryRouter" });
await boot.unmount();
const { VenueSection } = await import("../../src/pages/ContentHubVenueSection.jsx");
const view = await renderJsx(ROUTER, { children: createElement(VenueSection) }, { exportName: "MemoryRouter" });
const hrefs = [...view.container.querySelectorAll("a.guide-venue-card")].map((a) => a.getAttribute("href"));
assert.deepEqual(hrefs, after);
await view.unmount();

console.log("verify-venue-guide-excluded-links: OK");
