/**
 * イン崩れ注意度の実績（BOA-822 task 24、screens S-5）。/accuracy と /winning-technique?tab=volatility で使う。
 * 夜の in_caution_bands.py が書く accuracy_cache.in_caution_accuracy を読むだけ。「公開後」と「公開前の検証」を切り替える。
 * 区分ごとに1号艇の1着率・イン飛び（3着外）と着順の内訳を、全レースの同じ値と並べる（区分の行は InCautionLevelRow、
 * オーナー 2026-11-30 承認の v12）。既定の期間は、公開後の3区分が30レースにそろうまで公開前の検証。
 * 説明は「?」に畳み、参考にするかの判断に要る期間・後出しでないこと・区分の範囲だけ1行で出す（plan.md §14、オーナー 11/30）。
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getInCautionAccuracy } from "../../services/predictionQueries4.js";
import { IN_CAUTION_CONFIG } from "../../constants/inCautionConfig";
import {
  defaultTab,
  metricInterval,
  placeBreakdown,
} from "../../pure/inCautionMetrics.js";
import {
  inCautionAccuracyView,
  MIN_RATE_N,
  pct1,
} from "../../utils/inCautionAccuracy";
import { errorMessageOf } from "../../utils/errorMessage.js";
import { trackEvent } from "../../utils/analytics";
import { useVisibleOnce } from "../../hooks/useVisibleOnce";
import { cautionVisibleEvent } from "../../utils/cautionEvents";
import TermHintButton from "../race/TermHintButton";
import InCautionLevelRow, { PlaceLegend } from "./InCautionLevelRow";
import "./InCautionAccuracyChart.css";

const [LOW, HIGH] = IN_CAUTION_CONFIG.thresholds;
/** "2025-06-01" → "2025/6/1" */
const ymd = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}/${m}/${d}`;
};

/** from〜through の日数（両端を含む） */
const daysBetween = (from, through) =>
  Math.round((Date.parse(through) - Date.parse(from)) / 86400000) + 1;

function StatusNote({ status, t }) {
  return (
    <>
      {status === "loading" && (
        <p className="ica-note">{t("accuracy.inCaution.loading")}</p>
      )}
      {status === "error" && (
        <p className="ica-note">{t("accuracy.inCaution.error")}</p>
      )}
      {status === "empty" && (
        <p className="ica-note">{t("accuracy.inCaution.empty")}</p>
      )}
    </>
  );
}

function TabSwitch({ tab, post, pre, setChosen, t }) {
  return (
    <div className="ica-switch" role="group">
      <button
        type="button"
        className="ica-switch-btn"
        aria-pressed={tab === "post"}
        disabled={!post}
        onClick={() => setChosen("post")}
      >
        {post
          ? t(
              post.from === post.through
                ? "accuracy.inCaution.tabPostDay"
                : "accuracy.inCaution.tabPostRange",
              { from: ymd(post.from), through: ymd(post.through) },
            )
          : t("accuracy.inCaution.tabPostNone")}
      </button>
      <button
        type="button"
        className="ica-switch-btn"
        aria-pressed={tab === "pre"}
        disabled={!pre}
        onClick={() => setChosen("pre")}
      >
        {pre
          ? t("accuracy.inCaution.tabPre", {
              from: ymd(pre.from),
              to: ymd(pre.to),
            })
          : t("accuracy.inCaution.tabPreNone")}
      </button>
    </div>
  );
}

/** 「?」の中のぶれ幅（割合を出した区分だけ。例「崩れやすい 1着率 33.7〜34.9% イン飛び 31.7〜32.9%」） */
const marginsText = (section, t) =>
  ["high", "mid", "low"]
    .map((level) => {
      const parts = ["win", "out3"]
        .map((m) => [m, metricInterval(section.byLevel?.[level], m, MIN_RATE_N)])
        .filter(([, iv]) => iv)
        .map(
          ([m, [lo, hi]]) =>
            `${t(`accuracy.inCaution.metric.${m}`)} ${pct1(lo)}${t("accuracy.inCaution.rangeDash")}${pct1(hi)}%`,
        );
      return parts.length
        ? `${t(`inCaution.level.${level}`)} ${parts.join(" ")}`
        : null;
    })
    .filter(Boolean)
    .join(t("listSeparator"));

/** 「?」の頭の集計期間 */
const periodOf = (section, tab, t) =>
  t(tab === "post" ? "accuracy.inCaution.periodPost" : "accuracy.inCaution.periodPre", {
    from: ymd(section.from),
    to: ymd(section.to ?? section.through),
    through: ymd(section.through ?? section.to),
    n: (section.base?.n ?? 0).toLocaleString(),
  });

function BarsCard({ view, section, tab, t }) {
  // 区分の件数の合計が全体と合わない理由（#1606 ファン評価2周目 P2）・公開からの日数は「?」へ
  const extra = [
    section.sparse?.n > 0 &&
      t("accuracy.inCaution.sparseNote", { n: section.sparse.n.toLocaleString() }),
    tab === "post" &&
      view.rows.some((r) => r.rate === null) &&
      t("accuracy.inCaution.fewNote", {
        days: daysBetween(section.from, section.through),
      }),
  ].filter(Boolean);
  return (
    <div className="ica-card">
      <div className="ica-card-head">
        <h3 className="ica-card-title">{t("accuracy.inCaution.barsTitleResults")}</h3>
        <TermHintButton
          termKey={
            placeBreakdown(section.base, 1)
              ? "inCautionAccuracyBars"
              : "inCautionAccuracyBarsPlain"
          }
          period={periodOf(section, tab, t)}
          values={{ margins: marginsText(section, t), extra: extra.join("") }}
        />
      </div>
      {placeBreakdown(section.base, 1) && <PlaceLegend t={t} />}
      <p className="ica-note">
        {t("accuracy.inCaution.ranges", { low: LOW, high: HIGH, midHi: HIGH - 1 })}
      </p>
      <ul className="ica-rows">
        {view.rows.map((row) => (
          <InCautionLevelRow
            key={row.level}
            row={row}
            sums={section.byLevel?.[row.level]}
            baseSums={section.base}
            t={t}
          />
        ))}
      </ul>
    </div>
  );
}

function InCautionAccuracyChart() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading");
  const [chosen, setChosen] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getInCautionAccuracy()
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setStatus(d?.prelaunch || d?.postlaunch ? "ready" : "empty");
      })
      .catch((err) => {
        console.error("in_caution_accuracy:", errorMessageOf(err));
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 段ごとの実績が画面に入ったら、ページごとに1回 caution_visible（BOA-822 task 27。/accuracy・/winning-technique 共通）
  const visibleRef = useVisibleOnce(
    status === "ready" ? `accuracy|${window.location.pathname}` : null,
    () => {
      const ev = cautionVisibleEvent({ surface: "accuracy" });
      if (ev) trackEvent(ev.name, ev.params);
    },
  );
  const post = data?.postlaunch ?? null;
  const pre = data?.prelaunch ?? null;
  // 既定は、公開後の3区分が30レースにそろうまで公開前の検証（オーナー 2026-11-30）
  const tab = chosen ?? defaultTab(post, pre, MIN_RATE_N);
  const section = tab === "post" ? post : pre;
  const view = inCautionAccuracyView(section);

  return (
    <section className="ica" aria-labelledby="ica-title" ref={visibleRef}>
      <div className="ica-title-row">
        <h2 id="ica-title" className="ica-title">
          {t("accuracy.inCaution.title")}
        </h2>
        {/* 説明文と注意度の作り方・出る場所は「?」に畳む（オーナー 2026-11-30） */}
        <TermHintButton termKey="inCautionAccuracyAbout" />
      </div>
      <StatusNote status={status} t={t} />
      {status === "ready" && (
        <>
          <TabSwitch
            tab={tab}
            post={post}
            pre={pre}
            setChosen={setChosen}
            t={t}
          />
          {!post && (
            <p className="ica-note">{t("accuracy.inCaution.postNone")}</p>
          )}
          {view && (
            <>
              {/* 参考にするかの判断に要る前提（期間と母数・後出しでないこと）は1行で（ファン評価 11/30） */}
              <p className="ica-note ica-period" data-testid="ica-period">
                {tab === "post"
                  ? t("accuracy.inCaution.periodLinePost", {
                      days: daysBetween(section.from, section.through),
                      n: view.base.n.toLocaleString(),
                    })
                  : t("accuracy.inCaution.periodLinePre", {
                      n: view.base.n.toLocaleString(),
                    })}
              </p>
              <BarsCard view={view} section={section} tab={tab} t={t} />
            </>
          )}
          <p className="ica-note">{t("inCaution.disclaimer")}</p>
        </>
      )}
    </section>
  );
}

export default InCautionAccuracyChart;
