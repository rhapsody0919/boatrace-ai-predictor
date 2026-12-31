/**
 * 5号艇・6号艇アラートの帯の実績（研究の確認の期 2024-01-01〜2025-12-02 に、その帯で実際に3着内に入った件数。新人の艇を除く）。
 * v2 は線と帯を C1 の3着内で引いた物（#4618、設計 #4622）。v1（HS の3着内、新人を含めて数えた）とは数え方も違う。
 * 正本は scripts/ml/outer_alert/manifest.json（docs/design/outer-boats-alert/plan.md §3）。朝の生成が書く alert5_band・alert6_band
 * （0〜2、見込みの低い帯から順）をこの表で引く。モデルの版を替えたら manifest と一緒に測り直す。
 */
export const OUTER_ALERT_MODEL_VERSION = "v2";

/** 帯ごとの {n: アラートの件数, hit: そのうち3着内} */
export const OUTER_ALERT_BAND_PAST = Object.freeze({
  5: Object.freeze([
    Object.freeze({ n: 1842, hit: 1266 }),
    Object.freeze({ n: 1844, hit: 1317 }),
    Object.freeze({ n: 1801, hit: 1402 }),
  ]),
  6: Object.freeze([
    Object.freeze({ n: 1755, hit: 1066 }),
    Object.freeze({ n: 1961, hit: 1339 }),
    Object.freeze({ n: 1883, hit: 1414 }),
  ]),
});

/** 帯の実績の期間（画面の注に出す） */
export const OUTER_ALERT_PAST_PERIOD = Object.freeze({
  from: "2024-01-01",
  to: "2025-12-02",
});

/** 直近の集計の窓の日数。30日たつまでは「n件中m件（X%、○日分）」と日数を添える（spec FR-1 を 2026-12-09 に替えた、オーナーの「割合も載せる」） */
export const OUTER_ALERT_WINDOW_DAYS = 30;

/** 全国の全レースの3着内の割合（同じ確認の期、新人の艇を除く。帯の実績と同じ期間）。AI予想タブの札の比べる相手 */
export const OUTER_ALERT_BASE_TOP3 = Object.freeze({ 5: 0.382, 6: 0.304 });

/** 行から、アラートの艇 [{boat, past}]（無ければ空） */
export function alertBoatsOf(row) {
  return [5, 6].flatMap((boat) => {
    const band = row?.[`alert${boat}_band`];
    const past = band == null ? null : OUTER_ALERT_BAND_PAST[boat][band];
    return past ? [{ boat, past }] : [];
  });
}

/** アラートの「?」の字（レース詳細と /today で同じ）。過去の成績を数えた時と今のアラートで、新人の除き方が違う */
export const OUTER_ALERT_HELP =
  "朝の出走表と前日までの走から計算。3着以内の見込みが基準以上の5・6号艇。新人の艇は除く。複勝は2着まで。過去の成績: 登録番号5070以上を全員除く。今のアラート: 5070以上のうちデビューから730日以内を除く。";
