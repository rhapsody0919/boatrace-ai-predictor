import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Header from "../components/Header";
import Breadcrumb from "../components/Breadcrumb";
import {
  AdvanceFlow,
  Countdown,
  PastFinalCards,
  PrizeBars,
  VenueVsNational,
} from "../components/meet/GrandPrixCharts";
import GrandPrixPeriodTrend from "../components/meet/GrandPrixPeriodTrend";
import GrandPrixToday from "../components/meet/GrandPrixToday";
import GrandPrixWins from "../components/meet/GrandPrixWins";
import { getRaces } from "../services/scheduleQueries.js";
import { grandPrixTodayOf } from "../pure/grandPrixToday.js";
import { isRaceCancelled } from "../utils/raceCancellation.js";
import { DAYS, EDITION, FAQ, FLOW, PAST_FINALS, PRIZE_RANKING } from "../data/grandPrixFeature.js";
import { grandPrixPhase } from "../pure/grandPrixPhase.js";
import { getTodayJST } from "../utils/dateUtils";
import { useMinWidth } from "../hooks/useMinWidth";
import { getGrandPrixPageDescription, getGrandPrixPageTitle } from "../utils/pageMeta.js";
import { VENUE_SUMMARY_STATS } from "../data/venueSummaryStats.js";
import "./GrandPrixPage.css";

// グランプリの特集（/grandprix、ja 専用、BOA-1724）。年なしの永続の URL に毎年積む（seo-marketer 審査 2026-11-27）。
// 見せ方はオーナーが承認した見本2（2026-11-27）。データはこの入口で読み、図の部品には props で渡す。
// 節のページはグランプリを対象外にしている（utils/meetPageModel.js の OUT_OF_SCOPE_TITLE）ので、つなぐ先は会場ページ。
// 展開予測（AI タブ）は廃止の方針なので、つながない
const { year, venueName, venueCode } = EDITION;
const DESCRIPTION = getGrandPrixPageDescription(EDITION);
const SUMMARY_PERIOD = `${VENUE_SUMMARY_STATS.from.replaceAll("-", "/")}〜${VENUE_SUMMARY_STATS.to.replaceAll("-", "/")}`;
const VENUE_STATS = VENUE_SUMMARY_STATS.venues[String(venueCode)];
// 答えの1行は会場の要約の向き（月1回の更新で変わりうる）から組む。差がはっきりしない項目は言わない
const RATE = { higher: "高い", lower: "低い" };
const SHARE = { higher: "多い", lower: "少ない" };
const WATER_ANSWER = [
  VENUE_STATS.vsNational.course1 && `1コースの1着率は全国より${RATE[VENUE_STATS.vsNational.course1]}`,
  VENUE_STATS.vsNational.makuri && `まくりは全国より${SHARE[VENUE_STATS.vsNational.makuri]}`,
]
  .filter(Boolean)
  .join("、");
const RELATED = [
  ["/blog/sg-race-guide-2026", "2026年SGレースの日程と会場"],
  ["/blog/omura-wind-direction-guide", "大村の水面と風（風の向き別の1着率）"],
  ["/blog/sg-g1-race-strategy", "G1レースの予想のコツ（得点率と勝負駆け）"],
  ["/blog/meet-score-rate-guide", "今節の得点率の読み方（優勝戦の枠番も得点率の順）"],
];

const faqLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map(({ q, a }) => ({
    "@type": "Question",
    name: q,
    acceptedAnswer: { "@type": "Answer", text: a },
  })),
};

const External = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

function Section({ id, title, answer, children }) {
  return (
    <section className="gp-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {answer && <p className="gp-answer">{answer}</p>}
      {children}
    </section>
  );
}

