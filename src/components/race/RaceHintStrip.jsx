import { Suspense, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import BoatBadge from "./BoatBadge";
import InlineFetchError from "../InlineFetchError";
import { lazyPage } from "../lazyPage.js";
import { useRootClass } from "../../hooks/useRootClass";
import { getRaceEntryOfficialRatesBreakdown } from "../../services/raceQueries.js";
import {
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
    title,
    cond,
    likely,
    today: { state: "hit", text: `${boat}号艇 F${count}` },
    meas: { scope: null, bars: [], notes: fixedNote },
  };
};

/**
 * 出走6艇の下の「龍神ヒント」＝そのレースに当てはまる過去の値（BOA-1814）。今は1〜3号艇の F 持ちだけ。
 * 当てはまらないレースは欄ごと出さない。内の艇から最大2行（3艇とも F 持ちのときの値はシートで読める）。
 * 数字は過去の事実で、買い目も着順の約束も書かない。日本語の画面だけ
 */
export default function RaceHintStrip({ raceId }) {
  const { t, i18n } = useTranslation();
  const { rows, failed, retry } = useFlyingEntries(raceId);
  const [opened, setOpened] = useState(null);
  const close = useCallback(() => setOpened(null), []);
  // シートを開いている間の印（画面の下の移動の帯より上に出す。RaceEntrantsSummary.css）
  useRootClass("body", "race-hint-sheet", Boolean(opened));
  if (i18n.language !== "ja") return null;
  // i18n-allow-start: 日本語の画面だけに出す欄（上で ja 以外は返す）
  if (failed) return <InlineFetchError message={`${t("raceHint.title")}を読み込めませんでした`} onRetry={retry} />;
  const hits = rows
    .filter((r) => FLYING_OUTER_WIN[r.boat_number] && r.f_count > 0)
    .slice(0, 2);
  if (hits.length === 0) return null;
  return (
    <section className="race-hint" data-testid="race-hint" aria-label={t("raceHint.title")}>
      <h2 className="race-hint__head">
        {t("raceHint.title")}
        <span className="race-hint__scope">過去のレース・{FLYING_SCOPE}</span>
      </h2>
      <ul className="race-hint__list">
        {hits.map((r) => {
          const { held, none } = FLYING_OUTER_WIN[r.boat_number];
          return (
            <li key={r.boat_number}>
              <button type="button" className="race-hint__row" onClick={() => setOpened(r)}>
                <BoatBadge n={r.boat_number} size="sm" />
                <span className="race-hint__text">
                  F持ち。{outerBoats(r.boat_number)}が1着だったのは{ratePct(held)}%（{held[1].toLocaleString("ja-JP")}レース中）、{r.boat_number}号艇がF持ちでないと{ratePct(none)}%
                </span>
                <span aria-hidden="true">›</span>
              </button>
            </li>
          );
        })}
      </ul>
      {opened && (
        <Suspense fallback={null}>
          <TheorySheet card={cardOf(opened)} onClose={close} />
        </Suspense>
      )}
    </section>
  );
  // i18n-allow-end
}
