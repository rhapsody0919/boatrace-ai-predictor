/**
 * GET /api/race-bundle?race_id=YYYY-MM-DD-VV-RR の中身（ADR-0122 決定1・4・5）。
 * 成功 200 { raceId, entries: { 鍵: [status, 本文] } }。読みが1つでも失敗した束は CDN に置かない。
 * 全体の失敗: 400 要求の形／404 レースが無い／502 予想の読みの失敗／503 順番待ちがあふれた／504 時間切れ／500 コードの故障
 */
export const PARTS = ["first", "rest"];
const RACE_ID = /^\d{4}-\d{2}-\d{2}-(0[1-9]|1\d|2[0-4])-(0[1-9]|1[0-2])$/;
export const DEADLINE_MS = 8_000; // 目安、根拠なし
const FAILURE_MEMORY_MS = 3_000;
const SUCCESS_MEMORY_MS = 10_000;
// 実体で同時に作る束の上限。1束の同時の読みは12までなので、実体あたり48まで（実測: 上限が無いと違う束8個で最大52本）。
// DB 側の上限は未計測なので、4は目安。画面の1レースは2束なので、控えに無いレースを2つ同時に作れる
export const MAX_BUILDS = 4;
// 上限を越えた分は順番を待たせる。待ち3秒＋作成の打ち切り8秒で、画面の打ち切り（12秒）と関数の上限（15秒）より短い
export const QUEUE_WAIT_MS = 3_000;
export const MAX_QUEUE = 16; // 目安、根拠なし。作成中の4と合わせて、違うレース20束までを受ける
const WEAK_MS = 10_000; // 読みが失敗した後、DB が弱っているとみなす時間（目安、根拠なし）
// 混んでいるだけの 503 の印。画面はこれだけ直に読む（ほかの 503 は取り直して失敗を見せる）
const BUSY_BODY = JSON.stringify({ code: "BUSY" });

// 無いレースは読みに行かない・短く覚える（形の合う race_id を連打しても DB に届く量を抑える）
const OLDEST_DATE = "2019-04-01"; // 過去の走の記録の初め
const DAYS_AHEAD = 1; // 出走表は前日に出る。/api/predictions が受けるのも明日まで
const MISSING_MEMORY_MS = 60_000; // 目安、根拠なし
const NEVER_CACHE = "public, max-age=0, s-maxage=3600";
const MISSING_CACHE = "public, max-age=0, s-maxage=60";

const NO_STORE = "no-store";
const TODAY_CACHE = "public, max-age=0, s-maxage=30, stale-while-revalidate=30, stale-if-error=60";
const PAST_CACHE = "public, max-age=0, s-maxage=21600, stale-while-revalidate=3600, stale-if-error=3600";
// 昨日は結果や確定オッズが後から入る。中継（relayCacheControl）と同じ1時間
const YESTERDAY_CACHE = "public, max-age=0, s-maxage=3600, stale-while-revalidate=600, stale-if-error=600";

// 結果がまだ入っていない過去のレースは短く控える（中継の0件の15秒にそろえる、ADR-0116 決定2）
const EMPTY_CACHE = "public, max-age=0, s-maxage=15, stale-while-revalidate=15, stale-if-error=3600";
const RESULT_READS = /\/rest\/v1\/(race_entries|race_results|race_start_timings|race_odds_final)\?/;
// 読みの失敗の本文は code だけ残す（message・details・hint は SQL や内部の名前を含みうる。sbRelay と同じ形）
const ERROR_CODE = /^([0-9A-Z]{5}|PGRST[0-9]+)$/;

const PRODUCTION_HOST = "www.boat-ai.jp";
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;

/**
 * 予想を取りに行く自分の origin。要求の Host は、本番の host かこの配備の host と一致する時だけ使う
 * （内部の合言葉を任意の host へ送らない）。ほかは null
 */
export function selfOrigin(host, env) {
  const own = [PRODUCTION_HOST, env.VERCEL_URL, env.VERCEL_BRANCH_URL].filter(Boolean);
  if (own.includes(host)) return `https://${host}`;
  if (!env.VERCEL && LOCAL_HOST.test(host ?? "")) return `http://${host}`;
  return null;
}

