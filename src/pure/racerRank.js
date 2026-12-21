/**
 * 選手ページの「全選手の中の順位」の計算（純関数。オーナー承認 2026-12-16、案A。docs/design/racer-rank-view/）。
 * 元の行は racer_period_stats（公式の期別成績。全選手×期）。DB にも DOM にも依存しない。
 *
 * 決まり（data-scientist の審査 2026-12-16）:
 * - 順位は同じ値を同じ順位（min。1, 2, 2, 4）にし、同率の人数を返す。値は画面に出す桁で丸めて比べる
 * - 足切りの線（minRuns）未満の選手は母数にも順位にも入れない（「N人中」は線を満たす人数）。
 *   線は目安で、根拠は無い（勝率・2連率・平均ST の30走）。1コースの1着率の10走は stat-findings.md の
 *   「全選手で比べて信頼性0.5になる線」に拠る
 * - 順位の幅（95%）は、全員の値を同時に標本誤差で振り直して並べ直した本人の順位の 2.5〜97.5% 点。
 *   本人だけ振り直すと幅が狭く出る。幅の重なりは2人の差の判定には使わない
 * - 率は正規近似（中心は (成功+0.5)/(n+1)、分散は p(1-p)/n）。平均は正規近似（1走のばらつき÷√n）。どちらも近似で未検証
 */

/** 勝率は1着10点…6着1点の平均。着順が一様なときの1走の標準偏差（近似・未検証） */
export const WIN_SD_PER_RUN = Math.sqrt(
  [10, 8, 6, 4, 2, 1].reduce((s, p) => s + (p - 5.1666667) ** 2, 0) / 6,
);
/** 平均ST の1走の標準偏差（秒）。目安（根拠なし）。st_stddev を引けるなら置き換える */
export const ST_SD_PER_RUN = 0.05;

/**
 * 指標ごとの決まり。kind: "rate"（成功÷試行）/ "mean"（平均）。digits: 同じ値と見なす丸めの桁（画面に出す桁）
 */
export const RANK_METRICS = Object.freeze({
  winRate: { better: "max", kind: "mean", digits: 2, minRuns: 30 },
  top2Rate: { better: "max", kind: "rate", digits: 3, minRuns: 30 },
  avgSt: { better: "min", kind: "mean", digits: 2, minRuns: 30 },
  course1Win: { better: "max", kind: "rate", digits: 3, minRuns: 10 },
});

const num = (v) => (v === null || v === undefined || v === "" ? NaN : Number(v));
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

const meanEntry = (racerId, value, n, sd) =>
  Number.isFinite(value) && Number.isFinite(n) ? { racerId, value, n, sd } : null;
// shown: 画面に出す値（公式の2連対率の列、1コースの1着率を1桁に切り捨てた値）。順位はこの値で比べ、表示と順位を合わせる。
// 無ければ k/n。幅の振り直しは k・n で行う（2026-12-17 の data-accuracy-verifier: 公式は2桁で四捨五入してから1桁で切り捨てる）
const rateEntry = (racerId, k, n, shown) =>
  Number.isFinite(n) && Number.isFinite(k) && n > 0
    ? { racerId, value: Number.isFinite(shown) ? shown : k / n, n, k }
    : null;
const floorPct1 = (k, n) => Math.floor((k / n) * 1000 + 1e-9) / 1000;

// 指標ごとの取り出し（行 → 1人分）。値が無ければ null
const EXTRACT = {
  winRate: (id, r) => meanEntry(id, num(r.win_rate), num(r.starts), WIN_SD_PER_RUN),
  top2Rate: (id, r) =>
    rateEntry(id, num(r.first_count) + num(r.second_count), num(r.starts), num(r.top2_rate) / 100),
  avgSt: (id, r) => meanEntry(id, num(r.avg_st), num(r.starts), ST_SD_PER_RUN),
  course1Win: (id, r) =>
    rateEntry(id, num(r.c1_p1), num(r.c1_entries), floorPct1(num(r.c1_p1), num(r.c1_entries))),
};

