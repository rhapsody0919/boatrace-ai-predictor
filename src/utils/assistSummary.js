/**
 * 思考アシスト（BOA-430）のレンズの要約・図の印・深掘りのモデル。純粋関数だけ（取得・描画はしない）。
 * 検査は scripts/maintenance/verify-thinking-assist-summary.js（徳山10R 2026-10-06 の本番 v16 の値で固定）。
 * 仕様: docs/design/thinking-assist/spec.md（FR-4・FR-5・D-29・D-36 (10)(11)・D-37・D-41）・screens「レンズごとの図 C」
 */
import {
  defaultScope,
  factRows,
  rateOf,
  scopeKind,
  todayPosition,
  todayValueRank,
  todayValues,
  usualOf,
} from "./analogyFacts.js";
import {
  ATTACK_BOAT,
  MIN_SCENARIO,
  entryType,
  hintBadgeByForm,
  hintRows,
  rankBand,
} from "./analogyScenario.js";
import { trifectaList } from "./analogyAggregate.js";
import { wilsonInterval } from "./wilson.js";
import { FEW_ROUND, bestBoats, sameClassLabel } from "./assistModel.js";
import { hasNoLocWin, techChip } from "../pure/predictionAssistDeepDive.js";
import { OX_RULE, num } from "../pure/predictionAssistPower.js";

// ---- 差がつく材料の範囲（D-37）----

/**
 * その艇の差がつく材料に使う範囲。v16 の既定（VC が300件以上なら VC、ほかは NC）。
 * 優勝戦・準優勝戦の日に NC になるときは、同じラウンドの NCR が30件以上あれば NCR に絞る（D-37）
 * @param {Record<string, object>|null} facts v16 facts の facts（範囲キー → 集計）
 * @param {object|null} today v16 facts の today
 * @param {number} boat
 * @param {string|null} round assistModel.raceRound の戻り値
 * @returns {null | {key: string, kind: "VC"|"NC"|"NCR"|"VA", facts: object, n: number, round: string|null, fellBack: boolean, vcCount: number|null}}
 */
export function factsScope(facts, today, boat, round) {
  const keys = today?.scope_keys?.[String(boat)];
  if (!keys || !facts) return null;
  const d = defaultScope(keys, (k) => facts[k]?.n ?? null);
  let key = d.key;
  if (
    round &&
    key === keys.NC &&
    keys.NCR &&
    (facts[keys.NCR]?.n ?? 0) >= FEW_ROUND
  )
    key = keys.NCR;
  const f = facts[key];
  if (!f) return null;
  const kind = scopeKind(key);
  return {
    key,
    kind,
    facts: f,
    n: f.n,
    round: kind === "NCR" ? round : null,
    fellBack: d.fellBack,
    vcCount: d.vcCount,
  };
}

/**
 * 範囲の呼び名（VC は「{会場}・級の並びが同じ」、NC・NCR は「全国・級の並びが同じ（準優勝戦）」）。
 * 艇を渡すと「（{n}号艇が{級}）」を添える。範囲は選んだ艇の艇番と級をそろえるので、同じ呼び名でも艇ごとに件数が違う
 * （spec D-41 (4)。BOA-809、2026-10-10 ユーザー決定）
 */
export const factsScopeLabel = (scope, venue, boat = null, cls = null) =>
  `${
    scope.kind === "VC"
      ? `${venue ?? ""}・級の並びが同じ`
      : sameClassLabel({ kind: scope.kind, round: scope.round })
  }${boat && cls ? `（${boat}号艇が${cls}）` : ""}`;

/**
 * 順位に、出走艇の数（racing）を添える。欠場の艇は classes が null になる（欠場の日の実データは未検証）。
 * 順位の艇の数（of）が racing より少ないのは、当地の記録の無い艇などがいるとき（「記録のある5艇中」と書く。BOA-802）
 */
export const rankWithRacing = (r, today) =>
  r && { ...r, racing: today?.classes?.filter(Boolean).length || 6 };

