/**
 * 毎朝の /today の X 投稿（docs/design/morning-post-rebuild）の材料の形と、材料から選ぶ部品（純関数）。
 * 材料は scripts/lib/snsMorningMaterial.js（PR6a）が DB から読んで組む。本文（morningPost.js）・画像（morningImage*.js）・型の選び方
 * （morningPostType.js）はこの形だけを受ける。時刻は JST の "HH:MM"、日付は "YYYY-MM-DD"
 *
 * @typedef {object} MorningRace 今日のレースの崩れやすさ（朝の一覧 notes.inCaution.races の1行）
 * @property {string} race_id
 * @property {number} venue 会場コード 1〜24
 * @property {number} rno レース番号
 * @property {string} start 締切
 * @property {number} pct 1号艇が1着を逃した割合（%）
 * @property {"low"|"mid"|"high"} level high が「崩れやすい」
 * @property {number[]} alertBoats 5・6号艇アラートAI予想の出た艇番（無ければ空）
 *
 * @typedef {object} MorningAlert 今日の 5・6号艇アラートAI予想の1件
 * @property {string} race_id
 * @property {number} venue
 * @property {number} rno
 * @property {string} start
 * @property {number} boat 5 か 6
 * @property {string} name 選手名（姓と名の間に空白1つ）
 * @property {string} grade 級（A1 等）
 *
 * @typedef {object} MorningRookieRace
 * @property {string} race_id
 * @property {number} venue
 * @property {number} rno
 * @property {string} start
 * @property {number} boat
 *
 * @typedef {object} MorningRookie 今日走る新人（rookie_daily の1行）
 * @property {number} racer_id
 * @property {string} name
 * @property {string} grade
 * @property {string} firstRunDate 記録上の最初の走の日（DATE）
 * @property {MorningRookieRace[]} races 今日のレース（締切の順）
 *
 * @typedef {object} MorningYesterdayAlert 昨日のアラートの1件と結果
 * @property {string} race_id
 * @property {number} venue
 * @property {number} rno
 * @property {number} boat
 * @property {string} name
 * @property {string} grade
 * @property {number|null} rank 着（結果が無い・返還は null）
 * @property {boolean} excluded 数えないレース（返還等。outer_alert_daily.alerts の印）
 *
 * @typedef {object} MorningYesterdayRace 昨日「崩れやすい」と出たレースと1号艇の着
 * @property {string} race_id
 * @property {number} venue
 * @property {number} rno
 * @property {number} pct 朝に出ていた割合
 * @property {number|null} boat1Rank 1号艇の着（返還・結果なしは null）
 * @property {boolean} counted isCountedResult（src/pure/aiPredictionFavList.js）を通ったか
 *
 * @typedef {object} MorningYesterday
 * @property {string} date 昨日
 * @property {boolean} complete 昨日の数えるレースの結果が全部そろったか
 * @property {MorningYesterdayAlert[]} alerts
 * @property {MorningYesterdayRace[]} caution
 *
 * @typedef {object} MorningFinalBoat
 * @property {number} boat
 * @property {string} name
 * @property {string} grade
 * @property {number} pWin AI の1着の見込み（0〜1）
 * @property {number[]} meet 今節の着（古い順）
 *
 * @typedef {object} MorningFinal 今日の優勝戦
 * @property {string} race_id
 * @property {number} venue
 * @property {number} rno
 * @property {string} start
 * @property {string} kind 節の種類（race_series.kind: sg・g1・g2・g3・ippan 等）
 * @property {string} title 節の名
 * @property {MorningFinalBoat[]} boats 艇番の順
 *
 * @typedef {object} MorningMaterial
 * @property {string} date 今日
 * @property {string} sendAt 送る時刻
 * @property {number} racesTotal 朝の一覧を作った時の今日のレースの数（notes.inCaution.racesTotal。中止を含む）
 * @property {number} [racesLive] 中止が確定したレースを除いた今日のレースの数（races と同じ条件。画像の「〜R中」）
 * @property {MorningRace[]} races
 * @property {MorningAlert[]} alerts 今日のアラートの全件（送る時刻より前の締切も含む）
 * @property {MorningRookie[]} rookies 今日走る新人の全員
 * @property {MorningYesterday|null} yesterday 昨日の材料が読めない日は null
 * @property {MorningFinal[]} finals
 */

/** 締切が送る時刻より後か */
export const isAfter = (start, sendAt) => typeof start === "string" && start.slice(0, 5) > sendAt;

/** 崩れやすさの1位（締切が送る時刻より後。同じ割合は締切が早い方）。無ければ null */
export function topCaution(material) {
  const live = material.races.filter((r) => isAfter(r.start, material.sendAt));
  return live.reduce(
    (best, r) => (!best || r.pct > best.pct || (r.pct === best.pct && r.start < best.start) ? r : best),
    null,
  );
}

/**
 * 崩れやすさの1位と同じ割合のレース（1位を含む、締切が早い順）。画像の早見表に並ぶ数と合わせるので、締切を過ぎたレースも入れる。1位が無ければ空
 */
export function topTies(material) {
  const top = topCaution(material);
  if (!top) return [];
  return material.races
    .filter((r) => r.pct === top.pct)
    .sort((a, b) => a.start.localeCompare(b.start) || (b === top) - (a === top) || a.race_id.localeCompare(b.race_id));
}

/** 「崩れやすい」（level=high）の数 */
export const highCount = (races) => races.filter((r) => r.level === "high").length;

/** 載せるアラート（締切が送る時刻より後で早い順。leadRaceId のレースを先頭に）。上限 limit 件 */
export function alertsShown(material, { leadRaceId = null, limit = 3 } = {}) {
  const live = material.alerts
    .filter((a) => isAfter(a.start, material.sendAt))
    .sort((a, b) => a.start.localeCompare(b.start) || a.race_id.localeCompare(b.race_id) || a.boat - b.boat);
  const lead = live.filter((a) => a.race_id === leadRaceId);
  return [...lead, ...live.filter((a) => a.race_id !== leadRaceId)].slice(0, limit);
}

/** 最初の走の日から今日までの暦の月の数（日が足りなければ1引く。src/pure/outerAlertRookieToday.js の debutSpan と同じ数え方） */
export function monthsSince(firstRunDate, today) {
  const [fy, fm, fd] = firstRunDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
}

/**
 * 載せる新人（締切が送る時刻より後のレースがある人。デビューが新しい順、同じ月数なら次の締切が早い順）。上限 limit 人。
 * 返す各行に months（デビューからの月数）と next（次のレース）を足す
 */
export function rookiesShown(material, { limit = 3 } = {}) {
  return material.rookies
    .map((r) => ({
      ...r,
      months: monthsSince(r.firstRunDate, material.date),
      next: r.races.find((x) => isAfter(x.start, material.sendAt)) ?? null,
    }))
    .filter((r) => r.next)
    .sort((a, b) => a.months - b.months || a.next.start.localeCompare(b.next.start) || a.racer_id - b.racer_id)
    .slice(0, limit);
}
