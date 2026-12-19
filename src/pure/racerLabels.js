/**
 * 選手の札の束（名前の右に並べる札）の並びを決める純関数（オーナー 2026-12-19「イン屋を先に」）。
 * 順は固定: F・L（注意）→ イン屋 → 新人 → 地元。画面（RacerLabelBundle）はこの並びのまま描く。
 * 札の有無の判定はここでしない（呼び手が材料を渡す）。新人は登録期の1年目・2年目（src/pure/rookieYear.js）、
 * 外枠の警報の新人（rookie_daily）とは別の判定で、集計側は変えない。
 */

/** 札の種類（並びの順） */
export const LABEL_ORDER = Object.freeze(["flying", "late", "inya", "rookie", "local"]);

const positive = (n) => Number.isFinite(Number(n)) && Number(n) > 0;

/**
 * @param {{flying?: number|null, late?: number|null, inya?: boolean, rookieYear?: 1|2|null, local?: boolean}} facts
 *   flying・late は今期の本数（1以上で札）、inya は前付けの札、rookieYear は1年目・2年目、local は支部が会場の県のとき
 * @returns {{kind: "flying"|"late"|"inya"|"rookie"|"local", n?: number, year?: 1|2}[]}
 */
export function racerLabelList({ flying, late, inya, rookieYear, local } = {}) {
  return [
    positive(flying) ? { kind: "flying", n: Number(flying) } : null,
    positive(late) ? { kind: "late", n: Number(late) } : null,
    inya ? { kind: "inya" } : null,
    rookieYear === 1 || rookieYear === 2 ? { kind: "rookie", year: rookieYear } : null,
    local ? { kind: "local" } : null,
  ].filter(Boolean);
}
