/**
 * /today のイン崩れ注意度の欄（オーナー承認 2026-11-30）: 崩れやすい・堅めのレース（締切の早い順）と、会場ごとの注意度別のレース数。
 * 材料は朝の生成が morning_digest_days.notes.inCaution に写した当日の全レースの注意度（ADR-0070 の 2026-11-30 の追記）。
 * 段は保存した level をそのまま使い、画面で閾値をかけ直さない。読み方・期間・比べる相手は「?」に畳む（indicator-parts plan §14）。
 */
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import { useMinWidth } from "../../hooks/useMinWidth";
import InCautionBadge from "../race/InCautionBadge";
import TermHintButton from "../race/TermHintButton";
import InlineFetchError from "../InlineFetchError";
import DigestSection from "./DigestSection";
import TodayFold from "./TodayFold";
import {
  readInCautionNotes,
  summarizeInCautionNotes,
} from "../../pure/todayInCautionNotes.js";
import { getTodayJST } from "../../utils/dateUtils";
import "./InCautionDigestSections.css";

const LEVELS = ["high", "mid", "low"];
const ROUND_LABEL = { junyu: "準優勝戦", yusho: "優勝戦" };
const FIRST_OPEN = 6;

const hhmmOf = (r) => String(r.start_time ?? "").slice(0, 5);
const jaDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}年${m}月${d}日`;
};

/** 1号艇の結果の1行（事実だけ。当たり外れの印は出さない）。結果が出る前の締切前の行は出さず、行を伸ばさない */
function CautionResult({ result, closed }) {
  if (!result || (!closed && result.state === "pending")) return null;
  // 「・」の所でだけ折れるよう、区切りごとに折らない塊にする（「2／号艇」「まく／り」と割れない）
  const parts =
    result.state === "cancelled"
      ? ["中止"]
      : result.state === "pending"
        ? ["未確定"]
        : [
            `1号艇 ${result.finish == null ? "着なし" : `${result.finish}着`}`,
            ...(result.finish === 1 ? [] : [`1着は${result.winner}号艇`]),
            ...(result.technique ? [result.technique] : []),
          ];
  return (
    <span className="today-caution-races__result" data-testid="caution-result" data-state={result.state}>
      {parts.map((p, i) => (
        <span key={p} className="today-caution-races__part">{i > 0 && "・"}{p}</span>
      ))}
    </span>
  );
}

function RaceRow({ r, closed, t, localize, result }) {
  return (
    <li className={closed ? "is-closed" : undefined}>
      <Link
        to={localize(`/race/${r.race_id}?tab=aiPrediction`)}
        className="today-caution-races__link"
      >
        <span className="today-caution-races__time">{hhmmOf(r) || "—"}</span>
        <span className="today-caution-races__main">
          <span className="today-caution-races__race" translate="no">
            {t(`venues.${r.venue_code}`)} {r.race_number}R
          </span>
          <span className="today-caution-races__n">
            {ROUND_LABEL[r.round] && <span className="today-caution-races__round">{ROUND_LABEL[r.round]}</span>}
            全国の過去 {r.n.toLocaleString("ja-JP")}件
          </span>
          <CautionResult result={result} closed={closed} />
        </span>
        <InCautionBadge level={r.level} pct={r.pct} />
      </Link>
    </li>
  );
}

function RaceFold({ label, races, closed, resultOf, confirmedOf }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  if (races.length === 0) return null;
  // 確定の件数は締切済みの畳みだけ（締切前の畳みは結果が無く、常に0件になる）
  const confirmed = closed ? confirmedOf(races) : null;
  return (
    <TodayFold
      minWidth={1280}
      className="digest-fold today-caution-races__fold"
      summaryClassName="digest-fold__summary"
      label={`${label} ${races.length}件${confirmed != null ? `（うち確定${confirmed}件）` : ""}`}
      ariaLabel={`${label}のレース`}
    >
      <ol className="today-caution-races">
        {races.map((r) => (
          <RaceRow key={r.race_id} r={r} closed={closed} t={t} localize={localize} result={resultOf(r)} />
        ))}
      </ol>
    </TodayFold>
  );
}

const DISCLAIMER = "過去の実績の割合で、今日の結果を保証するものではありません。";

/** 一覧。締切前の先頭6件を出し、締切前の残りと締切済みは畳む */
function RaceList({ races, nowHHMM, title, emptyMessage, after = null, resultOf, confirmedOf }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const isClosed = (r) => Boolean(nowHHMM && hhmmOf(r) && hhmmOf(r) <= nowHHMM);
  const open = races.filter((r) => !isClosed(r));
  return (
    <DigestSection title={title} count={races.length} emptyMessage={emptyMessage} after={after}>
      {open.length > 0 && (
        <ol className="today-caution-races">
          {open.slice(0, FIRST_OPEN).map((r) => (
            <RaceRow key={r.race_id} r={r} closed={false} t={t} localize={localize} result={resultOf(r)} />
          ))}
        </ol>
      )}
      {/* 過去日（nowHHMM が null）は締切前・締切済みを分けない */}
      <RaceFold label={nowHHMM ? "締切前の残り" : "残り"} races={open.slice(FIRST_OPEN)} closed={false} resultOf={resultOf} confirmedOf={confirmedOf} />
      <RaceFold label="締切済み" races={races.filter(isClosed)} closed resultOf={resultOf} confirmedOf={confirmedOf} />
    </DigestSection>
  );
}

/** 会場の表の1枚ぶん。計の行は最後の表だけが持つ */
function VenueTable({ rows, totals }) {
  const { t } = useTranslation();
  return (
    <table className="today-caution-venues">
      <thead>
        <tr>
          <th scope="col">会場</th>
          {LEVELS.map((l) => <th scope="col" key={l}><InCautionBadge level={l} /></th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((v) => (
          <tr key={v.venueCode}>
            <th scope="row" translate="no">{t(`venues.${v.venueCode}`)}</th>
            {LEVELS.map((l) => (
              <td key={l} className={v[l] === 0 ? "is-zero" : undefined}>
                {v[l]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {totals && (
        <tfoot>
          <tr>
            <th scope="row">計</th>
            {LEVELS.map((l) => <td key={l}>{totals[l]}</td>)}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

/** 表を2枚に分ける幅。右の欄が約 550px 以上になる画面（外枠 1560px 以上）。それより狭いと2枚は窮屈なので1枚のまま */
const VENUE_SPLIT_MIN_WIDTH = 1900;

/** 朝の後に中止になって、一覧と数から外した件数の断り（当日だけ） */
function CancelledNote({ count }) {
  return count > 0 ? <p className="today-caution-races__disclaimer" data-testid="today-caution-cancelled">中止で外したレース {count}件</p> : null;
}

function VenueCounts({ venues, ic, hint, morningTotal }) {
  const split = useMinWidth(VENUE_SPLIT_MIN_WIDTH);
  const totals = Object.fromEntries(LEVELS.map((l) => [l, venues.reduce((a, v) => a + v[l], 0)]));
  // 上の表を1行多くして、奇数でも下が長くならない（下は「計」の行がある）
  const half = Math.ceil(venues.length / 2);
  return (
    <DigestSection
      title={<>会場ごとのイン崩れ注意度{hint}</>}
      description={`注意度別のレース数（${ic.racesTotal}レース中${ic.counted}レース）${morningTotal ? "（朝の時点）" : ""}`}
      after={<CancelledNote count={ic.cancelled} />}
    >
      {split ? (
        <div className="today-caution-venues-pair">
          <VenueTable rows={venues.slice(0, half)} />
          <VenueTable rows={venues.slice(half)} totals={totals} />
        </div>
      ) : (
        <VenueTable rows={venues} totals={totals} />
      )}
    </DigestSection>
  );
}

const nowHHMMJST = () =>
  new Date().toLocaleTimeString("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hour12: false });

/** notes を検査して読む。形の不正（RangeError）は欄の取得失敗として出す（「データなし」にしない） */
function readNotes(day) {
  try {
    return { ic: readInCautionNotes(day.notes), failed: false };
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    console.error("本日のイン崩れ注意度の形が不正です:", error);
    return { ic: null, failed: true };
  }
}

const ANCHOR = "in-caution";

// トップの「崩れやすい・堅めの全レースを見る」（/today#in-caution）で来たときは、欄が出たら1回だけ欄の頭まで下げる。
// 欄はデータの後に出るので、ブラウザのアンカーの移動は効かない。sticky のヘッダーに隠れない位置にする（ファン評価 #4013）
function useAnchorScroll(shown) {
  const ref = useRef(null);
  const done = useRef(false);
  useEffect(() => {
    if (!shown || done.current || window.location.hash !== `#${ANCHOR}`) return;
    done.current = true;
    const header = document.querySelector(".app-header")?.getBoundingClientRect().height ?? 0;
    const top = ref.current?.getBoundingClientRect().top;
    if (top != null) window.scrollTo({ top: top + window.scrollY - header - 8 });
  }, [shown]);
  return ref;
}