/**
 * 差がつく材料の行。today の6艇の値で、その艇の今日の位置（1＝一番良い、6＝一番悪い）を付ける。
 * target は着順（1＝1着・2＝2着以内・3＝3着以内。軸・買い目の切り替え、spec D-44）。今日の位置は着順で変わらない
 * 優勝戦・準優勝戦の日の今節の平均着順点は「今日」に使わない（off。FR-5・v16 Q7）
 * @param {{scope: ReturnType<typeof factsScope>, today: object|null, exhibition?: object|null, boat: number, post: boolean, finalRound: boolean, target?: 1|2|3}} args
 * @returns {Array<{key: string, good: string, bad: string, level: string, bucket: number|null, rank: {of: number, from: number, to: number}|null, off: boolean, hit: boolean, pair: [number, number]|null, rate: number|null, best: [number, number]|null, worst: [number, number]|null}>}
 */
export function factChips({
  scope,
  today,
  exhibition = null,
  boat,
  post,
  finalRound,
  target = 1,
}) {
  if (!scope) return [];
  const values = todayValues(today, exhibition);
  return factRows(scope.facts, boat, target, post).map((r) => {
    const off = r.key === "series_score" && finalRound;
    const pos = values[r.key]
      ? todayPosition(values[r.key], r.hib, boat)
      : null;
    const bucket = pos?.bucket ?? null;
    const hit = !off && (bucket === 1 || bucket === 6);
    const pair = bucket === 1 ? r.all[0] : bucket === 6 ? r.all[5] : null;
    // 今日の6艇の順位（欠場で5艇なら of=5。同じ値は from〜to）。今日に使わない材料（off）は順位を出さない
    const rank =
      !off && values[r.key]
        ? rankWithRacing(todayValueRank(values[r.key], r.hib, boat), today)
        : null;
    return {
      key: r.key,
      good: r.good,
      bad: r.bad,
      level: r.judge.level,
      bucket,
      rank,
      off,
      hit,
      // 金の縦線・差の金の字を付ける材料: ぶれ幅が重ならない（unclear・none 以外）
      gold: hit && r.judge.level !== "unclear" && r.judge.level !== "none",
      pair: hit ? pair : null,
      rate: hit ? rateOf(pair) : null,
      // セオリーカード（TC-F）の「一番良いとき／一番悪いとき」の棒
      best: r.all[0],
      worst: r.all[5],
    };
  });
}

/**
 * 札の「差」: 今日の位置のときの率と全体の率の差（ポイント）。rate は割合（0〜1、丸めない）、base は全体の率（%、表示と同じ文字）。
 * 丸めた率から引き直さない（公開している値の差。G1 束10a）
 */
export const factDiffPoints = (rate, base) => rate * 100 - Number(base);

/**
 * 軸の要約の「差がつく材料」の入口1行（2026-10-11 ユーザー決定 案D。要約の箱は深掘りと重なるので外した）。
 * 今日6艇で一番上か一番下の材料の数と、深掘りの先頭と同じ順で項目を2つまで。材料が無い（範囲が無い）ときは null
 * @returns {null | {hits: number, keys: string[], rest: number}}
 */
export function factsEntry(chips) {
  if (!chips?.length) return null;
  const hits = chips.filter((c) => c.hit);
  return {
    hits: hits.length,
    keys: hits.slice(0, 2).map((c) => c.key),
    rest: Math.max(0, hits.length - 2),
  };
}

/**
 * 軸の要約の「件数が上の枠と違う理由」に出す項目（BOA-831）。会場の返還の項目は上の枠と同じ1着のときだけ。
 * 空なら折りたたみごと出さない（2着以内・3着以内で中身の無い折りたたみが出ないように）
 * @param {{kind: string, fellBack: boolean, venue: string|null, win: boolean, venueRefund: boolean}} args
 * @returns {Array<"venueScope"|"venueRefund"|"fellBack">}
 */
export function axisWhyKinds({ kind, fellBack, venue, win, venueRefund }) {
  if (!venue) return [];
  return [
    kind === "VC" && "venueScope",
    win && venueRefund && "venueRefund",
    fellBack && "fellBack",
  ].filter(Boolean);
}

/**
 * 図の「良い方の札」: 差が大きい項目のうち、今日その艇が6艇で一番良いもの（screens「レンズごとの図 C」軸）。
 * 一番悪い側は図に出さない（深掘り・要約で出す）
 */
