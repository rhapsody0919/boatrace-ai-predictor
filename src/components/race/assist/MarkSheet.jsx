import BottomSheet from "./BottomSheet";
import BetSummary from "./BetSummary";
import BetTypeTabs from "./BetTypeTabs";
import BoatBadge from "../BoatBadge";
import {
  assistBetType,
  betForm,
  compositeText,
} from "../../../utils/assistModel";
import { ASSIST_COPY } from "../../../data/thinkingAssistCopy";

/**
 * マークシート（screens S-1a）: 1着・2着・3着 × 1〜6 のマス。押すと候補に入る／外れる。
 * 欠場の艇のマスは出さない（D-38）。下に配分（BetSummary）。
 * 上に券種のタブ（BOA-990、承認モック 画面2・3）。2連単は3着の段を薄く残して押せなくする（入れた候補は残す）。
 * 近道「選んだ艇でボックス」と、押した直後の「元に戻す」
 */
/** 右の面の要約（下の帯と同じ: 券種・式・点数、合成オッズ）。拡連複は合成オッズを出さない（下の帯と同じ） */
function RailBetLine({ text, composite }) {
  return (
    <>
      <b>{text}</b>
      {composite && <span> {ASSIST_COPY.composite(composite)}</span>}
    </>
  );
}

/** 券種の段 × 6艇のマス（下のシートと右の面で同じ） */
function MarkGrid({ type, bets, absentBoats, onToggle }) {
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

export default function MarkSheet({
  bets,
  absentBoats,
  onToggle,
  onClose,
  points,
  removedNote,
  onBetType,
  onBox,
  onUndoBox,
  canUndoBox = false,
  inline = false,
  composite = null,
  ...summary
}) {
  const type = assistBetType(summary.betType);
  const typeLabel = ASSIST_COPY.betTypeLabels[type.id];
  const picked = new Set(
    [1, 2, 3].slice(0, type.legs).flatMap((k) => [...bets[k]]),
  );
  const body = (
    <>
      <BetTypeTabs betType={type.id} onBetType={onBetType} />
      <MarkGrid
        type={type}
        bets={bets}
        absentBoats={absentBoats}
        onToggle={onToggle}
      />
      {type.legs < 3 && (
        <p className="ta-note">
          {ASSIST_COPY.legUnused(typeLabel, type.ordered)}
        </p>
      )}
      <div className="ta-box-short">
        <button
          type="button"
          disabled={picked.size < type.legs}
          onClick={onBox}
        >
          {ASSIST_COPY.boxButton}
        </button>
        {canUndoBox && (
          <button type="button" onClick={onUndoBox}>
            {ASSIST_COPY.boxUndo}
          </button>
        )}
      </div>
      <p className="ta-note">{ASSIST_COPY.boxNote}</p>
      {/* 右の面では下の帯の要約（券種・式・点数）をマスの直下に出す（帯を出さないため。見本の審査 P1） */}
      <p className="ta-sheet-sub ta-num">
        {inline ? (
          <RailBetLine
            text={`${typeLabel} ${betForm(bets, type.legs, type.ordered)}（${points}点）`}
            composite={type.range ? null : compositeText(composite)}
          />
        ) : (
          `${points}点`
        )}
      </p>
      {removedNote && <p className="ta-warn">{removedNote}</p>}
      <BetSummary {...summary} />
    </>
  );
  // PC（1440px 以上）は右の面に開いたまま置く（シートにしない。思考アシストの PC 案A、オーナー 2026-12-09）。
  // ガイドの「買い目」の手順はこの面を指す（375px の下の帯と同じ data-guide）
  if (inline) {
    return (
      <section
        className="ta-rail-bet"
        aria-label={ASSIST_COPY.betRegion}
        data-guide="foot"
        data-testid="assist-rail-bet"
      >
        <h2 className="ta-rail-bet__title">{ASSIST_COPY.betRegion}</h2>
        {body}
      </section>
    );
  }
  return (
    <BottomSheet title={ASSIST_COPY.sheetTitle} onClose={onClose}>
      {body}
    </BottomSheet>
  );
}
