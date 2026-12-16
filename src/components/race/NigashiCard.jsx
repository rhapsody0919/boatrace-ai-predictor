/**
 * 2号艇の選手本人の、進入2コースで1コースの艇に逃げで1着を取られた走（逃し率、オーナー 2026-11-25）。
 * 値は親（RaceWakuInfoTab）が持つ、レースより前の本人の走（records）から作る（まくられ・差されのカードと同じ材料と期間）。
 * records: undefined＝取得中、null＝取得失敗、配列＝取得済み。失敗を「0走」に倒さない。
 * 全国の基準は venue_course_technique_baseline から1行で添える。選手の特徴としては読ませない（注記）。
 * 画面は値・母数と比べる相手（全国）の数字の2行だけ。定義・2つの期間・全国の集計の時点・読み方・偶然のぶれは見出しの「?」へ
 * （indicator-parts/plan.md §14、オーナー 2026-12-09「作り直す」）。30走未満の薄い色と期間の置き場は隣の
 * まくられ・差されのカード（Course1LossCard の is-muted・TermHintButton の period）にそろえる。行の名前は何の値かを言い切る
 * （「楠将太郎の2コースの逃がし率」「全国の2コースの逃がし率」、オーナー 12/9）。走数は % の左に置き、本人と全国の % の右端をそろえる
 * （visual-designer 12/9）。名前は長さが選手で変わり、375px で4文字の名前でも余りが約20px・PC の右の列では折り返したので、
 * 2行とも名前の段の下に数字の段を置く形にそろえる（取りまとめ 12/9、測った結果）。数字は右寄せで % の右端をそろえる。
 * 事実の記録なので「結果を保証しない」の断りは付けない（オーナー 2026-11-25）。
 */
import { useTranslation } from "react-i18next";
import BoatBadge from "./BoatBadge";
import RacerGradeBadge from "../racer/RacerGradeBadge";
import TermHintButton from "./TermHintButton";
import LossRateBar from "./LossRateBar";
import { buildNigashiBreakdown } from "../../pure/nigashiStats.js";
import { useNigashiBaseline } from "../../hooks/useNigashiBaseline";
import { getDaysAgoJST } from "../../utils/dateUtils";
import { RACE_PAGE_FROM } from "../../utils/analogySimilarDisplay";
import "./Course1LossCard.css";

const COURSE = 2;
const slash = (date) => (date ? date.replaceAll("-", "/") : date);
// 走数は % の左。隣のカードの dd small（% の右に付く）の余白を左右で入れ替える
const RUNS_STYLE = { marginLeft: 0, marginRight: "var(--spacing-1, 0.25rem)" };
// 名前の段の下に数字の段（右寄せ）。隣のカードの行（横並び）の余白はそのまま
// 名前と数字を1つの塊に寄せ、塊どうしは細線と上下の余白で分ける（visual-designer 12/9 P3）
const ROW_STYLE = { flexWrap: "wrap", rowGap: 0 };
// 目立つ順は % ＞ 走数・名前（オーナー 12/9「名前の段の字のほうが、主役の数字より目立って見える」）。
// 名前は注の段の字（sm）と副の色、% は本文より1段上（xl）の太字（design-system.md のタイポグラフィ）
const NAME_STYLE = {
  flexBasis: "100%",
  fontSize: "var(--font-size-sm)",
  color: "var(--text-secondary)",
};
const PCT_STYLE = {
  fontSize: "var(--font-size-xl)",
  fontWeight: "var(--font-weight-semibold)",
};
const VALUE_STYLE = { marginLeft: "auto" };

// 基準の表は毎朝、今日から見た期間で作り直す。レースの日が期間の終わり以前なら、そのレースより後の走（同じ日の後のレースを含む）が入っている
// （E-23、オーナー 12/9: 表は替えず注記だけ）。時計でなく期間の終わりと比べるので、本当に後の走が入るときだけ「?」の集計期間の段に足す
function baselineIncludesLater(baseline, raceDate) {
  return (
    typeof raceDate === "string" &&
    typeof baseline?.to === "string" &&
    raceDate <= baseline.to
  );
}