export const boardFactMark = (chips) =>
  chips.find((c) => c.level === "large" && c.bucket === 1 && !c.off) ?? null;

/**
 * 軸の要約の大きい数字: その範囲でのその艇の1着・2着以内・3着以内（target。返還のあったレースを含む。facts の usual）
 * @returns {null | {k: number, n: number}}
 */
export function b1Usual(scope, boat = 1, target = 1) {
  const pair = scope ? usualOf(scope.facts, boat, target) : null;
  return pair && pair[1] ? { k: pair[0], n: pair[1] } : null;
}

// ---- 展開（screens「レンズごとの図 C」展開、FR-6 TC-H・TC-S・TC-E）----

/** 手がかりの印を付ける艇（凹む・攻めるのが1艇に決まる条件だけ） */
export const HINT_BOAT = {
  d2_slow01: 2,
  d3_slow01: 3,
  in_slow02: 1,
  kado4: 4,
  kado4_02: 4,
};

/**
 * 今日当てはまる平均ST の手がかり（このコースの平均ST、v16 タブ3 と同じ数え方）。
 * top は「なりやすい」（up）のうち、当てはまったときの率が一番高いもの
 * @param {object|null} scenario scenario の応答の scenario（全国・級の並びが同じ）
 * @param {object|null} today
 */
export function hintSummary(scenario, today) {
  const rows = hintRows(
    scenario?.hints,
    today?.hints?.course,
    "course",
    wilsonInterval,
  );
  const up = rows.filter((r) => r.kind === "up").sort((a, b) => b.ph - a.ph);
  return { rows, top: up[0] ?? null };
}

/**
 * 今日当てはまる「なりやすい」形（形ごとに当てはまったときの率が一番高い手がかり）。率の高い順（先頭が hintSummary の top）。
 * 2つ以上なら図の上の結論で選べる（承認モック v2 ④、spec D-47 (3)）
 * @returns {Array<object>} hintRows の行
 */
export const hintForms = (scenario, today) =>
  scenario
    ? Object.values(hintBadgeByForm(hintSummary(scenario, today).rows)).sort(
        (a, b) => b.ph - a.ph,
      )
    : [];

/**
 * もし{形}になったら の決まり手の内訳（spec D-47 (4)）。攻める艇が1着のレースの決まり手（まくり・まくり差し・差しの順。0件は外す）
 * 範囲は形の見立てと同じ scenario の attack（枠なりのレース）
 * @returns {null | {att: number, w: number, rows: Array<[string, number]>}}
 */
export function attackTech(scenario, form) {
  const a = scenario?.attack?.[form];
  const w = a?.all?.att_win?.[0] ?? 0;
  if (!a?.attacker || !w) return null;
  const rows = ["makuri", "makurizashi", "sashi"]
    .map((t) => [t, a.all[`att_${t}_of_win`]?.[0] ?? 0])
    .filter(([, k]) => k > 0);
  // 抜き・恵まれ等は「ほか」にまとめ、行の合計を1着の件数にそろえる（data-accuracy-verifier の指摘: 36件の内訳が95%で終わる）
  const other = w - rows.reduce((s, [, k]) => s + k, 0);
  return {
    att: a.attacker,
    w,
    rows: other > 0 ? [...rows, ["other", other]] : rows,
  };
}

const BANDS = ["top", "mid", "low"];
const rateOfPair = (p) => (p?.[1] ? p[0] / p[1] : null);

// 6艇そろった展示タイムの順位だけ返す（欠けがあれば null）
const completeExhRanks = (exhRanks) =>
  exhRanks?.length === 6 && exhRanks.every((r) => r != null) ? exhRanks : null;

// exhBands の1艇分（攻める艇・1号艇）。by は今日のレースの形の区分表、natBy は全国の同じ表
const exhSide = (ok, by, natBy, key, boat) => {
  const rank = ok ? ok[boat - 1] : null;
  return {
    boat,
    rank,
    today: rankBand(rank),
    rows: BANDS.map((band) => ({
      band,
      k: by?.[band]?.[key]?.[0] ?? 0,
      n: by?.[band]?.[key]?.[1] ?? 0,
    })),
    nat: natBy ? BANDS.map((b) => rateOfPair(natBy[b]?.[key])) : null,
  };
};

