import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSocialMeta } from "../hooks/useSocialMeta";
import Header from "../components/Header";
import FlyingBadge from "../components/race/FlyingBadge";
import InlineFetchError from "../components/InlineFetchError";
import { getAllRacersLite } from "../services/racerQueries.js";
import { getRacerStRankingRows } from "../services/racerQueries9.js";
import { officialPeriodStart } from "../pure/racerLatestEntry.js";
import { buildStRanking, isListedRow, RANKING_WINDOW } from "../pure/racerStRanking.js";
import {
  RANKING_AXES,
  axisPercent,
  bandSpan,
  fieldAverage,
  formatMetric,
  formatTick,
  matchesRankingQuery,
  rankingFCount,
} from "../pure/racerStRankingView.js";
import "./StRankingPage.css";

const PAGE_SIZE = 50;
const CLASSES = ["A1", "A2", "B1", "B2"];
const METRICS = [
  { key: "top", label: "トップスタート率", define: "6艇の中で一番速い ST だった走の割合" },
  { key: "st", label: "平均ST", define: "ST の平均（秒）。小さいほど速い" },
  { key: "rel", label: "相手との ST の差", define: "同じレースの他の艇の平均 ST より何秒速かったか（平均）" },
];
const HEAD_LABELS = [["順位", 1], ["選手", 2], ["級", 3], ["回数", 5]];
const TITLE = "スタートの速さランキング｜選手のトップスタート率・平均ST | 龍神レーダー";
const DESCRIPTION = "直近90走のトップスタート率・平均ST・相手との ST の差で、全選手の スタートの速さを並べたランキング。ぶれ幅（95%）つきで、差が言えるかが分かります。";
const URL = "https://www.boat-ai.jp/racers/st-ranking";
const jstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const dateJa = (iso) => `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;

/** 表の行と選手名を取る。取得失敗は error に持ち、retry で取り直す（失敗を「データなし」にしない） */
function useRankingData() {
  const [state, setState] = useState({ rows: null, names: null, error: false });
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    Promise.all([getRacerStRankingRows(), getAllRacersLite()])
      .then(([rows, racers]) => {
        if (cancelled) return;
        setState({ rows, names: new Map(racers.map((r) => [r.racer_id, r.name])), error: false });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("スタートの速さランキング取得エラー:", err.message);
        setState({ rows: null, names: null, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);
  // 取り直しは操作の側で「読み込み中」に戻してから鍵を替える（effect の中で setState しない）
  const retry = useCallback(() => {
    setState({ rows: null, names: null, error: false });
    setReloadKey((k) => k + 1);
  }, []);
  return { ...state, retry };
}

function Band({ item, metric, average }) {
  const axis = RANKING_AXES[metric];
  const span = bandSpan(item[`${metric}Interval`], axis);
  return (
    <span className="st-rank__band" aria-hidden="true">
      <span className="st-rank__track" />
      {average !== null && <span className="st-rank__avg" style={{ left: `${axisPercent(average, axis)}%` }} />}
      {span && <span className="st-rank__range" style={{ left: `${span.left}%`, width: `${span.width}%` }} />}
      <span className="st-rank__dot" style={{ left: `${axisPercent(item[metric], axis)}%` }} />
    </span>
  );
}

function Row({ item, name, fCount, metric, average }) {
  const countText = metric === "top" ? `${item.n}走中${item.topCount}回` : `${metric === "rel" ? item.relN : item.n}走`; // 相手との差は rel_runs の走で割った値なので、母数もそれにそろえる
  return (
    <Link to={`/racer/${item.racerId}`} className="st-rank__row">
      <span className="st-rank__rank">{item.rank}</span>
      <span className="st-rank__who">
        <span className="st-rank__name" translate="no">{name ?? `登録番号 ${item.racerId}`}<FlyingBadge count={fCount} /></span>
        <span className="st-rank__class">{item.racerClass ?? "—"}</span>
        <span className="st-rank__count">{countText}</span>
      </span>
      <span className="st-rank__value">{formatMetric(metric, item[metric])}</span>
      <Band item={item} metric={metric} average={average} />
      {METRICS.filter((m) => m.key !== metric).map((m) => (
        <span key={m.key} className="st-rank__sub">{formatMetric(m.key, item[m.key])}</span>
      ))}
      <span className="st-rank__sub">{Math.round(item.course1Rate * 100)}% <small>{item.n}走中{item.course1Count}走</small></span>
      <span className="st-rank__chev" aria-hidden="true">›</span>
    </Link>
  );
}

function Notes({ ageNotice, hiddenCount, fUnknownCount, periodStart }) {
  return (
    <>
      <ul className="st-rank__notes">
        <li>同じタイムの艇はすべてトップスタートとする（1レースのトップスタートは平均1.19艇）</li>
        <li>F・L・欠の走は含めない。進入コースの違いは補正していない（補正の前後で順位はほぼ変わらない。「1コースだった走の割合」も参考に）</li>
        <li>
          直近1年に{RANKING_WINDOW}走がそろわない{hiddenCount}人（新人・長期休養明けなど）は載せていない。選手ページで直近30走を見られる
        </li>
        <li>
          名前の横の F の数字（F1・F2・F3）は、出走表に載っている今期（{dateJa(periodStart)}から）のフライング本数。印が無い選手は F なし（下に書いた、出走表に今期の載りが無い{fUnknownCount}人を除く）
        </li>
        <li>
          F の数は、選手ごとの最新の出走表の本数に、そのレース以降のレース結果で出た F を足したもの（翌朝までに反映）。同じ日の出走表より前のレースの F は、出走表の側に入っていないと入らないことがある。順位は F を切る前の走も含めた直近{RANKING_WINDOW}走で決めている
        </li>
        <li>
          今期の出走表に載りが無い{fUnknownCount}人（期の初めで今期まだ走っていない選手・休養中など）は、F の有無を印で示せないので印を付けていない
        </li>
        <li>過去の{RANKING_WINDOW}走の実績で、今後の結果を保証するものではありません</li>
      </ul>
      <p className="st-rank__age">{ageNotice}</p>
    </>
  );
}

function Controls({ metric, racerClass, query, onMetric, onClass, onQuery }) {
  const chip = (value, label) => (
    <button key={label} type="button" className="st-rank__chip" aria-pressed={racerClass === value} onClick={() => onClass(value)}>
      {label}
    </button>
  );
  return (
    <>
      <div className="st-rank__tabs" role="group" aria-label="指標">
        {METRICS.map((m) => (
          <button key={m.key} type="button" className="st-rank__tab" aria-pressed={metric === m.key} onClick={() => onMetric(m.key)}>
            {m.label}
          </button>
        ))}
      </div>
      <p className="st-rank__define">{METRICS.find((m) => m.key === metric).define}{racerClass && `（${racerClass}の中での順位）`}</p>
      <div className="st-rank__filters">
        <div className="st-rank__chips" role="group" aria-label="級">
          {chip(null, "全体")}
          {CLASSES.map((c) => chip(c, c))}
        </div>
        <input type="search" className="st-rank__search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="選手名・登録番号で探す" aria-label="選手名・登録番号で探す" />
      </div>
      <div className="st-rank__legend">
        <span className="st-rank__nb"><span className="st-rank__legend-dot" /> この選手</span>
        <span className="st-rank__nb"><FlyingBadge count={1} /> 今期のフライング本数（F1・F2…）</span>
        <span className="st-rank__nb"><span className="st-rank__legend-band" /> ぶれ幅（95%）。重なれば差は言えない</span>
        <details className="st-rank__hint">
          <summary aria-label="ぶれ幅の読み方">?</summary>
          <p>走る回数が少ないと、同じ実力でも値は上下します。その上下の幅の目安が帯です。帯どうしが重なる2人は、順位に差があっても速さの差とは言えません。</p>
        </details>
      </div>
    </>
  );
}

function Ranking({ items, names, fById, metric, average, ticks }) {
  const [shown, setShown] = useState(PAGE_SIZE);
  return (
    <div className="st-rank__table">
      <p className="st-rank__avgnote">
        <span className="st-rank__avg-sample" /> {metric === "rel" ? "基準 0（相手と同じ）" : `全艇の平均 ${average === null ? "—" : formatMetric(metric, average)}`}
        <b>右ほど速い →</b>
      </p>
      <div className="st-rank__head" aria-hidden="true">
        {HEAD_LABELS.map(([label, col]) => (
          <span key={col} className="st-rank__h" style={{ gridColumn: col }}>{label}</span>
        ))}
        <span className="st-rank__h st-rank__h--value" style={{ gridColumn: 4 }}>{METRICS.find((m) => m.key === metric).label}</span>
        <span className="st-rank__axis">{ticks}</span>
        {METRICS.filter((m) => m.key !== metric).map((m, i) => (
          <span key={m.key} className="st-rank__h" style={{ gridColumn: 7 + i }}>{m.label}</span>
        ))}
        <span className="st-rank__h" style={{ gridColumn: 9 }}>1コースだった走の割合</span>
      </div>
      {items.slice(0, shown).map((item) => (
        <Row key={item.racerId} item={item} name={names.get(item.racerId)} fCount={fById.get(item.racerId)} metric={metric} average={average} />
      ))}
      {items.length === 0 && <p className="st-rank__status">条件に合う選手がいません</p>}
      {shown < items.length && (
        <button type="button" className="st-rank__more" onClick={() => setShown((n) => n + PAGE_SIZE)}>
          次の{Math.min(PAGE_SIZE, items.length - shown)}人
        </button>
      )}
    </div>
  );
}

/**
 * スタートの速さランキング（/racers/st-ranking）。ja 専用（TRANSLATED_PATHS 未登録）のため直接日本語で書く。
 * 設計: docs/design/racer-st-ranking/approved.md。表 racer_st_ranking が空のときは順位表を出さない
 */
export default function StRankingPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const { rows, names, error, retry } = useRankingData();
  const metric = METRICS.some((m) => m.key === params.get("m")) ? params.get("m") : "top";
  const racerClass = CLASSES.includes(params.get("c")) ? params.get("c") : null;
  const setParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const today = jstToday();
  const listed = useMemo(() => (rows ?? []).filter((r) => isListedRow(r, today)), [rows, today]);
  const items = useMemo(() => {
    if (!names) return [];
    return buildStRanking(listed, { metric, today, racerClass }).filter((i) => matchesRankingQuery(i, names.get(i.racerId), query));
  }, [listed, names, metric, today, racerClass, query]);
  const fById = useMemo(() => new Map(listed.map((r) => [Number(r.racer_id), rankingFCount(r, today)])), [listed, today]);
  const fUnknownCount = useMemo(() => [...fById.values()].filter((f) => f === null).length, [fById]);
  const axis = RANKING_AXES[metric];
  const average = fieldAverage(listed, metric);
  const latest = listed.reduce((m, r) => (String(r.window_end) > m ? String(r.window_end).slice(0, 10) : m), "");
  const ticks = axis.ticks.map((v) => (
    <span key={v} style={{ left: `${axisPercent(v, axis)}%` }}>{formatTick(metric, v)}</span>
  ));
  useSocialMeta({ title: TITLE, description: DESCRIPTION, url: URL });

  return (
    <>
      <title>{TITLE}</title>
      <meta name="description" content={DESCRIPTION} />
      <link rel="canonical" href={URL} />
      <Header />
      <main className="st-rank">
        <h1 className="st-rank__title">スタートの速さランキング</h1>
        {error && <InlineFetchError message="ランキングを取得できませんでした" onRetry={retry} />}
        {!error && rows === null && <p className="st-rank__status">読み込み中...</p>}
        {!error && rows !== null && listed.length === 0 && (
          <p className="st-rank__status">まだ集計していません。集計が始まるまでお待ちください。選手ページでは直近30走のスタートの速さを見られます。</p>
        )}
        {!error && listed.length > 0 && (
          <>
            <p className="st-rank__sub-title">
              <span className="st-rank__nb">直近{RANKING_WINDOW}走（欠場を除く）</span>・<span className="st-rank__nb">{dateJa(latest)}のレースまで</span>・<span className="st-rank__nb">{listed.length.toLocaleString("ja-JP")}人</span>
            </p>
            <Controls metric={metric} racerClass={racerClass} query={query} onMetric={(m) => setParam("m", m === "top" ? null : m)} onClass={(c) => setParam("c", c)} onQuery={setQuery} />
            <Ranking key={`${metric}|${racerClass}|${query}`} items={items} names={names} fById={fById} metric={metric} average={average} ticks={ticks} />
            <Notes ageNotice={t("home.aiIntro.ageNotice")} hiddenCount={rows.length - listed.length} fUnknownCount={fUnknownCount} periodStart={officialPeriodStart(today)} />
          </>
        )}
      </main>
    </>
  );
}
