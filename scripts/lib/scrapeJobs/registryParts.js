/**
 * registry.js から移した、レジストリの定義を読む小さな純関数（registryValidate.js と registry.js が共有する。循環を避けるため分けた）。
 * 振る舞いは元のまま（稼働時間 activeMinutesOf・実行日 isScheduledDate も移した）。registry.js が同じ名前で再 export する。
 */

/** 関数の maxDuration からこの秒数を引いた時点で、新しいスロットに着手しない */
export const SOFT_DEADLINE_MARGIN_SEC = 30;

/** JST の HH:MM を、0時からの分にする */
export const hhmmToMinutes = (text) => {
  const [h, m] = String(text).split(":").map(Number);
  return h * 60 + m;
};

/**
 * 窓の外の補完のスロット（発走の後の、取得済みなら何もしない再取得。展示 BOA-382）の offset か。
 * ハンドラー（気象・再計算をしない）と監視（窓内取得率の分母に入れない、中止・順延の疑いの期限切れを通知しない）が使う。
 *
 * @param {{catchupOffsets?: number[]}|undefined} def
 * @param {number} offsetMin
 */
export function isCatchupOffset(def, offsetMin) {
  return Array.isArray(def?.catchupOffsets)
    ? def.catchupOffsets.includes(offsetMin)
    : false;
}

/**
 * 体重だけの窓（発走前の、当日体重・調整重量が取れたら完了とするスロット。展示 BOA-500）の offset か。
 * ハンドラー（完了の判定を変える・気象・再計算をしない）と監視（窓内取得率の分母に入れない、期限切れを通知しない）が使う。
 *
 * @param {{weightOnlyOffsets?: number[]}|undefined} def
 * @param {number} offsetMin
 */
export function isWeightOnlyOffset(def, offsetMin) {
  return Array.isArray(def?.weightOnlyOffsets)
    ? def.weightOnlyOffsets.includes(offsetMin)
    : false;
}

/**
 * 通常の窓（体重だけ・補完以外）の offsets。展示は [-33]
 *
 * @param {{offsets?: number[], catchupOffsets?: number[], weightOnlyOffsets?: number[]}|undefined} def
 */
export function mainWindowOffsetsOf(def) {
  return (def?.offsets ?? []).filter(
    (o) => !isCatchupOffset(def, o) && !isWeightOnlyOffset(def, o),
  );
}

/**
 * 窓（offset_min）ごとの許容幅（分）。graceMinByOffset に指定があればその値、なければジョブの graceMin
 * （odds の -60 だけ、未公開の間の延長で30分。ファイル内の odds の説明）
 *
 * @param {{graceMin: number, graceMinByOffset?: Record<number, number>}|undefined} def
 * @param {number} offsetMin
 */
export function graceMinFor(def, offsetMin) {
  const override = def?.graceMinByOffset?.[offsetMin];
  return Number.isInteger(override) ? override : def?.graceMin;
}

/**
 * ジョブの稼働時間（JST、分）。activeHoursJst の無いジョブは null（監視の運用窓に従う）。
 * @param {{activeHoursJst?: {start: string, end: string}}|undefined} def
 */
export function activeMinutesOf(def) {
  if (!def?.activeHoursJst) return null;
  return {
    start: hhmmToMinutes(def.activeHoursJst.start),
    end: hhmmToMinutes(def.activeHoursJst.end),
  };
}

/**
 * 日次ジョブが、その日（JST の YYYY-MM-DD）に起動する予定か。日付指定の無いジョブは毎日。
 * runDaysOfMonth: { default: [日...], [月]: [日...] }（月ごとの指定が default に優先する）。
 * 月次ジョブ（B6）の未処理を、起動しない日に誤報しないため。
 *
 * weeklyWithMonthBoundary: 月曜または月末3日・月初3日に起動する。
 * @param {{runDaysOfMonth?: Record<string, number[]>, weeklyWithMonthBoundary?: boolean}} def
 * @param {string} dateJst YYYY-MM-DD
 */
