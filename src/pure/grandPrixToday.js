/**
 * グランプリの開催中の「今日のグランプリ」（/grandprix、オーナー承認のモック 2026-12-04）。
 * 何日目かは暦でなく番組（今日の大村のレースの series_day）から取る。順延で日がずれても番組どおりに出すため。
 * 材料は getRaces()（/api/races/today）の会場ごとの行だけ。DB・時計を読まない純関数。
 */

/** 日ごとのグランプリのレース（番号と名前）。1〜5日目は第11R・第12R、最終日は第10R 順位決定戦・第12R 優勝戦 */
const RACES_OF_DAY = Object.freeze({
  1: [[11, "トライアル1st"], [12, "トライアル1st"]],
  2: [[11, "トライアル1st"], [12, "トライアル1st"]],
  3: [[11, "トライアル2nd"], [12, "トライアル2nd"]],
  4: [[11, "トライアル2nd"], [12, "トライアル2nd"]],
  5: [[11, "トライアル2nd"], [12, "トライアル2nd"]],
  6: [[10, "順位決定戦"], [12, "優勝戦"]],
});

/** その日の段階の札（「トライアル2nd 1走目（2ndは3走）」） */
export function stageLabelOfDay(day) {
  if (day <= 2) return `トライアル1st ${day}走目（1stは2走）`;
  if (day <= 5) return `トライアル2nd ${day - 2}走目（2ndは3走）`;
  return "優勝戦";
}

/**
 * 選手の組（2nd の日だけ）。賞金1〜6位は「2ndから」、ほかは「1st勝ち抜け」。1st の日・最終日は出さない
 * @param {number} day
 * @param {Set<number>} secondSeeds - 賞金1〜6位の登録番号
 */
export function groupLabelOf(day, racerId, secondSeeds) {
  if (day < 3 || day > 5) return null;
  return secondSeeds.has(Number(racerId)) ? "2ndから" : "1st勝ち抜け";
}

/** 結果の1行の材料。終わっていなければ null、中止・不成立は { cancelled: true } */
function resultOf(race) {
  const r = race.result;
  if (!r?.finished) return null;
  if (r.isCancelled || r.isNoRace) return { cancelled: true };
  const order = [r.rank1, r.rank2, r.rank3];
  if (order.some((n) => n == null)) return null;
  const winner = (race.entries ?? []).find((e) => Number(e.number) === Number(r.rank1));
  return { cancelled: false, order, winnerName: winner?.name ?? null };
}

/**
 * 今日のグランプリ。大村の今日のレースが無い・何日目か読めない日は null（節を出さない）
 * @param {{placeCd: number|string, races: object[]}[]} venuesData - getRaces().data
 * @param {number} venueCode - 開催の会場（EDITION.venueCode）
 * @param {number[]} secondSeedIds - 賞金1〜6位の登録番号
 * @returns {null | {day: number, stage: string, races: object[]}}
 */
export function grandPrixTodayOf(venuesData, venueCode, secondSeedIds) {
  const venue = (venuesData ?? []).find((v) => Number(v.placeCd) === Number(venueCode));
  const races = venue?.races ?? [];
  const day = Number(races.find((r) => r.seriesDay != null)?.seriesDay);
  const plan = RACES_OF_DAY[day];
  if (!plan) return null;
  const seeds = new Set(secondSeedIds.map(Number));
  return {
    day,
    stage: stageLabelOfDay(day),
    races: plan.flatMap(([raceNumber, name]) => {
      const race = races.find((r) => Number(r.raceNumber) === raceNumber);
      if (!race) return [];
      return [{
        raceId: race.raceId,
        raceNumber,
        name,
        startTime: race.startTime ?? null,
        entries: [...(race.entries ?? [])]
          .sort((a, b) => a.number - b.number)
          .map((e) => ({
            number: e.number,
            name: e.name,
            grade: e.grade ?? null,
            winRate: e.winRate ?? null,
            group: groupLabelOf(day, e.racerId, seeds),
          })),
        result: resultOf(race),
      }];
    }),
  };
}
