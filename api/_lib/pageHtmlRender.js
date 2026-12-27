/**
 * 生の HTML の本文のモデル（src/pure/rawBody.js）を HTML の文字列にし、外枠（index.html）の `#root` に入れる（段2a）。
 * 副作用なし。全ての値を escapeHtml に通す（会場名・節名は DB の値）。
 * 本文は `<div data-raw-body="種類:指紋">` に入れる。指紋はモデルの内容の短い要約で、捨てた後に応答が替わったことの判定に使う（設計 §12.2）。
 * 色・余白の CSS は持たない（createRoot の最初の commit で #root の中身は置き換わる。見た目は別の段で visual-designer と決める）。
 */
import { createHash } from "node:crypto";
import { escapeHtml } from "./botPageHtml.js";

export const ROOT_EMPTY = '<div id="root"></div>';

export const fingerprintOf = (model) => createHash("sha256").update(JSON.stringify(model)).digest("hex").slice(0, 12);

const link = (href, text) => `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`;

/** @param {ReturnType<import("../../src/pure/rawBody.js").buildRawBodyModel>} model */
export function renderBodyHtml(model) {
  const sections = model.sections.map((s) => {
    const items = s.items.map((it) => `<li${it.hidden ? " hidden" : ""}>${it.href ? link(it.href, it.text) : escapeHtml(it.text)}</li>`).join("");
    const p = (text) => (text ? `<p>${escapeHtml(text)}</p>` : "");
    return `<section><h2>${escapeHtml(s.heading)}</h2>${p(s.lead)}${p(s.note)}${items ? `<ul>${items}</ul>` : ""}</section>`;
  });
  const nav = `<nav>${model.links.map((l) => link(l.href, l.text)).join(" ")}</nav>`;
  return `<div data-raw-body="${escapeHtml(`${model.kind}:${fingerprintOf(model)}`)}"><h1>${escapeHtml(model.h1)}</h1>${model.notice ? `<p>${escapeHtml(model.notice)}</p>` : ""}${sections.join("")}${nav}<p>${escapeHtml(model.disclaimer)}</p></div>`;
}

/** 外枠に `<div id="root"></div>` がちょうど1つあるときだけ中に入れる。無い・複数・すでに本文があるなら null（呼び手が今の外枠のまま返す） */
export function injectRawBody(shellHtml, bodyHtml) {
  if (typeof shellHtml !== "string" || shellHtml.split(ROOT_EMPTY).length !== 2 || shellHtml.includes("data-raw-body=")) return null;
  return shellHtml.replace(ROOT_EMPTY, () => `<div id="root">${bodyHtml}</div>`);
}
