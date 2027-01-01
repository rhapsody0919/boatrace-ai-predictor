/**
 * AI予想タブの「展示後の予想」（ADR-0117「画面」、オーナー承認 2026-12-30）。出走表・直前情報と同じ「項目名と値」で出し、文で説明しない。
 * 朝と展示後は別に学んだ木なので差は出さない。朝の予想は畳んだ中に置く。
 * status は useOuterAlertLive の値。"after"（展示後の値がある）・"waiting"（締切前でまだ無い）・"none"（締切の後で無い）・"error"
 */
// i18n-allow-file: AI予想の節は ja だけ（呼び出し側が i18n.resolvedLanguage === "ja" のときだけ描く）
import { Fragment } from "react";
import BoatBadge from "./BoatBadge";
import TermHintButton from "./TermHintButton";
import InlineFetchError from "../InlineFetchError";
import ExhibitionBoatTable from "./ExhibitionBoatTable";
import DatedText from "./DatedText";
import { useExhibitionCardData } from "../../hooks/useExhibitionCardData.js";
import { calcRow, exhibitionStory } from "../../pure/exhibitionStory.js";
import { exhibitionNotice, lapLabelOf, storyInput, weatherOfLive, weatherOfRace } from "../../pure/exhibitionStoryInput.js";
import { say } from "../../pure/exhibitionStoryJa.js";
import "./OuterAlertLiveCard.css";
import "./OuterAlertMarks.css";

const word = (key, params) => say({ key, params });

/** 艇番は丸数字の字でなく、艇の色の丸で出す */
function Said({ cell }) {
  if (cell.key === "racers") return cell.params.list.map((r) => <Said key={r.boat} cell={{ key: "racer", params: r }} />);
  if (cell.key === "boats") return cell.params.boats.map((b) => <BoatBadge key={b} n={b} size="sm" />);
  if (cell.key === "racer")
    return (
      <>
        <BoatBadge n={cell.params.boat} size="sm" /> <span translate="no">{cell.params.name}</span>
      </>
    );
  return say(cell);
}

