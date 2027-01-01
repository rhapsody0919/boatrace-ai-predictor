/**
 * 「外枠が絡みやすいレース」の1行と一覧（OuterAlertSection.jsx と AI予想ページが使う）。見た目は OuterAlertSection.css。
 */
// i18n-allow-file: ja だけ（呼び出し側が ja のときだけ描く）
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import BoatBadge from "../race/BoatBadge";
import RacerLabelBundle from "../racer/RacerLabelBundle.jsx";
import { useRacerLabelsByRow } from "../../hooks/useRacerLabelsByRow.js";
import OuterAlertMarks, { NoCalcMark, ValueTag } from "../race/OuterAlertMarks.jsx";
import "../race/OuterAlertMarks.css";
import { alertKey } from "../../pure/outerAlertLiveDay.js";
import { alertResultLabel as resultLabel, PAST_LABEL, pct } from "../../pure/outerAlert.js";

const fmt = (n) => n.toLocaleString("ja-JP");
// 展示後の判定を出している間は、朝の実績の呼び名に「朝の」を付ける（出していない間は付けない）
const MORNING_PAST_LABEL = PAST_LABEL.replace("過去の", "過去の朝の");

/** 行の右の大きな割合。朝の実績の割合（展示後の成績は一覧の下に1回だけ出す） */
function RowPct({ past }) {
  const text = past && pct(past.hit, past.n);
  return text ? <b className="outer-alert__pct">{text}</b> : null;
}

// 展示後の判定を出している間の実績は、行の左端から左寄せ（右の列の幅では3行に折れる）
const WIDE_PAST = { gridColumn: "1 / -1", textAlign: "left" };

/** 呼び名は「（…）」を直前の語と一緒に折る（途中で折れない） */
function PastLabel({ label }) {
  const [head, tail] = label.split("（");
  const cut = head.lastIndexOf("の") + 1;
  return (
    <>
      {head.slice(0, cut)}
      <span className="outer-alert__nw">
        {head.slice(cut)}（{tail}
      </span>
    </>
  );
}

/**
 * 展示後の判定を出している間の、展示の前の行の実績。大きい数字は今日のその艇の見込みに読めるので、呼び名と同じ小さい字にする。
 * 呼び名の（）と数字の塊は途中で折らない
 */
function QuietPast({ label, past }) {
  return (
    <small className="outer-alert__past" style={WIDE_PAST}>
      <PastLabel label={label} />{" "}
      <span className="outer-alert__nw">
        {pct(past.hit, past.n)}（{fmt(past.n)}件中{fmt(past.hit)}件）
      </span>
    </small>
  );
}

/** 行の右の割合（結果が出た行は着）、下の段の過去の実績、朝と展示後の印。quiet は展示後の判定を出している間の展示の前の行 */
function RowFigures({ it, past, result, liveOn, noCalc, label, morning }) {
  const quiet = morning && !result;
  return (
    <>
      <span className="outer-alert__fig">
        {result ? (
          <span className={`outer-alert__rank${result.hit ? " outer-alert__rank--hit" : ""}`} data-testid="outer-alert-result">
            {result.hit ? "✓ " : ""}
            {result.text}
          </span>
        ) : (
          !quiet && <RowPct past={past} />
        )}
      </span>
      {/* 呼び名は行の下の段（右の列に入れると選手名が折れる） */}
      {past && quiet && <QuietPast label={label} past={past} />}
      {past && !quiet && (
        <small className="outer-alert__past" style={morning ? WIDE_PAST : undefined}>
          {morning ? <PastLabel label={label} /> : label} {result ? pct(past.hit, past.n) : <span className="outer-alert__nw">{fmt(past.n)}件中{fmt(past.hit)}件</span>}
        </small>
      )}
      {liveOn !== null && <OuterAlertMarks morningOn={it.past !== null} liveOn={liveOn} />}
      {noCalc && <NoCalcMark boats={noCalc} />}
    </>
  );
}

/** 1レース1行（オーナー 12/16 案C）。締切前は右に3着内の見込み%と過去の「N件中n件」、締切の後は着と事前の見込み% */
export function AlertRow({ it, entries, result = null, labels = [], liveOn = null, noCalc, morning = false, morningTag = false }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const tab = result ? "result" : "aiPrediction";
  const e = entries.get(it.race_id)?.get(it.boat);
  // 朝の実績の数字は、展示の前だけ。展示後の判定がある行には出さない
  const past = liveOn === null ? it.past : null;
  const label = morning || morningTag ? MORNING_PAST_LABEL : PAST_LABEL;
  return (
    <li>
      <Link
        to={localize(`/race/${it.race_id}?tab=${tab}`)}
        className="outer-alert__row"
      >
        <b className="outer-alert__time">{it.start_time ?? "—"}</b>
        <span className="outer-alert__who">
          <span className="outer-alert__race" translate="no">
            {t(`venues.${it.venue_code}`)} {it.race_number}R
          </span>
          <span className="outer-alert__boat">
            <span role="img" aria-label={`${it.boat}号艇`} data-testid="outer-alert-boat">
              <BoatBadge n={it.boat} size="sm" />
            </span>
            {e && (
              <>
                <b translate="no">{e.name}</b>{" "}
                <small className="outer-alert__nw">{e.grade}</small>
              </>
            )}
            {morningTag && <ValueTag after={false} />}
          </span>
          <RacerLabelBundle labels={labels} flat />
        </span>
        <RowFigures {...{ it, past, result, liveOn, noCalc, label }} morning={morning} />
      </Link>
    </li>
  );
}

export function AlertList({ items, entries, finish = null, live = null }) {
  const { labels, ready } = useRacerLabelsByRow(items, { rookie: false }); // 外枠の警報は新人の艇を除く（新人の札と食い違うので出さない）
  if (!ready) return <ol className="outer-alert__list" aria-busy="true" style={{ minHeight: `${items.length * 5}rem` }} />;
  return (
    <ol className="outer-alert__list">
      {items.map((it) => (
        <AlertRow
          key={`${it.race_id}-${it.boat}`}
          it={it}
          entries={entries}
          result={finish && resultLabel(it, finish)}
          labels={labels.get(`${it.race_id}:${it.boat}`)}
          liveOn={live?.on.get(alertKey(it.race_id, it.boat)) ?? null}
          noCalc={live?.noCalc.has(it.race_id) ? live.noCalc.get(it.race_id) : undefined}
          morning={live !== null}
        />
      ))}
    </ol>
  );
}
