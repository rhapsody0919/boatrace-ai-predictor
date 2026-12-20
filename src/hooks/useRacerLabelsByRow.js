import { useEffect, useState } from "react";
import { getRaceEntryLabelFacts } from "../services/raceQueries4.js";
import { getRaceFrontTakingByRacer } from "../services/racerQueries6.js";
import { racerLabelList } from "../pure/racerLabels.js";
import { FRONT_TAKING_MIN_RATE, FRONT_TAKING_MIN_RUNS } from "../utils/frontTaking.js";
import { useRookieYears } from "./useRookieYears";

/** 一覧の見出しの「?」に足す、名前の右の札の説明（ja の節だけで使う）。新人だけの一覧は rookie: false */
export const racerLabelNote = ({ rookie = false } = {}) =>
  `名前の下の札: F・L は今期の本数。イン屋は、今日より前の2年以内の、2〜6号艇の走（進入が分かるもの）が${FRONT_TAKING_MIN_RUNS}走以上あり、前付け（枠番より内のコースに入った走）が${FRONT_TAKING_MIN_RATE}%以上の選手。${rookie ? "新人は登録期の1年目・2年目。" : ""}`;

/**
 * /today・トップの一覧（1行＝1レースの1艇）の札の束。キー `${race_id}:${艇番}` → racerLabelList の並び。
 * F・L は今期の出走表、イン屋は「今日より前」の前付け（行ごとに「そのレースより前」では引かない。
 * 同じ日の先のレースの走が数に入らないだけで、2年分の割合は変わらない）、新人は登録期（rookie: false で省く）。
 * 札は補助表示なので、失敗は空（行は札なしで出す）。失敗は console に残す。
 * 戻りは { labels, ready }。取得中は ready: false で、使い手は一覧を出さず高さだけ取る（札が後から入って行が下へずれるのを防ぐ、
 * #5240 のファン評価 P2）。待つのは LABEL_WAIT_MS まで。過ぎたら ready: true・札なしで行を出し、届いたら札を足す（そのときだけ行が動く）。失敗は ready: true・札なし。新人の札（rookie: true）の材料は別に届くので ready に数えない（使い手は今は rookie: false だけ）
 * @param {{race_id: string, boat: number}[]} rows
 * @param {{rookie?: boolean}} [opts] 新人だけの一覧・新人を除く外枠の一覧は新人の札を出さないので rookie: false
 */
const EMPTY = new Map();
/** 札の材料を待つ上限（ミリ秒。目安で根拠なし）。過ぎたら札なしで行を出し、届いたら札を足す */
export const LABEL_WAIT_MS = 1500;
export function useRacerLabelsByRow(rows, { rookie = true } = {}) {
  const raceIds = [...new Set(rows.map((r) => r.race_id))].sort();
  const key = raceIds.join(",");
  const [facts, setFacts] = useState({ key: "", map: EMPTY, inya: {} });
  const [waitedKey, setWaitedKey] = useState("");
  useEffect(() => {
    if (!key) return undefined;
    const timer = setTimeout(() => setWaitedKey(key), LABEL_WAIT_MS);
    return () => clearTimeout(timer);
  }, [key]);
  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    const failed = (e) => {
      console.error("札の束の材料を読み込めませんでした:", e);
      if (!cancelled) setFacts({ key, map: EMPTY, inya: {} });
    };
    (async () => {
      const map = await getRaceEntryLabelFacts(key.split(","));
      const ids = [...new Set([...map.values()].map((f) => f.racerId).filter(Boolean))];
      // イン屋の取得の失敗で、取れている F・L の札まで消さない（イン屋だけ札なし）
      const inya = ids.length
        ? await getRaceFrontTakingByRacer(ids, key.split(",")[0]).catch((e) => {
            console.error("イン屋の札の材料を読み込めませんでした:", e);
            return {};
          })
        : {};
      if (!cancelled) setFacts({ key, map, inya });
    })().catch(failed);
    return () => {
      cancelled = true;
    };
  }, [key]);
  const racerIds = [...facts.map.values()].map((f) => f.racerId).filter(Boolean).map(String);
  const rookieYears = useRookieYears(rookie ? racerIds : []);
  if (facts.key !== key) return { labels: EMPTY, ready: key === "" || waitedKey === key };
  const labels = new Map(
    rows.map((r) => {
      const f = facts.map.get(`${r.race_id}:${r.boat}`);
      const id = f?.racerId != null ? String(f.racerId) : null;
      return [
        `${r.race_id}:${r.boat}`,
        racerLabelList({
          flying: f?.flying,
          late: f?.late,
          inya: Boolean(id && facts.inya[id]?.isInya),
          rookieYear: rookie && id ? rookieYears.get(id)?.year ?? null : null,
        }),
      ];
    }),
  );
  return { labels, ready: true };
}
