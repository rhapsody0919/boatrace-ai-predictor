/**
 * 展示後の画面の「項目名と値」を選ぶ型（純粋関数）。字は exhibitionStoryJa.js。文で説明せず、出走表・直前情報と同じ形にする。
 * 返すのは { label, value } の組で、どちらも { key, params }。条件が合わない表は出さない。原因や買い目は組まない。
 *
 * input = { raceNo: 5, lapLabel: "半周ラップ", weather: { sector: "tail", speed: 4, wave: 4 } | null,
 *           boats: [{ name, course, time, absent, mawari, lap, prevRanks, stFlag }, …艇番1〜6], windFrom: "race" | "prev" }
 * time は展示タイム（秒、計測なしは null）。course は展示の進入（不明は null）。prevRanks は今節の前の走の
 * 展示タイム順位（古い順、{ rank, tied }。順位の無い走は null）
 * weather は直前情報のこのレースの値（windFrom="race"）。無ければ1つ前のレースの値（"prev"）。どちらも無ければ null
 */
import { EXHIBITION_RANGE } from "./outerAlertLiveFeatures.js";

/** どれも目安（根拠なし）: 追い風を強いと呼ぶ風速 m、下位と呼ぶ順位、出す表の数 */
export const STORY_LINES = Object.freeze({ tailWind: 4, lowRank: 5, cards: 2 });

const isTime = (t) => typeof t === "number" && t >= EXHIBITION_RANGE.min && t <= EXHIBITION_RANGE.max;
const rankAmong = (values, v) => (v == null ? null : 1 + values.filter((u) => u != null && u < v).length);

const tiedAmong = (values, v) => v != null && values.filter((u) => u === v).length > 1;

/** 艇番・順位・今節の並びを付けた6艇 */
export function storyBoats({ boats }) {
  if (boats?.length !== 6) throw new RangeError("展示の文は6艇分が要る");
  const pick = (get) => boats.map((b) => (b.absent ? null : get(b) ?? null));
  const times = pick((b) => (isTime(b.time) ? b.time : null));
  const mawari = pick((b) => b.mawari);
  const lap = pick((b) => b.lap);
  return boats.map((b, i) => ({
    ...b,
    boat: i + 1,
    time: times[i],
    rank: rankAmong(times, times[i]),
    tied: tiedAmong(times, times[i]),
    mawariRank: rankAmong(mawari, mawari[i]),
    mawariTied: tiedAmong(mawari, mawari[i]),
    lapRank: rankAmong(lap, lap[i]),
    lapTied: tiedAmong(lap, lap[i]),
    // 前々走・前走の2列に固定する（走が無い所は null）
    prevRanks: [null, null, ...(b.prevRanks ?? [])].slice(-2),
  }));
}

const movedEntry = (boats) => boats.some((b) => !b.absent && b.course != null && b.course !== b.boat);

const cell = (key, params = {}) => ({ key, params });
const pair = (label, value) => ({ label, value });

/** 表の下に出す項目: 欠場・計測なし・展示進入・スタート展示の F と L */
function facts(boats) {
  const live = boats.filter((b) => !b.absent);
  const absent = boats.filter((b) => b.absent).map((b) => b.boat);
  const noTime = live.filter((b) => b.time == null).map((b) => b.boat);
  const out = [];
  if (absent.length) out.push(pair(cell("absent"), cell("boats", { boats: absent })));
  if (noTime.length === live.length) out.push(pair(cell("time"), cell("noTimes")));
  else if (noTime.length) out.push(pair(cell("noTime"), cell("boats", { boats: noTime })));
  if (movedEntry(boats)) {
    const order = live.filter((b) => b.course != null).sort((a, b) => a.course - b.course);
    out.push(pair(cell("entry"), cell("order", { order: order.map((b) => b.boat) })));
  } else if (live.every((b) => b.course != null)) out.push(pair(cell("entry"), cell("asDrawn")));
  for (const [flag, label] of [["F", "stFlying"], ["L", "stLate"]]) {
    const hit = live.filter((b) => b.stFlag === flag).map((b) => b.boat);
    if (hit.length) out.push(pair(cell(label), cell("boats", { boats: hit })));
  }
  return out;
}

const who = (b) => cell("racer", { boat: b.boat, name: b.name });
/** 過去の率の1つ。count は率のそばの件数、today は今日の値が当たる欄の印（当たらない欄は null） */
const rate = (label, value, count, today = null) => ({ ...pair(cell(label), cell(value)), count: cell(count), today });

