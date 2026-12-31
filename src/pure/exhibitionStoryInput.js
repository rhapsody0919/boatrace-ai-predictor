/**
 * 画面が持つ取得の結果を exhibitionStory.js の input にする（純粋関数）。
 * 展示タイムと進入と欠場は exhibition_data、まわり足と一周はオリジナル展示、風と波は展示後の行の x_late
 * （1つ前のレースの値）。今節の順位は前の走のレースの6艇の展示タイムから数える。
 */
import { exhibitionRanksOfRace } from "./exhibitionReliability.js";
import { WSEC_CODES } from "./outerAlertLiveFeatures.js";
import { windSectorOf } from "./windSector.js";

const BOATS = [1, 2, 3, 4, 5, 6];
const LAP_KINDS = ["半周ラップ", "一周"];

/** 展示後の行の x_late から1つ前のレースの風と波。行が無い・気象が欠けていれば null */
export function weatherOfLive(live) {
  const cols = live?.x_late?.cols;
  const row = live?.x_late?.rows?.[0];
  if (!cols || !row || live.wx_src === "missing") return null;
  const at = (name) => row[cols.indexOf(name)] ?? null;
  const code = at("wsec_cp");
  const sector = Object.keys(WSEC_CODES).find((k) => WSEC_CODES[k] === code) ?? null;
  return { sector, speed: at("ws_cp"), wave: at("wh_cp") };
}

/** 直前情報のこのレースの風と波（直前情報タブと同じ値）。風速が無ければ null */
export function weatherOfRace(raceId, weather) {
  if (weather?.windSpeed == null) return null;
  const sector = windSectorOf({
    era: "main",
    venueCode: Number(raceId.slice(11, 13)),
    direction: weather.windDirection ?? null,
    speed: weather.windSpeed,
    hasCondition: true,
  });
  return { sector, speed: weather.windSpeed, wave: weather.waveHeight ?? null };
}

/**
 * 今節の前の走の展示タイム順位（古い順、{ rank, tied }）。順位が出せない走（値のある艇が5艇未満）は null
 * @param {Array<{raceId: string, boatNumber: number}>} runs その選手の今節の前の走
 * @param {Array<{race_id: string, boat_number: number, exhibition_time: number|string|null}>} timeRows 前の走の全艇の行
 */
export function meetRanksOf(runs, timeRows) {
  return [...runs]
    .sort((a, b) => a.raceId.localeCompare(b.raceId))
    .map((run) => {
      const times = new Map(
        timeRows
          .filter((r) => r.race_id === run.raceId && r.exhibition_time != null)
          .map((r) => [r.boat_number, Number(r.exhibition_time)]),
      );
      const rank = exhibitionRanksOfRace(times).get(run.boatNumber);
      if (rank == null) return null;
      const own = times.get(run.boatNumber);
      return { rank, tied: [...times.values()].filter((t) => t === own).length > 1 };
    });
}

/** 表に出す一周の項目名（会場で半周ラップか一周）。計測が無ければ null */
export const lapLabelOf = (kinds) => LAP_KINDS.find((k) => kinds.includes(k)) ?? null;

/** 出走表の名前。表の下の値は姓だけ */
function nameOf(boat, players) {
  const player = players.find((p) => p.number === boat);
  const fullName = player?.name ?? `${boat}号艇`;
  return { name: fullName.split(/[\s\u3000]+/)[0], fullName, grade: player?.grade ?? "" };
}

/** 展示の値と進入 */
function exhibitionOf(boat, basics, entryRows) {
  const ex = basics.find((r) => r.boat === boat) ?? { time: null, startFlag: null, absent: false };
  const course = entryRows.find((r) => Number(r.boat_number) === boat)?.exhibition_course;
  return { course: course == null ? null : Number(course), time: ex.time, absent: ex.absent, stFlag: ex.startFlag };
}

function boatOf(boat, { players, basics, entryRows, original, prevRanks }, lapLabel) {
  const values = original.byBoat[boat] ?? {};
  return {
    ...nameOf(boat, players),
    ...exhibitionOf(boat, basics, entryRows),
    mawari: values["まわり足"] ?? null,
    lap: values[lapLabel] ?? null,
    prevRanks: prevRanks[boat - 1] ?? [],
  };
}

/**
 * @param {object} data
 * @param {string} data.raceId
 * @param {Array<{number: number, name: string, grade?: string}>} data.players
 * @param {Array<{boat: number, time: number|null, startFlag: string|null, absent: boolean}>} data.basics 展示の値
 * @param {Array<{boat_number: number, exhibition_course: number|null}>} data.entryRows 展示の進入
 * @param {{kinds: string[], byBoat: object}} data.original オリジナル展示
 * @param {object[][]} data.prevRanks 艇番の順の、今節の前の走の順位
 * @param {object|null} [data.weather] 直前情報のこのレースの気象（race.weather）
 * @param {object|null} data.live 展示後の行
 */
/**
 * 展示の表の代わりに出す字。欠場を除く全艇に展示タイムも展示の進入もスタート展示の ST も無ければ、展示の前
 * （展示の前から体重だけの行がある）。締切の後・過去のレースは「発表前」と言わず「記録なし」
 * @returns {"notYet"|"noRecord"|null}
 */
export function exhibitionNotice({ basics, entryRows, closed }) {
  const started =
    basics.some((r) => !r.absent && (r.time != null || r.st != null)) ||
    entryRows.some((r) => r.exhibition_course != null);
  if (started) return null;
  return closed ? "noRecord" : "notYet";
}

export function storyInput(data) {
  const lapLabel = lapLabelOf(data.original.kinds);
  const now = weatherOfRace(data.raceId, data.weather);
  return {
    raceNo: Number(data.raceId.slice(-2)),
    lapLabel,
    weather: now ?? weatherOfLive(data.live),
    windFrom: now ? "race" : "prev",
    boats: BOATS.map((boat) => boatOf(boat, data, lapLabel)),
  };
}
