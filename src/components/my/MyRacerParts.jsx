/**
 * /my の今日のボードの選手の部品6つ（params に racerId。候補 A1〜A6、docs/design/my-dashboard/）。
 * 選手ページの部品を、写しを作らず props か自前の取得のまま使う。誰の成績かは名前（取れなければ登録番号）で頭に出す。
 * 空の見せ方: 今日走らない・今期の順位が出せない・データ無しは、失敗と見分けて1行の文で言う。失敗は InlineFetchError。
 * 登録（card id・訳・足す板）は次の PR。文は ja 専用（登録の PR で訳のキーへ移す）
 */
import { useEffect, useState } from "react";
import InlineFetchError from "../InlineFetchError";
import RacerRankSection from "../racer/RacerRankSection";
import RacerMeetStanding from "../racer/RacerMeetStanding";
import RacerNewsList from "../racer/RacerNewsList";
import RecentRunsTable from "../race/RecentRunsTable";
import { WinRateChart, FormCard } from "../racer/RacerPerformanceCards";
import { winRateStepsData } from "../racer/RacerOfficialStatsLogic";
import { getAllRacersLite, getRacerFormSummary } from "../../services/racerQueries.js";
import { getRacerTodayRuns } from "../../services/racerQueries6.js";
import { getTodayJST } from "../../utils/dateUtils";
import { getRacerScopedRaceStats } from "../../services/racerQueries2.js";
import { getRacerAllPeriodStats, getRacerPageData } from "../../services/racerQueries5.js";
import { getRecentRaces } from "../../pure/basicInfoStats.js";
import { filterFreshNews, todayJstKey } from "../../pure/racerNewsDate.js";
import "../racer/RacerPerformanceStats.css";
import "./MyRacerParts.css";

const RECENT = 10;

