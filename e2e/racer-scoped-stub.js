/**
 * getRacerScopedRaceStats（選手ごとのレースより前の走）が読む経路を page.route で差し替える
 * （BOA-1294・BOA-1331 の再現テスト）。6艇の全選手に同じ走を返す。走は1号艇（艇番1）で出た形にする。
 *
 * runs: [{ date: "YYYY-MM-DD", venue: 2, rr: 1, course: 1, rank1: 1, technique: "逃げ" }]
 * fail: true なら選手の出走（race_entries の f_count 付きの読み）を 500 にする。
 *
 * 経路は2つで、どちらにも同じ走を返す:
 * - RPC get_racer_scoped_race_rows（マイグレーション 203。1走1行）。本番に当たった後はこちらだけが呼ばれる
 * - 203 が無いときに落ちる6表の読み: race_entries（racer_id、select に f_count）
 *   → races・race_results・race_start_timings・exhibition_data・race_conditions（race_id の in()）。
 *   自分の作った race_id を含む要求だけに答え、それ以外は録画の再生へ回す（route.fallback）。
 * 出走6艇の欄の「イン屋」の札の RPC（get_racer_front_taking_counts）は、走が全部1号艇（母数に入らない）なので空で答える。
 */
const RACE_ID = /\d{4}-\d{2}-\d{2}-\d{2}-\d{2}/g;

// race_results の1行。1号艇の実進入コースを r.course に、1着を r.rank1 にする
function resultOf(r) {
  // 1号艇の実進入コースを r.course に。ほかの艇は残りのコースを順に当てる
  const others = [1, 2, 3, 4, 5, 6].filter((c) => c !== r.course);
  const courses = { 1: r.course };
  for (let boat = 2; boat <= 6; boat++) courses[boat] = others[boat - 2];
  const order = [r.rank1, ...[1, 2, 3, 4, 5, 6].filter((b) => b !== r.rank1)];
  return {
    race_id: r.raceId,
    rank1: order[0],
    rank2: order[1],
    rank3: order[2],
    rank4: order[3],
    rank5: order[4],
    rank6: order[5],
    race_status: null,
    ...Object.fromEntries(
      [1, 2, 3, 4, 5, 6].map((b) => [`actual_course_${b}`, courses[b]]),
    ),
    winning_technique: r.technique,
    payout_win: 200,
  };
}

/**
 * RPC 203 の行（get_racer_scoped_race_rows の1走1行）→ get_racer_runs の行（本人の走に race と同じレースの6艇の boats）。
 * 選手の走の元を get_racer_runs に替える（R-34、2026-12-03）前後のどちらでも同じ走が届くよう、203 の差し替えと並べて答える。
 * - 進入は本番 ST の進入（st_rows の6番目）→ 実進入の順（run_facts.course と同じ）
 * - ST の行のある艇の着欄が空なら着順で埋める（facts の run_facts は ST の行のある艇に着欄を持つ。空の艇は ST の行が無い扱い）
 * - グレードは official_grade にも同じ値（走の表は公式の格を読む、オーナー 2026-12-03 15:45）
 */
// 203 の1行の艇番 b の着順（ranks の位置、無ければ null）
function rankIn(r, b) {
  const at = (r.ranks ?? []).indexOf(b);
  return at >= 0 ? at + 1 : null;
}

// 203 の1行の艇番 b → boats の1要素
function boatFrom203(r, st, ex, b) {
  const s = st.get(b);
  const rank = rankIn(r, b);
  const mark = s?.[4] ?? (rank == null ? null : String(rank));
  return {
    boat_number: b,
    racer_id: null,
    course: s?.[5] ?? r.actual_courses?.[b - 1] ?? null,
    start_timing: s?.[1] ?? null,
    is_flying: s?.[2] ?? null,
    finish_mark: s ? mark : null,
    finish_rank: rank,
    exhibition_time: ex.get(b) ?? null,
  };
}

// 203 の1行 → get_racer_runs の race（race_facts の列のうち整形が読む物）
function raceFrom203(r) {
  return {
    venue_code: r.venue_code,
    race_grade: r.race_grade ?? null,
    official_grade: r.race_grade ?? null,
    stage_raw: r.race_stage ?? null,
    race_title: r.race_title ?? null,
    wave_height: r.wave_height ?? null,
    series_day: r.series_day ?? null,
    is_final_day: r.is_final_day ?? null,
    technique: r.winning_technique ?? null,
    payout_win: r.payout_win ?? null,
    race_status: r.race_status ?? null,
    finish_order: r.ranks ?? null,
  };
}

