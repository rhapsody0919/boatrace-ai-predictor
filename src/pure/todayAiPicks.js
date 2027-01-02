/**
 * トップと /today の「今日の AI予想」（承認モック版14、docs/design/outer-boats-alert/mock/approved.md の承認範囲1）の組み立て。
 * 材料は朝の生成が書いた outer_alert_predictions の p_win（艇番の順の6つ、合計1）。締切の後は書き換えない。
 *
 * - 1レース＝艇番の順の6マス。% は整数に丸め、いちばん高い艇（同じ値は艇番の小さい方）に枠を付ける
 * - 3着以内は出さない（押すとレース詳細の AI予想タブ）。精度・回収率・的中率は言わない
 * - 中止のレース・欠場の艇がいるレースは外す（アラートの一覧と同じ。src/pure/outerAlert.js）
 * - 並びは締切の早い順。締切前だけ・全部・会場の絞りは画面の状態（filterPicks）
 */
import { argmaxBoat } from "./outerAlertTrifecta.js";

/** 画面（OuterAlertSection）と生の HTML の本文（rawBody.js）が同じ文字・同じ件数を読む。片方だけ直して食い違わないよう、ここに1つだけ置く */
export const PICKS_HEADING = "今日の AI予想";
const PICKS_LEAD_HEAD = "朝の出走表から計算した1着の見込み（艇番の順・枠はいちばん高い艇）・締切の近い順。";
export const PICKS_LEAD = `${PICKS_LEAD_HEAD}欠場・中止のレースは出しません`;
/** 欠場の読みに失敗している間は、欠場の艇がいるレースが一覧に残るので、中止についてだけ言う */
export const PICKS_LEAD_ABSENT_UNKNOWN = `${PICKS_LEAD_HEAD}中止のレースは出しません`;
export const PICKS_MORE_LINK = "AI予想の仕組みを見る ›";
/** 予想が0件のときの文（朝の生成の前・後。画面と生の本文が同じ文を使う） */
export const PICKS_BEFORE_READY = "今日の予想は朝（8時ごろ）に出ます。";
export const PICKS_NONE = "今日の AI予想が出ているレースはありません。";
export const PICKS_ALL_REMOVED = "今日の AI予想のレースは、すべて中止か、欠場の艇がいるレースです。";

/** 予想の行があり、その全部が中止か欠場で外れたか */
export function allPicksRemoved({ predictions, races, absentRaceIds }) {
  return predictions.length > 0 && predictions.every((p) => races.get(p.race_id)?.cancelled === true || absentRaceIds.has(p.race_id));
}

/** 一覧が0件の時の文。予想の行がまだ無い朝だけ「朝に出ます」 */
export function emptyPicksText({ predicted, allRemoved }, beforeReady) {
  if (allRemoved) return PICKS_ALL_REMOVED;
  return predicted === 0 && beforeReady ? PICKS_BEFORE_READY : PICKS_NONE;
}
/** 投票できる人の断り（画面の Disclaimer と生の本文が同じ文を使う） */
export const ADULT_NOTE = "舟券の投票は、日本国内に住む20歳以上の方だけができます。";
/** 最初に見せる件数（4件目から畳む。トップも /today も） */
export const PICKS_TOP_OPEN = 3;

/** 表示の%（shown）が最大と同じ艇の番号（1〜6）。1艇だけなら fav と同じ。同率は画面の数字で決める（生の値では決めない） */
export const topBoats = (it) => {
  const max = Math.max(...it.shown.map(Number));
  return it.shown.flatMap((x, i) => (Number(x) === max ? [i + 1] : []));
};

const boatsText = (boats) => {
  if (boats.length === 6) return "全艇";
  const run = boats.length >= 3 && boats.every((n, i) => i === 0 || n === boats[i - 1] + 1);
  return `${run ? `${boats[0]}〜${boats[boats.length - 1]}` : boats.join("・")}号艇`;
};

