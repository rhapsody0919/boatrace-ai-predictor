import { Link } from "react-router-dom";
import BoatBadge from "../race/BoatBadge";
import InlineFetchError from "../InlineFetchError";

/**
 * グランプリの開催中の頭（オーナー承認のモック 2026-12-04）: 日の札・今日の第11R・第12R のカード・明日の案内。
 * 材料は grandPrixTodayOf の結果（today）と日程（days）を props で受ける。予想は出さない（公式の番組と結果だけ）
 * @param {{today: object|null, days: object[], venueCode: number, failed?: boolean, onRetry?: () => void}} props
 */
export default function GrandPrixToday({ today, days, venueCode, failed = false, onRetry }) {
  if (failed) return <InlineFetchError message="今日のグランプリの番組を取れませんでした" onRetry={onRetry} />;
  if (!today) return null;
  const day = days[today.day - 1];
  // 全レースが中止・順延の日は次の開催日を出さない（順延なら次は同じ日目のやり直し）
  const allStopped = today.races.length > 0 && today.races.every((r) => r.result?.cancelled);
  const next = allStopped ? null : days[today.day];
  return (
    <>
      <div className="gp-today-day" data-testid="gp-today-day">
        <p className="gp-today-day-num">
          {day?.label ?? `${today.day}日目`}
          <span>{today.stage}</span>
        </p>
        {day?.body && <p>{day.body}</p>}
      </div>
      <section className="gp-section" aria-labelledby="gp-today-h">
        <h2 id="gp-today-h">今日のグランプリ</h2>
        {today.races.length === 0 && (
          <p>
            今日のグランプリのレースの番組を、公式からまだ取得できていません。
            <a href={`https://www.boatrace.jp/owpc/pc/race/raceindex?jcd=${venueCode}`} target="_blank" rel="noopener noreferrer">
              公式の番組を見る →
            </a>
          </p>
        )}
        {today.races.map((r) => (
          <RaceCard key={r.raceNumber} race={r} />
        ))}
      </section>
      <div className="gp-today-next">
        {next && (
          <p>
            {/* 「明日」・日付は出さない。順延で暦とずれるため（日目は番組から取っている） */}
            <span className="gp-strong">次の開催日（{next.label}）</span>{" "}
            {next.stage}。{next.body}
          </p>
        )}
        <p className="gp-note">
          番組と結果は公式の発表のとおりに出しています。予想ではありません。結果を保証するものではありません。
        </p>
      </div>
    </>
  );
}

function RaceCard({ race }) {
  return (
    <div className="gp-card gp-today-race" data-testid="gp-today-race">
      <p className="gp-today-race-top">
        <span className="gp-strong">
          第{race.raceNumber}R {race.name}
        </span>
        {/* 終わった・中止のレースは締切を出さない（結果の行で分かるように） */}
        {race.startTime && !race.result && <span className="gp-sub">締切予定 {race.startTime}</span>}
      </p>
      <table className="gp-today-entries">
        <tbody>
          {race.entries.map((e) => (
            <tr key={e.number}>
              <td>
                <BoatBadge n={e.number} size="sm" />
              </td>
              <td translate="no">{e.name}</td>
              <td>{e.grade}</td>
              <td>{e.winRate && `全国勝率 ${e.winRate}`}</td>
              <td>{e.group && <span className="gp-today-group">{e.group}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Link to={`/race/${race.raceId}`} className="gp-strong">
        出走表とデータを見る →
      </Link>
      {race.result && (
        <p className="gp-today-result" data-testid="gp-today-result">
          {race.result.cancelled
            ? "中止・順延（開催は公式で確かめてください）"
            : `結果 1着 ${race.result.winnerLane}号艇${race.result.winnerName ? ` ${race.result.winnerName}` : ""}`}
        </p>
      )}
    </div>
  );
}
