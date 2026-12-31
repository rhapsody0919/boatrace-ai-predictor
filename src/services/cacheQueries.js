// core.js から字のまま移した控え（2層のキャッシュと、同じキーの取得の相乗り）。呼び手は core.js の再 export を読む。
// 名前は置き場の決まり（src/services の新しいファイルは <領域>Queries*.js）に合わせた

import { cacheTtlMs } from "../pure/cacheTtl.js";

/**
 * 2層キャッシュ機構（メモリ + localStorage）
 * - メモリ: 最速、セッション中のみ有効
 * - localStorage: ページリロード後も有効
 * 使い回す時間は src/pure/cacheTtl.js（当日の締切前後で変わる物は60秒、ほかは30分、過去レースは7日）
 */

const CACHE_PREFIX = "boatai:";

/**
 * localStorage のそのキーが、データキャッシュ（cache.set が書いた {data, timestamp}）か。
 * 接頭辞 boatai: は Cookie の同意（boatai:cookie-consent）・初回訪問・案内バナーを
 * 閉じた記録にも使っており、接頭辞だけで判定すると更新ボタンでそれらまで消えた
 * （BOA-665。Cookie の同意バナーが再表示される）。値の形で見分ける
 */
function readCacheEntry(storageKey) {
  if (!storageKey || !storageKey.startsWith(CACHE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey));
    return parsed !== null &&
      typeof parsed === "object" &&
      typeof parsed.timestamp === "number" &&
      "data" in parsed
      ? parsed
      : null;
  } catch {
    return null; // JSON でない値（"granted" 等）はキャッシュではない
  }
}

// サーバーで束を作るとき（ADR-0122）は、要求ごとの控え {memory, inflight} に差し替える。画面では使わない
let requestScope = null;
export const setRequestScope = (provider) => {
  requestScope = provider;
};

export const inflightFor = (fallback) => requestScope?.()?.inflight ?? fallback;

const cache = {
  memory: new Map(),

  /**
   * キャッシュからデータを取得
   * 1. メモリキャッシュ（最速）
   * 2. localStorageキャッシュ（リロード後も有効）
   * @param {string} key
   * @param {number} [ttl] - 呼び手が明示した TTL(ms)。当日のキーでは60秒を超えない（cacheTtlMs）
   */
  get(key, ttl) {
    const remainingMs = (storedAt) =>
      cacheTtlMs(key, storedAt, Date.now(), ttl) - (Date.now() - storedAt);
    const scope = requestScope?.();
    // 1. メモリから
    const memCached = (scope?.memory ?? this.memory).get(key);
    if (memCached && remainingMs(memCached.timestamp) > 0) {
      const remaining = Math.round(remainingMs(memCached.timestamp) / 1000);
      console.log(`[Cache HIT] Memory: ${key} (${remaining}s remaining)`);
      return memCached.data;
    }

    if (scope) return null;

    // 2. localStorageから
    try {
      const stored = localStorage.getItem(CACHE_PREFIX + key);
      if (stored) {
        const { data, timestamp } = JSON.parse(stored);
        if (remainingMs(timestamp) > 0) {
          const remaining = Math.round(remainingMs(timestamp) / 1000);
          console.log(
            `[Cache HIT] localStorage: ${key} (${remaining}s remaining)`,
          );
          // メモリにも復元
          this.memory.set(key, { data, timestamp });
          return data;
        } else {
          // 期限切れは削除
          localStorage.removeItem(CACHE_PREFIX + key);
        }
      }
    } catch (e) {
      console.warn("[Cache] localStorage read error:", e);
    }

    return null;
  },

  /**
   * キャッシュにデータを保存（メモリ + localStorage両方）
   */
  set(key, data) {
    const timestamp = Date.now();

    // メモリに保存（サイズ制限なし）
    const scope = requestScope?.();
    if (scope) {
      scope.memory.set(key, { data, timestamp });
      return;
    }
    this.memory.set(key, { data, timestamp });

    // localStorageに保存（サイズ制限あり: 500KB以下のみ）
    try {
      const serialized = JSON.stringify({ data, timestamp });
      const sizeKB = serialized.length / 1024;

      if (sizeKB > 500) {
        // 500KB超はlocalStorageに保存しない（メモリキャッシュのみ）
        console.log(
          `[Cache SET] ${key} (memory only, ${sizeKB.toFixed(0)}KB exceeds localStorage limit)`,
        );
        return;
      }

      localStorage.setItem(CACHE_PREFIX + key, serialized);
      console.log(`[Cache SET] ${key} (${sizeKB.toFixed(0)}KB)`);
    } catch (e) {
      // localStorage容量超過時は古いキャッシュを削除して再試行
      if (e.name === "QuotaExceededError") {
        this._cleanupOldCache();
        try {
          localStorage.setItem(
            CACHE_PREFIX + key,
            JSON.stringify({ data, timestamp }),
          );
        } catch {
          console.log(`[Cache SET] ${key} (memory only, localStorage full)`);
        }
      } else {
        console.warn("[Cache] localStorage write error:", e);
      }
    }
  },

  /**
   * キャッシュをクリア
   */
  clear(key = null) {
    if (key) {
      this.memory.delete(key);
      try {
        localStorage.removeItem(CACHE_PREFIX + key);
      } catch {
        // localStorage が使えない環境では何もしない
      }
      console.log(`[Cache CLEAR] ${key}`);
    } else {
      this.memory.clear();
      this._clearAllLocalStorage();
      console.log("[Cache CLEAR] All");
    }
  },

  /**
   * localStorage内の龍神レーダーのデータキャッシュを全削除（設定のキーは残す）
   */
  _clearAllLocalStorage() {
    try {
      const keys = Object.keys(localStorage).filter(
        (k) => readCacheEntry(k) !== null,
      );
      keys.forEach((k) => localStorage.removeItem(k));
    } catch {
      // localStorage が使えない環境では何もしない
    }
  },

  /**
   * 古いキャッシュを削除（容量超過時）
   */
  _cleanupOldCache() {
    try {
      const entries = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        // 設定のキー（JSON でない値）で JSON.parse が投げて掃除全体が止まっていた（BOA-665）
        const entry = readCacheEntry(key);
        if (entry) entries.push({ key, timestamp: entry.timestamp });
      }
      // 古い順にソートして半分削除
      entries.sort((a, b) => a.timestamp - b.timestamp);
      const toDelete = entries.slice(0, Math.ceil(entries.length / 2));
      toDelete.forEach((e) => localStorage.removeItem(e.key));
      console.log(`[Cache CLEANUP] Removed ${toDelete.length} old entries`);
    } catch {
      // localStorage が使えない環境では何もしない
    }
  },
};

