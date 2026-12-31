import BoatBadge from "../BoatBadge";
import { periodParts } from "../../../pure/raceHintView.js";

const MARKS = "①②③④⑤⑥";

/** 文の中の丸数字を艇の色の札にし、期間は途中で折り返さない */
export default function RaceHintText({ children }) {
  return periodParts(children).map((part, i) =>
    part.keep ? (
      <span key={i} className="race-hint__keep">
        {part.text}
      </span>
    ) : (
      part.text
        .split(/([①-⑥])/)
        .map((s, j) =>
          MARKS.includes(s) && s ? (
            <BoatBadge key={`${i}-${j}`} n={MARKS.indexOf(s) + 1} size="sm" />
          ) : (
            s
          ),
        )
    ),
  );
}