/**
 * 今日の展示を入れると（spec D-47 (5)）: 攻める艇の1着・1号艇の逃げを、その艇の展示タイムの順位の区分（1〜2位・3〜4位・5〜6位）ごとに。
 * 範囲は形の見立てと同じ scenario、nat は全国（NA）の同じ形の値。today は今日の区分（6艇の展示タイムがそろわなければ null。exhToday と同じ）
 * @param {object|null} scenario
 * @param {object|null} national 全国（NA）の scenario
 * @param {string} form
 * @param {(number|null)[]|null} exhRanks
 * @returns {null | {n: number, att: object|null, b1: object|null}} 各艇: {boat, rank, today, rows: [{band, k, n}], nat: (number|null)[]|null}
 */
export function exhBands(scenario, national, form, exhRanks) {
  // 攻める艇の無い形（横一線・内3艇そろう）は by_exh が無く、1号艇の区分（b1_by_exh）だけある
  const a = scenario?.attack?.[form];
  if (!a?.by_exh && !a?.b1_by_exh) return null;
  return exhBandsOf(
    a,
    national?.attack?.[form] ?? null,
    completeExhRanks(exhRanks),
  );
}

// exhBands の本体。a は今日のレースの形の attack、na は全国の同じ形、ok は6艇そろった順位（無ければ null）
function exhBandsOf(a, na, ok) {
  return {
    n: a.all?.n ?? 0,
    att:
      a.attacker && a.by_exh
        ? exhSide(ok, a.by_exh, na?.by_exh, "att_win", a.attacker)
        : null,
    b1: a.b1_by_exh
      ? exhSide(ok, a.b1_by_exh, na?.b1_by_exh, "b1_nige", 1)
      : null,
  };
}

/** 全国の値が上位 > 中位 > 下位の順に並ぶか（「順位が上ほど多い」と書いてよいか） */
export const descending = (vals) =>
  Array.isArray(vals) &&
  vals.every((v) => v != null) &&
  vals[0] > vals[1] &&
  vals[1] > vals[2];

/**
 * オリジナル展示の「6艇で一番」（spec D-47 (7)）。一周（周回）・まわり足だけ（直線は効かないので出さない。秒数は機力レンズ）
 * @param {{kinds: string[], byBoat: object}|null} original
 * @param {object[]} racers
 * @returns {Array<{kind: string, boats: number[]}>}
 */
export function originalBest(original, racers) {
  return (original?.kinds ?? [])
    .filter((k) => k === "一周" || k === "まわり足")
    .map((kind) => ({
      kind,
      boats: [
        ...bestBoats(
          OX_RULE[kind],
          racers
            .filter((r) => !r.absent)
            .map((r) => ({
              boat: r.boat,
              value: num(original?.byBoat?.[r.boat]?.[kind]),
            })),
        ),
      ].sort((x, y) => x - y),
    }))
    .filter((b) => b.boats.length > 0);
}

/**
 * 図の上の「今日の展示」1行（spec D-47 (3)）。攻める艇の展示タイムの順位（6艇の順位、同タイムは同じ順位）の区分で、
 * その形のときの攻める艇の1着。範囲は形の見立てと同じ scenario の attack（枠なりのレース）。
 * 区分の件数が30件未満なら割合を出さない（few。承認モック v2 の決まり）。展示タイムが1艇でも無ければ null
 * @param {object|null} scenario
 * @param {string} form スリットの形
 * @param {(number|null)[]|null} exhRanks 艇番順の展示タイムの順位
 * @returns {null | {att: number, rank: number, band: "top"|"mid"|"low", k: number, n: number, few: boolean}}
 */
export function exhToday(scenario, form, exhRanks) {
  // 区分の表（v16 の by_exh）は6艇の展示タイムがそろったレースだけで作る。欠けた日は5艇の順位になり母集団がずれるので出さない
  // （data-accuracy-verifier の指摘。10月の 1,692R 中 14R）
  if (!completeExhRanks(exhRanks)) return null;
  const a = scenario?.attack?.[form];
  const att = a?.attacker ?? null;
  const rank = att ? (exhRanks?.[att - 1] ?? null) : null;
  const band = rankBand(rank);
  const pair = band ? a.by_exh?.[band]?.att_win : null;
  if (!pair?.[1]) return null;
  return {
    att,
    rank,
    band,
    k: pair[0],
    n: pair[1],
    few: pair[1] < MIN_SCENARIO,
  };
}

