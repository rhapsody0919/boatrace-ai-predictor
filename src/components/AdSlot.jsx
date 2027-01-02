import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { getCookieConsent } from "../utils/analytics";
import { useMinWidth } from "../hooks/useMinWidth";
import { useHydrated } from "../hooks/useHydrated";
import "./AdSlot.css";

/**
 * 決めた位置の広告の枠（AdSense のディスプレイ広告、固定 300×250。細いバナーの置き場は 320×50・728×90）。
 * 自動広告の差し込み・全画面・アンカーに代えて、読み終わった所にだけ出す（オーナー 2026-12-06「日和の型」）。
 * 大きさを ins の style 属性で先に取るので、広告が届いても中身はずれない（CLS を出さない）。
 * 大きさを外部の CSS で決めるのは AdSense が正式にサポートしない（support.google.com/adsense/answer/9183363）ので、style 属性に書く。
 * Cookie の同意が無い端末と、枠の番号（AdSense の広告ユニット）が未設定の置き場では何も描かない。
 * 番号は AdSense の HTML に載る公開の値で、秘密ではない。
 */
const AD_SLOTS = {
  // レース詳細の一番下（前後のレース・会場の移動の節の後）
  raceEnd: "5430153476",
  // レース詳細の PC（1800px 以上）の右の列、「レースの今」の面の下（オーナー 2026-12-07「日和の型」の右の列）。
  // 同じページの raceEnd と別の広告ユニット（「レース詳細 右の列」、オーナーが 12/7 に作成）
  raceSide: "1690133292",
  // 記事の終わり（本文・関連記事の後、案内の前）
  articleEnd: "5492511463",
  // トップ・会場のレース一覧・/today の一番下
  homeEnd: "7322653799",
  venueEnd: "7435489383",
  todayEnd: "9757245440",
  // 細いバナー（スマホ 320×50、1024px 以上は 728×90）。読み終わった節の区切りにだけ置く（オーナー 2026-12-07「T2 と R2」）。
  // 番号はオーナーが 12/8 に作った「トップ 途中」「レース詳細 途中」（レスポンシブの広告ユニット。大きさは CSS で決める）
  // トップ: 会場の一覧・本日のデータ一覧の後、サイトの説明の前。2026-12-09 から細いバナーでなく 300×250（単価が約3倍）
  homeMid: "5356317079",
  // レース詳細: タブの中身の後、前後のレース・会場の移動の節の前（結果の出たレースだけ。出走前は raceMidRect）
  raceMid: "4454298940",
  // レース詳細の出走前: データ出走表と会場の枠番別傾向の間の 300×250（オーナー 2026-12-09「途中を 300×250 に」）。
  // 同じ広告ユニット（「レース詳細 途中」、レスポンシブ）を使う。1ページに raceMid と同時には出ない
  raceMidRect: "4454298940",
  // 会場のレース一覧: 出走表の一覧・今節のモーターの後、コース別成績と特徴の前（オーナーが 12/10 に作成「会場 途中」）
  venueMid: "8720152489",
  // /today: 会場ごとのイン崩れ注意度の後、逃げが堅い選手の前（オーナーが 12/10 に作成「今日のデータ 途中」）
  todayMid: "7808068055",
};

// 細いバナーの置き場（スマホ 320×50。1024px 以上は 336×280 の2つ並びに替える＝PAIR_PLACEMENTS。オーナー 2026-12-19）。間は CSS の .ad-slot--banner
const BANNER_PLACEMENTS = new Set(["raceMid"]);
// 本文の途中の 300×250。中身のカードと取り違えないよう「広告」の札を付け、上下の押せる物から広く離す
// （オーナー 2026-12-09、visual-designer の審査 P2・P3）
const MID_PLACEMENTS = new Set(["raceMidRect", "homeMid", "venueMid", "todayMid"]);

// 1024px 以上で 336×280 を2つ横に並べる置き場（オーナー 2026-12-19「336×280 を2つ」）。1023px 以下は 300×250 を1つのまま。
// 一番下の枠はレース詳細（raceEnd）・記事（articleEnd）・トップ（homeEnd）・会場（venueEnd）・/today（todayEnd）の全部。
// 同じ広告ユニットを2つ。置き場の中身の幅が 336×2＋間（688px）に足りない所はここに入れない（幅は e2e で測る）
const PAIR_PLACEMENTS = new Set(["raceMidRect", "homeMid", "venueMid", "todayMid", "raceEnd", "articleEnd", "homeEnd", "venueEnd", "todayEnd", "raceMid"]);

// 枠の大きさ。728px は 768px の幅のレース詳細（中身の幅 720px）に入らないので、1024px から
function adSize(isBanner, wide, pair) {
  if (pair) return { width: 336, height: 280 };
  if (!isBanner) return { width: 300, height: 250 };
  return wide ? { width: 728, height: 90 } : { width: 320, height: 50 };
}

const AD_CLIENT = "ca-pub-4942038531343866";

export default function AdSlot({ placement }) {
  const slot = AD_SLOTS[placement];
  const ref = useRef(null);
  const hydrated = useHydrated();
  const enabled = hydrated && Boolean(slot) && getCookieConsent() === "accepted";
  const { t } = useTranslation();
  const isBanner = BANNER_PLACEMENTS.has(placement);
  const isMid = MID_PLACEMENTS.has(placement);
  const wide = useMinWidth(1024);
  const pair = wide && PAIR_PLACEMENTS.has(placement);
  const { width, height } = adSize(isBanner, wide, pair);

  useEffect(() => {
    if (!enabled) return;
    // まだ広告を取っていない ins ごとに1回 push する（2つ並べのときは2回）
    for (const el of ref.current?.querySelectorAll("ins.adsbygoogle:not([data-adsbygoogle-status])") ?? []) {
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch (error) {
        // 広告の読み込みの失敗で画面を落とさない（枠は空のまま。広告の拒否・遮断の拡張でも起きる）
        console.warn("AdSlot: adsbygoogle.push failed", error, el);
      }
    }
  }, [enabled, slot, width, height]);

  if (!enabled) return null;
  return (
    <div className={isBanner ? (pair ? "ad-slot ad-slot--banner ad-slot--banner-pair" : "ad-slot ad-slot--banner") : isMid ? "ad-slot ad-slot--mid" : pair ? "ad-slot ad-slot--end-pair" : "ad-slot"}>
      {(isMid || pair) && <span className="ad-slot__label">{t("adSlot.label")}</span>}
      {/* 幅が 1024px をまたいで大きさが変わったら、枠を作り直して広告を取り直す。「広告」の札は2つの上に1つ */}
      <div ref={ref} className={pair ? "ad-slot__row ad-slot__row--pair" : "ad-slot__row"}>
        {Array.from({ length: pair ? 2 : 1 }, (_, i) => (
          <ins
            key={`${slot}-${width}x${height}-${i}`}
            className="adsbygoogle ad-slot__ins"
            data-ad-client={AD_CLIENT}
            data-ad-slot={slot}
            style={{ display: "inline-block", width: `${width}px`, height: `${height}px` }}
          />
        ))}
      </div>
    </div>
  );
}
