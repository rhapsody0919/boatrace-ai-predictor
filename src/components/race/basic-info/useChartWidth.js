/**
 * 推移の図（選手の推移の線・勝率の段・モーターの推移）の座標の幅を、図の枠の幅から決める。
 * 枠が狭い（スマホ）間は CHART_BASE_W の座標を枠いっぱいに拡大して描く（今までどおり）。
 * 枠が広い（PC）ときは、今までの最大の拡大（枠 480px ＝ 480/343 倍）で文字・札・縦の大きさを止め、
 * 座標の幅を枠に合わせて増やして横だけ伸ばす（オーナー 2026-11-25「PC 表示なのに小さいグラフ」）。
 * 描く前（useLayoutEffect）に測る。測る前の 343 のまま広い枠で描くと高さが一時的に2倍以上になるため（visual-designer 11/25）
 *
 * 画面の上の字 ＝ 座標の字 × 枠の幅 / 座標の幅（倍率）。枠が 343px 未満だと倍率が 1 を割り、スマホの字が 7.5〜9px まで縮んだ
 * （2026-12-16 の実測）。倍率に下限を置き、狭い枠は座標の幅のほうを縮める。下限は 541〜1023px で 1.1（座標の字の最小 10 が 11px）、540px 以下は下限なし（座標の幅 343 を固定する既存の試験があり、字は CSS で 12 に上げる）、
 * 1024〜1199px 1.3（同 13px）、1200px 以上は今までの 480/343 倍。艇番の札の数字は CSS で 10 にそろえた（TrendChart.css）。
 * 字の目安（スマホ 11px・PC 13px）は表の線の流用で、グラフ用の根拠は無い
 */
import { useLayoutEffect, useRef, useState } from "react";
import { useMinWidth } from "../../../hooks/useMinWidth.js";

export const CHART_BASE_W = 343;
const MAX_SCALE = 480 / CHART_BASE_W;
// スマホ（540px 以下）は倍率の下限を置かない: 座標の幅 343 を固定する既存の試験（trend-chart-layout.spec.js）があるので、字は CSS で大きくする（TrendChart.css）
const MIN_SCALE = { tablet: 1.1, laptop: 1.3 };
const widthOf = (frame, minScale) => {
  const base = Math.max(CHART_BASE_W, Math.floor(frame / MAX_SCALE));
  // 倍率の下限（上の注）。枠が広くて倍率が下限以上のときは今までの幅
  return Math.max(160, Math.floor(frame / Math.max(frame / base, minScale)));
};

/** @returns {[import("react").RefObject<SVGSVGElement>, number]} 図に付ける ref と座標の幅 */
export function useChartWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(CHART_BASE_W);
  const pc = useMinWidth(1200);
  const laptop = useMinWidth(1024);
  const tablet = useMinWidth(541);
  const minScale = pc ? 0 : laptop ? MIN_SCALE.laptop : tablet ? MIN_SCALE.tablet : 0;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setW(widthOf(el.getBoundingClientRect().width, minScale));
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([entry]) =>
      setW(widthOf(entry.contentRect.width, minScale)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [minScale]);
  return [ref, w];
}