export function isScheduledDate(def, dateJst) {
  if (def.weeklyWithMonthBoundary) {
    const date = new Date(`${dateJst}T00:00:00Z`);
    const day = date.getUTCDate();
    const last = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
    ).getUTCDate();
    return date.getUTCDay() === 1 || day <= 3 || day > last - 3;
  }
  const days = def.runDaysOfMonth;
  if (!days) return true;
  const month = Number(dateJst.slice(5, 7));
  const day = Number(dateJst.slice(8, 10));
  return (days[month] ?? days.default ?? []).includes(day);
}

/**
 * 過去分の取り込みのジョブの定義（registry.js の SCRAPE_JOBS が展開する。registry.js の大きさの上限のため移した。中身は元のまま）
 */
export const BACKFILL_JOB_DEFS = Object.freeze({
  // 段1 オリジナル展示（bc_oriten）の過去分（2024-03-11〜前日。docs/design/past-data-backfill/oriten-backfill.md、ADR-0101 の追記 2026-11-29）。
  // cron（vercel.json に人が足す）は5分ごとの JST 23:00〜05:55、ジョブの中で 23:00〜05:30 だけ動く。1夜の上限は段（1000→3000→6000→
  // 窓で取れるだけ）、1起動100件・始めから240秒で新しい1件を始めない。leaseSec ≥ maxDurationSec を保つ（下回ると起動が重なり速さが2倍）。
  // 死活は日をまたぐ稼働時間を持てないので 23:00〜23:59 だけを見る（昼に誤って鳴らさない）。実装: scripts/lib/boatcast/oritenBackfillJob.js
  boatcast_oriten_backfill: { kind: "continuous", fetchPaths: ["/txt/{jo}/bc_oriten_{YYYYMMDD}_{jo}_{RR}.txt"], leaseSec: 300, maxDurationSec: 300, hosts: ["race.boatcast.jp"], activeHoursJst: { start: "23:00", end: "23:59" } },
  // 段3 直前情報（beforeinfo）の過去分（2019-04-01〜2025-12-02。docs/design/past-data-backfill/beforeinfo-backfill.md、ADR-0101 の追記 2026-12-08）。
  // cron（vercel.json に人が足す）は5分ごとの JST 22:00〜04:55、ジョブの中で 22:00〜04:50 だけ動く（05:00 の races_init 等を避ける。racer_profiles の
  // 朝は 03:00 まで）。案B（オーナー 2026-12-08）: 2秒おき・1起動120件・1夜 1000→3000→6000→窓で取れるだけ・新しい日から。leaseSec ≥ maxDurationSec を保つ（下回ると起動が重なり速さが2倍）。
  // breakerUrls: 起動の最初に beforeinfo のパスのブレーカーも見る（本番が拒否された日の夜は取りに行かない）。403 は共通の politeFetch がパスを開き、
  // ジョブ自身が off にする。死活は日をまたげないので 23:00〜23:59 だけを見る。実装: scripts/lib/beforeinfoBackfill/job.js
  beforeinfo_backfill: { kind: "continuous", fetchPaths: ["/owpc/pc/race/beforeinfo"], leaseSec: 300, maxDurationSec: 300, hosts: ["boatrace.jp"], breakerUrls: ["https://www.boatrace.jp/owpc/pc/race/beforeinfo"], activeHoursJst: { start: "23:00", end: "23:59" } },
  // 段4 出走表（racelist）の取り直し（本体の期 2025-12-03〜2026-09-30 の欠け。docs/design/past-data-backfill/weather-racelist-backfill.md、ADR-0101 の追記 2026-12-09）。
  // cron（vercel.json に人が足す）は5分ごとの JST 01:00〜02:55、ジョブの中で 01:00〜03:00 だけ動く（段3 と窓を分ける）。2秒おき・1起動120件・1夜 1000→3000。
  // breakerUrls に racelist を載せる（ADR-0101 の 12-09 の追記の (i)）: パスのブレーカーの対象はプロセス全体に効くので、本番の出走表の取得も 403 で止まる側になる。
  racelist_backfill: { kind: "continuous", fetchPaths: ["/owpc/pc/race/racelist"], leaseSec: 300, maxDurationSec: 300, hosts: ["boatrace.jp"], breakerUrls: ["https://www.boatrace.jp/owpc/pc/race/racelist"], activeHoursJst: { start: "01:00", end: "02:55" } },
  // 段2a 結果のページ（raceresult）の気象の取り直し（2025-12-03〜2026-09-18。docs/design/past-data-backfill/weather-racelist-backfill.md、ADR-0101 の追記 2026-12-09）。
  // cron（vercel.json に人が足す）は5分ごとの JST 03:00〜04:55、ジョブの中で 03:00〜04:50 だけ動く。racer_profiles の朝は外す。
  // breakerUrls に raceresult を載せる（ADR-0101 の 12-09 の追記の (i)）: パスのブレーカーの対象はプロセス全体に効くので、本番の結果の取得も 403 で止まる側になる。
  // 死活は 03:00〜04:45 を見る。実装: scripts/lib/raceresultBackfill/job.js
  raceresult_backfill: { kind: "continuous", fetchPaths: ["/owpc/pc/race/raceresult"], leaseSec: 300, maxDurationSec: 300, hosts: ["boatrace.jp"], breakerUrls: ["https://www.boatrace.jp/owpc/pc/race/raceresult"], activeHoursJst: { start: "03:00", end: "04:45" } },
});