export function KeyValues({ rows, className = "" }) {
  return (
    <dl className={`oalv-kv ${className}`}>
      {rows.map((r) => (
        <div key={say(r.label)}>
          <dt>
            <Said cell={r.label} />
          </dt>
          <dd>
            <Said cell={r.value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** 過去の率は横に並べ、件数は率のそばに小さく。今日の値が当たる欄に、艇と選手名か風の印 */
function Rates({ rates }) {
  return (
    <dl className="oalv-rates" style={{ gridTemplateColumns: `repeat(${rates.length}, minmax(0, 1fr))` }}>
      {rates.map((r) => (
        <div key={say(r.label)} className={r.today ? "oalv-rates__today" : undefined}>
          <dt>{say(r.label)}</dt>
          <dd>
            <b>{say(r.value)}</b>
            <small>{say(r.count)}</small>
            {r.today && (
              <em>
                <Said cell={r.today} />
              </em>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function RateTable({ card }) {
  return (
    <div className="oalv-table" data-testid={`oalv-table-${card.id}`}>
      <h4>{say(card.title)}</h4>
      <p className="oalv-today">{word("todayHead")}</p>
      <KeyValues rows={card.today} />
      <p className="oalv-cap">{say(card.caption)}</p>
      <Rates rates={card.rates} />
      <p className="oalv-cap">
        <DatedText text={say(card.source)} />
      </p>
    </div>
  );
}

/** 1着の見込みの高い3艇（欠場を除く） */
function TopWin({ pWin, absent, className = "", head = null }) {
  const top = [1, 2, 3, 4, 5, 6]
    .filter((b) => !absent.has(b))
    .sort((a, b) => pWin[b - 1] - pWin[a - 1] || a - b)
    .slice(0, 3);
  return (
    <p className={`oalv-win ${className}`}>
      {head && <span>{head}</span>}
      {top.map((b) => (
        <span key={b}>
          <BoatBadge n={b} size="sm" />
          {Math.round(pWin[b - 1] * 100)}%
        </span>
      ))}
    </p>
  );
}

function Forecast({ status, morning, live, absent }) {
  const after = status === "after";
  const calc = calcRow(status, absent.size > 0);
  const tag = after ? "after" : absent.size > 0 ? "morningWithAbsent" : "morningValue";
  return (
    <div data-testid="oalv-forecast">
      <h4>
        {word("win")}
        <span className="oalv-tag">{word(tag)}</span>
      </h4>
      <TopWin pWin={after ? live.p_win : morning.p_win} absent={absent} className="oalv-win--main" />
      {after && <TopWin pWin={morning.p_win} absent={absent} className="oalv-win--morning" head={word("morningForecast")} />}
      {calc && <KeyValues rows={[calc]} />}
    </div>
  );
}

/** 「?」の字。風は、表に直前情報の値を出し、計算は1つ前のレースの値を使った時だけ添える */
function helpText({ raceId, weather, live, data }) {
  const lapLabel = lapLabelOf(data.original?.kinds ?? []);
  const keys = ["helpRank", ...(lapLabel ? ["helpMeasured"] : []), "helpMorning"];
  if (weatherOfRace(raceId, weather) && weatherOfLive(live)) keys.push("helpWind");
  return keys.map((k) => word(k, { lapLabel, race: Number(raceId.slice(-2)) - 1 })).join("。");
}

const PART_LABELS = { prevRanks: "前走の順位", entryRows: "展示進入", original: "オリジナル展示" };
const partNames = (names) => Object.keys(PART_LABELS).filter((n) => names.includes(n)).map((n) => PART_LABELS[n]).join("・");

/** 展示の表に足りない項目。返っていない物は「読み込み中」、失敗だけ失敗と書く */
function PartNotes({ late, failed, onRetry }) {
  return (
    <>
      {late?.length > 0 && <p className="oalv-cap">{partNames(late)}を読み込み中</p>}
      {failed?.length > 0 && <InlineFetchError message={`${partNames(failed)}を読み込めませんでした`} onRetry={onRetry} />}
    </>
  );
}

/** children（AI予想と断り）は、PC では右の列の下に置く。展示の値が無い時は1列のまま */
function Exhibition({ raceId, players, weather, live, closed, data, basics, alert, children }) {
  const notes = <PartNotes late={data.late} failed={data.failed} onRetry={data.reload} />;
  const oneColumn = (body) => (
    <>
      {body}
      {basics && notes}
      <Fragment key="alert">{alert}</Fragment>
      {children}
    </>
  );
  // 直前情報の失敗は、カードの上の1つの枠に書く
  if (!basics) return oneColumn(null);
  const timeOnly = (value) => oneColumn(<KeyValues rows={[{ label: { key: "time" }, value: { key: value } }]} />);
  // 展示後の行は展示の値から計算するので、値がまだ届かなくても「発表前」ではない
  if (live && !closed && !basics.some((r) => r.time != null || r.st != null)) return timeOnly("loading");
  // 展示の前（体重だけの行がある）と、展示の記録が無いまま締切を過ぎたレース
  const notice = exhibitionNotice({ basics, entryRows: data.entryRows, closed });
  if (notice) return timeOnly(notice);
  const input = storyInput({ raceId, players, weather, live, ...data, basics });
  const story = exhibitionStory(input);
  return (
    // 率の表が無ければ、PC でも1列（右の列が空くため）
    <div className={story.cards.length ? "oalv-cols" : "oalv-cols oalv-cols--one"}>
      <div>
        <Fragment key="table">
          <h4>{word("time")}</h4>
          <ExhibitionBoatTable boats={story.boats} lapLabel={input.lapLabel} measured={story.measured} />
          <KeyValues rows={story.facts} />
          {notes}
        </Fragment>
        <Fragment key="alert">{alert}</Fragment>
      </div>
      <div>
        {story.cards.map((card) => (
          <RateTable key={card.id} card={card} />
        ))}
        {children}
      </div>
    </div>
  );
}

/** props: raceId, status, closed, morning, live, basics（読めなければ null）, absent, players, weather（race.weather）, stage（読み込み中の高さ）, retry, alert, preAlert（展示の前の形のアラート） */
export default function OuterAlertLiveCard(props) {
  if (props.status === "off" || props.status === "loading") return null;
  return <Card {...props} />;
}

/** 読み込み中: アラートはそのまま出し、展示の表と率の所だけ高さを取る（stage は展示の前・計算待ち・展示後） */
function Waiting({ stage, alert }) {
  return (
    <div className={stage === "pre" ? undefined : "oalv-cols oalv-cols--one"}>
      <div>
        <div key="table" className={`oalv-wait-table--${stage}`} />
        <Fragment key="alert">{alert}</Fragment>
      </div>
      <div className={`oalv-wait-rest--${stage}`} />
    </div>
  );
}

/** 展示後の行と直前情報の読みの失敗は、1つの枠とボタンにまとめる */
function ReadError({ status, basics, retry }) {
  if (!basics) return <InlineFetchError message="展示後の予想・展示の値・欠場の情報を読み込めませんでした" onRetry={retry} />;
  return status === "error" ? <InlineFetchError message="展示後の予想を読み込めませんでした" onRetry={retry} /> : null;
}

/** 展示の値を読み終えるまでは、展示の前の形（発表前・朝の見込み）のまま。欠場は先に反映する */
const shownOf = (hold, props) =>
  hold ? { status: "waiting", closed: false, live: null, alert: props.preAlert } : props;

function Card(props) {
  const { raceId, morning, basics, absent, players, weather, stage, retry } = props;
  const data = useExhibitionCardData(raceId, players, props.status === "after", basics);
  const loading = data.status === "loading";
  const { status, closed, live, alert } = shownOf(data.hold, props);
  const after = status === "after";
  return (
    <section className="oapc-card oalv" data-testid="oalv" aria-busy={loading}>
      <h3>
        {word("title")}
        <TermHintButton termKey="outerAlertLive" explanation={helpText({ raceId, weather, live: after ? live : null, data })} />
      </h3>
      <ReadError {...{ status: props.status, basics, retry }} />
      {loading ? (
        <Waiting stage={stage} alert={alert} />
      ) : (
        <Exhibition raceId={raceId} players={players} weather={weather} live={after ? live : null} closed={closed} data={data} basics={data.basics ?? basics} alert={alert}>
          <Forecast status={status} morning={morning} live={live} absent={absent} />
          {after && <KeyValues rows={[{ label: { key: "hitRate" }, value: { key: "hitRateNone" } }]} />}
          </Exhibition>
      )}
      {/* 断りはカードのいちばん下に1回（中のアラートの断りは CSS で出さない） */}
      <p className="oalv-disc">{`買い目ではありません。${word("disclaimerShort")}${word("adult")}`}</p>
    </section>
  );
}
