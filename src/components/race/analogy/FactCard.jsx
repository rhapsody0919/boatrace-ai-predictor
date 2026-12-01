import { useState } from "react";
import { useTranslation } from "react-i18next";
import BoatBadge from "../BoatBadge";
import { SCOPE_LINE } from "./analogyColors";
import {
  factRankText,
  fmtCount,
  fmtFactValue,
  fmtPct,
} from "../../../utils/analogyFormat";
import {
  FACT_ITEMS,
  MIN_RATE_N,
  judgeLabelParams,
  rateOf,
  todayLine,
  todayPosition,
  todayValueRank,
  usualOf,
} from "../../../utils/analogyFacts";

const k = "aiPredictionTab.analogy.facts";

/** 「6.67〜8.67点」「23〜50%」（単位は後ろにだけ付ける。区切りは言語ごと: 英語は「–」） */
function fmtRange(a, b, unit, sep) {
  const strip = (s, u) => (u && s.endsWith(u) ? s.slice(0, -u.length) : s);
  if (a.endsWith("%") && b.endsWith("%")) return `${a.slice(0, -1)}${sep}${b}`;
  return `${strip(a, unit)}${sep}${b}`;
}

/** 札の差は、表示している丸めた2つの率（高いとき・低いとき）の差。0 は「±0」、負は「−」（ファン評価 2026-12-01） */
function fmtDiff(row) {
  const d = Math.round((row.rates[0] ?? 0) * 100) - Math.round((row.rates[5] ?? 0) * 100);
  return `${d > 0 ? "+" : d < 0 ? "−" : "±"}${Math.abs(d)}`;
}

/**
 * 今日の棒の下の1行（承認モック sonar-tab v3）。以前の「今日の一文」を、棒・札・今日の値と重ならない
 * 部分（件数とぶれ幅）だけに分けて、今日の棒の下に置く。今日の値が無い・件数0は null
 */
function TodayHit({ row, values, boat, scopeFacts, target }) {
  const { t } = useTranslation();
  const line = todayLine(row, values, boat, scopeFacts, target);
  if (!line) return null;
  return (
    <p className="af-today-hit" data-testid="analogy-today-hit">
      {/* ▲ とぶれ幅を外し、今日と同じ順位のときの率と件数だけ（ぶれ幅は「?」の並べ方の説明へ。G1 束9 R-79） */}
      {t(`${k}.todayHitPlain`, {
        rank: line.bucket,
        rate: fmtPct(line.rate),
        hits: fmtCount(line.hit[0]),
        n: fmtCount(line.hit[1]),
      })}
    </p>
  );
}

/** 今日の値（単位つき）と6艇中の順位。値が無ければ value は "—" */
function useTodayValue(row, values) {
  const { t } = useTranslation();
  const unit = t(`${k}.units.${row.key}`, "");
  const item = FACT_ITEMS.find((it) => it.key === row.key);
  const hib = item.hib;
  const withUnit = (v) => {
    const s = fmtFactValue(row.key, v);
    return s === "—" || s.endsWith("%") ? s : `${s}${unit}`;
  };
  const of = (b) => {
    const r = todayValueRank(values, hib, b);
    const rank = !r
      ? t(`${k}.noToday${row.key === "loc_win" ? "Local" : ""}`)
      : factRankText(t, r, item.bad);
    const rankShort = !r
      ? "—"
      : r.from === r.to
        ? t(`${k}.stripRank`, { rank: r.from })
        : t(`${k}.stripRankTie`, { from: r.from, to: r.to });
    return { r, rank, rankShort, value: r ? withUnit(r.value) : "—" };
  };
  return { of, withUnit, unit, hib };
}

/** 「n/N」の件数の文。組が無ければ "—" */
function pairCountText(t, pair) {
  return pair
    ? t(`${k}.pairCount`, { hits: fmtCount(pair[0]), n: fmtCount(pair[1]) })
    : "—";
}

/** 棒の下の順位の文字（1位・6位は「一番良い（…）」を2行に割る） */
function stripRankText(t, row, i, word) {
  const split = (s) => s.replace(/^(.+?)(（.+）)$/, "$1\n$2");
  if (i === 0) return split(t(`${k}.stripTop`, { word: word(row.good) }));
  if (i === 5) return split(t(`${k}.stripBottom`, { word: word(row.bad) }));
  return t(`${k}.stripRank`, { rank: i + 1 });
}

