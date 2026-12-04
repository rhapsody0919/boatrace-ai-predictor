/**
 * グランプリの開催中の「今日のグランプリ」（/grandprix、オーナー承認のモック 2026-12-04）。
 * 何日目かは暦でなく番組（今日の大村のレースの seriesDay）から取る。順延で日がずれても番組どおりに出すため。
 * 材料は getRaces()（/api/races/today＝RPC get_today_races）の会場ごとの行だけ。レースの形は
 * { date, placeCd, raceNo, startTime, seriesDay, cancellationStatus, result: {rank1}|null, racers: [{waku, name, rank, winRate}] }
 * （録画 e2e/recordings の応答と同じ。racerId・2着以下は無い）。DB・時計を読まない純関数。
 */
import { getRaceId } from "./raceId.js";
import { splitRacerName } from "./racerName.js";

/** 日ごとのグランプリのレース（番号と名前）。1〜5日目は第11R・第12R、最終日は優勝戦を先に（第12R・第10R 順位決定戦） */
const RACES_OF_DAY = Object.freeze({
  1: [[11, "トライアル1st"], [12, "トライアル1st"]],
  2: [[11, "トライアル1st"], [12, "トライアル1st"]],
  3: [[11, "トライアル2nd"], [12, "トライアル2nd"]],
  4: [[11, "トライアル2nd"], [12, "トライアル2nd"]],
  5: [[11, "トライアル2nd"], [12, "トライアル2nd"]],
  6: [[12, "優勝戦"], [10, "順位決定戦"]],
});

/** 選手名の空白を詰める（DB は「峰　　竜太」、賞金の表は「峰竜太」） */
export const compactName = (name) => splitRacerName(name).join("");

/** 勝率は公式と同じ小数2桁（数でも字でも受ける。読めなければ null） */
const winRateText = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v).toFixed(2));

/** その日の段階の札（「トライアル2nd 1走目（2ndは3走）」） */
export function stageLabelOfDay(day) {
  if (day <= 2) return `トライアル1st ${day}走目（1stは2走）`;
  if (day <= 5) return `トライアル2nd ${day - 2}走目（2ndは3走）`;
  return "優勝戦";
}

/**
 * 選手の組（2nd の日だけ）。賞金1〜6位は「2ndから」、ほかは「1st勝ち抜け」。1st の日・最終日は出さない。
 * RPC に登録番号が無いので、空白を詰めた名前で賞金1〜6位の名前と照らす
 * @param {Set<string>} secondSeedNames - 賞金1〜6位の名前（空白なし）
 */
export function groupLabelOf(day, name, secondSeedNames) {
  if (day < 3 || day > 5) return null;
  return secondSeedNames.has(compactName(name)) ? "2ndから" : "1st勝ち抜け";
}

/** 結果の材料。中止は { cancelled: true }、1着が入ったら { winnerLane, winnerName }、まだなら null（RPC は1着だけ返す） */
function resultOf(race, isCancelled) {
  if (isCancelled(race)) return { cancelled: true };
  const lane = race.result?.rank1;
  if (lane == null) return null;
  const winner = (race.racers ?? []).find((e) => Number(e.waku) === Number(lane));
  return { cancelled: false, winnerLane: Number(lane), winnerName: winner ? compactName(winner.name) : null };
}

/**
 * 今日のグランプリ。大村の今日のレースが無い・何日目か読めない日は null（節を出さない）
 * @param {{placeCd: number|string, races: object[]}[]} venuesData - getRaces().data
 * @param {number} venueCode - 開催の会場（EDITION.venueCode）
 * @param {string[]} secondSeedNames - 賞金1〜6位の名前
 * @param {(race: object) => boolean} isCancelled - 中止の判定（src/utils/raceCancellation.js の isRaceCancelled。pure から utils は読めないので渡す）
 * @returns {null | {day: number, stage: string, races: object[]}}
 */
export function grandPrixTodayOf(venuesData, venueCode, secondSeedNames, isCancelled) {
  const venue = (venuesData ?? []).find((v) => Number(v.placeCd) === Number(venueCode));
  const races = venue?.races ?? [];
  const day = Number(races.find((r) => r.seriesDay != null)?.seriesDay);
  const plan = RACES_OF_DAY[day];
  if (!plan) return null;
  const seeds = new Set(secondSeedNames.map(compactName));
  return {
    day,
    stage: stageLabelOfDay(day),
    races: plan.flatMap(([raceNumber, name]) => {
      const race = races.find((r) => Number(r.raceNo) === raceNumber);
      if (!race) return [];
      return [{
        raceId: getRaceId({ rawData: { ...race, placeCd: race.placeCd ?? venueCode } }),
        raceNumber,
        name,
        startTime: race.startTime ?? null,
        entries: [...(race.racers ?? [])]
          .sort((a, b) => a.waku - b.waku)
          .map((e) => ({
            number: e.waku,
            name: compactName(e.name),
            grade: e.rank ?? null,
            winRate: winRateText(e.winRate),
            group: groupLabelOf(day, e.name, seeds),
          })),
        result: resultOf(race, isCancelled),
      }];
    }),
  };
}