/**
 * 行の1文（「1着の見込みが最も高いのは1号艇（30%）」。表示の%が最大の艇が2艇以上なら「1着の見込みはほぼ横並び（1〜4号艇が20.0%）」）。
 * 見える行は見出し（時刻・会場・nR）の下にこれを出し、畳んだ行と生の HTML の本文（段1b の rawBody.js）は見出しと合わせた
 * pickLineTail を読む。同じ文字を読む（畳んだ行＝本文の1行。開くとチップに置き換わる）。% は一覧と同じ丸め（shown）
 * @param {ReturnType<typeof listPicks>[number]} it
 */
export const pickVerdict = (it) => {
  const top = topBoats(it);
  const pct = it.shown[top[0] - 1];
  return top.length > 1 ? `1着の見込みはほぼ横並び（${boatsText(top)}が${pct}%）` : `1着の見込みが最も高いのは${top[0]}号艇（${pct}%）`;
};

/** 畳んだ行・本文の1行の後半（「1R 」＋ pickVerdict） */
export const pickLineTail = (it) => `${it.race_number}R ${pickVerdict(it)}`;

const hhmmOf = (start) => String(start ?? "").slice(0, 5);
const isValidWin = (p) => Array.isArray(p) && p.length === 6 && p.every((x) => typeof x === "number" && Number.isFinite(x));

/**
 * @param {{predictions: {race_id: string, p_win: number[]}[], races: Map<string, {venue_code:number, race_number:number, start_time:string|null, cancelled:boolean}>, absentRaceIds: Set<string>}} day
 * @returns {{race_id: string, venue_code: number, race_number: number, start_time: string|null, pcts: number[], shown: string[], fav: number}[] 締切の早い順
 */
export function listPicks({ predictions, races, absentRaceIds }) {
  const items = [];
  for (const row of predictions) {
    const race = races.get(row.race_id);
    if (!race || race.cancelled || absentRaceIds.has(row.race_id) || !isValidWin(row.p_win)) continue;
    const pcts = row.p_win.map((x) => Math.round(x * 100));
    // 丸めた%が、いちばん高い艇と同じ艇がほかにもいるときは、そのレースだけ小数1桁で出す（枠の理由が見えるように）
    const tied = pcts.filter((x) => x === Math.max(...pcts)).length > 1;
    items.push({
      race_id: row.race_id,
      venue_code: race.venue_code,
      race_number: race.race_number,
      start_time: hhmmOf(race.start_time) || null,
      pcts,
      shown: row.p_win.map((x) => (tied ? (x * 100).toFixed(1) : String(Math.round(x * 100)))),
      fav: argmaxBoat(row.p_win),
    });
  }
  return items.sort(
    (x, y) =>
      String(x.start_time ?? "99:99").localeCompare(String(y.start_time ?? "99:99")) || x.race_id.localeCompare(y.race_id),
  );
}

/**
 * 絞り込み。onlyOpen は締切前だけ（nowHHMM より後の発走）、venue は会場コード（null で全会場）
 * @param {ReturnType<typeof listPicks>} items
 */
export function filterPicks(items, { onlyOpen, venue, nowHHMM }) {
  return items.filter(
    (it) => (venue === null || it.venue_code === venue) && (!onlyOpen || (it.start_time !== null && it.start_time > nowHHMM)),
  );
}

/** 絞りの選択肢に出す会場コード（出る順ではなくコード順） */
export const venuesOf = (items) => [...new Set(items.map((it) => it.venue_code))].sort((a, b) => a - b);

/**
 * 会場ページの各レースの欄が読む形（JSON にできる値だけ。HTML を描くサーバーの種にも使う）。
 * absent は欠場で出さないレース（中止は理由に数えない）
 */
export function venuePicksOf(day) {
  return {
    items: listPicks(day),
    absent: [...day.absentRaceIds].filter((id) => day.races.get(id)?.cancelled === false),
  };
}