/** 出場18人と獲得賞金。確定（11/29 の後）の値が入るまで棒を出さない */
function WinsSection() {
  return (
    <Section id="gp-wins-h" title="出場18人のこの1年の優勝">
      <GrandPrixWins racers={PRIZE_RANKING.racers} today={getTodayJST()} />
      <p className="gp-note">
        優勝は、節の優勝戦の1着です。龍神レーダーが取り込んだ公式のレース結果から出しています。Ｗ優勝戦の節は、2つの優勝戦のどちらの1着も優勝に入ります。プレミアムG1は G1 の札で出します。選手の名前から選手のページへ移れます。
      </p>
    </Section>
  );
}

/** PC（1200px 以上）は賞金の直後に優勝を置き、優勝の一覧を2段にする（案b、オーナー承認 2026-12-13）。それ未満は賞金だけ（優勝は推移の図の後） */
function PrizeAndWins({ wide }) {
  if (!wide) return <PrizeSection />;
  return (
    <div className="gp-pair">
      <PrizeSection />
      <WinsSection />
    </div>
  );
}

function PrizeSection() {
  return (
    <Section
      id="gp-prize-h"
      title="出場18人と獲得賞金"
      answer={PRIZE_RANKING.confirmed ? `1位は${PRIZE_RANKING.racers[0].name}。2ndから出る6人と1stから出る12人` : null}
    >
      {PRIZE_RANKING.confirmed ? (
        <>
          <PrizeBars racers={PRIZE_RANKING.racers} />
          <p className="gp-note">
            獲得賞金は<External href="https://www.boatrace-grandprix.jp/">グランプリの特設サイト</External>の
            {PRIZE_RANKING.asOf.slice(5).replace("-", "/")}現在の値です（万円未満は四捨五入）。
          </p>
        </>
      ) : (
        <p>
          出場の18人は、チャレンジカップ（11月29日まで）の後に公式から発表されます。決まりしだい、獲得賞金の図を載せます。
        </p>
      )}
    </Section>
  );
}

/** 題・日数の帯・会場ページへの導線。h1 に「結果」を入れない（全期間で固定で、開催前・開催後は今年の結果を出さないため。審査 2026-12-15） */
function PageHead({ phase, hasProgramDay }) {
  return (
    <header className="gp-head">
      <span className="gp-badge">SG</span>
      <h1>
        ボートレース グランプリ{year} 日程・番組・過去の優勝戦（{venueName} {EDITION.longDates}）
      </h1>
      {/* 番組の日目（GrandPrixToday）が出る日は、暦で数える日数の箱を重ねて出さない（順延で数が食い違うため） */}
      {!hasProgramDay && (
        <Countdown
          phase={phase}
          openLabel={EDITION.shortDates.split("〜")[0]}
        />
      )}
      <p>年間の獲得賞金の上位18人が出場する、1年の総決算の大会です。</p>
      <p className="gp-strong">
        <Link to={`/venue/${venueCode}`}>{venueName}の会場ページ（その日の出走表）→</Link>
      </p>
    </header>
  );
}

// 賞金の順の18人の名前（1〜6位が2ndから）。2nd のカードの組の札に使う（今日のレースの応答に登録番号が無い）
const PRIZE_NAMES = PRIZE_RANKING.racers.map((r) => r.name);