// 「?」の集計期間の段: 選手（当社データ）と全国の2つの期間。全国が読めないときは選手の期間だけ
function hintPeriod(text, range, baseline, raceDate) {
  if (!baseline?.to) return `${range.from}〜${range.to}`;
  const both = text("hintPeriod", {
    ...range,
    bfrom: slash(baseline.from),
    bto: slash(baseline.to),
  });
  return baselineIncludesLater(baseline, raceDate)
    ? `${both}${text("hintPeriodLater")}`
    : both;
}

function NationalRow({ text, baseline }) {
  if (baseline === undefined || baseline?.empty) return null;
  return (
    <div className="course1-loss-row" style={ROW_STYLE}>
      <dt style={NAME_STYLE}>{text("rowNational")}</dt>
      {baseline === null ? (
        <dd role="alert">{text("baselineError")}</dd>
      ) : (
        <dd data-testid="nigashi-national" style={VALUE_STYLE}>
          <small style={RUNS_STYLE}>
            {text("runsNational", {
              runs: baseline.runs.toLocaleString("ja-JP"),
            })}
          </small>
          <span style={PCT_STYLE}>{text("rate", { pct: baseline.pct })}</span>
        </dd>
      )}
      {baseline !== null && <LossRateBar pct={baseline.pct} national />}
    </div>
  );
}

export default function NigashiCard({ player, records, now, raceDate }) {
  const { t } = useTranslation();
  const baseline = useNigashiBaseline();
  if (!player) return null;
  const text = (key, options) => t(`wakuInfo.nigashi.${key}`, options);
  const name = player.name?.replace(/\s+/g, "");
  const b = Array.isArray(records)
    ? buildNigashiBreakdown(records, COURSE, { now })
    : null;
  // 0走のときは期間の端が走から決まらないので、当社データの開始日とレースの前日を出す
  const range = b && {
    from: slash(b.from ?? RACE_PAGE_FROM),
    to: slash(b.to ?? getDaysAgoJST(1, now)),
  };
  const body = () => {
    if (records === undefined)
      return <p className="rwit-loading">{t("wakuInfo.loading")}</p>;
    if (records === null)
      return (
        <p className="rwit-empty" role="alert">
          {text("fetchError")}
        </p>
      );
    if (b.n === 0)
      return <p className="course1-loss-sub">{text("empty", range)}</p>;
    return (
      <dl className="course1-loss-rows">
        {/* 30走未満は隣のカード・6艇の表の走数の少ない艇と同じ薄い色で（割合は出す） */}
        <div
          className={`course1-loss-row${b.n >= 30 ? "" : " is-muted"}`}
          style={ROW_STYLE}
        >
          <dt style={NAME_STYLE}>
            <span translate="no">{name}</span>
            {text("rowSelf")}
          </dt>
          <dd data-testid="nigashi-value" style={VALUE_STYLE}>
            <small style={RUNS_STYLE}>
              {text("runs", { n: b.n, count: b.count })}
            </small>
            <span style={PCT_STYLE}>{text("rate", { pct: b.pct })}</span>
          </dd>
          <LossRateBar pct={b.pct} />
        </div>
        <NationalRow text={text} baseline={baseline} />
      </dl>
    );
  };
  return (
    // 右の列で決まり手のカードの上に積む。PC の下の段は子の余白を0にそろえる（RaceWakuInfoTabPc.css）ので、
    // ここだけ下の余白を持つ（値はスマホの .rwit-card の margin-bottom と同じ）
    <section
      className="rwit-card course1-loss"
      data-testid="nigashi-card"
      style={{ marginBottom: "var(--spacing-3)" }}
    >
      <h3 className="rwit-card-title">
        {text("title")}
        {b?.n > 0 && (
          <TermHintButton
            termKey="nigashi"
            period={hintPeriod(text, range, baseline, raceDate)}
          />
        )}
      </h3>
      <p className="course1-loss-who">
        <BoatBadge n={COURSE} size="xs" />
        <span className="course1-loss-name" translate="no">
          {name}
        </span>
        <RacerGradeBadge grade={player.grade} />
      </p>
      {body()}
    </section>
  );
}