// DB の中の集計で外部サイトへの通信の無い daily の job（registry.js の SCRAPE_JOBS に展開する。大きさの上限のため移した）
export const DB_AGG_JOB_DEFS = Object.freeze({
  // 「人気と実際の勝ち数」の選手×日の数（racer_popularity_daily、マイグレーション 246）。外部サイトへの通信は無い。実装: scripts/lib/racerPopularityRecordJob.js
  racer_popularity_record: { kind: "daily", targetTimeJst: "08:20", leaseSec: 300, maxDurationSec: 300 },

  // 選手ページの回収率の全国の基準（racer_boat_return_baseline、docs/design/racer-return-baseline/db-draft.md）。
  // 外部サイトへの通信は無く、数えるのは SQL 側（RPC compute_racer_boat_return_baseline）。730日の窓を月ごとに約25回呼ぶ。
  // 1回の所要時間は未検証（適用前に1か月分を EXPLAIN ANALYZE で測る）。実装: scripts/lib/racerBoatReturnBaselineJob.js
  racer_boat_return_baseline: { kind: "daily", targetTimeJst: "01:20", leaseSec: 300, maxDurationSec: 300 },

  // スタートの速さランキングの元の表（racer_st_ranking、docs/design/racer-st-ranking/db-draft.md）。外部サイトへの通信は無い。
  // 選手の登録番号の帯100ずつ RPC compute_racer_st_ranking を約30回呼ぶ（一番人の多い帯で 394ms）。実装: scripts/lib/racerStRankingJob.js
  racer_st_ranking: { kind: "daily", targetTimeJst: "06:10", leaseSec: 300, maxDurationSec: 300 },

  // 直近30走の2連対率ランキングの元の表（racer_recent_form、マイグレーション 239、docs/design/racer-recent-form/db-draft.md）。外部サイトへの通信は無い。
  // 選手の登録番号の帯100ずつ RPC compute_racer_recent_form を約30回呼ぶ（所要は未測定。適用後に一番人の多い帯 4400〜4499 で測る）。実装: scripts/lib/racerRecentFormJob.js
  racer_recent_form: { kind: "daily", targetTimeJst: "06:20", leaseSec: 300, maxDurationSec: 300 },

  // ADR-0117 AI予想の締切前の再予想。2分ごと（JST 6:00〜23:58）に、展示の後の今日のレースの木を評価し outer_alert_live に1回だけ書く。
  // 外部サイトへの通信は無い（DB と Storage だけ）。実装: scripts/lib/outerAlertLive.js、api/cron/outer-alert-live.js
  outer_alert_live: { kind: "continuous", leaseSec: 120, maxDurationSec: 120 },

  // 枠別の全国の行・枠なり進入率の比べる相手の日ごとの数（course_daily_counts・waku_nari_daily_counts、マイグレーション 233）。
  // 外部サイトへの通信は無い。直近14日を RPC compute_course_daily_counts で1回数え直す（所要は未測）。実装: scripts/lib/courseDailyCountsJob.js
  course_daily_counts: { kind: "daily", targetTimeJst: "22:00", leaseSec: 300, maxDurationSec: 300 },
  // /api/page-html の CDN の HTML を、入力の指紋が変わったときだけ札で捨てる（scripts/lib/pageHtmlPurge.js、設計 docs/design/raw-html-body）。
  // 5分ごと・DB は読み取りだけ（前回の指紋は cursor）。失敗は古い HTML が最大15分残るだけなので3回目から通知する。registry.js の大きさの上限のためここに置く
  page_html_purge: { kind: "monitor", leaseSec: 60, maxDurationSec: 60, hosts: [], failureAlertAfter: 3, livenessStaleMin: 30 },
});

