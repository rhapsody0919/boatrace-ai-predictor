// botPage.js から字のまま移した、bot 向けページの HTML の小さな部品（エスケープ・リンク・一覧・AI 紹介・ブログ欄）。副作用なし
import { dataGuideHtml } from "./botDataGuideHtml.js";
import { HOME_STEPS_TITLE } from "../../src/pure/homeStepsTitle.js";
export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export const span = (text) => (text ? ` <span>${escapeHtml(text)}</span>` : "");

export const link = (href, text) =>
  `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`;
const listOf = (tag, items) =>
  `<${tag}>\n${items.map((x) => `<li>${escapeHtml(x)}</li>`).join("\n")}\n</${tag}>`;

// 説明文の直後の運営・データ・成績の3行（PV09 T2）。人の HomeAiIntro の .home-ai-intro__facts と同じ要素・同じ並び
function aiIntroFactsHtml(f) {
  const updated = f.data.updated
    ? ` <time datetime="${escapeHtml(f.data.updated.datetime)}">${escapeHtml(f.data.updated.text)}</time>`
    : "";
  return [
    "<ul>",
    `<li><span>${escapeHtml(f.operator.text)}</span> ${link(f.operator.link.href, f.operator.link.text)}</li>`,
    `<li><span>${escapeHtml(f.data.text)}</span>${updated}</li>`,
    `<li><span>${escapeHtml(f.results.text)}</span> ${f.results.links.map((l) => link(l.href, l.text)).join(" ")} <span>${escapeHtml(f.results.note)}</span></li>`,
    "</ul>",
  ].join("\n");
}

// 人のトップの HomeAiTabGuide と同じ並び（題 → 導入 → 見出しと説明の行 → 例のリンク）。題は h3 にせず段落に置く
// （トップの見出しの並びは verify-bot-page-function が固定している）。ja 以外は g が無く空
function aiTabGuideHtml(g) {
  if (!g) return [];
  const row = (i) =>
    `<li><strong>${escapeHtml(i.label)}</strong><span>${escapeHtml(i.text)}</span></li>`;
  return [
    "<div>",
    `<p>${escapeHtml(g.title)}</p>`,
    `<p>${escapeHtml(g.lead)}</p>`,
    `<ul>\n${g.items.map(row).join("\n")}\n</ul>`,
    `<p>${escapeHtml(g.note)}</p>`,
    `<p>${escapeHtml(g.example.lead)}${link(g.example.href, g.example.text)}</p>`,
    "</div>",
  ];
}

// 人のトップの HomeAiIntro と同じ並び（見出し → 説明文 → 運営・データ・成績の3行 → 紹介文 → 2つの確かめ方 → データの入口 → よくある質問）
export function aiIntroHtml(a) {
  const tools = a.tools.map(
    (tool) =>
      `<div>\n<p>${escapeHtml(tool.name)}</p>\n<p>${escapeHtml(tool.where)}</p>\n${listOf("ul", tool.questions)}\n</div>`,
  );
  // 人の画面と同じ <details>。人の画面は閉じている（答えは DOM にある）。ボット向けは開いた形で出す
  const faq = a.faqItems.map(
    ({ question, answer }) =>
      `<details open>\n<summary>${escapeHtml(question)}</summary>\n<p>${escapeHtml(answer)}</p>\n</details>`,
  );
  return [
    "<section>",
    `<h2>${escapeHtml(a.title)}</h2>`,
    `<p>${escapeHtml(a.lead)}</p>`,
    aiIntroFactsHtml(a.facts),
    ...a.paragraphs.slice(0, 1).map((p) => `<p>${escapeHtml(p)}</p>`),
    ...aiTabGuideHtml(a.aiTabGuide),
    ...a.paragraphs.slice(1).map((p) => `<p>${escapeHtml(p)}</p>`),
    ...(a.aiPrediction
      ? [`<p>${link(a.aiPrediction.href, a.aiPrediction.text)} <span>${escapeHtml(a.aiPrediction.note)}</span></p>`]
      : []),
    "<div>",
    `<h3>${escapeHtml(a.checkTitle)}</h3>`,
    ...tools,
    // ja だけ（dataGuide が出るのも ja だけ）。人の画面の .home-ai-intro__steps-title と同じ文
    ...(a.dataGuide ? [`<p>${escapeHtml(HOME_STEPS_TITLE)}</p>`] : []),
    listOf("ol", a.steps),
    `<p>${link(a.venuesLink.href, a.venuesLink.text)}</p>`,
    `<p>${escapeHtml(a.note)}</p>`,
    `<p>${escapeHtml(a.ageNotice)}</p>`,
    "</div>",
    ...dataGuideHtml(a.dataGuide, escapeHtml),
    "<div>",
    `<h3>${escapeHtml(a.faqTitle)}</h3>`,
    ...faq,
    "</div>",
    "</section>",
  ].join("\n");
}

// 人のトップのブログ欄と同じ並び（見出し → 説明 → 注目記事 → 新着記事 → 一覧へのリンク）
export function blogHtml(b) {
  const card = (post) =>
    `<li><a href="${escapeHtml(post.href)}"><span>${escapeHtml(post.category)}</span> <h3>${escapeHtml(post.title)}</h3> <p>${escapeHtml(post.description)}</p> <span>${escapeHtml(post.readTime)}</span></a></li>`;
  return [
    "<section>",
    `<h2>${escapeHtml(b.title)}</h2>`,
    `<p>${escapeHtml(b.lead)}</p>`,
    ...b.groups.flatMap((g) => [
      `<h3>${escapeHtml(g.heading)}</h3>`,
      `<ul>\n${g.posts.map(card).join("\n")}\n</ul>`,
    ]),
    `<p>${link(b.allPostsLink.href, b.allPostsLink.text)}</p>`,
    "</section>",
  ].join("\n");
}

// まもなく締切のレース（BOA-1690）。人の UpcomingDeadlineRaces と同じ並び（会場名 R → 締切予定 → グレード・優勝戦 → 1号艇。注意度の札は入れない）。
// 人の画面はスマホで4行目以降を隠すが、PC の幅では全部見えるので、ボットは全行を出す。「もっと見る」のボタンは入れない。
// 本日開催中の欄（section#today-venues）の中に置くので、入れ物は section でなく div、行は li でなく p にする
// （欄の中の li は会場の一覧の行、section の閉じは欄の終わり。verify-bot-page-function がそう読む）
export function upcomingDeadlineHtml(u) {
  const row = (r) =>
    [
      `<p><a href="${escapeHtml(r.href)}">`,
      `<span>${escapeHtml(r.race)}</span>`,
      ` <span>${escapeHtml(r.deadline.label)}</span> <span>${escapeHtml(r.deadline.value)}</span>`,
      span(r.gradeLabel),
      span(r.finalLabel),
      r.racer ? `${span(r.racer.name)}${span(r.racer.rank)}` : "",
      "</a></p>",
    ].join("");
  return ["<div>", `<h3>${escapeHtml(u.title)}</h3>`, ...u.rows.map(row), "</div>"].join(
    "\n",
  );
}
