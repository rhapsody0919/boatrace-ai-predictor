import { useCallback, useEffect, useState } from "react";
import { getAllRacersPeriodStatsForRank } from "../../services/racerQueries11.js";
import { axisPos, buildRankView, DIST_BINS } from "../../pure/racerRankView.js";
import { RANK_METRICS } from "../../pure/racerRank.js";
import { getTodayJST } from "../../utils/dateUtils";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";
import { termStartOf } from "../../pure/racerTermProgress.js";
import RacerRankTerm from "./RacerRankTerm.jsx";
import "./RacerRankSection.css";

/**
 * 選手ページの「全選手の中の順位」（案A、オーナー承認 2026-12-16。docs/design/racer-rank-view/）。
 * 公式の今期（racer_period_stats）の全選手の中で、この選手が何位か。順位・幅の計算は src/pure/racerRank.js、
 * 画面用の位置は src/pure/racerRankView.js。足切り（30走未満等）の選手は順位を出さず走数だけ添える。
 * 勝率と2連対率はほぼ同じ力を測るので、同じ「勝つ力」の組に並べ、「?」で近い順位になりやすいと断る
 * （別々の強みとして数えない。要約の「上位の指標」は作らない）。
 */

const floor1 = (v) => `${(Math.floor(v * 1000 + 1e-9) / 10).toFixed(1)}%`;

const METRICS = [
  { key: "winRate", group: "勝つ力", name: "勝率", fmt: (v) => v.toFixed(2), unit: (n) => `${n}走` },
  { key: "top2Rate", group: "勝つ力", name: "2連対率", fmt: floor1, unit: (n) => `${n}走` },
  { key: "avgSt", group: "スタート", name: "平均ST", fmt: (v) => v.toFixed(2), unit: (n) => `小さいほど速い・${n}走` },
  { key: "course1Win", group: "コース別", name: "1コースの1着率", fmt: floor1, unit: (n, v) => `この期・1コース${n}走中${Math.round(v * n)}走` },
];

const HINTS = {
  winRate:
    "出走表と同じ期（半年）の勝率。全選手を勝率の高い順に並べた順位です。同じ値の選手は同じ順位（同率）です。勝率と2連対率はどちらも着順の良さを測るので、近い順位になりやすく、別々の強みとは言えません。",
  top2Rate:
    "出走表と同じ期（半年）の、2着以内に入った割合の順位です。勝率とほぼ同じ力を別の角度から見たもので、近い順位になりやすいです。",
  avgSt:
    "出走表と同じ期（半年）の平均スタートタイミング。小さいほど速く、速い順の順位です。値が小数2桁なので同率の選手が多く、同率の順位は幅が広くなります。",
  course1Win:
    "出走表と同じ期（半年）の、1コースから出たときの1着率の順位です。1コースで10走以上の選手だけが対象です。",
};
const BAND_HINT =
  "順位の幅は、全選手の成績が走数の分だけぶれると考えて並べ直したときに、この選手の順位がおさまる範囲（95%）です。走数が少ないほど広くなります。幅が重なる2人の差は、言い切れません。";

function useRankViews(racerId) {
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    getAllRacersPeriodStatsForRank(getTodayJST())
      .then(({ period, rows }) => {
        if (cancelled) return;
        const me = rows.find((r) => Number(r.racer_id) === Number(racerId)) ?? null;
        // 幅の並べ直しは重いので、指標ごとに間をあけて計算する（画面を止めない）
        const views = {};
        const queue = METRICS.map((m) => m.key);
        const step = () => {
          if (cancelled) return;
          const key = queue.shift();
          if (!key) {
            setState({ status: "ready", period, me, views });
            return;
          }
          views[key] = buildRankView(key, rows, Number(racerId), { iterations: 300 });
          setTimeout(step, 0);
        };
        step();
      })
      .catch((error) => {
        if (!cancelled) setState({ status: "error", error });
      });
    return () => {
      cancelled = true;
    };
  }, [racerId, attempt]);
  // 取り直すときだけ読み込み中に戻す（別の選手へは親が key で作り直す）
  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((a) => a + 1);
  }, []);
  return [state, retry];
}

