#!/usr/bin/env node
/**
 * 枠なり進入率の比べる相手が、選手の枠の出方で重みを付けた全選手の率で、偶然の幅を超えたときだけ high・low になることの検査。DB 接続は不要。
 *
 * 守ること（docs/design/waku-national-window/db-draft.md §8-3、src/pure/wakuNariBaseline.js の compareWakuNari）:
 *   - 比べる相手は Σ 選手の枠 b の走数 × 全選手の枠 b の率 ÷ 選手の走数（全体の率ではない）
 *   - 外枠の多い選手が全選手の同じ枠の率どおりなら「多い・少ない」を付けない
 *   - 30走未満は "few"（判定しない）、実進入コースの無い走は数えない、全選手の率の無い枠を走っていたら比べない（null）
 *   - 全部の走で確率が同じときは、正確な二項（compareBaseline.js の judgeRateVsBaseline）と同じ判定になる
 */
import { compareWakuNari, WAKU_NARI_MIN_RUNS } from "../../src/pure/wakuNariBaseline.js";
import { judgeRateVsBaseline } from "../../src/pure/compareBaseline.js";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : `: ${detail}`}`);
  if (!ok) failed += 1;
};

// 全選手の枠ごとの率（設計 §8-3 の実測に近い値）
const BY_BOAT = {
  1: { entries: 1000, same: 989, rate: 98.9 },
  2: { entries: 1000, same: 943, rate: 94.3 },
  3: { entries: 1000, same: 921, rate: 92.1 },
  4: { entries: 1000, same: 886, rate: 88.6 },
  5: { entries: 1000, same: 843, rate: 84.3 },
  6: { entries: 1000, same: 867, rate: 86.7 },
};
// 枠 boat で times 走、うち same 走は枠どおり（残りは1つ内へ）
const runs = (boat, times, same) =>
  Array.from({ length: times }, (_, i) => ({
    boatNumber: boat,
    actualCourse: i < same ? boat : boat === 1 ? 2 : boat - 1,
  }));

// 1. 重み: 1号艇20走・6号艇20走 → 比べる相手は (20×98.9 + 20×86.7) ÷ 40
{
  const r = compareWakuNari([...runs(1, 20, 20), ...runs(6, 20, 17)], BY_BOAT);
  check("比べる相手は枠の出方で重みを付けた率", Math.abs(r.baseline - (98.9 + 86.7) / 2) < 1e-9, JSON.stringify(r));
  check("選手の率は枠どおりの割合", Math.abs(r.rate - (37 / 40) * 100) < 1e-9, JSON.stringify(r));
  check("40走は判定する", r.dir !== "few" && r.n === 40, JSON.stringify(r));
}

// 2. 外枠の多い選手が同じ枠の率どおり → 全体（90.8%）より低くても「少ない」にしない
{
  const r = compareWakuNari(runs(5, 60, 51), BY_BOAT); // 85%、5号艇の全選手は 84.3%
  check("外枠の選手が同じ枠の率どおりなら unclear", r.dir === "unclear", JSON.stringify(r));
}

// 3. 1号艇で枠なりが明らかに少ない → low、5号艇で全部枠なり → high
{
  const low = compareWakuNari(runs(1, 60, 50), BY_BOAT);
  check("1号艇60走で枠なり50走は low", low.dir === "low", JSON.stringify(low));
  const high = compareWakuNari(runs(5, 80, 80), BY_BOAT);
  check("5号艇80走で全部枠なりは high", high.dir === "high", JSON.stringify(high));
}

// 4. 30走未満は few、空や比べられない時は null、実進入コースの無い走は数えない
{
  const few = compareWakuNari(runs(1, WAKU_NARI_MIN_RUNS - 1, 10), BY_BOAT);
  check("30走未満は few", few.dir === "few", JSON.stringify(few));
  check("走が無ければ null", compareWakuNari([], BY_BOAT) === null);
  check("全選手の率が無ければ null", compareWakuNari(runs(1, 40, 40), null) === null);
  check(
    "全選手の率の無い枠を走っていたら null",
    compareWakuNari(runs(1, 40, 40), { ...BY_BOAT, 1: { entries: 0, same: 0, rate: null } }) === null,
  );
  const withNull = compareWakuNari(
    [...runs(1, 40, 40), { boatNumber: 2, actualCourse: null }, { boatNumber: 2, actualCourse: undefined }],
    BY_BOAT,
  );
  check("実進入コースの無い走は数えない", withNull.n === 40, JSON.stringify(withNull));
}

// 5. 全部の走で確率が同じなら、正確な二項の判定と同じ
{
  const p = 84.3;
  for (let same = 20; same <= 40; same += 1) {
    const r = compareWakuNari(runs(5, 40, same), BY_BOAT);
    const ref = judgeRateVsBaseline({ rate: (same / 40) * 100, baseline: p, n: 40 });
    check(`同じ確率40走・枠なり${same}走は二項と同じ判定`, r.dir === ref.dir, `${r.dir} vs ${ref.dir}`);
  }
}

if (failed > 0) {
  console.error(`verify-waku-nari-baseline: ${failed} 件が失敗`);
  process.exit(1);
}
console.log("verify-waku-nari-baseline: OK");
