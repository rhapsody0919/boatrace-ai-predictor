import { useTranslation } from "react-i18next";
import TermHintButton from "../TermHintButton";
import useAnalogyContribution from "../../../hooks/useAnalogyContribution";
import { SCOPE_LINE } from "./analogyColors";
import { fmtDate } from "../../../utils/analogyFormat";
import { directionText, to100 } from "../../../utils/analogyOutlook";
import { roundToTotal } from "../../../utils/analogyContribution";

const k = "aiPredictionTab.analogy.outlook";

/** 外側の details と summary（どの状態でも同じ殻） */
function OutlookShell({ children }) {
  const { t } = useTranslation();
  return (
    <details className="af-details af-ai">
      {/* 名は「AIの見立て（補助）」で止め、説明は見出しの「?」（plan.md §14、G1 束8 R-82、オーナー承認 2026-12-01） */}
      <summary>{t(`${k}.summaryShort`)}</summary>
      {children}
    </details>
  );
}

function OutlookError({ retry }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="af-warn">{t("aiPredictionTab.analogy.states.error")}</p>
      <button type="button" className="af-btn" onClick={retry}>
        {t("aiPredictionTab.analogy.states.retry")}
      </button>
    </>
  );
}

function OutlookLoading() {
  const { t } = useTranslation();
  return (
    <p className="af-sub">{t("aiPredictionTab.analogy.states.loading")}</p>
  );
}

/** 項目の割合はテーマの中での比で、テーマの % に合計をそろえる（内訳の share とテーマの割合は分母が
 *  違うので、そのままだと合わない。学習側の回答 2026-10-06、旧 ContributionBreakdown と同じ） */
function groupsWithPct(row, key, themePct) {
  const groups = row.breakdown?.[key] ?? [];
  const gp = roundToTotal(
    groups.map((g) => g.share),
    themePct,
  );
  return groups.map((g, gi) => ({ ...g, pct: gp[gi] }));
}

function OutlookItem({ g, boat }) {
  const { t } = useTranslation();
  // 向きが決まらない項目（direction "none"）は文を出さない。「向きははっきりしない」は外す（G1 束8 R-82、
  // オーナー承認 2026-12-01）。directionText の返す文は verify-analogy-outlook-tips が固定しているので画面の側で外す
  const dir =
    g.direction === "none" ? null : directionText(g.key, g.direction, t);
  const name =
    g.key === "national" && boat === 1
      ? t(`${k}.groups.nationalBoat1`)
      : t(`${k}.groups.${g.key}`, g.key);
  return (
    <div className="af-ai-item">
      <span>{name}</span>
      <span className="af-num">{g.pct}%</span>
      {dir && (
        <span className="af-ai-dir">
          {dir}
          {g.key === "wind" && t(`${k}.windNote`)}
        </span>
      )}
    </div>
  );
}

function OutlookTheme({ th, row, boat, share, max, pct }) {
  const { t } = useTranslation();
  return (
    <details className="af-ai-theme">
      <summary>
        <span aria-hidden="true">▸</span>
        <span>{t(`${k}.themes.${th.key}`, th.name)}</span>
        <span className="af-trk" style={{ height: 9 }}>
          <span
            className="af-trk-f"
            style={{
              width: `${(share / max) * 100}%`,
              background: SCOPE_LINE[boat],
            }}
          />
        </span>
        <span className="af-num">{pct}%</span>
      </summary>
      <div className="af-ai-items">
        {groupsWithPct(row, th.key, pct).map((g) => (
          <OutlookItem key={g.key} g={g} boat={boat} />
        ))}
      </div>
    </details>
  );
}

function OutlookReady({ row, data, boat, target }) {
  const { t } = useTranslation();
  // その段のモデルに無いテーマ（展示前の天候・水面。plan「向きの計算」）は割合も内訳も無いので出さない
  const themes = (data.themes ?? []).filter(
    (th) => row.shares?.[th.key] !== undefined,
  );
  const shares = themes.map((th) => row.shares?.[th.key] ?? 0);
  const pct = to100(shares);
  const max = Math.max(...shares, 0.0001);
  const period = data.testPeriod
    ? t("aiPredictionTab.analogy.period", {
        from: fmtDate(data.testPeriod[0]),
        to: fmtDate(data.testPeriod[1]),
      })
    : "—";
  const races = (row.n_races ?? 0).toLocaleString("ja-JP");
  const boat1Pct =
    boat === 1 && row.frame_ratio !== null && row.frame_ratio !== undefined
      ? Math.round(row.frame_ratio * 100)
      : null;
  return (
    <div className="af-ai-body">
      {/* 見出しの下の説明と「見方」「注意」の箇条書きは「?」の中へ。頭に「原因の断定ではない・それがあれば勝てる
          という意味ではない」、1号艇は枠に入れた分。画面には期間と件数の札だけ（plan.md §14、G1 束8 R-82） */}
      <h4 className="af-h3">
        {t(`${k}.heading`, {
          boat,
          finish: t(`${k}.finish.${target}`),
        })}
        <TermHintButton
          termKey={boat1Pct === null ? "analogyOutlook" : "analogyOutlookBoat1"}
          values={{ period, races, pct: boat1Pct }}
        />
      </h4>
      <p className="af-sub">{t(`${k}.scopeTag`, { period, races })}</p>
      <div className="af-ai-themes">
        {themes.map((th, i) => (
          <OutlookTheme
            key={th.key}
            th={th}
            row={row}
            boat={boat}
            share={shares[i]}
            max={max}
            pct={pct[i]}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * AIの見立て（補助、spec FR-E）。全国の値（数えるレースに連動しない。Q3）。艇番×着順×時点
 * @param {{boat: number, target: 1|2|3, stage: "racecard"|"exhibition"}} props
 */
export default function AiOutlook({ boat, target, stage }) {
  const { t } = useTranslation();
  const { status, data, retry } = useAnalogyContribution({
    venue: 0,
    grade: "all",
    round: "all",
    target,
    stage,
  });
  if (status === "unavailable") return null;
  // 展示前で集計が無いときは準備中の1文だけ（見出し・説明文も隠す。spec FR-E）
  if (status === "preparing")
    return <p className="af-warn">{t(`${k}.preparing`)}</p>;
  // 殻は状態が変わっても同じ位置の同じ details のまま（利用者が開いた open を保つ）
  let body;
  const row = data?.boats?.[String(boat)];
  if (status === "error") body = <OutlookError retry={retry} />;
  else if (!row) body = <OutlookLoading />;
  else
    body = <OutlookReady row={row} data={data} boat={boat} target={target} />;
  return <OutlookShell>{body}</OutlookShell>;
}
