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

/**
 * 会場コード → 支部（選手の所属支部 racer_profiles.branch の字。会場のある県の支部。東京は3場）。
 * 地元の札は「選手の支部が、そのレース場のある県の支部」のとき（出走表の支部は公式の字で県名から「県」を除いた形）。
 */
export const VENUE_BRANCH = Object.freeze({
  1: "群馬", 2: "埼玉", 3: "東京", 4: "東京", 5: "東京", 6: "静岡", 7: "愛知", 8: "愛知", 9: "三重", 10: "福井", 11: "滋賀", 12: "大阪",
  13: "兵庫", 14: "徳島", 15: "香川", 16: "岡山", 17: "広島", 18: "山口", 19: "山口", 20: "福岡", 21: "福岡", 22: "福岡", 23: "佐賀", 24: "長崎",
});

/** 地元か。支部が無い・会場コードが表に無いときは false（札を出さない） */
export const isLocalRacer = (branch, venueCode) => Boolean(branch) && VENUE_BRANCH[Number(venueCode)] === branch;
