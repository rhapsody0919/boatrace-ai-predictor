/**
 * 朝の投稿の日（scrape_job_state.cursor.today_body="morning"、docs/design/morning-post-rebuild）の runTodayPlan の後半。
 * 一覧（版）と前の下書きを読んだ後に呼ぶ: 止めた item は作り直さない → 材料・型・本文（snsTodayPlannerMorning.js）
 * → 版と本文が同じなら unchanged → /today が見えるか → 画像1枚 → 下書き（writeTodayDraft、型 v3 と同じ書く側）。
 * 画像が撮れない日は最後の回（latest の5分前から）だけ本文だけで下書きにし、Slack に「画像なし」と添える。
 * 自動（mode=auto）の日は送らず held_manual（D72 Q3）
 */
import { stoppedOutcome } from "./snsTodayPlannerSteps.js";
import { assertTodayPageReady } from "./snsTodayPlannerShots.js";
import { jstHm } from "./snsTodayPlannerParts.js";
import { writeTodayDraft } from "./snsTodayPlannerDraft.js";
import {
  MORNING_BODY,
  captureMorning,
  morningNamesOf,
  morningRecord,
  morningSame,
  prepareMorning,
} from "./snsTodayPlannerMorning.js";

// 画像を待つのはここまで（cron は5分ごと。latest の5分前からの回が最後）
export const MORNING_LAST_TRY_MS = 5 * 60 * 1000;

const contentTypeOf = (type) => ({
  id: `morning_${type}`,
  sent: `m${type}`,
  body: MORNING_BODY,
  link_position: "body",
});

/** cx: runTodayPlan が決めた物（ctx・deps・d・api・date・now・when・existing・revision・digest・review・control・replyAllowed・riskOf・info） */
export async function planMorning(cx) {
  const { deps, api, date, existing, revision } = cx;
  const stopped = stoppedOutcome(existing);
  if (stopped) return stopped;
  const names = morningNamesOf(deps.t);
  // 送る時刻は最初の下書きの時刻に固定する（回ごとに進めると載せるレースが変わり、毎回作り直しになる）
  const sendAt =
    existing.draft?.source_data?.morning?.send_at ?? jstHm(cx.when.scheduled_at);
  const prep = await prepareMorning({
    date,
    sendAt,
    existing,
    loadMaterial: deps.loadMaterial,
    history: deps.store.morningHistory,
    urlOf: (type) => api.todayPostUrl(date, `m${type}`),
    names,
  });
  if (prep.extra) return { ...prep.extra, revision };
  const { morning } = prep;
  if (unchanged(existing, revision, morning))
    return { outcome: "unchanged", item_id: existing.item.id };
  if (cx.ctx.mode !== "live") {
    const risk = cx.riskOf(morning.post.text);
    return { outcome: risk.length ? "held_manual" : "manual", revision };
  }
  await assertTodayPageReady(deps.headless, deps.markers, cx.info, api);
  const captured = await captureMorning(morning, {
    headless: deps.headless,
    names,
    lastTry: isLastTry(cx),
    info: cx.info,
  });
  return writeMorning(cx, { morning, sendAt, ...captured });
}

// 同じ版で、本文も前の下書きと同じ（item もある）なら作り直さない
const unchanged = (existing, revision, morning) =>
  Boolean(existing.item) &&
  existing.draft?.source_data?.digest?.revision === revision &&
  morningSame(existing, morning);

// 画像を待つ最後の回か（確認用の作り直しは待たない）
const isLastTry = (cx) =>
  cx.review || cx.now.getTime() >= Date.parse(cx.when.latest) - MORNING_LAST_TRY_MS;

function writeMorning(cx, { morning, sendAt, shots, imageMissing }) {
  const { deps, api, date, existing, revision } = cx;
  const contentType = contentTypeOf(morning.type);
  return writeTodayDraft({
    ...cx.d,
    api,
    store: deps.store,
    trackingStore: deps.trackingStore,
    saveImage: deps.saveImage,
    signImage: deps.signImage,
    existing,
    control: cx.control,
    replyAllowed: cx.replyAllowed,
    review: cx.review,
    now: cx.now,
    date,
    when: cx.when,
    sendAt,
    revision,
    digest: cx.digest,
    riskOf: cx.riskOf,
    replyRisk: [],
    post: morning.post,
    contentType,
    trackingUrl: api.todayTrackingUrl(date, contentType.sent),
    variant: { id: MORNING_BODY, uuid: null },
    v3: null,
    courseWin: null,
    bFallback: null,
    shots,
    morning: morningRecord(morning, imageMissing),
    imageMissing,
  });
}
