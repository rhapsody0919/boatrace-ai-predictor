// i18n-allow-file: /races は ja 専用のページ（TRANSLATED_PATHS に無い）で、そこだけで描く
import { Link } from "react-router-dom";
import Header from "../components/Header";
import DateResultsList from "../components/race/DateResultsList";
import { useDatePredictions, FETCH_FAILED_ERROR } from "../hooks/useDatePredictions";
import { splitJstDate } from "../pure/jstDate.js";
import Breadcrumb from "../components/Breadcrumb";
import LoadingScreen from "../components/LoadingScreen";
import { useRaceHistoryData } from "./RaceHistoryData";
import { MonthGroup } from "./RaceHistoryMonthGroup";
import { venueChipsOf } from "./RaceHistoryLogic";
import DataFetchError from "../components/DataFetchError";
import { getRacesIndexMeta } from "../pure/pageHead.js";
import "./RaceHistory.css";

/**
 * 最初の画面（昨日の全場の結果）。場へのチップ・全場の結果・配当（DateResultsList を /races/:date と共有）。
 * 昨日に結果が無い日（取り込み前・全場休み）は直近の結果のある日に切り替わり、見出しもその日の名前に変わる。
 */
const dayLabel = (date) => {
  const { month, day } = splitJstDate(date);
  return `${month}月${day}日`;
};

function ResultDateBadge({ date, isYesterday, races }) {
  const { weekday } = splitJstDate(date);
  const venues = venueChipsOf(races).length;
  return (
    <p className="race-history-sub">
      {isYesterday ? "昨日" : "結果のある直近の日"} {dayLabel(date)}（{weekday}）
      {venues > 0 && (
        <>
          ｜開催 {venues}場・<span className="race-history-nowrap">{races.length} レース</span>
        </>
      )}
    </p>
  );
}

function RaceHistoryYesterday({ date, isYesterday }) {
  const { races, loading, error } = useDatePredictions(date);
  const label = isYesterday ? "昨日" : "結果のある直近の日";
  const chips = venueChipsOf(races);
  const hasResult = races.some((r) => r.result?.finished);

  let body;
  if (loading) {
    body = <p className="race-history-status">レース結果を読み込み中...</p>;
  } else if (error === FETCH_FAILED_ERROR) {
    body = <DataFetchError />;
  } else if (error || races.length === 0) {
    body = (
      <p className="race-history-status">
        {label}（{dayLabel(date)}）は開催がありませんでした。結果のある日は、下の日付から選べます。
      </p>
    );
  } else {
    body = (
      <>
        <h2 className="race-history-h2">場から探す</h2>
        <div className="race-history-chips">
          {chips.map((v) => (
            <a key={v.venueCode} className="race-history-chip" href={`#venue-${v.venueCode}`}>
              {v.venueName}
            </a>
          ))}
          <a className="race-history-chip race-history-chip--alt" href="#dates">
            前の日を選ぶ ↓
          </a>
        </div>
        {hasResult ? (
          <DateResultsList races={races} date={date} heading={`${label}（${dayLabel(date)}）の全場のレース結果・配当`} />
        ) : (
          <p className="race-history-status">
            {label}の結果は反映中です。反映されたレースから順に表示します。
          </p>
        )}
        <p className="race-history-more">
          <Link to={`/races/${date}`}>{dayLabel(date)}の場ごとの画面へ →</Link>
        </p>
      </>
    );
  }
  return (
    <section className="race-history-yesterday" aria-label={`${label}の結果`}>
      {!loading && !error && races.length > 0 && (
        <ResultDateBadge date={date} isYesterday={isYesterday} races={races} />
      )}
      {body}
    </section>
  );
}

function RaceHistory() {
  const { groupedDates, loading, error, resultDate, expandedMonths, toggleMonth } =
    useRaceHistoryData();
  // title・description は生の HTML の head と同じ関数で組む（昨日の語を受ける）
  const meta = getRacesIndexMeta();

  // Breadcrumb は {name, url} を読む。以前は {label, path} で渡していて、画面のパンくずが空になり、
  // BreadcrumbList の JSON-LD も item が ".../undefined" になっていた（集客レーン、2026-10-02）
  const breadcrumbItems = [
    { name: "ホーム", url: "/" },
    { name: "過去のレース結果", url: "/races" },
  ];

  // BOA-822（task 25・screens S-6）: 展開予測の的中率を外し、開催日ごとのレース一覧への入口にする
  return (
    <>
      <title>{meta.title}</title>
      <meta name="description" content={meta.description} />
      <link rel="canonical" href={meta.canonical} />

      <Header />

      <div className="race-history-page">
        <Breadcrumb items={breadcrumbItems} />

        <div className="race-history-container">
          <header className="page-header race-history-header">
            <h1>📅 過去のレース結果</h1>
            <p className="page-description">
              全場の3連単・払戻金・決まり手。過去のレースは開催日ごとに確認できます。
            </p>
          </header>

          {/* 昨日の全場の結果（昨日に結果が無い日は直近の開催日）。一覧が取れるまで、どの日かが決まらないので待つ */}
          {resultDate && <RaceHistoryYesterday date={resultDate.date} isYesterday={resultDate.isYesterday} />}

          {/* 月別日付一覧 */}
          <div className="dates-section" id="dates">
            <h2 className="race-history-h2">日付から探す（過去90日）</h2>
            {loading ? (
              <LoadingScreen
                title="過去のレース結果を読み込み中..."
                description="過去90日分のデータを確認しています"
              />
            ) : error ? (
              <DataFetchError />
            ) : Object.keys(groupedDates).length === 0 ? (
              <div className="no-data">
                <p>利用可能なデータがありません</p>
              </div>
            ) : (
              <div className="month-groups">
                {Object.keys(groupedDates)
                  .sort()
                  .reverse()
                  .map((yearMonth) => (
                    <MonthGroup
                      key={yearMonth}
                      dates={groupedDates[yearMonth]}
                      isExpanded={expandedMonths[yearMonth]}
                      onToggle={() => toggleMonth(yearMonth)}
                    />
                  ))}
              </div>
            )}
          </div>

          <p className="race-history-note">
            レース結果は BOATRACE 公式サイトの公開データから取得しています。正式な結果・払戻金は公式サイトでご確認ください。
            結果は過去のレースの記録で、今後の結果を保証するものではありません。投票は日本国内に住む20歳以上の方だけができます。
          </p>
        </div>
      </div>
    </>
  );
}

export default RaceHistory;