/**
 * 3連単の件数 → よく出た2連単（1着-2着）の多い順。同数は組み合わせの昇順（trifectaList と同じ）
 * @param {Record<string, number>} tri
 * @returns {Array<[number[], number]>}
 */
export function exactaList(tri) {
  const sum = new Map();
  for (const [x, c] of trifectaList(tri)) {
    const key = `${x[0]}-${x[1]}`;
    sum.set(key, (sum.get(key) ?? 0) + c);
  }
  return [...sum]
    .map(([k, c]) => [k.split("-").map(Number), c])
    .sort((a, b) => b[1] - a[1] || a[0].join("").localeCompare(b[0].join("")));
}

/**
 * {boat}号艇が1着のとき、2着・3着に来た艇（BOA-831 案1b、spec D-44 (3)。BOA-845 で軸を2〜6号艇にも、範囲は会場の全レース。spec D-48）。
 * 全体のセル（cells.all.forms.any）の3連単から、1着が boat の組だけで数える（返還のあったレースは scenario 側で除かれている）
 * @param {object|null} scenario scenario の応答の scenario
 * @returns {null | {n: number, second: number[], third: number[], topTrifecta: Array<[number[], number]>, few: boolean}}
 *   second・third は1〜6号艇の件数（boat 自身は0）
 */
export function winFollowers(scenario, boat = 1) {
  const rows = trifectaList(scenario?.cells?.all?.forms?.any?.tri, {
    first: boat,
  });
  const n = rows.reduce((a, [, c]) => a + c, 0);
  if (!n) return null;
  const second = [0, 0, 0, 0, 0, 0];
  const third = [0, 0, 0, 0, 0, 0];
  for (const [x, c] of rows) {
    second[x[1] - 1] += c;
    third[x[2] - 1] += c;
  }
  return {
    n,
    second,
    third,
    topTrifecta: rows.slice(0, 3),
    few: n < MIN_SCENARIO,
  };
}

/** 相手レンズの印の決まり（BOA-845、docs/design/thinking-assist/analysis/boa845-axis-place.md「相手レンズの印のルール（案C）の検証」） */
export const AXIS_MARK = Object.freeze({ th: 0.05, minN: 300 });

/**
 * {X}号艇を軸にしたときの2着に付ける印と差（BOA-845、2026-10-12 ユーザー回答「推奨通り」）。
 * 画面は ↑↓ でなく符号つきの差（ポイント）を出す（plan.md §14、オーナー 2026-11-30、G1 束5d）。印を付ける条件は変えない。
 * 比べる基準 q_nw は「j が1着でなかったレースでの j の2着率」を、軸の艇を除いて合計100%に割り直した値
 * （全レースの2着率だと1号艇が全組で ↑ になる。負けたレースだから2着が増えるだけで、スジの情報ではない）。
 * 印は「|p − q_nw| ≥ 5pt」かつ「p の95%区間（Wilson）が q_nw をまたがない」かつ「軸の件数300以上」。丸める前の値で判定する
 * 範囲は winFollowers と同じ scenario の全体のセルの3連単（返還のあったレースを除く）
 * @param {object|null} scenario
 * @param {ReturnType<typeof winFollowers>} f その軸の winFollowers
 * @param {number} axis
 * @returns {Array<{mark: "up"|"down", d: number}|null>} 1〜6号艇の印と差（p − q_nw を丸めたポイント。軸の艇・印の無い艇は null）
 */