/** 開催中（暦の上）だけ今日の番組を取る。何日目かは番組の series_day で決める（grandPrixTodayOf） */
function useGrandPrixToday(during) {
  const [state, setState] = useState({ today: null, failed: false });
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!during) return undefined;
    let cancelled = false;
    getRaces()
      .then((res) => {
        if (!cancelled) setState({ today: grandPrixTodayOf(res?.data, venueCode, PRIZE_NAMES, isRaceCancelled), failed: false });
      })
      .catch((err) => {
        console.error("今日のグランプリの番組の取得に失敗", err?.message ?? String(err));
        if (!cancelled) setState({ today: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [during, reload]);
  return { ...state, retry: () => setReload((n) => n + 1) };
}

export default function GrandPrixPage() {
  // 賞金の表の数字が右端まで届くので、右下のご意見ボタンは読み終えた所だけに出す（SiteFeedback.css の site-fb-quiet）
  useEffect(() => {
    document.body.classList.add("site-fb-quiet");
    return () => document.body.classList.remove("site-fb-quiet");
  }, []);
  const phase = grandPrixPhase(getTodayJST(), EDITION);
  const gpToday = useGrandPrixToday(phase.phase === "during");
  const wide = useMinWidth(1200);
  return (
    <>
      {/* 開催中は日ごとの題名（今日の番組の日目から）。それ以外は特集の題名 */}
      <title>{getGrandPrixPageTitle(EDITION, gpToday.today).title}</title>
      <meta name="description" content={DESCRIPTION} />
      <link rel="canonical" href="https://www.boat-ai.jp/grandprix" />
      <script type="application/ld+json">{JSON.stringify(faqLd)}</script>
      <Header />
      <main className="gp-page">
        <Breadcrumb
          items={[
            { name: "ホーム", url: "/" },
            { name: "グランプリ特集", url: "/grandprix" },
          ]}
        />
        <PageHead phase={phase} hasProgramDay={gpToday.today !== null} />
        <GrandPrixToday
          today={gpToday.today}
          days={DAYS}
          venueCode={venueCode}
          failed={gpToday.failed}
          onRetry={gpToday.retry}
        />
        <PrizeAndWins wide={wide} />
        <Section id="gp-trend-h" title="出場18人の期ごとの成績">
          <GrandPrixPeriodTrend racers={PRIZE_RANKING.racers} asOf={EDITION.startDate} />
        </Section>
        {!wide && <WinsSection />}
        <Section id="gp-flow-h" title="勝ち上がり" answer="18人から、6日間で優勝戦の6人にしぼられる">
          <AdvanceFlow stages={FLOW} />
          <p className="gp-note">
            出典は大村の特設サイトの<External href={EDITION.roadToFinalUrl}>グランプリの勝ち上がりチャート</External>です。
          </p>
        </Section>
        <Section id="gp-water-h" title={`${venueName}の水面`} answer={WATER_ANSWER || null}>
          <VenueVsNational
            venue={VENUE_STATS}
            national={VENUE_SUMMARY_STATS.national}
            period={SUMMARY_PERIOD}
            venueName={venueName}
          />
          <p className="gp-note">
            決まり手は全レースのうちの割合で、1コースの1着率とは別の数字です。{venueName}は海水の水面で干満差があり、通年ナイターの会場です。
          </p>
        </Section>
        <Section id="gp-past-h" title="過去の優勝戦">
          <PastFinalCards finals={PAST_FINALS} />
          <p className="gp-note">
            2021〜2023年はグランプリの特設サイト、2024・2025年は公式のレース結果で確かめた値です。2024・2025年は公式の結果に進入の列が無いため、枠番だけを載せています。
          </p>
        </Section>
        <Section id="gp-days-h" title="日程（6日間）">
          <ol className="gp-days">
            {DAYS.map((d) => (
              <li key={d.date}>
                <span className="gp-strong">{d.date}</span>
                <span className="gp-sub">{d.label}</span>
                <span>{d.stage}</span>
                <span className="gp-sub gp-day-body">{d.body}</span>
              </li>
            ))}
          </ol>
        </Section>
        <Section id="gp-faq-h" title="よくある質問">
          {FAQ.map(({ q, a }) => (
            <div key={q} className="gp-faq">
              <h3>{q}</h3>
              <p>{a}</p>
            </div>
          ))}
        </Section>
        <Section id="gp-links-h" title="あわせて読む">
          <ul className="gp-links">
            {RELATED.map(([to, label]) => (
              <li key={to}>
                <Link to={to}>{label}</Link>
              </li>
            ))}
          </ul>
        </Section>
        <Section id="gp-caution-h" title="ご注意">
          <p className="gp-note gp-disclaimer">
            日程は<External href={EDITION.scheduleUrl}>BOAT RACE公式のグレードレース日程</External>
            （2026年11月27日に確認）によります。順延・中止で変わることがあるため、当日の開催は公式サイトで確認してください。龍神レーダーのAIの予想とデータは参考の情報で、結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。
          </p>
        </Section>
      </main>
    </>
  );
}
