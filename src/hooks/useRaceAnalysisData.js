/**
 * useRaceAnalysisData - レース単位の分析データを並列取得するフック（BOA-168）
 * DataRaceTable / RaceBasicInfoTab（BOA-306、racerStatsのみ使用）で共有する。
 * サービス層のwithCache（30分TTL + in-flightデデュープ）により、
 * 同一レースの重複取得は発生しない。
 *
 * 各クエリは独立して解決され、取得できたものから順次stateに反映される
 * （プログレッシブ表示）。最も重い回収率クエリに他の行が引きずられない。
 *
 * 個別の取得失敗は該当キーがnullになるが、**`failed[name]` で「取得に失敗した」と
 * 「取得できて中身が無い」を区別できる**（BOA-359、2026-09-23）。
 * 以前は `.catch(() => applyResult(name, null))` で失敗を握りつぶしており、
 * サービス層が例外を投げるようになっても消費側で無害化されて画面に何も出なかった。
 * 失敗があった場合は消費側で InlineFetchError を出し、`reload()` で取り直す。
 */
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { withoutAbsentExhibitionSt } from "../pure/exhibitionCourse.js";
import { reportResumeFailure, useResumeTick } from "./useResumeRefresh.js";
import { getRaceMeetPrevRuns } from "../services/meetQueries.js";
import { getRaceMotorBreakdown } from "../services/motorQueries3.js";
import { getRaceMotorMaintenanceBreakdown } from "../services/motorQueries6.js";
import {
  getRaceRacerFormBreakdown,
  getRaceStPredictabilityBreakdown,
} from "../services/raceQueries.js";
import {
  getRaceExhibitionTimeBreakdown,
  getRaceOfficialAvgSt,
  getRaceRacerStats,
} from "../services/raceQueries2.js";
import {
  getRaceRacerBoatReturnRate,
  getRaceResultSummary,
  getRaceTechniqueProfileBreakdown,
} from "../services/raceQueries3.js";
import { getRaceSt30 } from "../services/analogyService";

const SOURCES = {
  // サービス層は { rows, fetchFailed? } を返す（会場公式のモーター成績の取得失敗をキャッシュさせないため、
  // BOA-740）。失敗した行は venue_stats_failed を持つ。画面は行だけを使う
  motor: (raceId, venueCode) =>
    getRaceMotorBreakdown(raceId, venueCode ?? null).then(
      (result) => result.rows,
    ),
  racerForm: (raceId) => getRaceRacerFormBreakdown(raceId),
  stPredictability: (raceId) => getRaceStPredictabilityBreakdown(raceId),
  exhibitionTime: (raceId) => getRaceExhibitionTimeBreakdown(raceId),
  // サービス層は { state, rows } を返す（state は展示前の結果をキャッシュさせないための
  // 区別、BOA-497）。画面は行だけを使うので、ここで配列に戻す
  motorMaintenance: (raceId) =>
    getRaceMotorMaintenanceBreakdown(raceId).then((result) => result.rows),
  techniqueProfile: (raceId) => getRaceTechniqueProfileBreakdown(raceId),
  returnRate: (raceId) => getRaceRacerBoatReturnRate(raceId),
  racerStats: (raceId) => getRaceRacerStats(raceId),
  // 平均ST の2行（BOA-815）: 公式の出走表と同じ期の値と、v16 の直近30走
  officialAvgSt: (raceId) => getRaceOfficialAvgSt(raceId),
  st30: (raceId) => getRaceSt30(raceId),
  // 今節の前走（BOA-610）。サービス層は { rows } を返す（結果待ちをキャッシュさせないため）
  meetPrevRun: (raceId) =>
    getRaceMeetPrevRuns(raceId).then((result) => result.rows),
};

// 別のアプリから戻った時に取り直す物（進入・欠場・部品と展示）。過去走の集計は読み直さない
const RESUME_SOURCES = ["motorMaintenance", "exhibitionTime"];
// 戻った時に展示ST を読み足す回数の上限（目安、根拠なし）
const MAX_ST_READS = 3;

const EMPTY = Object.fromEntries(
  [...Object.keys(SOURCES), "resultSummary"].map((name) => [name, null]),
);

const ALL_PENDING = Object.fromEntries(
  [...Object.keys(SOURCES), "resultSummary"].map((name) => [name, true]),
);

/**
 * レース選択直後に呼ぶと分析データの取得を先行開始できる（fire-and-forget）。
 * withCacheのin-flightデデュープにより、後続のフック側の取得と重複しない
 * （venueCodeは後続のuseRaceAnalysisData呼び出しと同じキャッシュキーになるよう
 * 必ず揃える。省略するとmotorソースのキャッシュキーが分岐し、このprefetch自体が
 * 無駄撃ちになる上、本来のデデュープ効果も得られない）
 */
export function prefetchRaceAnalysisData(raceId, venueCode = null) {
  if (!raceId) return;
  Object.values(SOURCES).forEach((fn) => {
    fn(raceId, venueCode).catch(() => {});
  });
}

