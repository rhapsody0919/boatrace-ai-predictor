/**
 * トップと /today の「今日走る新人」（spec FR-2、承認モック docs/design/outer-boats-alert/mock/ の4版の2）。
 * 次の締切の近い順に、記録上のデビューからの期間・走数・月ごとの3着内の割合の小さな図（縦0〜60%で固定、新人全体の平均の点線）。
 * 組み立ては src/pure/outerAlertRookieToday.js。公開は isOuterAlertEnabled（置き場の OuterAlertSection の親が見る）。
 */
// i18n-allow-file: 新しい節は ja だけ（置き場の親が i18n.resolvedLanguage === "ja" のときだけ描く）
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import BoatBadge from "../race/BoatBadge";
import RacerLabelBundle from "../racer/RacerLabelBundle.jsx";
import { racerLabelNote, useRacerLabelsByRow } from "../../hooks/useRacerLabelsByRow.js";
import TermHintButton from "../race/TermHintButton.jsx";
import InlineFetchError from "../InlineFetchError";
import TodayFold from "./TodayFold";
import MobileFold from "./MobileFold.jsx";
import { useMobileFold } from "../../hooks/useAiSectionData.js";
import { getRookiesToday } from "../../services/predictionQueries5.js";
import { countRookiesNotOpen, listRookiesClosed, listRookiesToday } from "../../pure/outerAlertRookieToday.js";
import { rookiePhase } from "../../pure/outerAlertPhase.js";
import { getNowHHMMJST, getTodayJST } from "../../utils/dateUtils";

// 図と数字の読み方の長い注記を見出しの「?」へ畳んだ分（注釈は「?」へ、オーナー 2026-11-30、#5134 と同じ形）。比べる基準の点線の1文は画面に残す
const READING_NOTE =
  "締切前を近い順に、その下に締切を過ぎた走を新しい順に出し、着順は確定すると入ります。右は月ごとの3着以内の割合（直近6か月）で、走数が少ない月は大きくぶれます。図の縦は0〜60%で固定（小さな上下を大きく見せない。60%を超える月は上の端）。見出しは人数で、1日2走の人も1人です。締切前の走が残る人は締切前に入れます。「ほか」はレースの情報を読めなかった人です。デビューは記録にある最初の走の日で、公式のデビュー日とは違うことがあります。走数と割合は前日までの記録で、走数には失格・欠場の走も含みます。";

const FIRST_SHOWN = 3; // 承認モックの「3人＋残り n人」
const Y_MAX = 0.6; // 縦は0〜60%で固定（小さな上下を大きく見せない）
const W = 120;
const H = 34;

