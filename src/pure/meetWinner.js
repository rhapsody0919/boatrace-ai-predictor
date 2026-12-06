/**
 * 節の見出しの優勝者（決勝の1着）を選ぶ（G3 の点検の残4）。
 *
 * 決勝は race_id の昇順に並ぶ（meetPageModel の buildQualifiers）。SG と G2 の併催の節では最終日に
 * 優勝戦が2つあり、11R（G2）が先に来るので、先頭を取ると見出しに G2 の優勝者が出る。
 * 併催なら主の組（seriesBoards の先頭＝SG）の選手が乗った優勝戦を選ぶ。
 *
 * @param {{state?: string, qualifiers?: {finals?: Array<{boats: Array<{racerId: number|null, finish: number|null}>}>},
 *   board?: {seriesBoards?: Array<{racerIds: Array<number>}>|null}}|null} page
 * @returns {object|null} 優勝した艇（boats の1要素）。節が終わっていない・決まらないときは null
 */
export function pickMeetWinner(page) {
  if (page?.state !== "finished") return null;
  const finals = page.qualifiers?.finals ?? [];
  const primary = page.board?.seriesBoards?.[0]?.racerIds ?? null;
  const final = primary
    ? finals.find((f) => f.boats.some((b) => primary.includes(b.racerId)))
    : finals[0];
  return (final?.boats ?? []).find((b) => b.finish === 1) ?? null;
}