function cacheFor(raceId, today, reads) {
  const date = raceId.slice(0, 10);
  if (date >= today) return TODAY_CACHE;
  const own = `race_id=eq.${raceId}`;
  const thin = [...reads].some(([key, r]) => RESULT_READS.test(key) && key.includes(own) && r.text.trim() === "[]");
  if (thin) return EMPTY_CACHE;
  const age = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`);
  return age <= 86_400_000 ? YESTERDAY_CACHE : PAST_CACHE;
}

/** 暦にある日で、記録の初めから数日先までか */
function isRaceDate(date, today) {
  const time = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) return false;
  return date >= OLDEST_DATE && time <= Date.parse(`${today}T00:00:00Z`) + DAYS_AHEAD * 86_400_000;
}

const parseBody = (text) => {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/** 同時に作る数の順番。待ちが一杯・待ち切れなければ false。空きは先に待った順に渡す */
function createTurns({ waitMs, maxQueue }) {
  let building = 0;
  const waiting = [];
  return {
    take() {
      if (building < MAX_BUILDS) {
        building += 1;
        return Promise.resolve(true);
      }
      if (waiting.length >= maxQueue) return Promise.resolve(false);
      return new Promise((resolve) => {
        const turn = () => {
          clearTimeout(timer);
          resolve(true);
        };
        const timer = setTimeout(() => {
          waiting.splice(waiting.indexOf(turn), 1);
          resolve(false);
        }, waitMs);
        waiting.push(turn);
      });
    },
    release() {
      const next = waiting.shift();
      if (next) next();
      else building -= 1;
    },
  };
}

/**
 * 束に入れる読み。4xx は入れない（画面が直に読み、今と同じ応答を自分で受ける）。
 * 5xx は画面に直で読み直させないために入れ、本文は code だけにする
 */
function toEntries(reads) {
  const entries = {};
  for (const [key, { status, text }] of reads) {
    if (status >= 500) {
      const code = parseBody(text)?.code;
      const message = `upstream ${status}`;
      entries[key] = [status, typeof code === "string" && ERROR_CODE.test(code) ? { message, code } : { message }];
    } else if (status < 400) entries[key] = [status, parseBody(text)];
  }
  return entries;
}

/**
 * @param {{ build: (raceId: string) => Promise<{reads: Map<string,{status:number,text:string}>, refused: string[], timedOut: boolean, error: Error|null}>,
 *   today: () => string, now?: () => number }} deps
 */
export function createRaceBundleHandler({ build, today, now = Date.now, waitMs = QUEUE_WAIT_MS, maxQueue = MAX_QUEUE }) {
  const inflight = new Map();
  const memory = new Map();
  const missing = new Map(); // レースID → 忘れる時刻（2本の束で共有）
  const turns = createTurns({ waitMs, maxQueue });
  let weakUntil = 0; // DB の読みが失敗した後の間は、あふれても直読みへ戻さない

  async function make(raceId, part, origin) {
    const { reads, refused, timedOut, failed, error } = await build(raceId, part, origin);
    if (refused.length > 0) console.warn(`[race-bundle] 拒んだ要求 ${refused.length}件: ${refused[0]}`);
    if (error) {
      // 無いレースは連打されうるので、ログを出さない
      if (error.code !== "RACE_NOT_FOUND") console.error(`[race-bundle] ${raceId}/${part}: ${error.message}`);
      if (timedOut || error.code === "PREDICTIONS_FAILED") weakUntil = now() + WEAK_MS;
      if (timedOut) return { status: 504 };
      if (error.code === "RACE_NOT_FOUND") {
        for (const [key, until] of missing) if (now() >= until) missing.delete(key);
        missing.set(raceId, now() + MISSING_MEMORY_MS);
        return { status: 404, cache: MISSING_CACHE };
      }
      return { status: error.code === "PREDICTIONS_FAILED" ? 502 : 500 };
    }
    if (timedOut || [...reads.values()].some((r) => r.status >= 500)) weakUntil = now() + WEAK_MS;
    const complete = !timedOut && !failed && [...reads.values()].every((r) => r.status < 300);
    const cache = complete ? cacheFor(raceId, today(), reads) : NO_STORE;
    return { status: 200, cache, body: JSON.stringify({ raceId, entries: toEntries(reads) }) };
  }

  // 同じ実体の同じレースは1回だけ作る。失敗は数秒、成功は短く覚える
  function get(raceId, part, origin) {
    const id = `${raceId}/${part}`;
    const kept = memory.get(id);
    if (kept && now() < kept.until) return Promise.resolve(kept.result);
    if (inflight.has(id)) return inflight.get(id);
    const overflow = () => ({ status: 503, ...(now() < weakUntil ? {} : { body: BUSY_BODY }) });
    const promise = turns
      .take()
      .then((mine) => (mine ? make(raceId, part, origin).finally(turns.release) : overflow()))
      .then((result) => {
        if (result.status === 503) return result; // あふれは覚えない
        const complete = result.status === 200 && result.cache !== NO_STORE;
        for (const [key, value] of memory) if (now() >= value.until) memory.delete(key);
        memory.set(id, { result, until: now() + (complete ? SUCCESS_MEMORY_MS : FAILURE_MEMORY_MS) });
        return result;
      })
      .finally(() => inflight.delete(id));
    inflight.set(id, promise);
    return promise;
  }

  return async function handle(method, search, origin) {
    const params = new URLSearchParams(search);
    const raceId = params.get("race_id") ?? "";
    const part = params.get("part") ?? "";
    // 形の違う要求は作らない（引数を足して CDN を外す使い方をさせない）
    if (method !== "GET" || search !== `?race_id=${raceId}&part=${part}` || !RACE_ID.test(raceId) || !PARTS.includes(part))
      return { status: 400, cache: NO_STORE };
    // 自分の host でない要求は、画面が直に読む status（403）で返す
    if (!origin) return { status: 403, cache: NO_STORE };
    const date = raceId.slice(0, 10);
    // 先の日付は後で有効になるので、長く控えない
    if (!isRaceDate(date, today())) return { status: 404, cache: date > today() ? MISSING_CACHE : NEVER_CACHE };
    if (now() < (missing.get(raceId) ?? 0)) return { status: 404, cache: MISSING_CACHE };
    const result = await get(raceId, part, origin);
    return { cache: NO_STORE, ...result };
  };
}
