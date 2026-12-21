import { useTranslation } from "react-i18next";
import MeetRankingTable from "./MeetRankingTable";
import MeetQualifiersSection from "./MeetQualifiersSection";
import { getTodayJST } from "../../utils/dateUtils";
import {
  buildMeetRanking,
  listAbsentOnlyRacers,
  SEMIFINAL_DEFAULT_SLOTS,
  readOfficialPenalty,
} from "../../pure/seriesPoints.js";
import { pickShobugake } from "../../utils/meetPageModel";
import "../../pages/MeetPage.css";

const CONFIRMED_STATES = ["prelimDone", "semifinalDay", "finalDay", "finished"];

/** 順位の対象外の選手（途中帰郷・賞典除外・今節F と、今節の走が全て欠場の選手） */
function buildExcluded(ranking, board) {
  // 順位の対象外: 途中帰郷・賞典除外・今節F（`buildMeetRanking` の withdrawn）と、
  // 今節の走が全て欠場で得点率が出ない選手（ランキングに載らないので足す。BOA-504）
  const rankedIds = new Set(ranking.map((r) => r.racerId));
  return [
    ...ranking
      .filter((r) => r.withdrawn)
      .map((r) => ({
        racerId: r.racerId,
        playerName: r.playerName,
        finishes: r.finishes,
        reason: r.excludedReason ?? "withdrawn",
      })),
    ...listAbsentOnlyRacers(board)
      .filter((r) => !rankedIds.has(r.racerId))
      .map((r) => ({ ...r, reason: "absent" })),
  ];
}

/** 準優の目安（ボーダー）。まだ1走もしていない選手がいる間は null */
function pickBorder(rows, slots, notYetStarted) {
  return notYetStarted > 0 ? null : (rows[slots - 1]?.rate ?? null);
}

const buildClassByRacer = (board) =>
  Object.fromEntries(
    Object.entries(board?.pretestByRacer ?? {}).map(([id, p]) => [
      id,
      p?.racer_class ?? "",
    ]),
  );

const buildPenaltyByRacer = (board) =>
  Object.fromEntries(
    Object.entries(board?.officialByRacer ?? {})
      .map(([id, o]) => [id, readOfficialPenalty(o?.penalty_points ?? 0).deduct])
      .filter(([, p]) => p > 0),
  );

/**
 * 表ごとの board。SG と G2 の併催の節は開催ごとに、母集団・枠数・予選の終わり・まだ走っていない
 * 選手を差し替える（公式の得点率一覧と同じく2表。G3 の点検 V-61）。そうでなければ節全体の1表
 */
function seriesViewsOf(board) {
  if (!board?.seriesBoards) return [{ key: null, goal: "semifinal", board }];
  return board.seriesBoards.map(({ key, goal, racerIds, slots, prelimEndRaceId }) => ({
    key,
    goal,
    // prettier-ignore
    board: { ...board, seriesRacerIds: racerIds, semifinalSlots: slots, prelimEndRaceId,
      notYetStartedRacerIds: (board.notYetStartedRacerIds ?? []).filter((id) => racerIds.includes(id)) },
  }));
}

/** 順位表まわりの値（board から導く。副作用なし） */
function buildMeetBodyModel(page, view) {
  const board = view.board;
  const ranking = buildMeetRanking(board);
  const rows = ranking.filter((r) => !r.withdrawn);
  const excluded = buildExcluded(ranking, board);
  const slots = board?.semifinalSlots ?? SEMIFINAL_DEFAULT_SLOTS;
  const confirmed = CONFIRMED_STATES.includes(page.state);
  // まだ1走もしていない選手がいる間（ふつうは初日の途中）は、順位の対象がそろって
  // おらず目安が意味を持たないので伏せる（今節タブと同じ、BOA-690）。予選後は出す
  const notYetStarted = confirmed
    ? 0
    : (board?.notYetStartedRacerIds ?? []).length;
  const border = pickBorder(rows, slots, notYetStarted);
  const showRemaining = page.state === "prelimFinalDay";
  const remainingRuns = board?.remainingPrelimRunsByRacer ?? {};
  const remainingMax = board?.remainingPrelimMaxPointsByRacer ?? {};
  const shobugake = showRemaining
    ? pickShobugake(rows, border, slots, remainingRuns, remainingMax)
    : new Set();
  const classByRacer = buildClassByRacer(board);
  return {
    view,
    board,
    rows,
    excluded,
    slots,
    confirmed,
    notYetStarted,
    border,
    showRemaining,
    remainingRuns,
    remainingMax,
    shobugake,
    classByRacer,
  };
}

/** 順位表（または「まだ得点率が無い」の案内） */
function MeetRankingBlock({ page, m }) {
  const { t } = useTranslation();
  const {
    board,
    rows,
    excluded,
    slots,
    confirmed,
    border,
    showRemaining,
    remainingRuns,
    remainingMax,
    shobugake,
    classByRacer,
  } = m;
  // 初日の最初のレースの結果が出るまでは、得点率の付いた選手がいない。
  // 見出しだけの空の表と「全0人」を出さず、開幕前と同じ案内にする
  return rows.length === 0 && excluded.length === 0 ? (
    <p className="meet-page__message meet-page__no-rate">
      {t("meetPage.noRateYet")}
    </p>
  ) : (
    <MeetRankingTable
      rows={rows}
      excluded={excluded}
      slots={slots}
      border={border}
      confirmed={confirmed}
      showRemaining={showRemaining}
      remainingRuns={remainingRuns}
      remainingMax={remainingMax}
      shobugake={shobugake}
      classByRacer={classByRacer}
      officialAsOfDay={page.officialAsOfDay ?? null}
      officialAsOfIsToday={page.officialAsOfIsToday ?? false}
      officialLink={`https://www.boatrace.jp/owpc/pc/race/pointrank?jcd=${String(page.venueCode).padStart(2, "0")}&hd=${getTodayJST().replaceAll("-", "")}`}
      penaltyByRacer={buildPenaltyByRacer(board)}
      seriesKey={m.view.key}
      goal={m.view.goal}
    />
  );
}

/** 予選中〜節終了のランキングと勝ち上がり */
export default function MeetBody({ page }) {
  const { t } = useTranslation();
  const models = seriesViewsOf(page.board).map((v) => buildMeetBodyModel(page, v));
  const sum = (f) => models.reduce((n, m) => n + f(m), 0);
  const [rowCount, notYetStarted] = [sum((m) => m.rows.length), sum((m) => m.notYetStarted)];
  const { confirmed } = models[0];

  return (
    <div className="meet-page__body">
      <div className="meet-page__main">
        {notYetStarted > 0 && rowCount > 0 && (
          <p className="meet-page__note">
            {t("meetPage.borderPending", { count: notYetStarted })}
          </p>
        )}
        {page.state === "prelim" && rowCount > 0 && (
          <p className="meet-page__note">{t("meetPage.shobugakePending")}</p>
        )}
        {models.length > 1 && (
          <>
            <div className="meet-ranking__head">
              <h2>{t("meetPage.rankingTitle")}</h2>
            </div>
            <p className="meet-page__note">{t("meetPage.jointNote")}</p>
          </>
        )}
        {models.map((m) => (
          <MeetRankingBlock key={m.view.key ?? "all"} page={page} m={m} />
        ))}
        <p className="meet-page__source">
          {t(confirmed ? "meetPage.sourceConfirmed" : "meetPage.source")}
        </p>
      </div>
      <aside className="meet-page__side">
        <MeetQualifiersSection qualifiers={page.qualifiers} />
      </aside>
    </div>
  );
}
