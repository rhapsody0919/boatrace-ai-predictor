/**
 * 干満差のある会場と、気象庁の潮位表（推算）の地点の対応（docs/design/data-gaps/plan.md §5・db-draft.md §2）
 * 出典: 気象庁 潮位表の地点（station2027）の座標と、会場の位置からの直線の距離（official-data-spec 2026-11-28）
 * 鍵は src/data/venueWaterProfiles.js の tidal:true の12会場と同じ（scripts/maintenance/verify-tide-stations.js が照らす）
 * substitute: 別の水域の地点で代える会場。画面に「推算の地点: <name>」を添え、効き目の主張をしない。facts の tide_phase は NULL
 * 画面に出すときの出典: 「出典：気象庁ホームページ」と、加工した旨
 */
export const TIDE_STATIONS = Object.freeze({
  3: Object.freeze({ code: "TK", name: "東京", substitute: false }), // 江戸川（約10km）
  4: Object.freeze({ code: "TK", name: "東京", substitute: false }), // 平和島（約8km）
  6: Object.freeze({ code: "MI", name: "舞阪", substitute: false }), // 浜名湖（約4km）
  14: Object.freeze({ code: "KM", name: "小松島", substitute: true }), // 鳴門（約20km）
  15: Object.freeze({ code: "TX", name: "多度津", substitute: false }), // 丸亀（約5km）
  16: Object.freeze({ code: "J8", name: "与島", substitute: false }), // 児島（約7km）
  17: Object.freeze({ code: "Q8", name: "広島", substitute: false }), // 宮島（約15km）
  18: Object.freeze({ code: "QA", name: "徳山", substitute: false }), // 徳山（約4km）
  19: Object.freeze({ code: "CF", name: "長府", substitute: false }), // 下関（約0km）
  20: Object.freeze({ code: "N0", name: "砂津", substitute: true }), // 若松（約11km、洞海湾の外）
  22: Object.freeze({ code: "QF", name: "博多", substitute: false }), // 福岡（約2km）
  24: Object.freeze({ code: "NS", name: "長崎", substitute: true }), // 大村（約20km、大村湾の外）
});

/** 潮位表のテキストの URL（年×地点で1ファイル） */
export const tideTableUrl = (year, code) => `https://www.data.jma.go.jp/kaiyou/data/db/tide/suisan/txt/${year}/${code}.txt`;
