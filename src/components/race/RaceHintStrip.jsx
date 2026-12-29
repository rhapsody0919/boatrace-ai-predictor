import { Suspense, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import BoatBadge from "./BoatBadge";
import InlineFetchError from "../InlineFetchError";
import { lazyPage } from "../lazyPage.js";
import { useRootClass } from "../../hooks/useRootClass";
import { getRaceEntryOfficialRatesBreakdown } from "../../services/raceQueries.js";
import {
  FLYING_COLS,
  FLYING_OUTER_WIN,
  FLYING_SCOPE,
  TEXT_THEORY,
  outerBoats,
  ratePct,
} from "../../data/theoryCatalog.js";

// シート（思考アシストの部品）は押したときに読む
const TheorySheet = lazyPage(() => import("./assist/TheorySheet"));

/** 出走表の F 数。札の取得（useRaceEntryFlyingRows）と同じ読みで通信は増えないが、こちらは失敗を画面に出す */
function useFlyingEntries(raceId) {
  const [result, setResult] = useState({ raceId: null, rows: [], failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!raceId) return undefined;
    let cancelled = false;
    getRaceEntryOfficialRatesBreakdown(raceId)
      .then((rows) => {
        if (!cancelled) setResult({ raceId, rows: rows ?? [], failed: false });
      })
      .catch((err) => {
        console.error("F持ちの取得エラー:", err?.message ?? String(err));
        if (!cancelled) setResult({ raceId, rows: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [raceId, attempt]);
  const current = result.raceId === raceId ? result : { rows: [], failed: false };
  return { ...current, retry: () => setAttempt((n) => n + 1) };
}

// TC-T4 のカードを、そのレースの艇の「今日」つきで開く
const cardOf = ({ boat_number: boat, f_count: count }) => {
  const { title, cond, likely, fixedNote } = TEXT_THEORY["TC-T4"];
  return {
    id: "TC-T4",
    boat,
    title,
    cond,
    likely,
    today: { state: "hit", text: `${boat}号艇 F${count}` },
    meas: { scope: null, bars: [], notes: [fixedNote] },
  };
};

// i18n-allow-start: 欄は日本語の画面だけに出す（下の部品の中で ja 以外は何も返さない）
// 表の1行。行のどこを押しても開く（キーボードと読み上げは右端のボタン。押すと行の onClick に届く）
function HintRow({ entry, onOpen }) {
  const boat = entry.boat_number;
  const { held, none } = FLYING_OUTER_WIN[boat];
  return (
    <tr className="race-hint__row" onClick={() => onOpen(entry)}>
      <th scope="row">
        <span className="race-hint__cond">
          <BoatBadge n={boat} size="sm" />
          <span className="ta-sr">号艇</span>が
        </span>
        <span className="race-hint__what">{outerBoats(boat)}が1着</span>
      </th>
      {[held, none].map((v, i) => (
        <td key={i} className="race-hint__num">
          <span>{ratePct(v)}%</span>
          <small>
            {v[1].toLocaleString("ja-JP")}
            <span className="race-hint__unit">レース中</span>
          </small>
        </td>
      ))}
      <td className="race-hint__go">
        <button type="button" aria-haspopup="dialog" aria-label={`${boat}号艇がF持ちの時の割合を開く`}>
          ›
        </button>
      </td>
    </tr>
  );
}

/**
 * 出走6艇の下の「龍神ヒント」＝そのレースに当てはまる過去の値（BOA-1814）。今は1〜3号艇の F 持ちだけ。
 * 当てはまらないレースと結果の出たレースは欄ごと出さない。表の行は内の艇から2つで、
 * 3艇目は1行の印にして押すと読める。数字は過去の事実で、買い目も着順の約束も書かない。日本語の画面だけ
 */
export default function RaceHintStrip({ raceId, prediction }) {
  const { t, i18n } = useTranslation();
  const { rows, failed, retry } = useFlyingEntries(raceId);
  const [opened, setOpened] = useState(null);
  const close = useCallback(() => setOpened(null), []);
  // シートを開いている間の印（画面の下の移動の帯より上に出す。RaceEntrantsSummary.css）
  useRootClass("body", "race-hint-sheet", Boolean(opened));
  // 予想する時の材料なので、結果の出たレースには出さない
  if (i18n.language !== "ja" || prediction?.result?.finished) return null;
  if (failed) return <InlineFetchError message={`${t("raceHint.title")}を読み込めませんでした`} onRetry={retry} />;
  const hits = rows.filter((r) => FLYING_OUTER_WIN[r.boat_number] && r.f_count > 0);
  if (hits.length === 0) return null;
  const third = hits[2];
  return (
    <section className="race-hint" data-testid="race-hint" aria-labelledby="race-hint-title">
      <h2 className="race-hint__head" id="race-hint-title">
        {t("raceHint.title")}
      </h2>
      <div className="race-hint__body">
        <table className="race-hint__table" aria-labelledby="race-hint-title">
          <thead>
            <tr>
              <th scope="col">
                <span className="ta-sr">条件と着順</span>
              </th>
              {FLYING_COLS.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
              <th scope="col">
                <span className="ta-sr">開く</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {hits.slice(0, 2).map((r) => (
              <HintRow key={r.boat_number} entry={r} onOpen={setOpened} />
            ))}
            {third && (
              <tr className="race-hint__row race-hint__more" onClick={() => setOpened(third)}>
                <td colSpan={3}>
                  <span className="race-hint__cond">
                    <BoatBadge n={third.boat_number} size="sm" />
                    <span className="ta-sr">号艇</span>もF持ち（押すと割合が見られます）
                  </span>
                </td>
                <td className="race-hint__go">
                  <button type="button" aria-haspopup="dialog" aria-label={`${third.boat_number}号艇がF持ちの時の割合を開く`}>
                    ›
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="race-hint__note">
          {hits.length > 1 && <span>2艇以上がF持ちのレースだけの値ではありません。</span>}
          <span>過去のレース・{FLYING_SCOPE}</span>
        </p>
      </div>
      {opened && (
        <Suspense fallback={null}>
          <TheorySheet card={cardOf(opened)} onClose={close} />
        </Suspense>
      )}
    </section>
  );
}
// i18n-allow-end