/** 閉じた状態の1行の要約（項目名・?ボタン・判定・今日の順位・一番良い/悪いときの率） */
function FactCardSummary({
  t,
  row,
  label,
  showDesc,
  onWhatIs,
  me,
  word,
}) {
  return (
    <summary className="af-card-sum">
      <span className="af-card-head">
        <span className="af-card-name">{label}</span>
        <button
          type="button"
          className="af-q"
          aria-expanded={showDesc}
          aria-label={t(`${k}.whatIs`, { item: label })}
          onClick={onWhatIs}
        >
          ?
        </button>
        {/* 札は判定語でなく符号つきの差（一番良いとき−一番悪いとき）。偶然の幅を超えた差だけ金の字、重なる差は灰
            （plan.md §14、G1 束9 R-79、オーナー承認 2026-12-01）。並びと最初から開く2枚は今のまま判定で決める */}
        <span className="af-card-judge">
          {row.judge.level === "none" ? (
            t(`${k}.judge.none`)
          ) : (
            <>
              {t(`${k}.judgeDiffPre`)}{" "}
              <b className="af-num">{fmtDiff(row)}</b>
              {t(`${k}.judgeDiffUnit`)}
            </>
          )}
          {row.judge.reversed && t(`${k}.reversed`, { word: word(row.bad) })}
        </span>
      </span>
      <span className="af-card-chev" aria-hidden="true" />
      <span className="af-card-brief af-num">
        <span>
          {t(`${k}.briefToday`, {
            rank: me.r ? me.rank : "—",
            value: me.value,
          })}
        </span>
        <span>
          {t(`${k}.briefBest`, { word: word(row.good) })}{" "}
          <b>{fmtPct(row.rates[0])}</b>
        </span>
        <span>
          {t(`${k}.briefBest`, { word: word(row.bad) })}{" "}
          <b>{fmtPct(row.rates[5])}</b>
        </span>
        {/* 件数が少ないほど差は大きく出やすいので、畳んだカードにも少ない側の件数を添える（G1 束9 R-79） */}
        {row.judge.level !== "none" && (
          <span className="af-card-few">
            {t(`${k}.fewSide`, { n: fmtCount(judgeLabelParams(row).n) })}
          </span>
        )}
      </span>
    </summary>
  );
}

/** 選んだ艇の今日の値と順位、6艇の範囲 */
function FactToday({ t, boat, me, range }) {
  return (
    <div>
      <p className="af-card-today">
        <BoatBadge n={boat} size="xs" />{" "}
        {t(`${k}.todayValue`, { boat, value: me.value, rank: me.rank })}
      </p>
      {range && (
        <p className="af-card-range">{t(`${k}.todayRangeOf6`, { range })}</p>
      )}
    </div>
  );
}

/** 一番良い/悪いときの率と件数の2つ */
function FactPair({ t, row, word }) {
  return (
    <div className="af-pair">
      {[
        [row.all[0], row.rates[0], row.good],
        [row.all[5], row.rates[5], row.bad],
      ].map(([pair, p, w]) => (
        <div
          key={w}
          className={pair && pair[1] < MIN_RATE_N ? "is-few" : undefined}
        >
          <span>{t(`${k}.best`, { word: word(w) })}</span>
          <b>{fmtPct(p)}</b>
          <small>
            {pairCountText(t, pair)}
            {pair && pair[1] < MIN_RATE_N && ` ${t(`${k}.few`)}`}
          </small>
        </div>
      ))}
    </div>
  );
}

