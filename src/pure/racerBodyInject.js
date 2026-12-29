/**
 * 選手ページの HTML に、本文と画面の初期値の材料（種）を差し込む（middleware の枝）。純関数。
 * 本文は #root の中、種は #root の外に置く。片方だけは入れない（React の最初の描画で本文が消えたままになる）
 */
import { RACER_SEED_ELEMENT_ID, RACER_SEED_VERSION, serializeRacerSeed } from "./racerSeed.js";

const ROOT = '<div id="root"></div>';

/**
 * 入切。PAGE_HTML_ENABLED が "1" で、PAGE_HTML_KINDS に racer（全員の選手）か racer:N（番号 % 100 < N の選手）がある
 * @param {string} racerId
 * @param {Record<string, string|undefined>} env
 * @returns {"on"|"off"|"cohort_out"}
 */
export function racerBodySwitch(racerId, env) {
  if (env?.PAGE_HTML_ENABLED !== "1") return "off";
  const entries = String(env.PAGE_HTML_KINDS ?? "").split(",").map((s) => s.trim());
  if (entries.includes("racer")) return "on";
  const cohort = entries.map((s) => /^racer:(100|[1-9]?\d)$/.exec(s)).find(Boolean);
  if (!cohort) return "off";
  return Number(racerId) % 100 < Number(cohort[1]) ? "on" : "cohort_out";
}

const countOf = (text, part) => text.split(part).length - 1;

/**
 * @param {string} html head を差し込んだ後の HTML
 * @param {string} racerId URL の登録番号
 * @param {{seed?: unknown, bodyHtml?: unknown}} material /api/page-head の JSON
 * @returns {string|null} 差し込めない（材料が無い・版や選手が違う・外枠の形が違う）ときは null
 */
export function injectRacerBody(html, racerId, { seed, bodyHtml } = {}) {
  if (seed?.seedV !== RACER_SEED_VERSION || seed.racerId !== racerId) return null;
  if (typeof bodyHtml !== "string" || !bodyHtml.startsWith(`<div data-raw-body="racer:${racerId}">`)) return null;
  if (countOf(html, ROOT) !== 1 || countOf(html, "</body>") !== 1) return null;
  const script = `<script type="application/json" id="${RACER_SEED_ELEMENT_ID}">${serializeRacerSeed(seed)}</script>`;
  // 置き換える字は関数で渡す（値の中の $& 等を展開させない）
  return html
    .replace(ROOT, () => `<div id="root">${bodyHtml}</div>`)
    .replace("</body>", () => `${script}\n</body>`);
}
