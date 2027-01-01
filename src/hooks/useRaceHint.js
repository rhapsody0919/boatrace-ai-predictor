import { useEffect, useMemo, useState } from "react";
import { getRaceEntryOfficialRatesBreakdown } from "../services/raceQueries.js";
import { getRaceFrontTakingByRacer } from "../services/racerQueries6.js";
import { getMotorGenerationStart } from "../services/motorQueries.js";
import { useSixBoatCourseStats } from "./useSixBoatCourseStats.js";
import { useRacerRunRecords } from "./useRacerRunRecords.js";
import { readRaceHint } from "../pure/raceHintCells.js";
import { buildRaceHintInput } from "../pure/raceHintInput.js";
import { raceHintLines } from "../pure/raceHintText.js";

const NONE = [];

const logError = (error) =>
  console.error("龍神ヒントの取得エラー:", error?.message ?? String(error));

// 1つの材料の失敗で欄を全部消さない。失敗は null で渡し（その札だけが落ちる）、欄の下で欠けを言う
const optional = (promise) =>
  promise.then(
    (value) => ({ value }),
    (error) => {
      logError(error);
      return { value: null, failed: true };
    },
  );

// このレースの値のうち、ほかの部品の hook に無い物。静的な値（約86KB）は束に入れず、ここで読む。無いと欄は出せない
function useHintSources(raceId, venueCode, idsKey, attempt) {
  const key = `${raceId}|${idsKey}|${attempt}`;
  const [result, setResult] = useState({ key: null });
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      import("../data/raceHint/cells.json"),
      optional(getRaceEntryOfficialRatesBreakdown(raceId)),
      optional(getRaceFrontTakingByRacer(idsKey.split(","), raceId)),
      optional(getMotorGenerationStart(venueCode, raceId)),
    ])
      .then(([cells, entries, front, motorStart]) => {
        if (!cancelled)
          setResult({
            key,
            cells: cells.default,
            entries: entries.value,
            front: front.value,
            motorStart: motorStart.value,
            partial: [entries, front, motorStart].some((r) => r.failed),
          });
      })
      .catch((error) => {
        logError(error);
        if (!cancelled) setResult({ key, error });
      });
    return () => {
      cancelled = true;
    };
  }, [key, raceId, venueCode, idsKey]);
  return result.key === key ? result : {};
}

/** 負けた時の内訳（約29KB）は、開いた時に読む */
function useLossCells(wanted) {
  const [loss, setLoss] = useState({ data: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!wanted) return undefined;
    let cancelled = false;
    import("../data/raceHint/loss.json")
      .then((m) => !cancelled && setLoss({ data: m.default, failed: false }))
      .catch((error) => {
        console.error("龍神ヒントの内訳の取得エラー:", error?.message);
        if (!cancelled) setLoss({ data: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [wanted, attempt]);
  return { ...loss, retry: () => setAttempt((n) => n + 1) };
}

/** 再読み込みを押した時の行。取り直しの返事がそろうまで、この行を出したままにする */
function useHeldView(key) {
  const [held, setHeld] = useState(null);
  return {
    kept: held?.key === key ? held.view : null,
    hold: (view) => setHeld(view?.lines.length ? { key, view } : null),
  };
}

/**
 * 欄の行。status は loading・error・ready。wantLoss は負けた時の内訳を開いたか。
 * partial は、読めなかった材料がある（欠けた材料の札は出ず、1枚目が替わることもある）
 */
export function useRaceHint({ raceId, venueName, prediction, wantLoss }) {
  const venueCode = raceId.slice(11, 13);
  const players = prediction?.allPlayers ?? NONE;
  const idsKey = players.map((p) => p.racerId).join(",");
  const [attempt, setAttempt] = useState(0);
  const { kept, hold } = useHeldView(`${raceId}|${idsKey}`);
  const source = useHintSources(raceId, venueCode, idsKey, attempt);
  const course = useSixBoatCourseStats({
    raceDate: raceId.slice(0, 10),
    venueCode,
    players,
  });
  const flyingIds = (source.entries ?? NONE)
    .filter((e) => e.f_count > 0)
    .map((e) => players.find((p) => Number(p.number) === e.boat_number))
    .map((p) => p?.racerId);
  const records = useRacerRunRecords(flyingIds, raceId, attempt);
  const loss = useLossCells(wantLoss);
  const waiting = flyingIds.some((id) => id && records[id] === undefined);
  const partial = Boolean(
    source.partial ||
    course.status === "error" ||
    flyingIds.some((id) => records[id] === null),
  );
  const view = useMemo(() => {
    if (!source.cells || course.status === "loading" || waiting) return null;
    const data = readRaceHint(source.cells, loss.data);
    const input = buildRaceHintInput({
      raceId,
      venueName,
      players,
      entries: source.entries,
      courseRows: course.rows,
      front: source.front,
      records,
      windSpeed: prediction?.weather?.windSpeed,
      motorStart: source.motorStart,
      meta: data.cells.meta,
    });
    return {
      input,
      meta: data.cells.meta,
      lines: input ? raceHintLines({ ...input, partial }, data) : NONE,
    };
  }, [
    source,
    course,
    waiting,
    partial,
    loss.data,
    records,
    raceId,
    venueName,
    players,
    prediction,
  ]);
  const held = view ? null : kept;
  const shown = view ?? held;
  // 欠けがあって札が1枚も無い時は、「当てはまる事が無い」でなく失敗にする
  const status =
    source.error || (view && partial && !view.lines.length)
      ? "error"
      : shown
        ? "ready"
        : "loading";
  return {
    status,
    partial: partial || Boolean(held),
    retrying: Boolean(held),
    lostPerson: course.status === "error",
    ...shown,
    lossFailed: loss.failed,
    retryLoss: loss.retry,
    // 読めた材料は控えから返るので、取り直しに行くのは失敗した材料だけ
    retry: () => {
      hold(view);
      course.reload();
      setAttempt((n) => n + 1);
    },
  };
}