/** 6つの順位の棒（棒は6艇ではなく「この艇が6艇中何位だったか」の6区分。2026-10-06 ユーザー指摘） */
function FactStrip({
  t,
  row,
  boat,
  todayPos,
  usual,
  max,
  rateName,
  label,
  word,
}) {
  const stripAria = t(`${k}.stripLabel`, {
    item: label,
    rate: rateName,
    list: row.rates
      .map((p, i) => `${t(`${k}.stripRank`, { rank: i + 1 })} ${fmtPct(p)}`)
      .join(t("aiPredictionTab.analogy.listSeparator")),
  });
  return (
    <>
      <p className="af-strip-title">
        <BoatBadge n={boat} size="xs" />{" "}
        {t(`${k}.stripTitleShort`, { rate: rateName })}
      </p>
      <div className="af-strip" role="img" aria-label={stripAria}>
        {row.rates.map((p, i) => {
          const on = todayPos === i + 1;
          return (
            <div
              key={i}
              className={`af-strip-col${on ? " is-today" : ""}${row.all[i] && row.all[i][1] < MIN_RATE_N ? " is-few" : ""}`}
              title={row.all[i] ? pairCountText(t, row.all[i]) : ""}
            >
              <span className="af-num">
                {p === null ? "—" : `${Math.round(p * 100)}%`}
              </span>
              <span className="af-strip-plot">
                <span
                  className="af-strip-bar"
                  style={{
                    height: `${p === null ? 0 : (p / max) * 100}%`,
                    background: SCOPE_LINE[boat],
                  }}
                />
                {usual !== null && (
                  <span
                    className="af-strip-usual"
                    style={{ bottom: `${(usual / max) * 100}%` }}
                  />
                )}
              </span>
              <span className="af-strip-rank">
                {stripRankText(t, row, i, word)}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** 6艇の今日の値の範囲（「6艇は1.00〜10.00点」）。値が無い・有限でなければ null */
function todayRange(t, values, hib, boat, withUnit, unit) {
  const pos = values ? todayPosition(values, hib, boat) : null;
  return pos && Number.isFinite(pos.min) && Number.isFinite(pos.max)
    ? fmtRange(withUnit(pos.min), withUnit(pos.max), unit, t(`${k}.rangeSep`))
    : null;
}

/**
 * 項目ごとのカード（spec A-7、承認モック sonar-tab v3）。閉じた状態は1行の要約（項目名・判定・今日の順位・
 * 一番良い/悪いときの率）、開くと今日の値と6艇の範囲・一番良い/悪いときの率と件数・6つの順位の棒・今日の棒の
 * 件数とぶれ幅。「差が大きい」のカードだけ最初から開く（2026-10-08 ユーザー決定）。
 * 棒の見方は節の上に凡例で1回だけ出す（カードごとに繰り返さない）
 * 6艇の見比べは上の七角形と項目の表で行う（以前のカードの中の「比べる艇」の行は、選んだ艇の集めたレースで
 * 出していて、その艇を一番上で選んだときと数字が違ったので消した。2026-10-09 ユーザー指摘）
 * @param {{row: object, boat: number, scopeFacts: object, values: (number|null)[]|null,
 *   target: 1|2|3, todayPos: number|null, hideLine: boolean, note: string|null}} props
 */
export default function FactCard({
  venueName,
  row,
  boat,
  scopeFacts,
  values,
  target,
  todayPos,
  hideLine,
  note,
  initiallyOpen = false,
}) {
  const { t } = useTranslation();
  // 最初から開くのは、差がはっきりしている順で「差が大きい」の上位2枚だけ（BOA-805。親が決めて渡す）
  const [open, setOpen] = useState(initiallyOpen);
  const [showDesc, setShowDesc] = useState(false);
  const word = (w) => t(`${k}.words.${w}`);
  const rateName = t(`aiPredictionTab.analogy.rateName.${target}`);
  const usual = rateOf(usualOf(scopeFacts, boat, target));
  const weak = row.judge.level === "unclear" || row.judge.level === "none";
  const max =
    Math.max(...row.rates.filter((p) => p !== null), usual ?? 0, 0.01) * 1.12;
  const label = t(`${k}.items.${row.key}.label`);
  const { of: todayOf, withUnit, unit, hib } = useTodayValue(row, values);
  const me = todayOf(boat);
  const range = todayRange(t, values, hib, boat, withUnit, unit);
  const onWhatIs = (e) => {
    // summary の中のボタンなので、押してもカードの開閉にしない
    e.preventDefault();
    e.stopPropagation();
    setOpen(true);
    setShowDesc((v) => !v);
  };

  return (
    <details
      className={`af-card${weak ? " is-weak" : ""}`}
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      data-testid="analogy-fact-card"
      data-key={row.key}
      data-level={row.judge.level}
    >
      <FactCardSummary
        t={t}
        row={row}
        label={label}
        showDesc={showDesc}
        onWhatIs={onWhatIs}
        me={me}
        word={word}
      />
      <div className="af-card-body">
        {showDesc && (
          <p className="af-card-desc">
            {t(`${k}.items.${row.key}.desc`, { venue: venueName })}
          </p>
        )}
        {/* 項目によっては説明の続き（ボート2連率の「差が小さい」の参考。折り畳みの下の段落から移した、G1 束8 R-80） */}
        {showDesc && t(`${k}.items.${row.key}.descMore`, { defaultValue: "" }) && (
          <p className="af-card-desc">
            {t(`${k}.items.${row.key}.descMore`)}
          </p>
        )}
        {/* 選んだ艇の今日の値と6艇中の順位（棒の強調を出さない日も出す。2026-10-06 ユーザー指摘） */}
        <FactToday t={t} boat={boat} me={me} range={range} />
        <FactPair t={t} row={row} word={word} />
        <FactStrip
          t={t}
          row={row}
          boat={boat}
          todayPos={todayPos}
          usual={usual}
          max={max}
          rateName={rateName}
          label={label}
          word={word}
        />
        {!hideLine && todayPos && (
          <TodayHit
            row={row}
            values={values}
            boat={boat}
            scopeFacts={scopeFacts}
            target={target}
          />
        )}
        {note && (
          <p className="af-sub">
            {t(`${k}.${note === "final" ? "noteFinal" : "noteEarly"}`)}
          </p>
        )}
      </div>
    </details>
  );
}
