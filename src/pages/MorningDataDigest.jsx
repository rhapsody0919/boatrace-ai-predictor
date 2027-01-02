/**
 * MorningDataDigest - 「本日のデータ一覧」ページ（BOA-402、/today）
 *
 * 設計: docs/design/morning-data-digest/{spec,screens,plan}.md
 *
 * ## このページが読むもの
 *
 * morning_digest_days / morning_digest_rows の **2表だけ**（ADR-0070）。
 * 抽出・閾値判定・注目レースの選定はすべて早朝バッチ
 * （scripts/daily/generate-morning-digest.js）で済んでおり、ここでは表示しかしない。
 * これによりWeb表示とSNS下書きが同じ行を読むことになり、値が食い違わない。
 *
 * ## 4つの状態を区別する（spec §6）
 *
 *   loading / 取得失敗 / 未生成 / 生成済み（セクションごとに0件もありうる）
 *
 * とくに「未生成」と「該当0件」を混同しない。前者は朝のバッチがまだ走っていない
 * （JST 05:30頃に公開）、後者は条件に合うレースが無かった、で意味が違う。
 *
 * ## 多言語
 *
 * **ja専用（ja-only）**。TRANSLATED_PATHS に登録しない。
 */
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Header from "../components/Header";
import Breadcrumb from "../components/Breadcrumb";
import LoadingScreen from "../components/LoadingScreen";
import InlineFetchError from "../components/InlineFetchError";
import {
  DigestSection,
  FeaturedRaceCard,
  FlyingRacerList,
  ReturnedRacerList,
} from "../components/digest";
import { useMorningDigest, deriveDigestView } from "../hooks/useMorningDigest.js";
import { NigeSection, MakuriSection, NigashiSection } from "../components/digest/DigestRateSections.jsx";
import { getNowHHMMJST, getTodayJST } from "../utils/dateUtils";
import { computeZScore } from "../utils/digestMetrics";
import { featuredRowOf } from "../pure/featuredRacePick.js";
import { liveDayCounts } from "../pure/todayLiveRaces.js";
import { useTodayLiveRaces } from "../hooks/useTodayLiveRaces.js";
import { useSocialMeta } from "../hooks/useSocialMeta";
import { useTranslation } from "react-i18next";
import {
  GLOSSARY_KEY_VOLATILITY,
  MORNING_DIGEST_DISCLAIMER,
  MORNING_DIGEST_GLOSSARY,
  MORNING_DIGEST_GLOSSARY_TITLE,
  MORNING_DIGEST_META,
  MORNING_DIGEST_SECTION_BY_KEY,
} from "../data/morningDigestCopy";
import TodayInCaution from "../components/digest/InCautionDigestSections";
import DailyShortcuts from "../components/digest/DailyShortcuts";
import { isInCautionEnabled, isOuterAlertEnabled } from "../config/featureFlags";
import OuterAlertSection from "../components/digest/OuterAlertSection";
import { useDigestResultLines } from "../components/digest/useDigestResultLines";
import { useHydrated } from "../hooks/useHydrated.js";
import "./MorningDataDigest.css";
import AdSlot from "../components/AdSlot";

// 文言は src/data/morningDigestCopy.js が唯一の出所。AIクローラー向け
// スナップショット（scripts/generate-ai-snapshots.js）も同じ定数を読むため、
// ここに直書きすると片方だけ古くなる
const {
  title: TITLE,
  description: DESCRIPTION,
  canonical: CANONICAL,
  keywords: KEYWORDS,
  h1: H1,
} = MORNING_DIGEST_META;

/** 用語集の行内断片を描く（strong/br を反映する） */
function GlossaryBody({ body }) {
  return body.map((fragment, i) =>
    fragment.br ? (
      <br key={i} />
    ) : fragment.strong ? (
      <strong key={i}>{fragment.text}</strong>
    ) : (
      <span key={i}>{fragment.text}</span>
    ),
  );
}

/** YYYY-MM-DD かどうか（?date= の値をそのままクエリに流さない） */
function isValidDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function formatJaDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const weekday = ["日", "月", "火", "水", "木", "金", "土"][
    new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  ];
  return `${m}月${d}日（${weekday}）`;
}

function DigestHeader({ date, day, isToday, morningCounts, fromUrl }) {
  // 指定の無い日付は端末の今日。サーバーの今日と違い得るので、hydrate の後に出す（行の高さは空白で保つ）
  const dated = useHydrated() || fromUrl;
  return (
    <header className="morning-digest__header">
      <h1 className="morning-digest__title" data-testid="morning-digest-title">
        {H1}
      </h1>
      <p className="morning-digest__date">
        {dated ? formatJaDate(date) : "\u00a0"}
        {day && (
          <>
            {"　"}
            {day.venue_count}会場 {day.race_count}レース{morningCounts && "（朝の時点）"}
          </>
        )}
        {dated && !isToday && (
          <span className="morning-digest__past-badge">過去日</span>
        )}
      </p>
      {day?.window_start && (
        <p className="morning-digest__window">
          <strong>集計期間</strong> {day.window_start} 〜 {day.window_end}（
          {day.window_days}日）／ 調子は直近90日
        </p>
      )}
    </header>
  );
}