// 左が1位・右が下位（オーナー 2026-12-17「右が一位は感覚とズレる」）。組み立て（racerRankView.js）は右が上位なので、反転はここだけで行う
// 札は本人の点のいない側へ伸ばす（中央寄せだと、本人が線の近くにいるとき札が本人の値に読める。visual-designer 2026-12-23）。帯の端ではカードの外へ出ない向きを優先する
const tagAlign = (x, dot) => (x < 0.05 ? " racer-rank-a1-tag--start" : x > 0.95 ? " racer-rank-a1-tag--end" : dot < x ? " racer-rank-a1-tag--start" : " racer-rank-a1-tag--end");

function Strip({ view, line }) {
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const flip = (x) => 1 - x;
  return (
    <div className={`racer-rank-strip${line != null ? " racer-rank-strip--line" : ""}`} aria-hidden="true">
      <div className="racer-rank-bars">
        {/* 刻みが粗い指標（平均ST）は棒の本数が減る。点・帯の位置は i/(n-1) なので、棒も同じ位置を中心に置く（半本ずれない） */}
        {view.bars.map((h, i) => {
          const n = view.bars.length;
          const coarse = n < DIST_BINS;
          const style = { height: `${Math.max(4, h * 100)}%` };
          if (coarse) Object.assign(style, { position: "absolute", bottom: 0, width: `${100 / n}%`, left: `${(flip(i / (n - 1)) * 100 - 50 / n).toFixed(2)}%` });
          else style.order = n - i;
          return <i key={i} style={style} />;
        })}
      </div>
      <span className="racer-rank-median" style={{ left: pct(flip(view.median)) }} />
      {view.band && (
        <span
          className="racer-rank-band"
          style={{ left: pct(flip(view.band.left + view.band.width)), width: pct(view.band.width) }}
        />
      )}
      <span className="racer-rank-pin" style={{ left: pct(flip(view.dot)) }} />
      {/* 全選手の上位20%の線（今期のタブの勝率だけ）。判定の色は付けない。本人の縦線より後に描き、上下に長くして隠れないようにする */}
      {line !== undefined && line !== null && (
        <>
          <span className="racer-rank-a1" style={{ left: pct(flip(axisPos(view.axis, line))) }} />
          <span
            className={`racer-rank-a1-tag${tagAlign(flip(axisPos(view.axis, line)), flip(view.dot))}`}
            style={{ left: pct(flip(axisPos(view.axis, line))) }}
          >
            上位20% {line.toFixed(2)}
          </span>
        </>
      )}
      <span className="racer-rank-dot" style={{ left: pct(flip(view.dot)) }} />
    </div>
  );
}

function MetricRow({ metric, view, line }) {
  const rule = RANK_METRICS[metric.key];
  if (!view) {
    // 足切りの線に届かない選手は順位を出さず、走数だけ見せる
    return (
      <li className="racer-rank-row racer-rank-row--none">
        <div className="racer-rank-head">
          <span className="racer-rank-name">{metric.name}</span>
        </div>
        <p className="racer-rank-nonote">
          {metric.key === "course1Win"
            ? `1コースの進入が${rule.minRuns}走に届かず、順位を出していません`
            : `この期の出走が${rule.minRuns}走に届かず、順位を出していません`}
        </p>
      </li>
    );
  }
  const rank = view.rank.toLocaleString();
  return (
    <li className="racer-rank-row">
      <div className="racer-rank-head">
        <span className="racer-rank-name">
          {metric.name}
          <TermHintButton termKey={`racerRank-${metric.key}`} explanation={HINTS[metric.key]} />
        </span>
        <span className="racer-rank-value">
          <b>{metric.fmt(view.value)}</b>
          <small>{metric.unit(view.n, view.value)}</small>
        </span>
      </div>
      <Strip view={view} line={line} />
      <div className="racer-rank-ends" aria-hidden="true">
        <span>上位</span>
        <span>下位</span>
      </div>
      <p className="racer-rank-line">
        <b>
          {view.tied > 1 ? "同率 " : ""}
          {rank}位
        </b>
        <span>{view.of.toLocaleString()}人中（上位{view.topPercent}%）{view.tied > 1 ? `・同じ値は${view.tied.toLocaleString()}人` : ""}</span>
        {view.interval && (
          <span className="racer-rank-range">
            順位の幅 {view.interval.low.toLocaleString()}〜{view.interval.high.toLocaleString()}位
          </span>
        )}
      </p>
    </li>
  );
}

