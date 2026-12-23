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
