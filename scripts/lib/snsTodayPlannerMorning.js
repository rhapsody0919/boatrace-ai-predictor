/**
 * 毎朝の /today の X 投稿（docs/design/morning-post-rebuild、cursor.today_body="morning" の日）の計画の段。
 * runTodayPlan（snsTodayPlanner.js）が呼ぶ: 材料 → 型 → 本文 → 検査、前の下書きと同じかの判断、画像の HTML → 撮影。
 * 材料の読み取り（snsMorningMaterial.js の loadMorningMaterial）・型の履歴（store.morningHistory）・撮影（headless.screenshotHtml）は
 * 引数で受ける（試験で差し替える）
 */
import { chooseMorningType } from "./pure/morningPostType.js";
import { buildMorningPost, cheerOf, headRows } from "./pure/morningPost.js";
import {
  answerViewOf,
  finalViewOf,
  rookiesViewOf,
  sheetViewOf,
} from "./pure/morningViews.js";
import { answerHtml, sheetHtml } from "./pure/morningImageA.js";
import { finalHtml, rookiesHtml } from "./pure/morningImageB.js";
import { checkMorningPost } from "./snsMorningPostCheck.js";
import { firstLine, sha256 } from "./snsTodayPlannerParts.js";
import { MAX_IMAGE_BYTES } from "./snsTodayPlannerShots.js";

export const MORNING_BODY = "morning";

/** 訳（ja、getJaT）から会場名と、崩れやすさの段の呼び名（src/locales/ja/common.json の venues・inCaution.level） */
export const morningNamesOf = (t) => ({
  venueName: (code) => t(`venues.${code}`),
  levelLabels: Object.fromEntries(
    ["high", "mid", "low"].map((l) => [l, t(`inCaution.level.${l}`)]),
  ),
});

const skip = (reason) => ({
  extra: { outcome: "skipped", reason: `morning:${reason}` },
});

/** その日の型。下書きに残した型があればそれ（作り直しでも型を変えない）。無ければ過去7日の型から選ぶ */
export async function morningTypeOf(stored, material, history) {
  if (stored?.type) return { type: stored.type, reason: "stored" };
  return chooseMorningType(material, await history(material.date));
}

/**
 * 本文を用意する。返り値 { morning } か、送らないときの { extra }
 * @param {{date: string, sendAt: string, existing: object, loadMaterial: Function, history: Function,
 *   urlOf: (type: number) => string, names: {venueName: Function}}} env
 */
export async function prepareMorning(env) {
  const loaded = await env.loadMaterial({ date: env.date, sendAt: env.sendAt });
  if (!loaded.ready) return skip(loaded.reason);
  const { material } = loaded;
  const stored = env.existing.draft?.source_data?.morning ?? null;
  const chosen = await morningTypeOf(stored, material, env.history);
  if (!chosen.type) return skip(chosen.reason);
  const url = env.urlOf(chosen.type);
  const post = buildMorningPost(material, {
    type: chosen.type,
    url,
    venueName: env.names.venueName,
  });
  const problems = checkMorningPost(post.text, { url });
  if (problems.length) return skip(`check:${problems.join(",")}`);
  return {
    morning: { type: chosen.type, reason: chosen.reason, url, material, post, sha: sha256(post.text) },
  };
}

/** 前の下書きと本文が同じか（欠場・中止で本文が変わったときだけ作り直す） */
export const morningSame = (existing, morning) =>
  existing.draft?.source_data?.morning?.text_sha256 === morning.sha;

const HTML = {
  1: (m, n) => sheetHtml(sheetViewOf(m, n)),
  2: (m, n) => answerHtml(answerViewOf(m, n)),
  3: (m, n) => rookiesHtml(rookiesViewOf(m, { ...n, cheer: cheerOf(m.date) })),
  4: (m, n) => finalHtml(finalViewOf(m, n)),
};

/** 型の画像の HTML（1枚） */
export const morningHtml = (morning, names) =>
  HTML[morning.type](morning.material, names);

/**
 * 画像を1枚撮る。撮れないとき、最後の回（lastTry）でなければ投げて次の5分でやり直し、最後の回なら画像なしで返す
 * （Q3、D72: 本文だけを Slack へ「画像なし」と添えて送る）。返り値 { shots, imageMissing }
 */
export async function captureMorning(morning, { headless, names, lastTry, info = () => "" }) {
  try {
    const { png } = await headless.screenshotHtml({ html: morningHtml(morning, names) });
    if (png.byteLength > MAX_IMAGE_BYTES) throw new Error("image_too_large");
    return { shots: [png], imageMissing: null };
  } catch (error) {
    const reason = `${firstLine(error.message)}${info()}`;
    if (!lastTry) throw new Error(`morning_image_not_ready（${reason}）`);
    return { shots: [], imageMissing: reason };
  }
}

/** 下書きの source_data.morning に残す記録（型・作り直しの比べ・画像なしの理由） */
export const morningRecord = (morning, imageMissing) => ({
  type: morning.type,
  reason: morning.reason,
  send_at: morning.material.sendAt,
  text_sha256: morning.sha,
  // 先頭3行を折り返した行数（HEAD_MAX_ROWS を超えると、リンクが「さらに表示」の後ろに隠れる恐れ。Slack の説明の通で注意する）
  head_rows: headRows(morning.post.text),
  image_missing: imageMissing,
});
