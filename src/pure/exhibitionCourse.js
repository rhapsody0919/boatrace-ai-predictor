/**
 * 展示進入（スタート展示で入ったコース）から、艇ごとの「今日のコース」を決める。純関数。
 * 枠別情報タブの ST考察・本日の想定コースが、展示の後も艇番＝コースのままだった（ご意見の調べで見つけた不具合、
 * 思考アシストの courseByBoatOf は展示進入を使っていて画面の間で食い違っていた）。
 * - 展示進入が 1〜6 の整数で入っていればそれを使う。欠場の艇・値が無い艇は艇番（枠なり想定）
 * - 展示の前は行に exhibition_course が無いので、全艇が枠なり想定のまま
 * @param {Array<{boat_number: number|string, exhibition_course?: number|string|null, is_absent?: boolean|null}>|null|undefined} maintenanceRows
 * @param {number} boat 艇番
 * @returns {{course: number, assumed: boolean}} assumed=true は展示進入が無く艇番で代えた
 */
export function todayCourseOf(maintenanceRows, boat) {
  const row = (maintenanceRows ?? []).find((r) => Number(r.boat_number) === boat);
  const raw = row?.exhibition_course;
  const course = raw == null || raw === "" ? NaN : Number(raw);
  if (row?.is_absent === true || !Number.isInteger(course) || course < 1 || course > 6) {
    return { course: boat, assumed: true };
  }
  return { course, assumed: false };
}

/**
 * 展示進入が枠なりでない艇の艇番（欠場・値なしは数えない）。前付け・進入が変わった展示の補足を出すかの判定に使う
 * @param {Array<{boat_number: number|string, exhibition_course?: number|string|null, is_absent?: boolean|null}>|null|undefined} maintenanceRows
 * @returns {number[]}
 */
export function movedBoatsOf(maintenanceRows) {
  return [1, 2, 3, 4, 5, 6].filter((boat) => {
    const { course, assumed } = todayCourseOf(maintenanceRows, boat);
    return !assumed && course !== boat;
  });
}

/**
 * 欠場の艇の展示ST（と F・L の印）を消した stPredictability の行。展示の後に欠場になった艇の値が残り、
 * 進入の行・スタート展示の図（欠場）と食い違わないように。過去走の ST の項目は残す。消す物が無ければ同じ配列を返す
 * @param {object[]|null|undefined} stRows
 * @param {Array<{boat_number: number|string, is_absent?: boolean|null}>|null|undefined} maintenanceRows
 */
export function withoutAbsentExhibitionSt(stRows, maintenanceRows) {
  const absent = new Set(
    (maintenanceRows ?? [])
      .filter((r) => r.is_absent === true)
      .map((r) => Number(r.boat_number)),
  );
  if (!stRows?.some((r) => absent.has(Number(r.boat_number)))) return stRows;
  return stRows.map((r) =>
    absent.has(Number(r.boat_number))
      ? { ...r, exhibition_st: null, exhibition_start_flag: null }
      : r,
  );
}
