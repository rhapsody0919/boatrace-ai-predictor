/**
 * 選手の履歴の集計 RPC（outer_alert_racer_history）を、人数で分けて呼ぶ部品。朝の入力（scripts/ml/outer_alert/export.js）と
 * 前日の要約（scripts/daily/generate-rookie-daily.js）が同じ物を使う。DB の客は呼び手が渡す。
 */

/** RPC の1回の人数（service_role も PostgREST では8秒で切られる。100人・25人では冷えた朝に掛かった、2026-12-10） */
export const RPC_CHUNK = 10;
/**
 * 最初の数回だけ小さくする人数。朝の1回目の10人は 2.4〜8.3秒（2026-12-19〜31 の24回、うち 12/31 08:10 は時間切れ）で、
 * 6回目には 0.8〜2.2秒に下がる。共有のページを温める間だけ小さく始める（人数は目安）
 */
export const FIRST_GROUPS = Object.freeze([2, 3, 5]);

/** 配列を size ずつに分ける */
export const chunksOf = (xs, size) => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, (i + 1) * size));

/** 選手を呼ぶ順の組に分ける。最初は FIRST_GROUPS の人数、その後は RPC_CHUNK 人ずつ。順は変えない */
export function historyGroups(ids) {
  const groups = [];
  let at = 0;
  for (const size of FIRST_GROUPS) {
    if (at < ids.length) groups.push(ids.slice(at, at + size));
    at += size;
  }
  return [...groups, ...chunksOf(ids.slice(at), RPC_CHUNK)];
}

const isTimeout = (error) => /statement timeout|canceling statement/i.test(error?.message ?? "");

/**
 * 組（ids）ごとに call を呼ぶ。時間切れ（statement_timeout）なら半分に割って呼ぶ（同じ組の呼び直しはしない。25人の本体は温めた直後も
 * read が約5万ページで共有の buffer に収まらず、2回目も速くならない。claude_ro の EXPLAIN、2026-12-10）。1人で切れたら throw
 * （呼び手のジョブを赤にする。朝の入力は 08:10 の回で取り直す、plan §1）。時間切れ以外の失敗はそのまま throw
 */
export async function callInChunks(groups, call) {
  const parts = [];
  const log = [];
  const queue = [...groups];
  while (queue.length > 0) {
    const ids = queue.shift();
    const t0 = Date.now();
    const { data, error } = await call(ids);
    const took = Date.now() - t0;
    if (error && isTimeout(error) && ids.length > 1) {
      const half = Math.ceil(ids.length / 2);
      queue.unshift(ids.slice(0, half), ids.slice(half));
      log.push(`${ids.length}人 ${took}（時間切れ、割る）`);
      continue;
    }
    if (error) throw new Error(`outer_alert_racer_history（${ids.length}人、${took} ms）: ${error.message}`);
    log.push(`${ids.length}人 ${took}`);
    parts.push(data);
  }
  return { parts, log };
}

/** 選手の履歴を、分けた組の順に全員分読む（before の前日まで）。返りの parts は組ごとの RPC の返り、log は人数と ms */
export const fetchHistoryParts = (client, ids, { before, rookieMin }) =>
  callInChunks(historyGroups(ids), (group) => client.rpc("outer_alert_racer_history", { p_racer_ids: group, p_before: before, p_rookie_min: rookieMin }));
