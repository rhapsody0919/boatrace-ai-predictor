import { useState } from "react";
import BoatBadge from "../BoatBadge";
import InlineFetchError from "../../InlineFetchError";
import RaceHintText from "./RaceHintText";
import TermHintButton from "../TermHintButton";
import {
  lossAll,
  lossByBoat,
  helpText,
  staticPeriod,
} from "../../../pure/raceHintView.js";

const pct = (v) => `${(100 * v).toFixed(1)}%`;
const num = (n) => n.toLocaleString("ja-JP");

// i18n-allow-start: 欄は日本語の画面だけに出す
function Table({ head, rows, className = "" }) {
  return (
    <table className={`race-hint__table ${className}`.trim()}>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{rows}</tbody>
    </table>
  );
}

function LossDetail({ line, failed, onRetry }) {
  const [all, setAll] = useState(false);
  const named = line.shown.map((r) => r.label);
  const mark = (on) => (on ? "race-hint__named" : undefined);
  if (failed)
    return (
      <InlineFetchError
        message="内訳を読み込めませんでした"
        onRetry={onRetry}
      />
    );
  if (!line.breakdown) return <p className="race-hint__sub">読み込み中</p>;
  if (all)
    return (
      <>
        <Table
          head={["勝ち方", "回数", "割合"]}
          rows={lossAll(line.breakdown, line.n).map((r) => (
            <tr key={r.label} className={mark(named.includes(r.label))}>
              <th scope="row">
                <RaceHintText>{r.label}</RaceHintText>
              </th>
              <td>{num(r.count)}</td>
              <td>{pct(r.rate)}</td>
            </tr>
          ))}
        />
        <button
          type="button"
          className="race-hint__all"
          onClick={() => setAll(false)}
        >
          ‹ 艇ごとの表
        </button>
      </>
    );
  return (
    <>
      <Table
        className="race-hint__table--boats"
        head={["勝った艇", "回数", "割合", "多い決まり手"]}
        rows={lossByBoat(line.breakdown, line.n).map((r) => (
          <tr key={r.boat} className={mark(line.boats.includes(r.boat))}>
            <th scope="row">
              <BoatBadge n={r.boat} size="sm" />
              <span className="ta-sr">号艇</span>
            </th>
            <td>{num(r.count)}</td>
            <td>{pct(r.rate)}</td>
            <td>{r.ways.join("・")}</td>
          </tr>
        ))}
      />
      <button
        type="button"
        className="race-hint__all"
        onClick={() => setAll(true)}
      >
        全部の勝ち方 ›
      </button>
    </>
  );
}

// 閉じた形に無い物だけ。モーターは今日の6艇、本人は今日の条件（F持ち・風5m以上）の時の成績
function ValueDetail({ line, input, hint }) {
  return (
    <>
      {line.family === "motor" && (
        <Table
          head={["艇", "今日のモーター2連率"]}
          rows={input.boats.map((b, i) => (
            <tr key={i}>
              <th scope="row">
                <BoatBadge n={i + 1} size="sm" />
                <span className="ta-sr">号艇</span>
              </th>
              <td>
                {b.motor2Rate == null ? "—" : `${b.motor2Rate.toFixed(1)}%`}
              </td>
            </tr>
          ))}
        />
      )}
      {line.conds?.map((c, i) => (
        <p key={c} className="race-hint__sub">
          <RaceHintText>{c}</RaceHintText>
          {i === line.conds.length - 1 && hint}
        </p>
      ))}
    </>
  );
}

// 件数が少なくて一言にしなかった集計。事実として件数つきで出す
function Facts({ facts }) {
  return (
    <>
      {facts.map((f) => (
        <div key={f.family}>
          <p className="race-hint__values">
            <span className="race-hint__value">
              <RaceHintText>{f.label}</RaceHintText> <b>{pct(f.rate)}</b>
            </span>
            <span className="race-hint__value race-hint__ref">
              <RaceHintText>{`${f.refLabel} ${pct(f.refRate)}`}</RaceHintText>
            </span>
          </p>
          <p className="race-hint__sub">
            <RaceHintText>{f.countText}</RaceHintText>
          </p>
        </div>
      ))}
    </>
  );
}

export default function RaceHintDetail({
  line,
  input,
  meta,
  raceDate,
  lossFailed,
  onRetryLoss,
}) {
  const isLoss = line.family === "loss";
  // 本人の件数の行は期間を持つので、静的な集計がある時だけ期間を足す
  const ownPeriod = line.family.startsWith("person") && !line.extras;
  const hint = (
    <TermHintButton
      termKey="raceHintCount"
      explanation={helpText(line, raceDate)}
    />
  );
  return (
    <div className="race-hint__detail">
      {isLoss ? (
        <LossDetail line={line} failed={lossFailed} onRetry={onRetryLoss} />
      ) : (
        <ValueDetail line={line} input={input} hint={ownPeriod && hint} />
      )}
      {line.extras && <Facts facts={line.extras} />}
      {!ownPeriod && (
        <p className="race-hint__sub">
          <span className="race-hint__keep">
            <RaceHintText>{`集計期間 ${staticPeriod(meta)}`}</RaceHintText>
            {hint}
          </span>
        </p>
      )}
    </div>
  );
}
// i18n-allow-end
