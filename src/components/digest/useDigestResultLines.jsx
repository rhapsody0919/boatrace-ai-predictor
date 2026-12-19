import { useDigestResults } from "../../hooks/useDigestResults";
import { getNowHHMMJST } from "../../utils/dateUtils";
import { judgeDigestRow, resultOf, tallyJudged } from "../../pure/digestResultJudge.js";
import DigestResultLine from "./DigestResultLine";

/**
 * 紹介の行に添える結果（design.md §3）。結果は朝の保存の行とは別に引き、紹介の行（race_id）だけを対象にする。
 * 取得の失敗は「結果なし」にせず、失敗として出す。過去日は確定済みなので結果待ちが残らず、引き直しも止まる。
 */
export function useDigestResultLines(view, isToday) {
  const { sections, nigashiList, nigashiCourse3, featured } = view;
  const rows = [...(sections.nige ?? []), ...(sections.makuri ?? []), ...nigashiList, ...nigashiCourse3, ...(featured ? [featured] : [])];
  const { results, cancelledRaceIds, error, loaded } = useDigestResults(rows.map((r) => r.race_id));
  const nowHHMM = getNowHHMMJST();
  const hadData = results.size > 0 || cancelledRaceIds.size > 0;
  const ready = loaded && (error == null || hadData);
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
  return { resultLine, confirmedOf, error };
}
