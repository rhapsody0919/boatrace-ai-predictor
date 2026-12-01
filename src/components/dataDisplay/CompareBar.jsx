/**
 * 基準と比べる棒（見せ方の型1、意味づけ 2026-11-26 オーナー承認）。
 * 基準の線を中央に固定し、差（diff）の分だけ左右に伸ばす。±range を超えた差は端で切る。
 * 緑・赤は dir が high/low（偶然の幅を超えた）ときだけ。良し悪しは better で決める
 * （1着率は高いほど良い "high"、ST は低いほど良い "low"）。
 * dir が "few"（走数が少ない）は点線の外枠、"unclear" は灰。判定は src/pure/compareBaseline.js。
 * ▲▼・▶◀ は外した（plan.md §14、オーナー 2026-11-28: ▲▼ は符号つきの差に置き換える）。向きと大きさは、
 * 呼ぶ側が棒の横に出す符号つきの差の数字（例 全国との差 +8.2）で言う。色だけに頼らないのはこの数字による。
 */
import { toneOf } from "../../pure/compareBaseline.js";
import "./CompareBar.css";

// 棒の位置（中央の基準から左右へ、±range で切る）
function geometry(diff, range) {
  const clipped = Math.max(-range, Math.min(range, diff));
  const half = (Math.abs(clipped) / range) * 50;
  return { half, left: clipped < 0 ? 50 - half : 50 };
}

export default function CompareBar({ diff, dir, better = "high", range = 30, baseLabel }) {
  if (typeof diff !== "number" || !Number.isFinite(diff)) return null;
  // "unjudged" は判定していない差（当地）。灰だが細くしない（細い＝偶然と区別できない、と読ませない）
  const kind = dir === "few" || dir === "unjudged" ? dir : (toneOf(dir, better) ?? "unclear");
  const { half, left } = geometry(diff, range);
  return (
    <span className={`compare-bar compare-bar--${kind}`} data-dir={dir ?? "none"}>
      <span className="compare-bar__track" aria-hidden="true">
        <span className="compare-bar__bar" style={{ left: `${left}%`, width: `${Math.max(half, 1)}%` }} />
        <span className="compare-bar__base" />
      </span>
      {baseLabel && <small className="compare-bar__base-label">{baseLabel}</small>}
    </span>
  );
}
