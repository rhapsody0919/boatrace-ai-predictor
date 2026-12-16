import { ASSIST_COPY } from "../../../data/thinkingAssistCopy";
import TermHintButton from "../TermHintButton";

// 用語の「?」の文（wording-editor 12/16。思考アシストの GLOSSARY「均等払戻」と同じ意味、配分の計算は src/pure/oddsMath.js の allocateStakes）。
// 思考アシストと /my の両方で同じ文を出す
const HINTS = Object.freeze({
  betBudget: "この買い目に使う合計の金額です。100円単位で、点数×100円に足りないと配分は出しません。",
  betModeEqualPayout: "どの組が当たっても払戻がほぼ同じになるよう、オッズが低い組ほど多く買う配分です。各組に最低100円を置き、結果を約束するものではありません。",
  betModeEqual: "どの組にも同じ金額を買う配分です。予算を点数で割り、100円単位で切り捨てます。",
});
const Hint = ({ id }) => <TermHintButton termKey={id} explanation={HINTS[id]} />;

export default function BetSummaryControls({
  budgetId,
  budget,
  mode,
  onBudget,
  onMode,
}) {
  return (
    <div className="ta-calc">
      <label htmlFor={budgetId}>{ASSIST_COPY.budget}（円）</label>
      <Hint id="betBudget" />
      <input
        id={budgetId}
        type="number"
        inputMode="numeric"
        min="100"
        step="100"
        value={budget}
        onChange={(e) => onBudget(e.target.value)}
      />
      <span
        className="ta-radio"
        role="radiogroup"
        aria-label={ASSIST_COPY.allocation}
      >
        {[
          ["equalPayout", ASSIST_COPY.modeEqualPayout, "betModeEqualPayout"],
          ["equal", ASSIST_COPY.modeEqual, "betModeEqual"],
        ].map(([value, label, hintId]) => (
          <span key={value} className="ta-radio__item">
            <label>
              <input
                type="radio"
                name={`${budgetId}-mode`}
                value={value}
                checked={mode === value}
                onChange={() => onMode(value)}
              />
              {label}
            </label>
            <Hint id={hintId} />
          </span>
        ))}
      </span>
    </div>
  );
}
