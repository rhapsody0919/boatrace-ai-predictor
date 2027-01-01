/**
 * 5・6号艇アラートの、朝と展示後の2つの印（オーナー承認 2026-12-30）。展示後の値が無ければ呼び手は出さない。
 */
// i18n-allow-file: アラートの節は ja だけ
import { alertMarks } from "../../pure/exhibitionStory.js";
import { say } from "../../pure/exhibitionStoryJa.js";
import "./OuterAlertMarks.css";

/** 表の値が朝か展示後かの印。after が null（旗が切れている）なら何も出さない。欠場がある時の朝の値は、欠場艇を含むと書く */
export function ValueTag({ after, absent = false }) {
  if (after == null) return null;
  return (
    <span className="oam-tag" data-testid="value-tag">
      {say({ key: after ? "after" : absent ? "morningWithAbsent" : "morning" })}
    </span>
  );
}

/** 欠場の艇がいて展示後を計算しないレースの行 */
export function NoCalcMark({ boats }) {
  return (
    <span className="oam" data-testid="outer-alert-nocalc" style={{ gridColumn: "1 / -1" }}>
      <span>計算なし（{boats.join("・")}号艇が欠場）</span>
    </span>
  );
}

export default function OuterAlertMarks({ morningOn, liveOn }) {
  const marks = alertMarks(morningOn, liveOn);
  if (!marks) return null;
  return (
    <span className="oam" data-testid="outer-alert-marks">
      {marks.map((m) => (
        <span key={m.label.key} className={m.value.key === "on" ? "oam__on" : undefined}>
          <i>{say(m.label)}</i> {say(m.value)}
        </span>
      ))}
    </span>
  );
}
