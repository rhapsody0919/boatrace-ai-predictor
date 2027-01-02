/**
 * 記事の生の HTML の head を作る（docs/adr/0125 の決定6）。値は画面が出す物と同じにするため、描いた出力から取る:
 * title・description・canonical は React が出力の頭に並べた要素そのまま、OGP は同じ値と BlogPosting の JSON-LD の画像。
 * 受け渡しの印（data-page-head）は付けない（React が要素を引き継ぐ。付けると画面の中の移動の後に消える）
 */
const escapeAttr = (value) => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function pick(text, pattern, label) {
  const found = text.match(pattern)?.[1];
  if (found === undefined) throw new Error(`描いた出力に ${label} が無い`);
  return found;
}

function postingOf(rendered) {
  for (const [, json] of rendered.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    const data = JSON.parse(json);
    if (data["@type"] === "BlogPosting") return data;
  }
  throw new Error("描いた出力に BlogPosting の JSON-LD が無い");
}

/** 外枠の meta の content を差し替える。値は属性に書ける形で渡す。その meta が無ければ throw */
function setMeta(html, key, value) {
  const pattern = new RegExp(`(<meta\\s+(?:name|property)="${key}"\\s+content=")[^"]*(")`);
  if (!pattern.test(html)) throw new Error(`外枠に meta ${key} が無い`);
  return html.replace(pattern, (_, before, after) => `${before}${value}${after}`);
}

/**
 * @param {string} template 配備の index.html
 * @param {string} hoisted 描いた出力の頭の title・meta・link
 * @param {string} rendered 描いた出力の全部
 * @param {{ noindex: boolean }} options
 */
export function articleHead(template, hoisted, rendered, { noindex }) {
  const title = pick(hoisted, /<title>([^<]*)<\/title>/, "title");
  const description = pick(hoisted, /<meta name="description" content="([^"]*)"/, "description");
  const canonical = pick(hoisted, /<link rel="canonical" href="([^"]*)"/, "canonical");
  const posting = postingOf(rendered);
  // 画面の og:title はサイト名を付けない（useSocialMeta に渡す値）
  const socialTitle = title.replace(/ \| 龍神レーダー$/, "");
  const metas = {
    keywords: escapeAttr(posting.keywords),
    "og:title": socialTitle,
    "og:description": description,
    "og:image": escapeAttr(posting.image),
    "twitter:title": socialTitle,
    "twitter:description": description,
    "twitter:image": escapeAttr(posting.image),
    ...(noindex ? { robots: "noindex, follow" } : {}),
  };
  const shell = Object.entries(metas).reduce((html, [key, value]) => setMeta(html, key, value), template);
  if (!/<title>[^<]*<\/title>/.test(shell)) throw new Error("外枠に title が無い");
  // 外枠の title は描いた title に置き換える（2本にしない）
  return shell
    .replace(/<title>[^<]*<\/title>\s*/, "")
    .replace("</head>", () => `${hoisted}<meta property="og:url" content="${canonical}" />\n</head>`);
}
