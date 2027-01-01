import { useState } from "react";
import { Link } from "react-router-dom";
import InlineFetchError from "../../InlineFetchError";
import RaceHintCard from "./RaceHintCard";
import { useRaceHint } from "../../../hooks/useRaceHint.js";

// i18n-allow-start: 欄は日本語の画面だけに出す
export default function RaceHintBody({
  raceId,
  venueName,
  prediction,
  showAssistLink,
  loading,
}) {
  const [open, setOpen] = useState(null);
  const [wantLoss, setWantLoss] = useState(false);
  const hint = useRaceHint({ raceId, venueName, prediction, wantLoss });
  if (hint.status === "error")
    return (
      <InlineFetchError
        message="龍神ヒントを読み込めませんでした"
        onRetry={hint.retry}
      />
    );
  if (hint.status === "loading") return loading;
  // 当てはまる物が無い時も箱は残す（読み込みで空けた高さから、下の中身が大きく詰まらないように）
  if (!hint.lines.length)
    return (
      <section className="race-hint" data-testid="race-hint">
        <h2 className="race-hint__title">龍神ヒント</h2>
        <p className="race-hint__sub">当てはまるヒントなし</p>
      </section>
    );
  // 開いている札は種類で覚える（取り直すと札の並びが替わる）
  const toggle = (family) => {
    setOpen(open === family ? null : family);
    if (family === "loss") setWantLoss(true);
  };
  return (
    <section
      className="race-hint"
      data-testid="race-hint"
      aria-labelledby="race-hint-title"
    >
      <h2 className="race-hint__title" id="race-hint-title">
        龍神ヒント
      </h2>
      <ul className="race-hint__cards">
        {hint.lines.map((line, i) => (
          <RaceHintCard
            key={line.family}
            line={line}
            input={hint.input}
            meta={hint.meta}
            raceDate={raceId.slice(0, 10)}
            open={open === line.family}
            brief={i === 2}
            plain={line.even && line.boats[0] === 1 && hint.lines.length === 1}
            onToggle={() => toggle(line.family)}
            lossFailed={hint.lossFailed}
            onRetryLoss={hint.retryLoss}
          />
        ))}
      </ul>
      {hint.partial && (
        <div className="race-hint__sub race-hint__partial" role="alert">
          {!hint.retrying &&
            (hint.lostPerson
              ? "選手本人の成績を読み込めませんでした"
              : "読み込めなかったヒントがあります")}
          <button
            type="button"
            className="race-hint__more"
            onClick={hint.retry}
            disabled={hint.retrying}
          >
            {hint.retrying ? "読み込み中" : "再読み込み"}
          </button>
        </div>
      )}
      <div className="race-hint__foot">
        <p className="race-hint__sub">
          過去の数字です。結果を保証するものではありません
        </p>
        {showAssistLink && (
          <Link className="race-hint__more" to={`/race/${raceId}/assist`}>
            思考アシストで見る ›
          </Link>
        )}
      </div>
    </section>
  );
}
// i18n-allow-end
