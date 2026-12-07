import { useEffect, useRef } from "react";
import { getCookieConsent } from "../utils/analytics";
import "./AdSlot.css";

/**
 * 決めた位置の広告の枠（AdSense のディスプレイ広告、固定 300×250）。
 * 自動広告の差し込み・全画面・アンカーに代えて、読み終わった所にだけ出す（オーナー 2026-12-06「日和の型」）。
 * 高さ 250px を CSS で先に取るので、広告が届いても中身はずれない（CLS を出さない）。
 * Cookie の同意が無い端末と、枠の番号（AdSense の広告ユニット）が未設定の置き場では何も描かない。
 * 番号は AdSense の HTML に載る公開の値で、秘密ではない。
 */
const AD_SLOTS = {
  // レース詳細の一番下（前後のレース・会場の移動の節の後）
  raceEnd: "5430153476",
  // レース詳細の PC（1800px 以上）の右の列、「レースの今」の面の下（オーナー 2026-12-07「日和の型」の右の列）。
  // 同じページの raceEnd と別の広告ユニット。番号はオーナーが AdSense の管理画面で作るまで空（空の間は何も描かない）
  raceSide: "",
  // 記事の終わり（本文・関連記事の後、案内の前）
  articleEnd: "5492511463",
  // トップ・会場のレース一覧・/today の一番下
  homeEnd: "7322653799",
  venueEnd: "7435489383",
  todayEnd: "9757245440",
};

const AD_CLIENT = "ca-pub-4942038531343866";

export default function AdSlot({ placement }) {
  const slot = AD_SLOTS[placement];
  const ref = useRef(null);
  const enabled = Boolean(slot) && getCookieConsent() === "accepted";

  useEffect(() => {
    if (!enabled || ref.current?.dataset.adsbygoogleStatus) return;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (error) {
      // 広告の読み込みの失敗で画面を落とさない（枠は空のまま。広告の拒否・遮断の拡張でも起きる）
      console.warn("AdSlot: adsbygoogle.push failed", error);
    }
  }, [enabled, slot]);

  if (!enabled) return null;
  return (
    <div className="ad-slot">
      <ins
        key={slot}
        ref={ref}
        className="adsbygoogle ad-slot__ins"
        data-ad-client={AD_CLIENT}
        data-ad-slot={slot}
      />
    </div>
  );
}
