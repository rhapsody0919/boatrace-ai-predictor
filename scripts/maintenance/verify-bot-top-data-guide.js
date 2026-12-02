#!/usr/bin/env node
/**
 * ボット向けのトップの「ボートレースのデータ分析で見られること」の節の HTML が、人の画面と同じ文・同じ行き先・同じ並びで、ja 以外では空になることを見る（2026-12-02）。
 *
 * 崩れると、bingbot・AI クローラーにデータの深いページ（/winning-technique・/today・/races・/racers）への入口の本文とリンクが届かないか、
 * 言語版に ja 専用のページへのリンクが混ざるか、ボット向けが人の画面の部分集合でなくなる（日中の照合 verify-bot-html-parity が赤）。
 * 節の HTML の関数と文の定数を呼ぶだけ。ネットワーク・DB・ファイルの読み出しに依らない。
 * 節をトップの AI 説明のどこに差すか（確かめ方の後・よくある質問の前）は botPageHtml.js の aiIntroHtml の並びで、本番の照合が見る。
 */
import { dataGuideHtml } from "../../api/_lib/botDataGuideHtml.js";
import { HOME_DATA_GUIDE } from "../../src/pure/homeDataGuide.js";

const failures = [];
let checked = 0;
function check(label, ok, detail) {
  checked += 1;
  if (!ok) failures.push(`${label}: ${detail}`);
}

// 呼び手（botPageHtml.js の escapeHtml）と同じ置き換え
const esc = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

// 文の定数（人の画面と共有）の中身。題・行き先・リンクの字は人の画面の e2e（home-data-guide.spec.js）と同じ
const hrefs = HOME_DATA_GUIDE.items.map((i) => i.href).join(",");
const labels = HOME_DATA_GUIDE.items.map((i) => i.label).join(",");
check("題", HOME_DATA_GUIDE.title === "ボートレースのデータ分析で見られること", HOME_DATA_GUIDE.title);
check("行き先は既存の4ページ（接頭辞なし）", hrefs === "/winning-technique,/today,/races,/racers", hrefs);
check("リンクの字", labels === "データ分析ツール,本日のデータ一覧,過去のレース結果,選手一覧", labels);
check(
  "導入と説明は空でない",
  [HOME_DATA_GUIDE.lead, ...HOME_DATA_GUIDE.items.map((i) => i.text)].every((s) => s.length > 10),
  "空の文がある",
);
for (const word of ["予想", "的中", "回収", "買い目", "本命", "%", "競艇", "数え"]) {
  check(`「${word}」が無い`, !JSON.stringify(HOME_DATA_GUIDE).includes(word), word);
}

// 節の HTML の形（題と導入は段落、行は「リンク＋説明」の li）
const html = dataGuideHtml(HOME_DATA_GUIDE, esc).join("\n");
const expected = [
  "<div>",
  "<p>ボートレースのデータ分析で見られること</p>",
  `<p>${HOME_DATA_GUIDE.lead}</p>`,
  "<ul>",
  ...HOME_DATA_GUIDE.items.map((i) => `<li><a href="${i.href}">${i.label}</a><span>${i.text}</span></li>`),
  "</ul>",
  "</div>",
].join("\n");
check("ja: 節の HTML", html === expected, html);
check("見出しの要素を足さない（トップの見出しの並びを変えない）", !/<h[1-6]/.test(html), html);

// エスケープは呼び手の関数を全ての文に通す
const tricky = { title: "a<b", lead: "c&d", items: [{ href: '/x"y', label: "e>f", text: "g'h" }] };
const trickyHtml = dataGuideHtml(tricky, esc).join("\n");
check(
  "全ての文をエスケープする",
  trickyHtml ===
    '<div>\n<p>a&lt;b</p>\n<p>c&amp;d</p>\n<ul>\n<li><a href="/x&quot;y">e&gt;f</a><span>g&#39;h</span></li>\n</ul>\n</div>',
  trickyHtml,
);

// ja 以外（モデルの dataGuide が null）は何も出さない
check("ja 以外は空", dataGuideHtml(null, esc).length === 0, "空でない");

if (failures.length > 0) {
  console.error(`✗ verify-bot-top-data-guide: ${failures.length}/${checked} 件が失敗`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`✓ verify-bot-top-data-guide: ${checked} 件を確認`);
