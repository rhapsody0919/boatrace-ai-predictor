import BoatBadge from "../BoatBadge";
import { ASSIST_COPY } from "../../../data/thinkingAssistCopy";

/** 券種の段 × 6艇のマス（下のシートと右の面で同じ。/my のレースボードの買い目の部品でも使うので MarkSheet.jsx から分けた） */
export default function MarkGrid({ type, bets, absentBoats, onToggle }) {
  return (
    <div className={type.ordered ? "ta-ms" : "ta-ms is-unordered"}>
      {[1, 2, 3].map((k) => {
        const unused = k > type.legs;
        return (
          <div
            key={k}
            className={unused ? "ta-ms-row is-unused" : "ta-ms-row"}
            style={{ display: "contents" }}
          >
            <span className="ta-ms-h">
              {ASSIST_COPY.candidateLabel(k, type.ordered)}
              {/* 連複の使う段は「1艇目／順不同」の2行（承認モック 画面2） */}
              {!type.ordered && !unused && (
                <>
                  <br />
                  {ASSIST_COPY.unorderedMark}
                </>
              )}
            </span>
            {[1, 2, 3, 4, 5, 6].map((n) =>
              absentBoats.includes(n) ? (
                <span key={n} className="ta-ms-h">
                  {ASSIST_COPY.absent}
                </span>
              ) : (
                <button
                  key={n}
                  type="button"
                  aria-label={ASSIST_COPY.candidateAria(n, k, type.ordered)}
                  aria-pressed={bets[k].has(n)}
                  disabled={unused}
                  onClick={() => onToggle(k, n)}
                >
                  <BoatBadge n={n} size="sm" />
                </button>
              ),
            )}
          </div>
        );
      })}
    </div>
  );
}