export function axisMarks(scenario, f, axis) {
  const none = [null, null, null, null, null, null];
  // 統計検証は軸が2〜6号艇の600組（24会場×5艇×相手5艇）だけ。1号艇を軸にしたときは確かめていないので印を出さない
  if (!f || f.n < AXIS_MARK.minN || axis === 1) return none;
  const rows = trifectaList(scenario?.cells?.all?.forms?.any?.tri);
  const n = rows.reduce((a, [, c]) => a + c, 0);
  if (!n) return none;
  const first = [0, 0, 0, 0, 0, 0];
  const second = [0, 0, 0, 0, 0, 0];
  for (const [x, c] of rows) {
    first[x[0] - 1] += c;
    second[x[1] - 1] += c;
  }
  // 2着は1着でないレースでしか起きないので、j が2着の件数 ÷ j が1着でなかった件数
  const raw = second.map((k, i) => (n - first[i] > 0 ? k / (n - first[i]) : 0));
  raw[axis - 1] = 0;
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((r, i) => {
    if (i === axis - 1 || !sum) return null;
    const base = r / sum;
    const p = f.second[i] / f.n;
    const ci = wilsonInterval(f.second[i], f.n);
    if (!ci || (base >= ci[0] && base <= ci[1])) return null;
    const d = Math.round((p - base) * 100);
    if (p - base >= AXIS_MARK.th) return { mark: "up", d };
    if (p - base <= -AXIS_MARK.th) return { mark: "down", d };
    return null;
  });
}

/**
 * 件数の降順の組を上限で切ったとき、切った後ろに残る「境目と同じ件数」の組の数（BOA-838）
 * @param {Array<[number[], number]>} rows 件数の降順（同数は組の昇順）
 * @param {number} limit
 * @returns {{n: number, k: number} | null} n 組・各 k 件。残らなければ null
 */
export function tiesBeyond(rows, limit) {
  const k = rows[limit - 1]?.[1];
  if (k == null) return null;
  const n = rows.slice(limit).filter(([, count]) => count === k).length;
  return n > 0 ? { n, k } : null;
}

/**
 * スリットの形のときの1着の艇とよく出た3連単（枠なり。承認モック v7 の「もし2コース凹みになったら」）
 * よく出た2連単（上位5つ）は BOA-831 案2（spec D-44 (4)）
 * 上限で切った後ろに境目と同じ件数の組が残るときは、その数を `exactaTies`・`trifectaTies` で返す。画面は
 * 「同じk件の組がほかにn組」と添える（BOA-838、2026-10-13 オーケストレーター決定。全部並べると、サンプルが
 * 少ない形で1件ずつの組が十数組並ぶ）
 * @returns {null | {form: string, n: number, first: number[], topExacta: Array<[number[], number]>, topTrifecta: Array<[number[], number]>, exactaTies: {n: number, k: number}|null, trifectaTies: {n: number, k: number}|null, attacker: number|null, few: boolean}}
 */
export function formSummary(scenario, form) {
  const cell = scenario?.cells?.waku?.forms?.[form];
  if (!cell?.n) return null;
  const exacta = exactaList(cell.tri);
  const trifecta = trifectaList(cell.tri);
  return {
    form,
    n: cell.n,
    first: cell.first_boat,
    topExacta: exacta.slice(0, 5),
    topTrifecta: trifecta.slice(0, 3),
    exactaTies: tiesBeyond(exacta, 5),
    trifectaTies: tiesBeyond(trifecta, 3),
    attacker: ATTACK_BOAT[form] ?? null,
    few: cell.n < MIN_SCENARIO,
  };
}

/**
 * 今日の展示の進入の型と、その型のときの1号艇の1着（前付けは型をまとめた mae の値）
 * @param {object|null} scenario
 * @param {(number|null)[]} courseByBoat 艇番順の展示の進入コース
 * @returns {null | {type: string, group: string, k: number, n: number}}
 */
export function entrySummary(scenario, courseByBoat) {
  const type = entryType(courseByBoat ?? []);
  if (!type) return null;
  const group = type.startsWith("mae") ? "mae" : type;
  const cell = scenario?.cells?.[group]?.forms?.any;
  return { type, group, k: cell?.b1_win ?? 0, n: cell?.n ?? 0 };
}

/**
 * 展示の表（展示・オリジナル展示・展示ST・体重・チルト）。最良は展示・オリジナル展示・展示ST（F は除く）だけ。
 * 体重・チルトは向きが無いので付けない（D-33）。体重の一番軽い艇に light
 * @param {{racers: object[], maintenance: object[]|null, original: {kinds: string[], byBoat: object}|null}} args
 *   maintenance は getRaceMotorMaintenanceBreakdown の rows（boat_number・today_weight・tilt・parts_changed・propeller_change）
 */