function DigestStateNotice({ loading, hasFailed, digest, isToday, onRetry }) {
  return (
    <>
        {loading && <LoadingScreen />}

        {hasFailed && (
          <InlineFetchError
            message="本日のデータ一覧を読み込めませんでした"
            onRetry={onRetry}
          />
        )}

        {digest?.state === "not_generated" && (
          <p className="morning-digest__not-generated">
            {isToday
              ? "本日ぶんはまだ公開されていません（毎朝更新しています。しばらくしてからお試しください）。"
              : "この日のデータは生成されていません。"}
          </p>
        )}
    </>
  );
}

function FlyingSection({ sections, day }) {
  return (
    <DigestSection
      title={MORNING_DIGEST_SECTION_BY_KEY.flying.title}
      description={MORNING_DIGEST_SECTION_BY_KEY.flying.description}
      count={sections.flying?.length ?? 0}
      emptyMessage={MORNING_DIGEST_SECTION_BY_KEY.flying.emptyMessage}
    >
      <FlyingRacerList
        rows={sections.flying ?? []}
        dataComplete={day?.flying_data_complete ?? true}
      />
    </DigestSection>
  );
}

function ReturnedSection({ sections, day }) {
  return (
    <DigestSection
      title={MORNING_DIGEST_SECTION_BY_KEY.returned.title}
      description={MORNING_DIGEST_SECTION_BY_KEY.returned.description}
      count={sections.returned?.length ?? 0}
      emptyMessage={
        MORNING_DIGEST_SECTION_BY_KEY.returned.emptyMessage
      }
    >
      <ReturnedRacerList
        rows={sections.returned ?? []}
        suppressedVenues={day?.suppressed_venues ?? []}
      />
    </DigestSection>
  );
}