function useRookies() {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    const today = getTodayJST();
    getRookiesToday(today)
      .then(({ rows, races, entriesByRacer, monthlyAvg, finishByRace }) => {
        const now = getNowHHMMJST();
        const items = listRookiesToday(rows, races, entriesByRacer, now, monthlyAvg, today);
        const closed = listRookiesClosed(rows, races, entriesByRacer, now, monthlyAvg, today, finishByRace);
        const notOpen = countRookiesNotOpen(rows, races, items, closed);
        if (alive) setState({ status: "ok", total: rows.length, items, closed, notOpen });
      })
      .catch((error) => {
        console.error("今日走る新人を読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

const xOf = (i, len) => 4 + (i * (W - 8)) / Math.max(len - 1, 1);
const yOf = (rate) => 2 + (H - 4) * (1 - Math.min(rate, Y_MAX) / Y_MAX);

/** 走の無い月で線を切る。前後に値の無い月は短い横線で出す（1か月だけでも見えるように） */
function pathOf(points) {
  const has = (i) => points[i] != null;
  return points
    .map((p, i) => {
      if (p == null) return "";
      const x = xOf(i, points.length);
      const y = yOf(p).toFixed(1);
      if (!has(i - 1) && !has(i + 1)) return `M${(x - 5).toFixed(1)} ${y} L${(x + 5).toFixed(1)} ${y}`;
      return `${has(i - 1) ? "L" : "M"}${x.toFixed(1)} ${y}`;
    })
    .join(" ");
}

function Spark({ series }) {
  const last = series.length - 1;
  const own = series.map((s) => s.rate);
  return (
    <svg className="outer-rookie__spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
      <path d={pathOf(series.map((s) => s.avg))} className="outer-rookie__avg" />
      <path d={pathOf(own)} className="outer-rookie__own" />
      {/* 60%を超えた月は上の端に白抜きで（頭打ちと分かるように） */}
      {own[last] != null && <circle cx={xOf(last, series.length)} cy={yOf(own[last])} r="2.6" className={`outer-rookie__dot${own[last] > Y_MAX ? " outer-rookie__dot--over" : ""}`} />}
    </svg>
  );
}

function RookieRow({ it, labels }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const first = it.series[0];
  const cur = it.series[it.series.length - 1];
  return (
    <li>
      {/* 締切の後の行の頭に1回だけ。並びが近い順から新しい順に変わる所（ファン評価 P2、2026-12-16） */}
      {it.firstClosed && <p className="outer-alert__sec" data-testid="outer-rookie-closed-head">締切を過ぎたレース（新しい順）</p>}
      <Link to={localize(`/race/${it.race_id}?tab=${it.result ? "result" : "aiPrediction"}`)} className="outer-rookie__row">
        <span className="outer-rookie__who">
          <span className="outer-rookie__race">
            <b>締切 {it.start_time}</b>{" "}
            <span translate="no">
              {t(`venues.${it.venue_code}`)} {it.race_number}R
            </span>
            {it.result && (
              <>
                {"　"}
                <b className="outer-alert__pct outer-rookie__nw" data-testid="outer-rookie-result">
                  {it.result}
                </b>
              </>
            )}
          </span>
          <span className="outer-rookie__name">
            <BoatBadge n={it.boat} size="sm" />
            <b translate="no">{it.name}</b> {it.grade}
          </span>
          <RacerLabelBundle labels={labels} flat />
          {it.runs === 0 ? (
            <small>今日が記録上の初めての走</small>
          ) : (
            <small>
              {/* 「・」の前では改行できないので前の塊に付ける */}
              <span className="outer-rookie__nw">記録上のデビューから{it.span}・</span>
              <span className="outer-rookie__nw">{it.runs}走</span>
            </small>
          )}
        </span>
        <span className="outer-rookie__fig">
          <Spark series={it.series} />
          <span className="outer-rookie__axis">
            <span>{Number(first.m.slice(5))}月</span>
            <span>今月途中</span>
          </span>
          <small>
            {cur.n > 0 ? (
              <>
                <span className="outer-rookie__nw">3着以内 今月途中</span>{" "}
                <span className="outer-rookie__nw">
                  {cur.n}走中{cur.top3}回（{Math.round(cur.rate * 100)}%）
                </span>
              </>
            ) : (
              <>
                今月は<span className="outer-rookie__nw">まだ走っていません</span>
              </>
            )}
          </small>
        </span>
      </Link>
    </li>
  );
}

// 新人だけの一覧なので新人の札は出さない（F・L とイン屋だけ）
function RookieList({ items }) {
  const { labels, ready } = useRacerLabelsByRow(items, { rookie: false });
  if (!ready) return <ol className="outer-rookie__list" aria-busy="true" style={{ minHeight: `${items.length * 7.5}rem` }} />;
  return (
    <ol className="outer-rookie__list">
      {items.map((it) => (
        <RookieRow key={`${it.racer_id}-${it.race_id}`} it={it} labels={labels.get(`${it.race_id}:${it.boat}`)} />
      ))}
    </ol>
  );
}

/** compact: トップ用（3人と /today への入口）。/today は3人と残りを畳む */
export default function OuterRookieCard({ compact = false, mobile = false }) {
  const data = useRookies();
  const fold = useMobileFold(mobile);
  const localize = useLocalizedPath();
  // 読み込みの間も見出しだけのカードで右の列を取る。返さないと PC の2列の右が空き、着いた時に右へカードが入る（#4883 の CI、2026-12-14）
  if (data.status === "loading") {
    return (
      <section className="outer-alert__card" aria-busy="true">
        <h2>今日走る新人</h2>
      </section>
    );
  }
  if (data.status === "error") return <InlineFetchError message="今日走る新人を読み込めませんでした" />;
  const { items: open, closed, total, notOpen } = data;
  // 締切前でない人の内訳。0の区分は出さない。区分ごとに改行させない（「・」の前では改行できないので前の塊に付ける）
  const counts = [["うち締切前", open.length], ...[["締切後", notOpen.closed], ["中止", notOpen.cancelled], ["ほか", notOpen.other]].filter(([, n]) => n > 0)];
  const groups = [`（今日 ${total}人、`, ...counts.map(([label, n], i) => `${label} ${n}人${i < counts.length - 1 ? "・" : "）"}`)];
  // 締切前の行を上、締切を過ぎた走を下（着つき）。オーナー 2026-12-15「締め切りすぎた後も結果を表示」
  const items = [...open, ...closed.map((it, i) => ({ ...it, firstClosed: i === 0 }))];
  const phase = rookiePhase({ total, openCount: open.length, nowHHMM: getNowHHMMJST() });
  return (
    <section className="outer-alert__card" id="outer-rookie" data-testid="outer-rookie-today">
      <h2>
        今日走る新人 {phase !== "notReady" && items.length > 0 && <TermHintButton termKey="outerRookieReading" explanation={`${READING_NOTE}${racerLabelNote({ rookie: false })}`} />}
      </h2>
      {phase === "notReady" ? (
        <p className="outer-alert__empty" data-testid="outer-rookie-not-ready">
          今日の新人は、朝（8時ごろ）の出走表の取り込みの後に出ます。
        </p>
      ) : (
        <p className="outer-alert__lead">
          記録上のデビューから2年以内の選手
          {groups.map((g) => (
            <span key={g} className="outer-rookie__nw">
              {g}
            </span>
          ))}
        </p>
      )}
      {phase === "notReady" ? null : items.length === 0 ? (
        <p className="outer-alert__empty">
          {total === 0 ? "今日走る新人はいません。" : "今日の新人のレースは、中止などで出せるものがありません。"}
        </p>
      ) : (
        <>
          <MobileFold fold={fold} name="今日走る新人" label={`${Math.min(FIRST_SHOWN, items.length)}人を見る`} next={open[0]}>
            <RookieList items={items.slice(0, FIRST_SHOWN)} />
          </MobileFold>
          {compact && (
            <Link to={localize("/today#outer-rookie")} className="outer-alert__more">
              今日走る新人の{fold.open ? "残り" : "全員"}は「今日のデータ」へ ›
            </Link>
          )}
          {!compact && items.length > FIRST_SHOWN && (
            <TodayFold minWidth={1200} className="outer-alert__fold" label={`残り ${items.length - FIRST_SHOWN}件`} ariaLabel="今日走る新人の残り">
              <RookieList items={items.slice(FIRST_SHOWN)} />
            </TodayFold>
          )}
          <p className="outer-alert__note" hidden={!fold.open}>図の縦は0〜60%。点線は、記録上のデビューから2年以内の新人全体の、月ごとの3着以内の割合。</p>
        </>
      )}
    </section>
  );
}
