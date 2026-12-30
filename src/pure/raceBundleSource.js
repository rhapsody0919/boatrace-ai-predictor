/**
 * 画面の側の束の受け口（ADR-0122 決定1・5）。開いたレースの束を1本取り、その区間の読みに束から答える。
 * pure の根なので時計・通信・待ちは引数で受ける
 */
import { BUNDLE_FRESH_MS, bundleKey, classifyBundleStatus, classifyReadStatus, retryDelayMs } from "./raceBundle.js";

// 失敗した読みを束から答える時間（目安、根拠なし）。過ぎた後の読み直し（画面の再試行）は今の道へ
const FAILURE_SERVE_MS = 2000;
// 束が取れなかった後、遅れて出る読み（予想が届いてから出る部品など）も直読みにしない時間（目安、根拠なし）
const FAILED_BUNDLE_MS = 10_000;

const isRead = (method, url) =>
  url.includes("/rest/v1/") && (method === "GET" || (method === "POST" && url.includes("/rest/v1/rpc/")));

/** 束の分け方。first は最初の数字が待つ読み、rest は残り。2本を同時に頼む */
export const BUNDLE_PARTS = ["first", "rest"];

/**
 * @param {{ request: (raceId: string, part: string) => Promise<{status: number|null, code?: string, entries?: object}>,
 *   now: () => number, sleep: (ms: number) => Promise<void>, random: () => number }} deps
 */
export function createRaceBundleSource({ request, now, sleep, random }) {
  let current = null;
  let disabled = false;

  async function load(raceId, part) {
    let result = await request(raceId, part);
    if (classifyBundleStatus(result.status, result.code) === "retry") {
      await sleep(retryDelayMs(random()));
      result = await request(raceId, part);
    }
    const kind = classifyBundleStatus(result.status, result.code);
    if (kind === "direct") disabled = true;
    return {
      kind: kind === "retry" ? "failed" : kind,
      entries: new Map(Object.entries(result.entries ?? {})),
      at: now(),
    };
  }

  // 1本目にあれば2本目を待たない
  async function find(opened, key) {
    let failedAt = null;
    let waited = false;
    for (const part of opened.parts) {
      waited ||= !part.bundle;
      const bundle = part.bundle ?? (await part.ready);
      if (bundle.kind === "failed") failedAt = bundle.at;
      if (bundle.kind === "use" && bundle.entries.has(key)) return { bundle, waited };
    }
    return { bundle: null, failedAt, waited };
  }

  const isFresh = (part) => !part.bundle || now() - part.bundle.at <= BUNDLE_FRESH_MS;

  // 失敗は、同じ読みに短い間だけ答える。その後の読み直し（画面の再試行）は今の道へ
  function stillFailing(opened, key) {
    if (!opened.servedFailure.has(key)) opened.servedFailure.set(key, now());
    return now() - opened.servedFailure.get(key) <= FAILURE_SERVE_MS;
  }

  return {
    open(raceId) {
      if (disabled) return;
      if (current?.raceId === raceId && current.parts.every(isFresh)) return;
      const parts = BUNDLE_PARTS.map((name) => {
        const part = { bundle: null };
        part.ready = load(raceId, name).then((bundle) => (part.bundle = bundle));
        return part;
      });
      current = { raceId, parts, servedFailure: new Map() };
    },
    close() {
      current = null;
    },
    /** 束で答えるなら {status, body, upstreamFailure}、今の道で読むなら null */
    async answer(method, url, body) {
      const opened = current;
      if (!opened || !isRead(method, url)) return null;
      const key = bundleKey(method, url, body);
      const { bundle, failedAt, waited } = await find(opened, key);
      if (current !== opened) return null;
      // 束が取れなかった: 待っていた読みと、直後に出た読みは失敗を表示し、直読みへ落ちない
      if (!bundle) {
        const affected = failedAt !== null && (waited || now() - failedAt <= FAILED_BUNDLE_MS);
        return affected && stillFailing(opened, key) ? { status: 503, body: null, upstreamFailure: true } : null;
      }
      if (now() - bundle.at > BUNDLE_FRESH_MS) return null;
      const [status, data] = bundle.entries.get(key);
      const kind = classifyReadStatus(status);
      if (kind !== "use" && !stillFailing(opened, key)) return null;
      return { status, body: data, upstreamFailure: kind === "upstream-failure" };
    },
  };
}
