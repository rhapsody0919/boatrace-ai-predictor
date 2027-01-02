import { useDigestResults } from "../../hooks/useDigestResults";
import { getNowHHMMJST } from "../../utils/dateUtils";
import { judgeDigestRow, resultOf, tallyJudged } from "../../pure/digestResultJudge.js";
import { readInCautionNotes, withLiveRaces } from "../../pure/todayInCautionNotes.js";
import { withLiveStartTime } from "../../pure/todayLiveRaces.js";
import DigestResultLine from "./DigestResultLine";

/** イン崩れ注意度の対象レース。形の不正は欄の側が失敗として出すので、ここでは対象なしにするだけ（RangeError だけ） */
function cautionRaces(day) {
  try {
    return readInCautionNotes(day?.notes)?.races ?? [];
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return [];
  }
}

/** 紹介のレースの今の値に、今日の全レースの中止と race_id を足す（todayLive が無ければそのまま） */
const mergeLive = (shown, todayLive) =>
  todayLive
    ? { ...shown, cancelledRaceIds: new Set([...shown.cancelledRaceIds, ...todayLive.cancelledRaceIds]), raceIds: todayLive.raceIds }
    : shown;

/** 選手の節の行に f を当てる */
const mapLists = ({ sections, nigashiList, nigashiCourse3 }, f) => ({
  sections: { ...sections, nige: sections.nige?.map(f), makuri: sections.makuri?.map(f) },
  nigashiList: nigashiList.map(f),
  nigashiCourse3: nigashiCourse3.map(f),
});

/**
 * 紹介の行に添える結果（design.md §3）。結果は朝の保存の行とは別に引き、紹介の行（race_id）だけを対象にする。
 * 取得の失敗は「結果なし」にせず、失敗として出す。過去日は確定済みなので結果待ちが残らず、引き直しも止まる。
 * todayLive は今日の全レースの今の締切と中止（useTodayLiveRaces）。注意度の「〜レース中」の総数を今の数にする。無ければ朝の総数から引く
 */
export function useDigestResultLines(view, isToday, todayLive = null) {
  const { sections, nigashiList, nigashiCourse3, featured, day } = view;
  const rows = [...(sections.nige ?? []), ...(sections.makuri ?? []), ...nigashiList, ...nigashiCourse3, ...(featured ? [featured] : [])];
  // 結果の取得は /today 全体で1回（イン崩れ注意度のレースも同じ取得に入れる）。過去日は結果待ちが残っても引き直さない
  const ids = [...rows, ...cautionRaces(day)].map((r) => r.race_id);
  const { results, cancelledRaceIds, startTimes, error, loaded } = useDigestResults(ids, true, isToday);
  const nowHHMM = getNowHHMMJST();
  // 一度取れたか。朝のうちは結果も中止も0件なので、今の締切（取れれば必ず入る）も見る
  const hadData = results.size > 0 || cancelledRaceIds.size > 0 || startTimes?.size > 0;
  const ready = loaded && (error == null || hadData);
  // 注意度の欄と注目レースに使う朝の行。当日は今の締切と中止を当てる。取得前・失敗・過去日は朝の値のまま
  const live = ready && isToday;
  const now = mergeLive({ startTimes, cancelledRaceIds }, todayLive);
  const liveDay = live ? withLiveRaces(day, now) : day;
  /** 紹介の行の締切を今の値にする（注目レースと同じレースのカードで締切・「未確定」の扱いが食い違わないように） */
  const liveRow = (row) => (live && row ? withLiveStartTime(row, startTimes) : row);
  const liveLists = mapLists(view, liveRow);
  const isCancelledNow = (row) => live && now.cancelledRaceIds.has(row.race_id);
  /** 節の頭の「確定 m件」。取得前・失敗は null（件数を出さない） */
  const confirmedOf = (section, sectionRows) =>
    ready
      ? tallyJudged(sectionRows.map((r) => judgeDigestRow(section, r, resultOf(results.get(r.race_id)), cancelledRaceIds.has(r.race_id)))).finished
      : null;
  const resultLine = (section, row) => {
    // 取得前と失敗は結果の行を空けたままにする（失敗は頭の札で伝え、「結果なし」「未確定」に化けさせない）
    // 一度取れた結果は、後の引き直しが失敗しても出したままにする（最初から失敗している間だけ空け）
    if (!ready) return <DigestResultLine result={null} />;
    const raw = results.get(row.race_id);
    const parsed = resultOf(raw);
    const judged = judgeDigestRow(section, row, parsed, cancelledRaceIds.has(row.race_id));
    // 1〜3着の艇番（着順の表示用）。3着までに足りない分は除く
    const top3 = [];
    for (const [boat, finish] of parsed?.finishByBoat ?? []) if (finish <= 3) top3[finish - 1] = boat;
    const podium = top3.filter((b) => b != null);
    const winner = podium[0] ?? null;
    const deadline = row.start_time ? String(row.start_time).slice(0, 5) : null;
    return <DigestResultLine result={{ judged, podium, winner }} deadline={deadline} nowHHMM={nowHHMM} isToday={isToday} />;
  };
  /**
   * イン崩れ注意度の行の結果（レース単位。1号艇の着順を事実として添える）。取得前・失敗・締切前は null（行を伸ばさない）。
   * @returns {{state: "pending"|"cancelled"|"finished", finish?: number|null, winner?: number|null, technique?: string|null}|null}
   */
  const cautionResult = (race) => {
    if (!ready) return null;
    const parsed = resultOf(results.get(race.race_id));
    const j = judgeDigestRow("caution", { boat_number: 1 }, parsed, cancelledRaceIds.has(race.race_id));
    if (j.state !== "finished") return { state: j.state };
    let winner = null;
    for (const [boat, finish] of parsed.finishByBoat) if (finish === 1) winner = boat;
    return { state: "finished", finish: j.finish, winner, technique: j.technique };
  };
  /** イン崩れ注意度の一覧の「うち確定 m件」。取得前・失敗は null */
  const cautionConfirmed = (races) =>
    ready ? races.filter((r) => cautionResult(r)?.state === "finished").length : null;
  return { resultLine, confirmedOf, cautionResult, cautionConfirmed, liveDay, liveRow, liveLists, isCancelledNow, live, loaded, error };
}