/** resultOf: レースの1号艇の結果（useDigestResultLines の cautionResult）、confirmedOf: 一覧の確定件数。取得前・失敗は null を返す。morningTotal: 今の全レースが取れず、総数が朝の数のままか */
export default function TodayInCaution({ day, morningTotal = false, resultOf = () => null, confirmedOf = () => null }) {
  const { ic, failed } = readNotes(day);
  const ref = useAnchorScroll(Boolean(ic && ic.counted > 0));
  if (failed)
    return <InlineFetchError message="本日のイン崩れ注意度を読み込めませんでした" />;
  // 過去日（キーが無い・版が違う）と、注意度が1件も無い日（生成が予測より先に走った日）は欄を出さない
  // 全部が中止の日は、欄が黙って消えないように断りだけ残す
  if (ic?.counted === 0 && ic.cancelled > 0)
    return <DigestSection title="今日のイン崩れ注意度"><CancelledNote count={ic.cancelled} /></DigestSection>;
  if (!ic || ic.counted === 0) return null;
  const { venues, high, low } = summarizeInCautionNotes(ic);
  const nowHHMM = day.digest_date === getTodayJST() ? nowHHMMJST() : null;
  const listProps = { nowHHMM, resultOf, confirmedOf };
  const hint = (
    <TermHintButton
      termKey="todayInCaution"
      values={{ basePct: ic.basePct ?? "—", windowDays: day.window_days ?? "—" }}
      period={ic.through ? `全国の過去レース 2019年4月〜${jaDate(ic.through)}` : undefined}
    />
  );
  return (
    <div className="today-caution-split" data-testid="today-in-caution" id={ANCHOR} ref={ref}>
      <div className="today-caution-split__list">
        <RaceList
          races={high}
          {...listProps}
          title={<>イン崩れ注意度が「崩れやすい」の<span className="today-caution-split__tail">レース{hint}</span></>}
          emptyMessage="イン崩れ注意度が「崩れやすい」のレースはありません"
        />
        <RaceList
          races={low}
          {...listProps}
          title={<>イン崩れ注意度が「堅め」の<span className="today-caution-split__tail">レース{hint}</span></>}
          emptyMessage="イン崩れ注意度が「堅め」のレースはありません"
          after={
            <p className="today-caution-races__disclaimer">{DISCLAIMER}</p>
          }
        />
      </div>
      <div className="today-caution-split__venues">
        <VenueCounts venues={venues} ic={ic} hint={hint} morningTotal={morningTotal} />
      </div>
      {/* 1280px 以上の3列では、両方の一覧に掛かる断りを左の2列の下に1つ出す（一覧の中の物は CSS で隠す） */}
      <p className="today-caution-races__disclaimer today-caution-split__disclaimer-wide">{DISCLAIMER}</p>
    </div>
  );
}