/** 取りを1回して { status: loading|ready|failed, data, retry } を返す（racerId が変われば取り直す） */
function useLoad(load, racerId) {
  const [state, setState] = useState({ key: null, status: "loading", data: null });
  const [attempt, setAttempt] = useState(0);
  const key = `${racerId}:${attempt}`;
  useEffect(() => {
    let alive = true;
    load(racerId).then(
      (data) => alive && setState({ key, status: "ready", data }),
      (error) => {
        console.error("マイボードの選手の部品の取得に失敗:", error);
        if (alive) setState({ key, status: "failed", data: null });
      },
    );
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = state.key === key ? state : { status: "loading", data: null };
  return { ...current, retry: () => setAttempt((n) => n + 1) };
}

const nameOf = async (racerId) => {
  const racers = await getAllRacersLite();
  return racers.find((r) => r.racer_id === racerId)?.name?.replace(/[\s\u3000]+/g, " ") ?? null;
};

/** 誰の部品か。名前の取得に失敗しても登録番号で主語を残す */
function Who({ racerId }) {
  const { data } = useLoad(nameOf, racerId);
  return (
    <p className="my-racer-part__who" translate="no">
      {data ? `${data}（${racerId}）` : `登録番号 ${racerId}`}
    </p>
  );
}

const Zero = ({ text }) => <p className="my-part-zero">{text}</p>;

function Body({ status, retry, zero, children }) {
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  return zero ? <Zero text={zero} /> : children;
}

/** 部品の枠: 主語の行＋中身 */
function Frame({ racerId, ...body }) {
  return (
    <div className="my-racer-part" data-testid="my-racer-part">
      <Who racerId={racerId} />
      <Body {...body} />
    </div>
  );
}

/** 元の部品が自分で取り、出せないときは何も描かない物（順位・今節）。何も描かなければ隣の1行を出す（CSS の :empty） */
function SelfLoading({ racerId, zero, children }) {
  return (
    <div className="my-racer-part" data-testid="my-racer-part">
      <Who racerId={racerId} />
      <div className="my-racer-slot">{children}</div>
      <p className="my-part-zero my-racer-slot__zero">{zero}</p>
    </div>
  );
}

/** A1 全選手の中の順位 */
export function MyRacerRankPart({ params }) {
  const racerId = params?.racerId;
  return (
    <SelfLoading racerId={racerId} zero="この期の成績がまだ無いか、順位を出せるだけの出走（30走以上）に届いていないので、順位は出していません。">
      <RacerRankSection key={racerId} racerId={racerId} racerName={null} />
    </SelfLoading>
  );
}

/** A2 今節の得点率の中の位置（今日走る選手だけ）。走るかは先に確かめ、走るなら元の部品（自分で取る）に渡す */
export function MyRacerMeetStandingPart({ params }) {
  const racerId = params?.racerId;
  const runs = useLoad((id) => getRacerTodayRuns(id, getTodayJST()), racerId);
  if (runs.status === "ready" && runs.data.length > 0) {
    return (
      <SelfLoading racerId={racerId} zero="今節の順位はまだ出せません（節の得点が出そろっていません）。">
        <RacerMeetStanding racerId={racerId} />
      </SelfLoading>
    );
  }
  return (
    <Frame racerId={racerId} status={runs.status} retry={runs.retry} zero="今日は出走がありません。次の出走は選手ページで見られます。" />
  );
}

/** A3 期別の推移（勝率・1着率・2連対率・3連対率・平均ST の切り替えは元の図が持つ） */
export function MyRacerPeriodTrendPart({ params }) {
  const racerId = params?.racerId;
  const { status, data, retry } = useLoad(getRacerAllPeriodStats, racerId);
  const steps = status === "ready" ? winRateStepsData(data) : null;
  const none = steps && steps.chartData.length === 0;
  return (
    <Frame racerId={racerId} status={status} retry={retry} zero={none ? "公式の期別成績が2期以上そろっていないので、推移は出せません。" : null}>
      {steps && <WinRateChart steps={steps} racerId={racerId} />}
    </Frame>
  );
}

const recentRuns = async (racerId) => {
  const records = await getRacerScopedRaceStats(racerId);
  const sorted = [...records].sort((a, b) => a.raceId.localeCompare(b.raceId));
  return getRecentRaces(sorted, RECENT).reverse(); // 表は新しい順（選手ページのレース一覧と同じ向き）
};

/** A4 直近10走（着順・進入・ST） */
export function MyRacerRecentRunsPart({ params }) {
  const racerId = params?.racerId;
  const { status, data, retry } = useLoad(recentRuns, racerId);
  const none = status === "ready" && data.length === 0;
  return (
    <Frame racerId={racerId} status={status} retry={retry} zero={none ? "出走の記録がまだありません。" : null}>
      <RecentRunsTable rows={data ?? []} />
    </Frame>
  );
}

/** A5 調子（全国勝率の約90日前との差） */
export function MyRacerFormPart({ params }) {
  const racerId = params?.racerId;
  const { status, data, retry } = useLoad(getRacerFormSummary, racerId);
  const none = status === "ready" && !data;
  return (
    <Frame racerId={racerId} status={status} retry={retry} zero={none ? "全国勝率の記録がまだありません。" : null}>
      <div className="racer-stat-cards-grid my-racer-form">{data && <FormCard formSummary={data} />}</div>
    </Frame>
  );
}

const freshNews = async (racerId) => filterFreshNews((await getRacerPageData(racerId)).news, todayJstKey());

/** A6 近況ニュース（出典リンクつきの要約だけ・掲載から90日まで） */
export function MyRacerNewsPart({ params }) {
  const racerId = params?.racerId;
  const { status, data, retry } = useLoad(freshNews, racerId);
  const none = status === "ready" && data.length === 0;
  return (
    <Frame racerId={racerId} status={status} retry={retry} zero={none ? "当サイトが載せている記事（掲載から90日まで）はありません。" : null}>
      <RacerNewsList news={data ?? []} />
    </Frame>
  );
}
