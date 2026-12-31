import { useTodayCourse } from "../../hooks/useExhibitionCourseRows.js";
import { todayCourseOf } from "../../pure/exhibitionCourse.js";
import { recordsBeforeRace } from "../../pure/basicInfoStats.js";
import BoatBadge from "./BoatBadge";
import TermHintButton from "./TermHintButton";
import SixBoatCourseTable, { SixBoatCourseNotesPc } from "./SixBoatCourseTable";
import CourseKimariteCard from "./CourseKimariteCard";
import RaceStConsiderationCard from "./RaceStConsiderationCard";
import WakuRecentRunsSixBoats from "./WakuRecentRunsSixBoats";
import { deriveCellView, periodAnchorOf } from "./RaceWakuInfoTabData";
import { BoatChipRow, LowerCards } from "./RaceWakuInfoTabCards";
import { CourseGridCard } from "./RaceWakuInfoTabGrid";
import "./RaceWakuInfoTabPc.css";
import FlyingRowsMissing, { FlyingRowsOff } from "./FlyingRowsMissing";

// 表示中のレースより前の走だけを使う（BOA-603）。過去のレースを開いたとき、
// そのレース自身と後日の走がコース別成績・直近走の帯・ST考察に入り、結果を
// 知った状態の数字になっていた
function recordsBeforeEachRace(scopedByRacer, raceId) {
  return Object.fromEntries(
    Object.entries(scopedByRacer).map(([id, records]) => [
      id,
      recordsBeforeRace(records, raceId),
    ]),
  );
}

// 選んだ選手のコース別成績（PC は右の列のカード。見出しは PC だけ出す）
function DetailCard({ t, players, selectedPlayer, onFocusBoat, children }) {
  return (
    <section className="rwit-detail">
      <h3 className="rwit-detail-title">
        <BoatBadge n={selectedPlayer.number} size="sm" />
        <span translate="no">{selectedPlayer.name?.replace(/\s+/g, "")}</span>
        {t("wakuInfo.detailTitle")}
      </h3>
      <p className="rwit-note">
        {t("wakuInfo.note")}
        {/* 操作の案内と今期・前の期の区切りは「?」へ（オーナー 2026-12-15。期間の骨子は上に残す） */}
        <TermHintButton
          termKey="wakuInfoNote"
          explanation={t("wakuInfo.noteMore")}
        />
      </p>
      <BoatChipRow
        t={t}
        players={players}
        selectedNumber={selectedPlayer.number}
        onFocusBoat={onFocusBoat}
      />
      {children}
    </section>
  );
}

// 2列の下のカード。6艇の枠のコースでの直近10走（R-33。1艇ずつ押す帯を6艇並べて比べる）と ST考察
function MiddleCards({
  raceId,
  players,
  scopedBefore,
  venueCode,
  periodAnchor,
  baseline,
  flyingRowByBoat,
  currentMeetFlyingBoats,
  maintenanceRows,
}) {
  return (
    <>
      <CourseKimariteCard
        raceId={raceId}
        players={players}
        recordsByRacer={scopedBefore}
        maintenanceRows={maintenanceRows}
      />
      <WakuRecentRunsSixBoats
        players={players}
        scopedBefore={scopedBefore}
        venueCode={venueCode}
        periodAnchor={periodAnchor}
      />
      {/* ST考察（FR-1）。6艇分を並べるため選択中の選手に依存しない。
          展示進入が出ていればそのコース、出る前は枠なり進入を想定して艇番をコースとして使う
          （日和のST考察も1号艇の抜出率が「-」であることからコース別＝枠なり進入想定の集計と
          判断した。spec.md FR-1）。展示の後も艇番のままで、思考アシストと食い違っていた */}
      <RaceStConsiderationCard
        players={players}
        scopedByRacer={scopedBefore}
        baseline={baseline}
        entryCourseOf={(p) => todayCourseOf(maintenanceRows, p.number).course}
        flyingRowByBoat={flyingRowByBoat}
        currentMeetFlyingBoats={currentMeetFlyingBoats}
        titleAside={<FlyingRowsMissing raceId={raceId} />}
        gradeAside={<FlyingRowsOff raceId={raceId} />}
      />
    </>
  );
}

// hooks を呼び終えた後の描画。props は RaceWakuInfoTab が集めた値
export default function RaceWakuInfoTabBody({
  t,
  venueCode,
  raceId,
  onFocusBoat,
  sixBoatPeriod,
  onSixBoatPeriodChange,
  sortedPlayers,
  selectedBoat,
  selectedPlayer,
  scopedByRacer,
  openCell,
  toggleCell,
  fold,
  sixBoatStats,
  flyingRowByBoat,
  currentMeetFlyingBoats,
  venueData,
}) {
  const { baseline, nigeRows } = venueData;
  const scopedBefore = recordsBeforeEachRace(scopedByRacer, raceId);
  const scopedRecords = selectedPlayer?.racerId
    ? scopedBefore[selectedPlayer.racerId]
    : null;
  const periodAnchor = periodAnchorOf(raceId);
  // 展示進入が出たら、ST考察・本日の想定コースは艇番でなくそのコースで見る
  const { maintenanceRows, course } = useTodayCourse(raceId, selectedPlayer);
  const view = deriveCellView({
    scopedRecords,
    venueCode,
    metric: fold.metric,
    periodAnchor,
    todayCourse: course.todayCourse,
    openCell,
    t,
  });

  return (
    <div className="race-waku-info-tab">
      {/* PC（1200px 以上）は6艇表（左）と選んだ選手のコース別成績（右）の2列。
          1199px 以下は囲みが無いのと同じで、今の縦並び（オーナー承認 2026-11-25） */}
      <div className="rwit-top">
        <SixBoatCourseTable
          stats={sixBoatStats}
          players={sortedPlayers}
          venueCode={venueCode}
          scopedBefore={scopedBefore}
          periodAnchor={periodAnchor}
          period={sixBoatPeriod}
          onPeriodChange={onSixBoatPeriodChange}
          focusedBoat={selectedBoat}
          onFocusBoat={onFocusBoat}
        />
        <DetailCard
          t={t}
          players={sortedPlayers}
          selectedPlayer={selectedPlayer}
          onFocusBoat={onFocusBoat}
        >
          <CourseGridCard
            t={t}
            raceDate={raceId?.slice(0, 10)}
            scopedRecords={scopedRecords}
            sixBoatStats={sixBoatStats}
            selectedNumber={selectedPlayer.number}
            {...course}
            view={view}
            openCell={openCell}
            toggleCell={toggleCell}
            {...fold}
          />
        </DetailCard>
      </div>
      <SixBoatCourseNotesPc period={sixBoatPeriod} />

      <MiddleCards
        raceId={raceId}
        players={sortedPlayers}
        scopedBefore={scopedBefore}
        venueCode={venueCode}
        periodAnchor={periodAnchor}
        baseline={baseline}
        flyingRowByBoat={flyingRowByBoat}
        currentMeetFlyingBoats={currentMeetFlyingBoats}
        maintenanceRows={maintenanceRows}
      />

      <div className="rwit-lower">
        <LowerCards
          raceId={raceId}
          players={sortedPlayers}
          scopedBefore={scopedBefore}
          periodAnchor={periodAnchor}
          sixBoatPeriod={sixBoatPeriod}
          nigeRows={nigeRows}
        />
      </div>
    </div>
  );
}
