/**
 * 5号艇・6号艇アラートの帯の実績（研究の確認の期 2024-01-01〜2025-12-02 に、その帯で実際に3着内に入った件数）。
 * 正本は scripts/ml/outer_alert/manifest.json（docs/design/outer-boats-alert/plan.md §3）。朝の生成が書く alert5_band・alert6_band
 * （0〜2、見込みの低い帯から順）をこの表で引く。モデルの版を替えたら manifest と一緒に測り直す。
 */
export const OUTER_ALERT_MODEL_VERSION = "v1";

/** 帯ごとの {n: アラートの件数, hit: そのうち3着内} */
export const OUTER_ALERT_BAND_PAST = Object.freeze({
  5: Object.freeze([
    Object.freeze({ n: 1982, hit: 1336 }),
    Object.freeze({ n: 1825, hit: 1314 }),
    Object.freeze({ n: 1786, hit: 1378 }),
  ]),
  6: Object.freeze([
    Object.freeze({ n: 1966, hit: 1189 }),
    Object.freeze({ n: 1870, hit: 1266 }),
    Object.freeze({ n: 1906, hit: 1415 }),
  ]),
});

/** 帯の実績の期間（画面の注に出す） */
export const OUTER_ALERT_PAST_PERIOD = Object.freeze({
  from: "2024-01-01",
  to: "2025-12-02",
});

/** 直近の集計で割合を出すのに要る日数（spec FR-1: それまでは「n件中m件（○日分）」で率を伏せる） */
export const OUTER_ALERT_RATE_MIN_DAYS = 30;