export function racerRunsFrom203(rows) {
  return rows.map((r) => {
    const st = new Map((r.st_rows ?? []).map((s) => [s[0], s]));
    const ex = new Map((r.exhibition_rows ?? []).map((e) => [e[0], e[1]]));
    const boats = [1, 2, 3, 4, 5, 6].map((b) => boatFrom203(r, st, ex, b));
    const own = boats[r.boat_number - 1];
    return {
      race_id: r.race_id,
      boat_number: r.boat_number,
      race_date: r.race_date,
      racer_class: r.grade ?? null,
      f_count: r.f_count ?? null,
      course: own.course,
      start_timing: own.start_timing,
      is_flying: own.is_flying,
      is_late_start: st.get(r.boat_number)?.[3] ?? null,
      finish_mark: own.finish_mark,
      finish_rank: own.finish_rank,
      exhibition_time: own.exhibition_time,
      race: raceFrom203(r),
      boats,
    };
  });
}

/** get_racer_runs の差し替え（203 の行の作り方を共有する）。rowsOf(本文) が 203 の行の配列か、失敗なら null */
export const RACER_RUNS_ROUTE = "**/rest/v1/rpc/get_racer_runs*";
export function answerRacerRunsFrom203(page, rowsOf) {
  return page.route(RACER_RUNS_ROUTE, (route) => {
    const rows = rowsOf(JSON.parse(route.request().postData() || "{}"));
    if (rows == null)
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: '{"message":"e2e","code":"XX000"}',
      });
    return route.fulfill({ json: racerRunsFrom203(rows) });
  });
}

export async function stubRacerScopedRuns(page, runs, { fail = false } = {}) {
  const rows = runs.map((r) => ({
    ...r,
    raceId: `${r.date}-${String(r.venue).padStart(2, "0")}-${String(r.rr ?? 1).padStart(2, "0")}`,
  }));
  const byId = new Map(rows.map((r) => [r.raceId, r]));
  const failure = { status: 500, json: { message: "stub failure" } };
  await page.route("**/rest/v1/rpc/get_racer_front_taking_counts*", (route) =>
    route.fulfill(fail ? failure : { json: [] }),
  );
  const scoped = () =>
    [...rows]
      .sort((a, b) => a.raceId.localeCompare(b.raceId))
      .map((r) => {
        const result = resultOf(r);
        return {
          race_id: r.raceId,
          boat_number: 1,
          grade: "A1",
          f_count: 0,
          race_date: r.date,
          venue_code: r.venue,
          race_grade: "一般",
          ranks: [1, 2, 3, 4, 5, 6].map((n) => result[`rank${n}`]),
          race_status: result.race_status,
          winning_technique: result.winning_technique,
          payout_win: result.payout_win,
          actual_courses: [1, 2, 3, 4, 5, 6].map(
            (b) => result[`actual_course_${b}`],
          ),
          race_stage: null,
          race_title: null,
          wave_height: null,
          series_day: null,
          is_final_day: null,
          st_rows: null,
          exhibition_rows: null,
        };
      });
  await page.route("**/rest/v1/rpc/get_racer_scoped_race_rows*", (route) =>
    route.fulfill(fail ? failure : { json: scoped() }),
  );
  await answerRacerRunsFrom203(page, () => (fail ? null : scoped()));
  await page.route("**/rest/v1/race_entries?*", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!url.includes("f_count") || !url.includes("racer_id=eq."))
      return route.fallback();
    if (fail) return route.fulfill(failure);
    return route.fulfill({
      json: rows.map((r) => ({
        race_id: r.raceId,
        boat_number: 1,
        grade: "A1",
        f_count: 0,
      })),
    });
  });
  const answer = (table, build) =>
    page.route(`**/rest/v1/${table}?*`, (route) => {
      const url = decodeURIComponent(route.request().url());
      const ids = (url.match(RACE_ID) ?? []).filter((id) => byId.has(id));
      if (ids.length === 0) return route.fallback();
      return route.fulfill({
        json: ids.map((id) => build(byId.get(id))).filter(Boolean),
      });
    });
  await answer("races", (r) => ({
    race_id: r.raceId,
    race_date: r.date,
    venue_code: r.venue,
    race_grade: "一般",
  }));
  await answer("race_results", resultOf);
  for (const table of [
    "race_start_timings",
    "exhibition_data",
    "race_conditions",
  ]) {
    await answer(table, () => null);
  }
}

/** n 走の日付（2026-01-05 から1日ずつ。表示のレース 2026-09-27 より前） */
export function runDates(n) {
  return Array.from({ length: n }, (_, i) =>
    new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10),
  );
}
