import { useState } from "react";
import { METRICS } from "../../../utils/assistModel";
import { ASSIST_COPY as C } from "../../../data/thinkingAssistCopy";
import { TermButton } from "./SheetButtons";
import { fmtFactValue } from "../../../utils/analogyFormat";
import { fmtFactPair } from "../../../pure/predictionAssistDeepDive";

/** 用語の「?」つきの見出し（dt） */
export const Dt = ({ term, children }) => (
  <dt>
    {children ?? term}
    <TermButton term={term} />
  </dt>
);

/** 値のボタン（押すと6艇比較）。深掘りの1艇の値には金枠を付けない（FR-3a「付けない所」） */
export function Val({ metric, racer, onMetric }) {
  const def = METRICS[metric];
  const v = def.value(racer);
  const text = v == null ? C.noRecord : def.text(v, racer);
  return (
    <button
      type="button"
      className="ta-kv-btn ta-num"
      aria-label={C.compareAria(
        def.label,
        v == null ? C.noRecord : def.aria(v, racer),
      )}
      onClick={() => onMetric(metric, racer.boat)}
    >
      {text}
    </button>
  );
}

/** 成績から付けた札（D-41）。札は6艇中の順位、押すと値と次の艇の値を1行で出す（決まり手は順位でなく内訳） */
export function Feat({ chip }) {
  const [open, setOpen] = useState(false);
  const f = C.feat[chip.id];
  const w = C.featWhy[chip.id];
  const r = chip.rank;
  const label =
    chip.id === "tech"
      ? f(chip.technique, chip.wins, chip.count)
      : r
        ? f(r)
        : f;
  const why =
    chip.id === "tech"
      ? w(chip.wins, chip.technique, chip.count)
      : r
        ? w(...fmtFactPair(fmtFactValue, chip.key, r.value, r.next))
        : w;
  return (
    <span className="ta-feat-item">
      <button
        type="button"
        className="ta-tag ta-tag-hit"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {label}
      </button>
      {open && <span className="ta-note">{why}</span>}
    </span>
  );
}