// 場の公式サイトから取る daily の job（registry.js の SCRAPE_JOBS に展開する。registry.js の大きさの上限のため置いた）
export const VENUE_SITE_JOB_DEFS = Object.freeze({
  // コメント順位（AI）の原文（comment_rank_raw_comments。docs/design/comment-ashi-rank/daily-llm-rank.md §3 段1）。05:30 指定・最後は 06:35（cron: 05:40・06:10・06:40 JST。起動が早まっても対象日・最後を取り違えない）。
  // 徳山の D−1・三国の D の出走表のページを、開催の R だけ（1日最大24件、2場を並べず、同じ場の間は1秒）。races_init が D を済ませるまで待ち、
  // finalRunAfterJst 以後も待ち・取り残しなら error。hosts・breakerUrls は ADR-0067 の追記（2026-12-13）。ページの 403 でジョブ自身を off（両場、再開はオーナー）。
  // 実装: scripts/lib/commentRankRawJob.js
  comment_rank_raw: {
    kind: "daily", targetTimeJst: "05:30", finalRunAfterJst: "06:35", leaseSec: 300, maxDurationSec: 300,
    hosts: ["www.boatrace-tokuyama.jp", "www.boatrace-mikuni.jp"],
    breakerUrls: ["https://www.boatrace-tokuyama.jp/modules/yosou/syussou.php", "https://www.boatrace-mikuni.jp/modules/yosou/group-syussou.php"],
  },
});

// 締切2分前・1分前の3連単オッズ（race_odds_near。オーナー 2027-01-01）。-3 が2分前、-2 が1分前で、ハンドラーが起動の次の分の頭まで
// 待ってから取る。同じ起動のスロットは同じ瞬間を待つので concurrency＝claimLimit。slotSecEstimate は待ち最大65秒＋取得。
// 実装: scripts/lib/scrapeJobs/nearOddsHandlers.js、api/cron/odds-near.js
export const NEAR_ODDS_JOB_DEFS = Object.freeze({
  odds_near: { kind: "window", fetchPaths: ["/owpc/pc/race/odds3t"], offsets: [-3, -2], graceMin: 2, retrySec: 60, leaseSec: 100, claimLimit: 12, concurrency: 12, slotSecEstimate: 80, maxDurationSec: 150, hosts: ["boatrace.jp"] },
});

// 配備の前の全件 E2E を定時の60分前に起こす（scripts/lib/releasePreE2e.js、design e2e-selected-scope 4章 C2）。
// 起こせないは1回目から通知する。死活は release_dispatch と同じ13時間。registry.js の大きさの上限のためここに置く
export const RELEASE_JOB_DEFS = Object.freeze({
  release_pre_e2e: { kind: "monitor", leaseSec: 60, maxDurationSec: 60, hosts: [], failureAlertAfter: 1, livenessStaleMin: 13 * 60 },
});
