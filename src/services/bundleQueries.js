// レース詳細のまとめ読み（ADR-0122）の画面の側。旗が切のうちは束を取りにいかず、読みは今の道のまま。
// supabaseClient.js が fetch を包むのに読むので、ここからは supabaseClient.js・core.js を読まない
import { UPSTREAM_FAILURE_HEADER } from "../pure/relayFetch.js";
import { isPlainRead } from "../pure/raceBundle.js";
import { createRaceBundleSource } from "../pure/raceBundleSource.js";
import { RACE_BUNDLE_FLAG } from "../config/raceBundleFlag.js";

const BUNDLE_TIMEOUT_MS = 12_000; // サーバーの打ち切り（8秒）より長く待つ。目安、根拠なし

/** 混んでいるだけの 503（code BUSY）は受け口が直読みへ分ける */
async function failureCode(response) {
  try {
    return (await response.json())?.code;
  } catch {
    return undefined; // 理由: 本文が JSON でない（Vercel の 503 等）なら code が無いだけで、失敗の扱いは status で決まる
  }
}

async function requestBundle(raceId, part) {
  try {
    const response = await globalThis.fetch(`/api/race-bundle?race_id=${raceId}&part=${part}`, {
      signal: AbortSignal.timeout(BUNDLE_TIMEOUT_MS),
    });
    if (!response.ok) return { status: response.status, code: await failureCode(response) };
    return { status: 200, entries: (await response.json()).entries };
  } catch (error) {
    console.warn("[race-bundle] 束が届かない", error?.message);
    return { status: null };
  }
}

const source = createRaceBundleSource({
  request: requestBundle,
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
});

// 旗が切のまま、その端末だけで試すための印（本番の口で速さを測ってから旗を入れる）
const optedIn = () => {
  try {
    return localStorage.getItem("boatai-user:race-bundle") === "on";
  } catch {
    return false; // localStorage が使えない端末は、旗のとおり
  }
};

/** レース詳細が開いた時に呼ぶ。isPast はレースの日が今日より前か */
export function openRaceBundle(raceId, isPast) {
  if (typeof window === "undefined") return;
  if ((isPast ? RACE_BUNDLE_FLAG.past : RACE_BUNDLE_FLAG.today) || optedIn()) source.open(raceId);
}

export const closeRaceBundle = () => source.close();

/** supabase-js の fetch を包み、束にある読みは束から答える。無ければ inner（無ければ素の fetch） */
export function bundleFetch(inner) {
  return async (input, init = {}) => {
    const header = (name) => init.headers?.get?.(name) ?? init.headers?.[name];
    const answer = isPlainRead(header("accept"), header("prefer"))
      ? await source.answer(String(init.method ?? "GET").toUpperCase(), String(input), init.body)
      : null;
    if (!answer) return (inner ?? globalThis.fetch)(input, init);
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body), {
      status: answer.status,
      headers: {
        "content-type": "application/json",
        ...(answer.upstreamFailure ? { [UPSTREAM_FAILURE_HEADER]: String(answer.status) } : {}),
      },
    });
  };
}
