import { Fragment } from "react";
import RaceHintText from "./RaceHintText";
import RaceHintDetail from "./RaceHintDetail";
import TermHintButton from "../TermHintButton";
import {
  hasDetail,
  helpText,
  staticPeriod,
  todayNote,
} from "../../../pure/raceHintView.js";

const pct = (v) => `${(100 * v).toFixed(1)}%`;

// i18n-allow-start: 欄は日本語の画面だけに出す
// 値の行。数字には必ず名前。本人の走数は本人の側に付け、比べる相手には棒の縦線と同じ形の印を付ける
function Value({ line }) {
  if (line.family === "loss")
    return (line.winners ?? []).map((w) => (
      <span key={w.boat} className="race-hint__value">
        <RaceHintText>{w.label}</RaceHintText> <b>{pct(w.rate)}</b>
        <RaceHintText>{`（うち${w.ways.map((x) => `${x.way} ${pct(x.rate)}`).join("・")}）`}</RaceHintText>
      </span>
    ));
  return (
    <>
      <span className="race-hint__value">
        <RaceHintText>{line.label}</RaceHintText> <b>{pct(line.rate)}</b>
        {line.family.startsWith("person") &&
          `（${line.n.toLocaleString("ja-JP")}走）`}
      </span>
      <span className="race-hint__value race-hint__ref">
        <i className="race-hint__mark" aria-hidden="true" />
        <RaceHintText>{`${line.refLabel} ${pct(line.refRate)}`}</RaceHintText>
      </span>
    </>
  );
}

function Bar({ line }) {
  return (
    <span
      className="race-hint__bar"
      role="img"
      aria-label={`${line.label} ${pct(line.rate)}、${line.refLabel} ${pct(line.refRate)}`}
    >
      <span className="race-hint__fill" style={{ width: pct(line.rate) }} />
      <span className="race-hint__line" style={{ left: pct(line.refRate) }} />
    </span>
  );
}

// 件数の行。折り返すのは区切り「/」の所だけ。hint は開けない行の「?」で、最後の塊と一緒に折り返す
function Count({ text, hint }) {
  const parts = text.split(" / ");
  return parts.map((part, i) => {
    const last = i === parts.length - 1;
    return (
      <Fragment key={part}>
        <span className="race-hint__keep">
          <RaceHintText>{last ? part : `${part} /`}</RaceHintText>
          {last && hint && <> {hint}</>}
        </span>{" "}
      </Fragment>
    );
  });
}

// plain は平均くらい1枚だけのレースで、棒と件数の行を出さない。rest はスマホの3枚目で畳む所
function Summary({ line, input, plain, hint }) {
  const note = todayNote(line, input);
  const today = note && (
    <span className="race-hint__sub">
      <RaceHintText>{note}</RaceHintText>
    </span>
  );
  // ①の本人の今日の条件は本人の1着率の下、モーターの今日の値は件数の下
  const below = line.family === "person1";
  return (
    <>
      {!below && line.family !== "motor" && today}
      <span className="race-hint__values">
        <Value line={line} />
      </span>
      {below && today}
      {!plain && (
        <span className="race-hint__rest">
          {line.family !== "loss" && <Bar line={line} />}
          <span className="race-hint__sub">
            <Count text={line.countText} hint={hint} />
          </span>
        </span>
      )}
      {line.family === "motor" && today}
    </>
  );
}

/** brief は3枚目。スマホは値の行と今日の話まで（開くと全部）、PC（1200px 以上）は棒と件数も出す */
export default function RaceHintCard({
  line,
  open,
  brief,
  plain,
  onToggle,
  ...detail
}) {
  const more = hasDetail(line);
  const Head = more ? "button" : "div";
  // 開いても足す物が無い行は、開かせず「?」に期間と数え方を入れる
  const person = line.family.startsWith("person");
  const hint = !more && (!person || Boolean(line.conds?.length)) && (
    <TermHintButton
      termKey="raceHintCount"
      period={person ? undefined : staticPeriod(detail.meta)}
      explanation={helpText(line, detail.raceDate)}
    />
  );
  return (
    <li className="race-hint__card">
      <Head
        className="race-hint__head"
        {...(more && {
          type: "button",
          "aria-expanded": open,
          onClick: onToggle,
        })}
      >
        <span className="race-hint__text">
          <RaceHintText>{line.text}</RaceHintText>
        </span>
        {more && (
          <span className="race-hint__chevron" aria-hidden="true">
            {open ? "∧" : "∨"}
          </span>
        )}
        <span
          className={`race-hint__summary${brief && more && !open ? " race-hint__summary--brief" : ""}`}
        >
          <Summary
            line={line}
            input={detail.input}
            plain={plain && !open}
            hint={hint}
          />
        </span>
      </Head>
      {open && <RaceHintDetail line={line} {...detail} />}
    </li>
  );
}
// i18n-allow-end
