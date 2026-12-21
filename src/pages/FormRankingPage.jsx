import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSocialMeta } from "../hooks/useSocialMeta";
import Header from "../components/Header";
import InlineFetchError from "../components/InlineFetchError";
import { getAllRacersLite } from "../services/racerQueries.js";
import { getRacerRecentFormRows } from "../services/racerQueries9.js";
import { buildRecentFormRanking, isListedRecentRow, RECENT_WINDOW } from "../pure/racerRecentForm.js";
import { matchesRankingQuery } from "../pure/racerStRankingView.js";
import "./FormRankingPage.css";

const PAGE_SIZE = 50;
const CLASSES = ["A1", "A2", "B1", "B2"];
const TITLE = "直近30走の2連対率ランキング｜選手の2連対率の順位 | 龍神レーダー";
const DESCRIPTION = "直近30走の2連対率の高い順に、選手を並べたランキング。級で絞り込めて、前の1年の2連対率と1コースだった走の数も横に並べています。";
const URL = "https://www.boat-ai.jp/racers/form-ranking";
const jstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const dateJa = (iso) => `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;
const pct = (v) => `${(v * 100).toFixed(1)}%`;

/** 表の行と選手名を取る。取得失敗は error に持ち、attempt を増やして取り直す（失敗を「データなし」にしない） */
function useFormRankingData() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ attempt: -1, rows: null, names: null, failed: false });
  useEffect(() => {
    let cancelled = false;
    Promise.all([getRacerRecentFormRows(), getAllRacersLite()]).then(
      ([rows, racers]) => !cancelled && setResult({ attempt, rows, names: new Map(racers.map((r) => [r.racer_id, r.name])), failed: false }),
      (err) => {
        if (cancelled) return;
        console.error("直近30走の2連対率ランキング取得エラー:", err.message);
        setResult({ attempt, rows: null, names: null, failed: true });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);
  const loading = result.attempt !== attempt;
  return { rows: loading ? null : result.rows, names: result.names, failed: !loading && result.failed, retry: () => setAttempt((a) => a + 1) };
}

function Row({ item, name }) {
  return (
    <Link to={`/racer/${item.racerId}`} className="form-rank__row">
      <span className="form-rank__rank">{item.rank}</span>
      <span className="form-rank__who">
        <span className="form-rank__name" translate="no">{name ?? `登録番号 ${item.racerId}`}</span>
        <span className="form-rank__class">{item.racerClass ?? "—"}</span>
      </span>
      <span className="form-rank__main">
        <b>{pct(item.rate)}</b>
        <small>{RECENT_WINDOW}走中{item.top2}走</small>
      </span>
      <span className="form-rank__subs">
        <span className="form-rank__sub">
          <small className="form-rank__label">前の1年</small> <b>{pct(item.prevRate)}</b> <small>{item.prevRuns}走</small>
        </span>
        <span className="form-rank__sub">
          <small className="form-rank__label">直近30走のうち1コース</small> <b>{item.course1Runs}走</b>
        </span>
      </span>
    </Link>
  );
}

/**
 * 直近30走の2連対率ランキング（/racers/form-ranking）。ja 専用（TRANSLATED_PATHS 未登録）。
 * 設計: docs/design/racer-recent-form/db-draft.md（オーナー決定 2026-12-17: 案B の順位表・既定は A1・差の列と棒と色は出さない・下位の一覧は作らない）。
 * 「調子」とは呼ばない（30走の2連対率の揺れの大半は偶然）。表 racer_recent_form が空のときは順位表を出さない
 */
export default function FormRankingPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  const { rows, names, failed, retry } = useFormRankingData();
  const racerClass = params.get("c") === "all" ? null : CLASSES.includes(params.get("c")) ? params.get("c") : "A1";
  const today = jstToday();
  const listed = useMemo(() => (rows ?? []).filter((r) => isListedRecentRow(r, today)), [rows, today]);
  const ranked = useMemo(() => buildRecentFormRanking(listed, { today, racerClass }), [listed, today, racerClass]);
  const items = useMemo(() => (names ? ranked.filter((i) => matchesRankingQuery(i, names.get(i.racerId), query)) : []), [ranked, names, query]);
  const latest = listed.reduce((m, r) => (String(r.recent_end) > m ? String(r.recent_end).slice(0, 10) : m), "");
  const chip = (value, label) => (
    <button key={label} type="button" className="form-rank__chip" aria-pressed={racerClass === value}
      onClick={() => { setShown(PAGE_SIZE); setParams(value === "A1" ? {} : { c: value ?? "all" }, { replace: true }); }}>
      {label}
    </button>
  );
  useSocialMeta({ title: TITLE, description: DESCRIPTION, url: URL });

  return (
    <>
      <title>{TITLE}</title>
      <meta name="description" content={DESCRIPTION} />
      <link rel="canonical" href={URL} />
      <Header />
      <main className="form-rank">
        <h1 className="form-rank__title">直近30走の2連対率ランキング</h1>
        {failed && <InlineFetchError message="ランキングを取得できませんでした" onRetry={retry} />}
        {!failed && rows === null && <p className="form-rank__status">読み込み中...</p>}
        {!failed && rows !== null && listed.length === 0 && (
          <p className="form-rank__status">まだ集計していません。集計が始まるまでお待ちください。選手ページでは直近の成績を見られます。</p>
        )}
        {!failed && listed.length > 0 && (
          <>
            <p className="form-rank__lead">
              直近{RECENT_WINDOW}走がそろった{racerClass ?? "全級"}の{ranked.length}人を、2連対率の高い順に。<span className="form-rank__nb">{dateJa(latest)}のレースまで</span>
            </p>
            <div className="form-rank__filters">
              <div className="form-rank__chips" role="group" aria-label="級">
                {chip(null, "全体")}
                {CLASSES.map((c) => chip(c, c))}
              </div>
              <input type="search" className="form-rank__search" value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE_SIZE); }} placeholder="選手名・登録番号で探す" aria-label="選手名・登録番号で探す" />
            </div>
            <div className="form-rank__table">
              <div className="form-rank__head" aria-hidden="true">
                <span>順位</span><span>選手</span><span>直近30走</span><span>前の1年</span><span>直近30走のうち1コース</span>
              </div>
              {items.slice(0, shown).map((item) => <Row key={item.racerId} item={item} name={names.get(item.racerId)} />)}
              {items.length === 0 && <p className="form-rank__status">条件に合う選手がいません</p>}
              {shown < items.length && (
                <button type="button" className="form-rank__more" onClick={() => setShown((n) => n + PAGE_SIZE)}>次の{Math.min(PAGE_SIZE, items.length - shown)}人</button>
              )}
            </div>
            <ul className="form-rank__notes">
              <li>2連対率は、2着以内に入った走の割合。欠場を除いた直近30走で集計する（公式の2連対率とは母数が少し違う）</li>
              <li>前の1年は、直近30走より前の走のうち、直近30走の始まりから365日以内の走。90走以上ある選手だけ載せている</li>
              <li>30走の2連対率は偶然で大きく上下する。前の1年の率と離れていても、実力が変わったとは限らない</li>
              <li>進入コースの違いは補正していない。「うち1コース」は、直近30走のうち1コースだった走の数</li>
              <li>直近30走がそろわない・長く休んでいた・前の1年が90走に届かない・初走から2年たたない選手（全体で{rows.length - listed.length}人）は載せていない</li>
              <li>級は直近の走の時点の級。級が替わった期の直後は、公式の今の級とずれることがある</li>
              <li>過去の{RECENT_WINDOW}走の実績で、今後の結果を保証するものではありません</li>
            </ul>
            <p className="form-rank__age">{t("home.aiIntro.ageNotice")}</p>
          </>
        )}
      </main>
    </>
  );
}
