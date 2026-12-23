/**
 * /my の直前情報の部品が「まだ出ていない」かを決める（締切前に公式が出す情報。出たあとは何も足さない）。
 * 出ていない = そのレースの値が1つも無い。読み込み中の判定は呼び手（pending）が持つ
 */
const has = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

/** 展示タイム（exhibition_data の行。展示航走のあとに出る）が1艇でもあるか */
export function hasExhibitionTime(motorMaintenance) {
  return (motorMaintenance ?? []).some((r) => has(r?.exhibition_time));
}

/** 展示進入（コース）が1艇でもあるか */
export function hasExhibitionCourse(motorMaintenance) {
  return (motorMaintenance ?? []).some((r) => has(r?.exhibition_course));
}

/**
 * 締切を過ぎたか。前の日は締切済、今日は締切の時刻（HH:MM）と今の時刻で比べ、先の日は未到来。
 * 締切後に展示が無いのは公式の未発表でなく当社の取得の欠け（中止も同じ形）なので、文を分ける（fan-reactions.md）
 */
export function isPastDeadline(raceDate, startTime, today, nowHHMM) {
  if (!raceDate || !today) return false;
  if (raceDate < today) return true;
  if (raceDate > today) return false;
  const time = String(startTime ?? "").slice(0, 5);
  return Boolean(time) && Boolean(nowHHMM) && time <= nowHHMM;
}

/** 公式の直前情報のページ（締切後の「取得できていません」から確かめに行く先）。race_id が読めなければ null */
export function officialBeforeInfoUrl(parsed) {
  if (!parsed) return null;
  const jcd = String(parsed.venueCode).padStart(2, "0");
  return `https://www.boatrace.jp/owpc/pc/race/beforeinfo?rno=${parsed.raceNo}&jcd=${jcd}&hd=${parsed.date.replaceAll("-", "")}`;
}
