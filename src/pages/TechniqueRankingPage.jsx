import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSocialMeta } from "../hooks/useSocialMeta";
import Header from "../components/Header";
import InlineFetchError from "../components/InlineFetchError";
import { getAllRacersLite } from "../services/racerQueries.js";
import { getRacerTechniqueRows } from "../services/racerQueries12.js";
import { TECHNIQUES, TECHNIQUE_MIN_RUNS, buildTechniqueRanking, nationalTechniqueRate } from "../pure/racerTechniqueRanking.js";
import "./TechniqueRankingPage.css";

const TOP = 20;
const TITLE = "決まり手別の1着率ランキング｜まくり・まくり差し・差し | 龍神レーダー";
const DESCRIPTION = "直近1年に、まくり・まくり差し・差しで1着になった率の高い選手を、進入コース別に並べたランキング。全国の平均と、何走中何走かも添えています。";
const URL = "https://www.boat-ai.jp/racers/technique-ranking";
const pct = (v) => `${(v * 100).toFixed(1)}%`;

/** 表の行と選手名を取る。取得失敗は failed に持ち、attempt を増やして取り直す（失敗を「データなし」にしない） */
function useTechniqueData() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ attempt: -1, rows: null, names: null, failed: false });
  useEffect(() => {
    let cancelled = false;
    Promise.all([getRacerTechniqueRows(), getAllRacersLite()]).then(
      ([rows, racers]) => !cancelled && setResult({ attempt, rows, names: new Map(racers.map((r) => [r.racer_id, r.name])), failed: false }),
      (err) => {
        if (cancelled) return;
        console.error("決まり手別ランキング取得エラー:", err.message);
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

function Column({ technique, rows, names }) {
  const spec = TECHNIQUES[technique];
  const items = useMemo(() => buildTechniqueRanking(rows, { technique, limit: TOP }), [rows, technique]);
  const national = nationalTechniqueRate(rows, technique);
  return (
    <section className="tech-rank__col" aria-labelledby={`tech-${technique}`}>
      <h2 id={`tech-${technique}`} className="tech-rank__h">
        {spec.label}で1着になった率 <small>（進入{spec.courses[0]}〜{spec.courses[spec.courses.length - 1]}コース）</small>
      </h2>
      <p className="tech-rank__avg">全国（進入{spec.courses[0]}〜{spec.courses[spec.courses.length - 1]}コースの全走） {national ? `${pct(national.rate)}（${national.runs}走中${national.wins}走）` : "—"}</p>
      <ol className="tech-rank__list">
        {items.map((it) => (
          <li key={it.racerId}>
            <Link to={`/racer/${it.racerId}`} className="tech-rank__row">
              <span className="tech-rank__rank">{it.rank}</span>
              <span className="tech-rank__name" translate="no">{names.get(it.racerId) ?? `登録番号 ${it.racerId}`}</span>
              <span className="tech-rank__rate">{pct(it.rate)}<small>{it.runs}走中{it.wins}走</small></span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * 決まり手別の1着率ランキング（/racers/technique-ranking）。ja 専用（TRANSLATED_PATHS 未登録）。
 * 設計: docs/design/racer-technique-ranking/db-draft.md（オーナー決定 2026-12-17: 案D の3つ並べ・帯は出さず全国平均と率と k/n だけ・下位の一覧は作らない）。
 * 逃げは作らない（1コース1着率の全国順位へ）、抜きもランキングにしない。表 racer_course_technique_stats の値が空のときは出さない
 */
export default function TechniqueRankingPage() {
  const { t } = useTranslation();
  const { rows, names, failed, retry } = useTechniqueData();
  const windowEnd = (rows ?? []).reduce((m, r) => (r.window_end && r.window_end > m ? r.window_end : m), "");
  useSocialMeta({ title: TITLE, description: DESCRIPTION, url: URL });
  return (
    <>
      <title>{TITLE}</title>
      <meta name="description" content={DESCRIPTION} />
      <link rel="canonical" href={URL} />
      <Header />
      <main className="tech-rank">
        <h1 className="tech-rank__title">決まり手別の1着率ランキング</h1>
        {failed && <InlineFetchError message="ランキングを取得できませんでした" onRetry={retry} />}
        {!failed && rows === null && <p className="tech-rank__status">読み込み中...</p>}
        {!failed && rows !== null && rows.length === 0 && (
          <p className="tech-rank__status">まだ集計していません。集計が始まるまでお待ちください。</p>
        )}
        {!failed && rows !== null && rows.length > 0 && (
          <>
            <p className="tech-rank__lead">{windowEnd ? `${windowEnd.slice(5, 7).replace(/^0/, "")}月${windowEnd.slice(8, 10).replace(/^0/, "")}日までの` : ""}直近1年に、その決まり手で1着になった走の割合が高い選手の上位{TOP}位まで（同じ率は同じ順位で、全員を載せる）。その列のコースに{TECHNIQUE_MIN_RUNS}走以上入った選手が対象です。</p>
            <p className="tech-rank__lead">選手ページの決まり手タブは枠番（艇番）で集計しているので、この表と数字が違います。この表は実際の進入コースで集計しています。</p>
            <nav className="tech-rank__jump" aria-label="決まり手へ移動">
              {Object.keys(TECHNIQUES).map((k) => <a key={k} href={`#tech-${k}`}>{TECHNIQUES[k].label}</a>)}
            </nav>
            <div className="tech-rank__cols">
              {Object.keys(TECHNIQUES).map((k) => <Column key={k} technique={k} rows={rows} names={names} />)}
            </div>
            <ul className="tech-rank__notes">
              <li>率は、そのコースで走った走数のうち、その決まり手で1着になった走数の割合</li>
              <li>差し・まくり差しの上位はA1の選手が多い。強い選手が上位に来やすい並びで、技の個性だけを表すものではない</li>
              <li>逃げは各選手のページの「1コースの1着率」で見られる（今の期）。抜きは走数が少なく順位が安定しないため並べていない</li>
              <li>過去1年の実績で、今後の結果を保証するものではない</li>
            </ul>
            <p className="tech-rank__age">{t("home.aiIntro.ageNotice")}</p>
          </>
        )}
      </main>
    </>
  );
}