/**
 * racer_period_stats の行から、指標の1人分（値・母数・振り直し用の値）を作る。値が無い行は null
 * @param {keyof typeof RANK_METRICS} key
 * @param {object} row racer_period_stats の行
 * @returns {{racerId:number, value:number, n:number, k?:number, sd?:number}|null}
 */
export function entryFromPeriodRow(key, row) {
  const extract = EXTRACT[key];
  if (!extract) throw new Error(`entryFromPeriodRow: 知らない指標 ${String(key)}`);
  const racerId = num(row?.racer_id);
  return Number.isFinite(racerId) ? extract(racerId, row) : null;
}

/**
 * 順位の対象（足切りの線を満たす選手）。線を満たさない選手は入れない
 * @returns {Array<{racerId:number, value:number, n:number, k?:number, sd?:number}>}
 */
export function listedEntries(key, rows) {
  const { minRuns } = RANK_METRICS[key];
  return (rows ?? []).map((r) => entryFromPeriodRow(key, r)).filter((e) => e && e.n >= minRuns);
}

const isBetter = (a, b, better) => (better === "max" ? a > b : a < b);

/**
 * 選手の順位（同じ値は同じ順位・min）。対象外（線に届かない・値なし）は listed: false
 * @returns {{listed:boolean, rank?:number, tied?:number, of?:number, topPercent?:number}}
 */
export function rankOf(key, entries, racerId) {
  const { better, digits } = RANK_METRICS[key];
  const me = entries.find((e) => e.racerId === racerId);
  if (!me) return { listed: false };
  const mine = round(me.value, digits);
  let ahead = 0;
  let tied = 0;
  for (const e of entries) {
    const v = round(e.value, digits);
    if (v === mine) tied += 1;
    else if (isBetter(v, mine, better)) ahead += 1;
  }
  const rank = ahead + 1;
  const of = entries.length;
  return { listed: true, rank, tied, of, topPercent: round((100 * rank) / of, 1) };
}

// 種を固定した乱数（同じ入力で同じ幅になる。画面のたびに幅が揺れない）
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function normal(rand) {
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

function draw(e, kind, rand) {
  if (kind === "rate") {
    const p = ((e.k ?? e.value * e.n) + 0.5) / (e.n + 1);
    const v = p + Math.sqrt((p * (1 - p)) / e.n) * normal(rand);
    return Math.min(1, Math.max(0, v));
  }
  return e.value + (e.sd / Math.sqrt(e.n)) * normal(rand);
}

/**
 * 順位の幅（95%）。全員の値を同時に振り直し、本人の順位（同率は min）を並べ直す
 * @param {number} [iterations] 既定400（画面の重さとの兼ね合い。1,650人で約0.1秒の見込み、実測は画面の PR）
 * @returns {{low:number, high:number}|null} 対象外なら null
 */
export function rankInterval(key, entries, racerId, { iterations = 400, seed = racerId } = {}) {
  const { better, kind, digits } = RANK_METRICS[key];
  const meIdx = entries.findIndex((e) => e.racerId === racerId);
  if (meIdx < 0) return null;
  const rand = mulberry32(Number(seed) || 1);
  const ranks = [];
  for (let it = 0; it < iterations; it += 1) {
    const mine = round(draw(entries[meIdx], kind, rand), digits);
    let ahead = 0;
    for (let i = 0; i < entries.length; i += 1) {
      if (i === meIdx) continue;
      const v = round(draw(entries[i], kind, rand), digits);
      if (isBetter(v, mine, better)) ahead += 1;
    }
    ranks.push(ahead + 1);
  }
  ranks.sort((a, b) => a - b);
  const at = (q) => ranks[Math.min(ranks.length - 1, Math.max(0, Math.round(q * (ranks.length - 1))))];
  return { low: at(0.025), high: at(0.975) };
}