// 戻った時の取り直し（上の RESUME_SOURCES だけ）。表示は消さず、届いた項目だけを差し替える。
// 展示ST は重い集計なので戻るたびには読まず、展示タイムが出ていて手元の展示ST が空の時だけ読む（届くまで次の戻りで
// 読み直す。レースごとの上限 MAX_ST_READS 回）
function useResumeReload(raceId, includeResult, venueCode, loaded, setLoaded) {
  const resumeTick = useResumeTick();
  const mountedTick = useRef(resumeTick);
  const stRows = useRef(null);
  const stReads = useRef({ key: null, count: 0 });
  useEffect(() => {
    stRows.current = loaded.data.stPredictability;
  }, [loaded]);
  useEffect(() => {
    if (!raceId || resumeTick === mountedTick.current) return undefined;
    const currentKey = `${raceId}:${includeResult}:${venueCode}`;
    let cancelled = false;
    const reread = (name) =>
      SOURCES[name](raceId, venueCode).then((value) => {
        if (cancelled) return null;
        setLoaded((prev) =>
          prev.key === currentKey
            ? {
                ...prev,
                data: { ...prev.data, [name]: value },
                done: { ...prev.done, [name]: true },
                failed: { ...prev.failed, [name]: false },
              }
            : prev,
        );
        return value;
      });
    const failed = (name) => (error) => {
      console.error(`分析データの取り直しエラー(${name}):`, error);
      if (!cancelled) reportResumeFailure();
    };
    const readMissingSt = (times) => {
      if (stReads.current.key !== currentKey)
        stReads.current = { key: currentKey, count: 0 };
      if (
        stReads.current.count >= MAX_ST_READS ||
        !times?.some((r) => r.exhibition_time != null) ||
        stRows.current?.some((r) => r.exhibition_st != null)
      )
        return;
      stReads.current.count += 1;
      reread("stPredictability").catch(failed("stPredictability"));
    };
    RESUME_SOURCES.forEach((name) => {
      reread(name)
        .then((value) => {
          if (name === "exhibitionTime") readMissingSt(value);
        })
        .catch(failed(name));
    });
    return () => {
      cancelled = true;
    };
    // 戻った時だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeTick]);
}

// 欠場の艇の展示ST を消した形で画面へ渡す（表・図・/my・AI用コピーで揃える）
function useWithoutAbsentSt(data) {
  return useMemo(
    () => ({
      ...data,
      stPredictability: withoutAbsentExhibitionSt(
        data.stPredictability,
        data.motorMaintenance,
      ),
    }),
    [data],
  );
}

export function useRaceAnalysisData(
  raceId,
  { includeResult = false, venueCode = null } = {},
) {
  // key（raceId+オプション）でstateの鮮度を管理し、各クエリの解決ごとに
  // functional setStateでマージする。keyが変わった後に届いた古い結果は捨てる
  const [loaded, setLoaded] = useState({
    key: null,
    data: EMPTY,
    done: {},
    failed: {},
  });
  // reload()でこの値を進め、effectを再実行して取り直す
  // （window.location.reload()でページごと捨てない。RacePitReportSectionと同じ方式）
  const [reloadKey, setReloadKey] = useState(0);

  const key = raceId ? `${raceId}:${includeResult}:${venueCode}` : null;

  useEffect(() => {
    if (!raceId) return undefined;
    const currentKey = `${raceId}:${includeResult}:${venueCode}`;
    let cancelled = false;

    const applyResult = (name, value, didFail = false) => {
      if (cancelled) return;
      setLoaded((prev) => {
        const base =
          prev.key === currentKey
            ? prev
            : { key: currentKey, data: EMPTY, done: {}, failed: {} };
        return {
          key: currentKey,
          data: { ...base.data, [name]: value },
          done: { ...base.done, [name]: true },
          failed: { ...base.failed, [name]: didFail },
        };
      });
    };

    const applyError = (name) => (error) => {
      console.error(
        `分析データ取得エラー(${name}):`,
        error?.message ?? String(error),
      );
      applyResult(name, null, true);
    };

    Object.entries(SOURCES).forEach(([name, fn]) => {
      fn(raceId, venueCode)
        .then((value) => applyResult(name, value))
        .catch(applyError(name));
    });

    if (includeResult) {
      getRaceResultSummary(raceId)
        .then((value) => applyResult("resultSummary", value))
        .catch(applyError("resultSummary"));
    }

    return () => {
      cancelled = true;
    };
  }, [raceId, includeResult, venueCode, reloadKey]);

  useResumeReload(raceId, includeResult, venueCode, loaded, setLoaded);

  const reload = useCallback(() => {
    setLoaded({ key: null, data: EMPTY, done: {}, failed: {} });
    setReloadKey((n) => n + 1);
  }, []);

  const isCurrent = key !== null && loaded.key === key;
  const shown = useWithoutAbsentSt(isCurrent ? loaded.data : EMPTY);
  const done = isCurrent ? loaded.done : {};
  const failed = isCurrent ? loaded.failed : {};
  const pending = Object.fromEntries(
    Object.keys(ALL_PENDING).map((name) => [
      name,
      // resultSummaryはincludeResult時のみ取得対象（それ以外は常に取得済み扱い）
      name === "resultSummary"
        ? includeResult && key !== null && !done[name]
        : key !== null && !done[name],
    ]),
  );
  const loading =
    key !== null && Object.keys(SOURCES).some((name) => !done[name]);
  const hasFailure = Object.values(failed).some(Boolean);
  return { ...shown, pending, failed, hasFailure, reload, loading };
}
