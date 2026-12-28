/**
 * llms.txt生成スクリプト
 *
 * AIアシスタント（ChatGPT/Perplexity/Gemini等）がサイト構成を把握しやすいよう、
 * llmstxt.org の慣習に沿ったサイト要約ファイルを public/llms.txt に出力する。
 * sitemap.xmlと同様、.github/workflows/update-sitemap.yml から日次実行される。
 *
 * 使い方: node scripts/generate-llms-txt.js
 */
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { getLlmsBlogPosts } from "../src/data/blogPosts.js";
import { sanitizeLlmsLinkText } from "./lib/outputEscape.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "../public");
const SITE_URL = "https://www.boat-ai.jp";

const CORE_PAGES = [
  {
    title: "トップページ（本日の開催場一覧）",
    path: "/",
    description:
      "全24場の開催状況と次のレース時刻から、各レースの出走表データと分析へ進める",
  },
  {
    title: "データ分析ツール",
    path: "/winning-technique",
    description:
      "出目分布・決まり手・モーター調子・6選手の勝率の変化・STのズレ・トップスタート・負け決まり手・逃げ成功時分布・展示タイムの9機能。会場・レースごとの傾向を確認できる分析ツール",
  },
  {
    title: "使い方ガイド",
    path: "/how-to-use",
    description: "龍神レーダーの使い方を6ステップで解説",
  },
  {
    title: "よくある質問",
    path: "/faq",
    description: "龍神レーダーの料金・使い方・データの見方に関するFAQ",
  },
  {
    title: "イン崩れ注意度の実績",
    path: "/accuracy",
    description:
      "イン崩れ注意度の段（崩れやすい・中くらい・堅め）ごとに、実際に1号艇が1着を逃した割合・件数を全国で数えた実績",
  },
  {
    title: "龍神レーダーについて",
    path: "/about",
    description: "龍神レーダーのサービス概要",
  },
];

export function buildLlmsTxt(posts = getLlmsBlogPosts()) {
  const lines = [];
  lines.push("# 龍神レーダー");
  lines.push("");
  lines.push(
    "> 選手成績・モーター・展示・スタートのデータを、過去の実際のレース結果で数えて見える化するボートレースのデータ分析サービス。予想（本命・買い目）を組み立てるのは利用者で、龍神レーダーはその材料になる件数・割合を出す。全24ボートレース場に対応し、完全無料・登録不要で利用できる。",
  );
  lines.push("");
  lines.push("## 主要ページ");
  lines.push("");
  for (const page of CORE_PAGES) {
    lines.push(
      `- [${page.title}](${SITE_URL}${page.path}): ${page.description}`,
    );
  }
  lines.push("");
  lines.push("## ブログ記事");
  lines.push("");

  const sortedPosts = [...posts].sort(
    (a, b) => new Date(b.date) - new Date(a.date),
  );
  for (const post of sortedPosts) {
    // Markdown のリンク先を閉じる括弧も含め、ID を URL の1区画として符号化する。
    const id = encodeURIComponent(post.id).replace(
      /[!'()*]/g,
      (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    lines.push(
      `- [${sanitizeLlmsLinkText(post.title)}](${SITE_URL}/blog/${id}): ${sanitizeLlmsLinkText(post.description)}`,
    );
  }
  lines.push("");

  return lines.join("\n");
}

function main() {
  console.log("Generating llms.txt...");
  const content = buildLlmsTxt();
  const outputPath = path.join(PUBLIC_DIR, "llms.txt");
  fs.writeFileSync(outputPath, content, "utf-8");
  console.log(
    `✅ llms.txt generated: ${outputPath} (${getLlmsBlogPosts().length} blog posts)`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