function GlossaryEntry({ entry, day }) {
  return (
    <>
      <dt>{entry.term}</dt>
      <dd>
        <GlossaryBody body={entry.body} />
        {/* イン崩れ指数だけは、算出時刻（日替わり）を足す。
            スナップショットには入らない静的でない情報。
            表示文言（term）ではなく安定した key で分岐する */}
        {entry.key === GLOSSARY_KEY_VOLATILITY &&
          day?.generated_at && (
          <>
            {"この数値は "}
            {new Date(day.generated_at).toLocaleString("ja-JP", {
              timeZone: "Asia/Tokyo",
              month: "numeric",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
            {" 時点のものです。"}
          </>
        )}
      </dd>
    </>
  );
}

function NotesSection({ day }) {
  return (
    <section
      className="morning-digest__notes"
      data-testid="morning-digest-notes"
    >
      <h2 className="morning-digest__notes-title">
        {MORNING_DIGEST_GLOSSARY_TITLE}
      </h2>
      <dl className="morning-digest__notes-list">
        {MORNING_DIGEST_GLOSSARY.map((entry) => (
          <GlossaryEntry key={entry.key} entry={entry} day={day} />
        ))}
      </dl>
      <p className="morning-digest__disclaimer">
        {MORNING_DIGEST_DISCLAIMER}
      </p>
      <p className="morning-digest__back">
        <Link to="/">ホームに戻る</Link>
      </p>
    </section>
  );
}

/**
 * 注目レースは画面を開いた時に1回選ぶ（開いている間に入れ替えない）。選び方は featuredRowOf。
 * 当日は今の締切と中止が届いてから選ぶ。届くまでは朝の値で選んだカードを見せずに置いて高さを取り、届かなければ（取得の失敗）朝の値で選ぶ。
 * 選んだレースが後で中止と分かったときだけ選び直す（最初の失敗の後に届いた・開いている間に中止が決まった）
 */
const zOfMakuri = (r) => computeZScore({ rate: r.metric_value, expected: r.metric_expected, n: r.sample_size });

function useFeaturedPick(rawView, isToday, todayLive) {
  const pickFeatured = (fromDay) =>
    featuredRowOf({ ...rawView, day: fromDay }, { enabled: isInCautionEnabled(), nowHHMM: isToday ? getNowHHMMJST() : null, zOf: zOfMakuri });
  const [morningPick] = useState(() => pickFeatured(rawView.day));
  const [picked, setPicked] = useState(isToday ? null : { row: morningPick });
  const lines = useDigestResultLines({ ...rawView, featured: morningPick }, isToday, todayLive);
  if (picked === null && lines.loaded) setPicked({ row: pickFeatured(lines.liveDay) });
  if (picked?.row && lines.isCancelledNow(picked.row)) {
    const next = pickFeatured(lines.liveDay);
    if (next?.race_id !== picked.row.race_id) setPicked({ row: next }); // 朝の保存の行しか無い日は同じ行が返る（中止の札のまま残す）
  }
  return { lines, featured: lines.liveRow(picked?.row ?? null), waitingRow: picked === null ? morningPick : null };
}

/** 取得の失敗。今の締切と中止も取れていない当日は、出している値がいつの物かも書く */
function ResultsError({ error, morningValues }) {
  if (!error) return null;
  return <InlineFetchError message={`紹介のレースの結果を読み込めませんでした。時間をおいて開き直してください${morningValues ? "（締切と中止は朝の時点のもの）" : ""}`} />;
}

function GeneratedDigest({ view: rawView, t, isToday, todayLive, morningCounts }) {
  const { day } = rawView;
  const { lines, featured, waitingRow } = useFeaturedPick(rawView, isToday, todayLive);
  const { resultLine, confirmedOf, cautionResult, cautionConfirmed, liveDay, liveLists, live, error } = lines;
  const { sections, nigashiList, nigashiCourse3 } = liveLists;
  return (
    <>
      <ResultsError error={error} morningValues={isToday && !live} />

      {featured && <FeaturedRaceCard row={featured} resultLine={resultLine("featured", featured)} />}
      {waitingRow && (
        <div style={{ visibility: "hidden" }} aria-hidden="true"><FeaturedRaceCard row={waitingRow} resultLine={resultLine("featured", waitingRow)} /></div>
      )}

      {/* 当日の全レースのイン崩れ注意度（オーナー承認 2026-11-30）。過去日でキーが無ければ出さない */}
      {isInCautionEnabled() && day && <TodayInCaution day={liveDay} morningTotal={morningCounts} resultOf={cautionResult} confirmedOf={cautionConfirmed} />}

      {/* 途中の広告は注意度の一覧を読み終えた後、選手の節の前の区切りに 300×250 を1つ（オーナー 2026-12-09） */}
      <AdSlot placement="todayMid" />

      <NigeSection sections={sections} day={day} t={t} resultLine={resultLine} confirmedOf={confirmedOf} />

      <MakuriSection sections={sections} t={t} resultLine={resultLine} confirmedOf={confirmedOf} />

      <NigashiSection
        nigashiList={nigashiList}
        nigashiCourse3={nigashiCourse3}
        t={t}
        resultLine={resultLine}
        confirmedOf={confirmedOf}
      />

      <FlyingSection sections={sections} day={day} />

      <ReturnedSection sections={sections} day={day} />

      <NotesSection day={day} />
    </>
  );
}

function MorningDataDigest() {
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const dateParam = searchParams.get("date");
  const date = isValidDate(dateParam) ? dateParam : getTodayJST();
  const isToday = date === getTodayJST();

  // 取得は /my の部品と共有（useMorningDigest。loading は日付と試行から導出し、失敗を「データなし」にしない）
  const { digest, hasFailed, loading, retry } = useMorningDigest(date);

  // canonical は ?date= の有無にかかわらず常に /today（薄いページを量産しない）
  useSocialMeta({
    title: TITLE,
    description: DESCRIPTION,
    url: CANONICAL,
    keywords: KEYWORDS,
  });

  const view = deriveDigestView(digest);
  const { day } = view;
  // 当日の「〜会場 〜レース」は、朝の後に中止が確定したレースを除いた今の数にする。今の値が取れなければ朝の数のまま、朝の時点だと断る
  const { live: todayLive, missing: morningCounts } = useTodayLiveRaces(date, isToday);
  const headerDay = day && todayLive ? { ...day, ...liveDayCounts(todayLive) } : day;

  return (
    <>
      <title>{TITLE}</title>
      <meta name="description" content={DESCRIPTION} />
      <link rel="canonical" href={CANONICAL} />

      <Header />
      <div className="morning-digest">
        <Breadcrumb
          items={[
            { name: "ホーム", url: "/" },
            { name: "本日のデータ一覧", url: "/today" },
          ]}
        />
        <DigestHeader date={date} day={headerDay} isToday={isToday} morningCounts={morningCounts} fromUrl={date === dateParam} />
        {/* 近道は今日の物（今日の結果・本日の分析）なので、過去日には出さない（ファン評価2周目） */}
        {isToday && <DailyShortcuts />}
        {/* 外枠が絡みやすいレース（outer-boats-alert FR-1）。今日だけ、新しい節は ja だけ */}
        {isToday && isOuterAlertEnabled() && i18n.resolvedLanguage === "ja" && <OuterAlertSection />}

        <DigestStateNotice
          loading={loading}
          hasFailed={hasFailed}
          digest={digest}
          isToday={isToday}
          onRetry={retry}
        />

        {digest?.state === "generated" && <GeneratedDigest key={`${date}-${day?.generated_at}`} view={view} t={t} isToday={isToday} todayLive={todayLive} morningCounts={morningCounts} />}
        {/* 広告は中身の後にだけ置く（オーナー 2026-12-06「日和の型」） */}
        {digest?.state === "generated" && <AdSlot placement="todayEnd" />}
      </div>
    </>
  );
}

export default MorningDataDigest;