/**
 * キャッシュ付きデータ取得
 * 同一キーの取得が進行中の場合は同じPromiseを返す（in-flightデデュープ）。
 * プリフェッチとコンポーネントの取得が重なっても二重クエリにならない
 */
const inflightRequests = new Map();
// 相乗りの表ごとの「キー → 取りに行った回数」。諦めた取得の返事が後から届いても、新しい取得の値を上書きしないために見る。
// 表ごとに分けるのは、束の口の要求ごとの控え（setRequestScope）が、ほかの要求の取得で保存をやめないため
const requestGenerations = new WeakMap();
const generationsOf = (inflight) => {
  if (!requestGenerations.has(inflight)) requestGenerations.set(inflight, new Map());
  return requestGenerations.get(inflight);
};

/**
 * 返事を待つのを諦めた取得を、使い回しから外す（次の withCache は取り直す）。
 * 外した取得の Promise は生きていて、待っている呼び手には届く。控えに書くのは、後の取得が始まっていないときだけ
 */
export function abandonRequest(key) {
  inflightFor(inflightRequests).delete(key);
}

// shouldCache: 結果を保存するか。既定は取得失敗（fetchFailed: true）以外を保存する。
// 0行を「まだ書かれていない」と区別できない表（毎日書き直す集計表等）は、0行も保存しないよう渡す
export function withCache(
  key,
  fetcher,
  ttl,
  shouldCache = (data) => !data?.fetchFailed,
) {
  const cached = cache.get(key, ttl);
  if (cached !== null) {
    return Promise.resolve(cached);
  }

  const inflight = inflightFor(inflightRequests);
  if (inflight.has(key)) {
    return inflight.get(key);
  }

  console.log(`[Cache MISS] ${key}`);
  const generations = generationsOf(inflight);
  const generation = (generations.get(key) ?? 0) + 1;
  generations.set(key, generation);
  const promise = fetcher()
    .then((data) => {
      // 取得失敗（fetchFailed: true）の結果は保存しない。保存すると、一時的な
      // タイムアウトが「空データ」としてTTLの間、再読み込みしても
      // 直らない状態で残ってしまう。次のアクセスで実際に取得をやり直せるようにする
      if (generations.get(key) === generation && shouldCache(data)) {
        cache.set(key, data);
      }
      return data;
    })
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

// キャッシュに入れた時刻（ミリ秒）。無ければ null。画面の「HH:MM 時点」を、出した時刻でなくデータを取った時刻にする
export const cachedAt = (key) => cache.memory.get(key)?.timestamp ?? readCacheEntry(CACHE_PREFIX + key)?.timestamp ?? null;

// キャッシュクリア（手動更新時に使用）
// 更新の操作を知りたい側（まとめ読みの束）が登録する。ここから supabaseClient.js は読まない（試験が差し替えるため）
const clearListeners = new Set();
export const onClearCache = (listener) => clearListeners.add(listener);

export function clearCache(key = null) {
  for (const listener of clearListeners) listener();
  cache.clear(key);
}
