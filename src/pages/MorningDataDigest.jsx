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
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Header from "../components/Header";
import Breadcrumb from "../components/Breadcrumb";
import LoadingScreen from "../components/LoadingScreen";
import InlineFetchError from "../components/InlineFetchError";
import {
  DigestSection,
  DigestCardGrid,
  DigestRaceCard,
  RateWithBaseline,
  FeaturedRaceCard,
  FlyingRacerList,
  ReturnedRacerList,
} from "../components/digest";
import { getMorningDigest } from "../services/scheduleQueries.js";
import { getNowHHMMJST, getTodayJST } from "../utils/dateUtils";
import { NIGASHI_LIST_COURSE, computeZScore } from "../utils/digestMetrics";
import { pickStormRace, stormFeaturedRow } from "../pure/featuredRacePick.js";
import { readInCautionNotes } from "../pure/todayInCautionNotes.js";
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

function renderRateCard(row, keyPrefix, label, t, resultLine) {
  return (
    <DigestRaceCard key={`${keyPrefix}-${row.rank}`} row={row} collapsible resultLine={resultLine(keyPrefix, row)}>
      {(expanded) => (
        <RateWithBaseline
          expanded={expanded}
          label={label}
          rate={row.metric_value}
          skillDelta={row.metric_skill_delta}
          baselineGrade={row.detail?.baselineGrade ?? null}
          venueName={t(`venues.${row.venue_code}`)}
          venueBaseline={row.metric_venue_baseline}
          sampleSize={row.sample_size}
          isSmallSample={row.is_small_sample}
          rate90d={row.rate_90d}
          sampleSize90d={row.sample_size_90d}
        />
      )}
    </DigestRaceCard>
  );
}

function deriveDigestView(digest) {
  const sections = digest?.sections ?? {};
  const day = digest?.day ?? null;
  const featured = sections.featured?.[0] ?? null;
  const nigashiList = (sections.nigashi ?? []).filter(
    (r) => r.course === NIGASHI_LIST_COURSE,
  );
  const nigashiCourse3 = (sections.nigashi ?? []).filter(
    (r) => r.course === NIGASHI_LIST_COURSE + 1,
  );
  return { sections, day, featured, nigashiList, nigashiCourse3 };
}