export function exhibitionTable({ racers, maintenance, original }) {
  const mt = new Map((maintenance ?? []).map((r) => [r.boat_number, r]));
  const kinds = (original?.kinds ?? []).filter((k) => OX_RULE[k]);
  const rows = racers.map((r) => {
    const m = mt.get(r.boat) ?? null;
    return {
      boat: r.boat,
      absent: r.absent,
      exh: r.exhTime,
      exhSt: r.exhSt,
      exhFlying: r.exhFlying,
      ox: kinds.map((k) => num(original?.byBoat?.[r.boat]?.[k])),
      weight: num(m?.today_weight),
      tilt: r.tilt ?? num(m?.tilt),
    };
  });
  const weights = rows.map((r) => r.weight).filter((v) => v != null);
  const lightest = weights.length > 1 ? Math.min(...weights) : null;
  return {
    kinds,
    rows: rows.map((r) => ({
      ...r,
      light: lightest != null && r.weight === lightest,
    })),
    best: {
      exh: bestBoats(
        "exh_time",
        rows.map((r) => ({ boat: r.boat, value: r.exh })),
      ),
      exhSt: bestBoats(
        "exh_st",
        rows.map((r) => ({
          boat: r.boat,
          value: r.exhSt,
          flying: r.exhFlying,
        })),
      ),
      ox: kinds.map((k, i) =>
        bestBoats(
          OX_RULE[k],
          rows.map((r) => ({ boat: r.boat, value: r.ox[i] })),
        ),
      ),
    },
  };
}

// 札の材料 key の6艇の値。会場の成績（loc_win）は 0 を「無し」として外す
const valuesOf = (today, key) => {
  const v = today?.items?.[key]?.values;
  if (!Array.isArray(v)) return null;
  return key === "loc_win" ? v.map((x) => (x === 0 ? null : x)) : v;
};

// 札の材料 key の6艇の中で boat が一番（同値を含む）か
const isFirstOfSix = (today, key, hib, boat) => {
  const vals = valuesOf(today, key);
  return !!vals && todayPosition(vals, hib, boat)?.bucket === 1;
};

// boat の6艇中の順位（記録のある艇の数・走る艇の数つき）と、次の艇（boat を除いた一番）の値
const rankOfSix = (today, key, hib, boat) => {
  const vals = valuesOf(today, key);
  const r = rankWithRacing(todayValueRank(vals, hib, boat), today);
  const others = vals.filter((x, i) => i !== boat - 1 && Number.isFinite(x));
  const next = others.length
    ? hib
      ? Math.max(...others)
      : Math.min(...others)
    : null;
  return r && { ...r, next };
};

/**
 * 成績から付けた札（D-41。承認モック v7 の featChips）。6艇の中の一番（同値を含む）だけ。
 * 優勝戦・準優勝戦の日は「今節好調」を出さない（FR-5）
 * @param {{boat: number, today: object|null, finalRound: boolean, technique?: {win_count: number, techniques: Array<{technique: string, count: number}>}|null}} args
 * @returns {Array<{id: string, key?: string, rank?: {value: number, of: number, from: number, to: number, next: number|null}, technique?: string, wins?: number, count?: number}>} rank は6艇中の順位と次の艇の値（決まり手と当地の記録なしは無し）
 */
export function featChips({ boat, today, finalRound, technique = null }) {
  const out = [];
  const add = (id, key, hib) => {
    if (isFirstOfSix(today, key, hib, boat))
      out.push({ id, key, rank: rankOfSix(today, key, hib, boat) });
  };
  add("stFast", "st_mean30", false);
  if (!finalRound) add("seriesGood", "series_score", true);
  add("recentWin", "recent_win30", true);
  add("natTop", "nat_win", true);
  add("locTop", "loc_win", true);
  if (hasNoLocWin(today, boat)) out.push({ id: "locNone" });
  const tech = techChip(technique);
  if (tech) out.push(tech);
  return out;
}

export {
  finishOf,
  meetRuns,
  monthDay,
  finishClass,
  runPoints,
  priorRuns,
  courseWins,
} from "../pure/predictionAssistDeepDive.js";

export {
  OX_RULE,
  powerWinners,
  partsChangedBoats,
  tiltOutliers,
} from "../pure/predictionAssistPower.js";