const shortYm = (d) => `${d.slice(2, 4)}/${d.slice(5, 7)}`;

function PeriodBody({ period, views }) {
  const groups = [...new Set(METRICS.map((m) => m.group))];
  return (
    <>
      <p className="racer-rank-sub">
        出走表と同じ{period.periodYear}年{period.periodNo === 1 ? "前期" : "後期"}の成績（集計 {period.calcFrom.replaceAll("-", "/")}〜{period.calcTo.replaceAll("-", "/")}）で、30走以上の選手の中での順位（1コースの1着率は1コース10走以上）
      </p>
      <p className="racer-rank-legend">
        <span><i className="racer-rank-sw racer-rank-sw--dot" />この選手</span>
        <span><i className="racer-rank-sw racer-rank-sw--band" />順位の幅<TermHintButton termKey="racerRank-band" explanation={BAND_HINT} /></span>
        <span><i className="racer-rank-sw racer-rank-sw--med" />全選手の中央</span>
        <span><i className="racer-rank-sw racer-rank-sw--bar" />棒は全選手の人数（値ごと）</span>
      </p>
      <div className="racer-rank-groups">
        {groups.map((g) => (
          <div key={g} className="racer-rank-group">
            <h3>{g}</h3>
            <ul>
              {METRICS.filter((m) => m.group === g).map((m) => (
                <MetricRow key={m.key} metric={m} view={views[m.key]} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="racer-rank-foot">
        過去の成績の順位で、今後のレース結果を保証するものではありません。投票は日本国内に住む20歳以上の方だけです。
      </p>
    </>
  );
}

export default function RacerRankSection({ racerId, racerName }) {
  const [state, retry] = useRankViews(racerId);
  // 既定は今の級の期（オーナー承認 2026-12-21）。今期のタブは開いたときだけ全選手を読む
  const [tab, setTab] = useState("period");
  if (state.status === "error") return <InlineFetchError message="全国順位を読み込めませんでした。" onRetry={retry} />;
  const heading = (
    <h2>
      {racerName ? `${racerName}の` : ""}全国順位
    </h2>
  );
  if (state.status === "loading") {
    // 届く前も同じ見出しの枠で場所を取る（届いたとき下の節が跳ねない）
    return (
      <section className="racer-rank racer-rank--loading" aria-busy="true">
        {heading}
        <div className="racer-rank-card">
          <p className="racer-rank-sub">全選手の中の順位を読み込み中...</p>
        </div>
      </section>
    );
  }
  const { period, me, views } = state;
  const anyListed = METRICS.some((m) => views[m.key]);
  // 今期の行が無い選手（新人など）・どの指標も線に届かない選手は、節ごと出さない
  if (!me || !anyListed) return null;
  const today = getTodayJST();
  const tabs = [
    { key: "period", label: `${shortYm(period.calcFrom)}〜${shortYm(period.calcTo)}`, sub: "今の級を決めた期・公式" },
    { key: "term", label: `${shortYm(termStartOf(today))}〜（今期）`, sub: "途中・当サイトの集計" },
  ];
  return (
    <section className="racer-rank" aria-label="全国順位">
      {heading}
      <div className="racer-rank-card">
        <div className="racer-rank-tabs" role="tablist" aria-label="順位の期">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} data-testid={`racer-rank-tab-${t.key}`} onClick={() => setTab(t.key)}>
              {t.label}
              <small>{t.sub}</small>
            </button>
          ))}
        </div>
        {tab === "period" ? <PeriodBody period={period} views={views} /> : (
          <RacerRankTerm
            racerId={racerId}
            today={today}
            bandHint={BAND_HINT}
            renderRows={(keys, views, line) =>
              METRICS.filter((m) => keys.includes(m.key)).map((m) => (
                <MetricRow key={m.key} metric={m} view={views[m.key]} line={m.key === "winRate" ? line : undefined} />
              ))
            }
          />
        )}
      </div>
    </section>
  );
}
