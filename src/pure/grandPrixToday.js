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

/** 選手名の空白を詰める（DB は姓と名の間に全角の空白が入る。賞金の表は詰めた「峰竜太」） */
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
 * 選手の組（2nd の日だけ）。賞金1〜6位は「2ndから」、7〜18位は「1st勝ち抜け」。1st の日・最終日は出さない。
 * 3日目は公式の決まり（1〜3号艇が2ndから、4〜6号艇が1stの勝ち抜け）で決める。4・5日目は艇番が抽選なので、
 * 空白を詰めた名前で賞金の表と照らし、どちらにも当たらなければ札を出さない（誤った札は札が無いより悪い。ファン評価 2周目）
 * @param {{second: Set<string>, first: Set<string>}} seeds - 賞金1〜6位・7〜18位の名前（空白なし）
 */
export function groupLabelOf(day, lane, name, seeds) {
  if (day < 3 || day > 5) return null;
  if (day === 3) return Number(lane) <= 3 ? "2ndから" : "1st勝ち抜け";
  const n = compactName(name);
  if (seeds.second.has(n)) return "2ndから";
  if (seeds.first.has(n)) return "1st勝ち抜け";
  return null;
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
 * @param {string[]} prizeNames - 賞金の順の18人の名前（1〜6位が2ndから）
 * @param {(race: object) => boolean} isCancelled - 中止の判定（src/utils/raceCancellation.js の isRaceCancelled。pure から utils は読めないので渡す）
 * @returns {null | {day: number, stage: string, races: object[]}}
 */
export function grandPrixTodayOf(venuesData, venueCode, prizeNames, isCancelled) {
  const venue = (venuesData ?? []).find((v) => Number(v.placeCd) === Number(venueCode));
  const races = venue?.races ?? [];
  const day = Number(races.find((r) => r.seriesDay != null)?.seriesDay);
  const plan = RACES_OF_DAY[day];
  if (!plan) return null;
  const names = prizeNames.map(compactName);
  const seeds = { second: new Set(names.slice(0, 6)), first: new Set(names.slice(6)) };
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
            group: groupLabelOf(day, e.waku, e.name, seeds),
          })),
        result: resultOf(race, isCancelled),
      }];
    }),
  };
}

/** 日目の呼び方（1日目は「初日」、6日目は「最終日」。公式・日程の表と同じ） */
export const dayLabelOf = (day) => (day === 1 ? "初日" : day === 6 ? "最終日" : `${day}日目`);

const isAllStopped = (today) => today.races.length > 0 && today.races.every((r) => r.result?.cancelled);

/** トップの帯の副題（「今日のトライアル2nd 第11R・第12R」・最終日は「今日は優勝戦 第12R・順位決定戦 第10R」。全部中止・順延の日はそう言う） */
export function grandPrixTodayLine(today) {
  if (isAllStopped(today)) return "今日のグランプリのレースは中止・順延";
  if (today.day === 6) return "今日は優勝戦 第12R・順位決定戦 第10R";
  return `今日の${today.day <= 2 ? "トライアル1st" : "トライアル2nd"} 第11R・第12R`;
}

/** 大村の会場ページの帯の副題（モックの「第11R・第12R はトライアル2nd」の形） */
export function grandPrixVenueLine(today) {
  if (isAllStopped(today)) return "グランプリのレースは中止・順延";
  if (today.day === 6) return "第12R は優勝戦、第10R は順位決定戦";
  return `第11R・第12R はトライアル${today.day <= 2 ? "1st" : "2nd"}`;
}

const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * 帯に出す「今日のグランプリ」。grandPrixTodayOf に加え、会場の今日のレースが SG で、今日が開催の窓（初日〜最終日の7日後。
 * 順延を見込む）の中のときだけ返す。番組の日目だけで決めると、大村のふつうの節の1〜6日目にも「今日はグランプリ」と出た（ファン評価 P0）
 * @param {string} todayYmd - JST の今日
 * @param {{startDate: string, endDate: string}} edition
 */
export function grandPrixBannerDayOf(venuesData, venueCode, prizeNames, isCancelled, todayYmd, { startDate, endDate }) {
  if (todayYmd < startDate || todayYmd > addDays(endDate, 7)) return null;
  const venue = (venuesData ?? []).find((v) => Number(v.placeCd) === Number(venueCode));
  if (!(venue?.races ?? []).some((r) => r.raceGrade === "SG")) return null;
  return grandPrixTodayOf(venuesData, venueCode, prizeNames, isCancelled);
}