function DigestHeader({ date, day, isToday }) {
  return (
    <header className="morning-digest__header">
      <h1 className="morning-digest__title" data-testid="morning-digest-title">
        {H1}
      </h1>
      <p className="morning-digest__date">
        {formatJaDate(date)}
        {day && (
          <>
            {"　"}
            {day.venue_count}会場 {day.race_count}レース
          </>
        )}
        {!isToday && (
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

function NigeSection({ sections, day, t, resultLine, confirmedOf }) {
  return (
    <DigestSection
      title={MORNING_DIGEST_SECTION_BY_KEY.nige.title}
      description={MORNING_DIGEST_SECTION_BY_KEY.nige.description}
      count={sections.nige?.length ?? 0}
      total={day?.notes?.sectionCounts?.nigeCandidates ?? null}
      confirmed={confirmedOf("nige", sections.nige ?? [])}
    >
      <DigestCardGrid rows={sections.nige ?? []}>
        {(row) =>
          renderRateCard(row, "nige", "1コースに入ったときに逃げ切った割合", t, resultLine)
        }
      </DigestCardGrid>
    </DigestSection>
  );
}

function MakuriSection({ sections, t, resultLine, confirmedOf }) {
  return (
    <DigestSection
      title={MORNING_DIGEST_SECTION_BY_KEY.makuri.title}
      description={MORNING_DIGEST_SECTION_BY_KEY.makuri.description}
      count={sections.makuri?.length ?? 0}
      notice={MORNING_DIGEST_SECTION_BY_KEY.makuri.notice}
      confirmed={confirmedOf("makuri", sections.makuri ?? [])}
    >
      <DigestCardGrid rows={sections.makuri ?? []}>
        {(row) =>
          renderRateCard(row, "makuri", `${row.course}コースに入ったときにまくりで1着になった割合`, t, resultLine)
        }
      </DigestCardGrid>
    </DigestSection>
  );
}

function NigashiSection({ nigashiList, nigashiCourse3, t, resultLine, confirmedOf }) {
  const renderNigashiCard = (row) =>
    renderRateCard(
      row,
      "nigashi",
      `${row.course}コースに入ったときに1号艇に逃げ切られた割合`,
      t,
      resultLine,
    );
  return (
    <>
            {/* 逃がしは当日の2号艇を一覧に、3号艇は折りたたみの中に出す。4〜6号艇は出さない（過去日の保存に
                残っていても出さない。2026-10-15 オーナー承認） */}
            <DigestSection
              title={MORNING_DIGEST_SECTION_BY_KEY.nigashi.title}
              description={MORNING_DIGEST_SECTION_BY_KEY.nigashi.description}
              count={nigashiList.length}
              confirmed={confirmedOf("nigashi", nigashiList)}
              emptyMessage={MORNING_DIGEST_SECTION_BY_KEY.nigashi.emptyMessage}
              after={
                nigashiCourse3.length > 0 && (
                  <details className="digest-fold" data-testid="nigashi-course3">
                    <summary className="digest-fold__summary">
                      {MORNING_DIGEST_SECTION_BY_KEY.nigashi.course3Title}（
                      {nigashiCourse3.length}件）
                    </summary>
                    <DigestCardGrid rows={nigashiCourse3}>
                      {renderNigashiCard}
                    </DigestCardGrid>
                  </details>
                )
              }
            >
              <DigestCardGrid rows={nigashiList}>
                {renderNigashiCard}
              </DigestCardGrid>
            </DigestSection>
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
 * 注目レース: 注意度が使える日は「1号艇が崩れやすいレース」から選ぶ。崩れやすいが0件の日は出さない。
 * 注意度が無い日（フラグ外・過去日でキー無し・形が不正）は朝の保存の注目の行のまま。画面を開いた時刻で1回選ぶ
 */
function pickFeaturedRow({ sections, day, featured }, isToday) {
  if (!isInCautionEnabled() || !day) return featured;
  let ic = null;
  try {
    ic = readInCautionNotes(day.notes);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  if (ic === null) return featured;
  const zOf = (r) => computeZScore({ rate: r.metric_value, expected: r.metric_expected, n: r.sample_size });
  const pick = pickStormRace(ic.races, sections.makuri ?? [], zOf, isToday ? getNowHHMMJST() : null);
  return pick && stormFeaturedRow(pick, day.digest_date, ic.basePct);
}

function GeneratedDigest({ view: rawView, t, isToday }) {
  const [featured] = useState(() => pickFeaturedRow(rawView, isToday));
  const view = { ...rawView, featured };
  const { sections, day, nigashiList, nigashiCourse3 } = view;
  const { resultLine, confirmedOf, cautionResult, cautionConfirmed, error } = useDigestResultLines(view, isToday);
  return (
    <>
      {error && <InlineFetchError message="紹介のレースの結果を読み込めませんでした。時間をおいて開き直してください" />}

      {featured && <FeaturedRaceCard row={featured} resultLine={resultLine("featured", featured)} />}

      {/* 当日の全レースのイン崩れ注意度（オーナー承認 2026-11-30）。過去日でキーが無ければ出さない */}
      {isInCautionEnabled() && day && <TodayInCaution day={day} resultOf={cautionResult} confirmedOf={cautionConfirmed} />}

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

  // 取得結果・失敗を「どの日付・何回目の試行のものか」とセットで持ち、
  // loading は state ではなくそこから導出する（RacePitReportSection と同じ型。
  // `.claude/rules/frontend-data-fetch.md` §3）。effect 内で同期的に
  // setState してリセットすると、カスケードレンダリングになる
  const [loaded, setLoaded] = useState(null); // { key, data }
  const [failed, setFailed] = useState(null); // { key }
  const [reloadKey, setReloadKey] = useState(0);
  const requestKey = `${date}#${reloadKey}`;

  useEffect(() => {
    let cancelled = false;

    getMorningDigest(date)
      .then((result) => {
        if (!cancelled) setLoaded({ key: requestKey, data: result });
      })
      .catch((error) => {
        // 失敗を「データなし」に化けさせない（.claude/rules/frontend-data-fetch.md）
        console.error("本日のデータ一覧の取得に失敗しました:", error);
        if (!cancelled) setFailed({ key: requestKey });
      });

    return () => {
      cancelled = true;
    };
  }, [date, requestKey]);

  // canonical は ?date= の有無にかかわらず常に /today（薄いページを量産しない）
  useSocialMeta({
    title: TITLE,
    description: DESCRIPTION,
    url: CANONICAL,
    keywords: KEYWORDS,
  });

  // 3状態が排他になり、失敗したまま「読み込み中」が残ることがない
  const digest = loaded?.key === requestKey ? loaded.data : null;
  const hasFailed = failed?.key === requestKey;
  const loading = !digest && !hasFailed;
  const view = deriveDigestView(digest);
  const { day } = view;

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
        <DigestHeader date={date} day={day} isToday={isToday} />
        {/* 近道は今日の物（今日の結果・本日の分析）なので、過去日には出さない（ファン評価2周目） */}
        {isToday && <DailyShortcuts />}
        {/* 外枠が絡みやすいレース（outer-boats-alert FR-1）。今日だけ、新しい節は ja だけ */}
        {isToday && isOuterAlertEnabled() && i18n.resolvedLanguage === "ja" && <OuterAlertSection />}

        <DigestStateNotice
          loading={loading}
          hasFailed={hasFailed}
          digest={digest}
          isToday={isToday}
          onRetry={() => setReloadKey((k) => k + 1)}
        />

        {digest?.state === "generated" && <GeneratedDigest key={`${date}-${day?.generated_at}`} view={view} t={t} isToday={isToday} />}
        {/* 広告は中身の後にだけ置く（オーナー 2026-12-06「日和の型」） */}
        {digest?.state === "generated" && <AdSlot placement="todayEnd" />}
      </div>
    </>
  );
}

export default MorningDataDigest;