/**
 * 小さな表の型。上から順に見て、条件が合う物を STORY_LINES.cards 件まで出す。考え方の地図の行は、この表へ足す。
 * { title, caption（何の率か）, today（今日の値）, rates（過去の率と件数）, source（期間） }
 * 後から値が届いて出る表（風）は、下に足す
 */
export const THEORY_CARDS = Object.freeze([
  {
    id: "fastestTurn",
    build(boats, { lapLabel }) {
      const fast = boats.find((b) => b.rank === 1 && b.course >= 2 && b.mawariRank >= STORY_LINES.lowRank);
      if (!fast) return null;
      // 展示タイム1位が同着なら、2〜6コースの艇を並べる
      const firsts = boats.filter((b) => b.rank === 1 && b.course >= 2).map(({ boat, name }) => ({ boat, name }));
      const turn = cell("turnAndLap", { mawariRank: fast.mawariRank, mawariTied: fast.mawariTied, lapLabel, lapRank: fast.lapRank, lapTied: fast.lapTied });
      return {
        title: cell("fastTitle"),
        caption: cell("fastCaption"),
        today: [pair(who(fast), turn)],
        rates: [rate("fastFirst", "fastFirstRate", "fastFirstCount", cell("racers", { list: firsts })), rate("fastRest", "fastRestRate", "fastRestCount")],
        source: cell("fastSource"),
      };
    },
  },
  {
    id: "tailWindSashi",
    build(boats, { weather, raceNo, windFrom }) {
      const tail = weather?.sector === "tail" || weather?.sector === "tail_strong";
      const two = boats.find((b) => b.course === 2 && !b.absent);
      if (!tail || !(weather.speed >= STORY_LINES.tailWind) || !(two?.rank >= STORY_LINES.lowRank)) return null;
      // このレースの直前情報の風か、1つ前のレースの風か（上の行と率の欄で同じ呼び方）
      const wind = windFrom === "race" ? cell("thisWind") : cell("windAt", { race: raceNo - 1 });
      const water = cell("water", { speed: weather.speed, wave: weather.wave ?? null });
      const exhibition = cell("timeAndTurn", { rank: two.rank, tied: two.tied, mawariRank: two.mawariRank, mawariTied: two.mawariTied });
      return {
        title: cell("tailTitle"),
        caption: cell("tailCaption"),
        today: [pair(wind, water), pair(who(two), exhibition)],
        rates: [
          rate("tailStrong", "tailStrongRate", "tailStrongCount", cell("windTag", { speed: weather.speed })),
          rate("tailMid", "tailMidRate", "tailMidCount"),
          rate("tailCalm", "tailCalmRate", "tailCalmCount"),
        ],
        source: cell("tailSource"),
      };
    },
  },
]);

/** 艇の行・下の項目・小さな表 */
export function exhibitionStory(input) {
  const boats = storyBoats(input);
  return {
    boats,
    facts: facts(boats),
    measured: boats.some((b) => b.mawariRank != null || b.lapRank != null),
    cards: THEORY_CARDS.map((card) => {
      const built = card.build(boats, input);
      return built && { id: card.id, ...built };
    })
      .filter(Boolean)
      .slice(0, STORY_LINES.cards),
  };
}

/** 値の行の「展示後の計算」。展示後の値がある時と、読み取りの失敗（失敗の表示がある）には出さない */
export function calcRow(status, hasAbsent) {
  if (status !== "waiting" && status !== "none") return null;
  if (hasAbsent) return pair(cell("calcHead"), cell("calcAbsent"));
  return pair(cell("calcHead"), cell(status === "waiting" ? "calcWaiting" : "calcNone"));
}

/** 展示後にアラートの付いた艇の欄に出す、過去の成績と比べる相手。record は LIVE_ALERT_RECORD、base は LIVE_ALERT_BASE */
export function liveRecordRows(record, base, boat) {
  return [
    { ...pair(cell("pastLive"), cell("rate", record[boat])), count: cell("pastCount", record[boat]) },
    pair(cell("allBoat", { boat }), cell("rate", base[boat])),
  ];
}

/** 5・6号艇アラートの、朝と展示後の2つの印。どちらも無ければ null。展示後の値が無ければ朝だけ */
export function alertMarks(morningOn, liveOn) {
  if (!morningOn && !liveOn) return null;
  const mark = (label, on) => pair(cell(label), cell(on ? "on" : "off"));
  return [mark("morning", morningOn), ...(liveOn == null ? [] : [mark("after", liveOn)])];
}
