import { ASSIST_COPY } from "../../../data/thinkingAssistCopy";
import TermHintButton from "../TermHintButton";

// 用語の「?」。文は locales の termHints.betBudget・betModeEqualPayout・betModeEqual（思考アシストの GLOSSARY「均等払戻」と同じ意味）
const Hint = ({ id }) => <TermHintButton termKey={id} />;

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
