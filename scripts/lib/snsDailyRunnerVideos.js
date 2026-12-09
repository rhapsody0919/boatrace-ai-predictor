/**
 * SNS の暦日の取り込みの「チャンネルの全動画の公開から48時間・7日の値」（手で予約したショートを含む。sns_x_send_jobs に依らない）。
 *
 * - 動画の一覧はチャンネルから引く（Data API: channels.list mine → uploads の playlistItems 50件 → videos.list で公開日時と公開の状態）。
 *   分析のトークン（YOUTUBE_ANALYTICS_*）の youtube.readonly を使う。Analytics だけでは公開日が分からない（最初に再生のあった日は、
 *   古い動画の再生0の日で誤る）。scope が無ければ（403）日次の取り込みは止めず、report.alerts で知らせる
 * - 窓は太平洋時間の暦日（Analytics の粒度）。48h は公開日＋翌日の2日の和、7d は公開日から7日の和。時間の窓へ推測変換しない
 *   （docs/design/sns-hub-metrics/contract.md）。窓ごとに dimensions なしで1回引く（平均の視聴の割合を日次から合成しない）
 * - 窓の最後の日が PT の D−14〜D−1 に入る間、毎日取り直す（反映が2〜3日遅れ engagedViews はさらに遅れうる。cron が落ちた日・
 *   時間の上限で打ち切った窓も次の起動で取れる。書くのは変わった行だけ）。最後の機会が近い窓（終わりが古い）から読む
 * - 窓の実際の時間数（公開の時刻から窓の終わりの PT 0:00 まで）を windowHours として同じ窓に残す（48h は公開の時刻で約25〜48時間）
 * - 置き場は sns_channel_daily: day=PT の公開日、draft_id=NULL、utm_content=動画 ID、definition で窓を区別する
 */
import {
  ENGAGED_LOOKBACK_DAYS,
  YT_MISSING,
  addDays,
  ptDate,
  ptMidnightUtc,
} from "./snsDailyRunnerParts.js";

export const VIDEO_WINDOWS = [
  { key: "48h", days: 2 },
  { key: "7d", days: 7 },
];
export const VIDEO_WINDOW_METRICS = [
  "views",
  "engagedViews",
  "averageViewPercentage",
  "subscribersGained",
];
/** 動画の窓を読む時間の上限（関数の 300 秒の中で、pt3d の観測の 90 秒と GA4 の分を残す） */
export const VIDEO_WINDOW_BUDGET_MS = 150000;
/** scope 不足の 403 の理由（Data API の error.errors[].reason・error.details[].reason）。quotaExceeded 等のほかの 403 と分ける */
const SCOPE_REASONS = [
  "insufficientPermissions",
  "ACCESS_TOKEN_SCOPE_INSUFFICIENT",
];
const UPLOADS_PAGE = 50;

export const videoWindowDef = (metric, window) =>
  `YouTube Analytics reports filters=video・チャンネルの全動画（uploads の新しい${UPLOADS_PAGE}本）・${metric}・太平洋時間の暦日で公開日から${window.days}日の和（${window.key} の近似）・day は PT の公開日・utm_content は動画 ID・v1`;

/** Data API（youtube.readonly）でチャンネルの新しい動画を引き、公開済みのものを [{videoId, publishedAt}] で返す */
export async function listRecentUploads({ accessToken, fetchImpl = fetch }) {
  const get = async (path) => {
    const response = await fetchImpl(
      `https://www.googleapis.com/youtube/v3/${path}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(30000),
      },
    );
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const reasons = [
        ...(body?.error?.errors ?? []),
        ...(body?.error?.details ?? []),
      ].map((e) => e.reason);
      const error = new Error(
        `YouTube Data API ${path.split("?")[0]} が失敗: HTTP ${response.status} ${reasons.join(",")}`.trim(),
      );
      error.scopeMissing =
        response.status === 403 &&
        reasons.some((r) => SCOPE_REASONS.includes(r));
      throw error;
    }
    return response.json();
  };
  const channel = await get("channels?part=contentDetails&mine=true");
  const uploads =
    channel.items?.[0]?.contentDetails?.relatedPlaylists?.uploads ?? null;
  if (!uploads)
    throw new Error("YouTube Data API: チャンネルの uploads が見つからない");
  const items = await get(
    `playlistItems?part=contentDetails&maxResults=${UPLOADS_PAGE}&playlistId=${encodeURIComponent(uploads)}`,
  );
  const ids = (items.items ?? [])
    .map((i) => i.contentDetails?.videoId)
    .filter(Boolean);
  if (!ids.length) return [];
  const videos = await get(
    `videos?part=snippet,status&maxResults=${UPLOADS_PAGE}&id=${ids.join(",")}`,
  );
  // 予約中・非公開は除く（公開前の snippet.publishedAt はアップロードの時刻のことがある）
  return (videos.items ?? [])
    .filter(
      (v) => v.status?.privacyStatus === "public" && v.snippet?.publishedAt,
    )
    .map((v) => ({ videoId: v.id, publishedAt: v.snippet.publishedAt }));
}

/** 窓の最後の日が [D−14, D−1]（D−1 は ptDays の最後）に入る（動画, 窓）の組。終わりの古い順 */
export function dueVideoWindows(uploads, ptDays) {
  const last = ptDays.at(-1);
  const first = addDays(last, 1 - ENGAGED_LOOKBACK_DAYS);
  return uploads
    .flatMap((u) => {
      const start = ptDate(new Date(u.publishedAt));
      return VIDEO_WINDOWS.map((window) => ({
        ...u,
        window,
        start,
        end: addDays(start, window.days - 1),
      })).filter((w) => w.end >= first && w.end <= last);
    })
    .sort((a, b) => a.end.localeCompare(b.end));
}

/**
 * yt.uploads() で一覧を取り、窓ごとに yt.report を1回引いて push する。一覧の 403 は alerts、ほかの失敗は errors に入れて続ける。
 * yt.uploads が無いクライアント（Data API を持たない）は何もしない
 */
export async function collectVideoWindows({
  yt,
  ptDays,
  push,
  errors,
  alerts,
  startedMs = Date.now(),
}) {
  if (typeof yt.uploads !== "function") return;
  let uploads;
  try {
    uploads = await yt.uploads();
  } catch (error) {
    if (error.scopeMissing) {
      alerts.push({
        key: "youtube_uploads_scope",
        text: "SNS の日次の取り込み: 分析のトークン（YOUTUBE_ANALYTICS_REFRESH_TOKEN）に youtube.readonly が無く、チャンネルの動画の一覧を引けない。動画ごとの48時間・7日の値を取っていない",
      });
      return;
    }
    errors.push(`チャンネルの動画の一覧: ${error.message}`);
    return;
  }
  for (const w of dueVideoWindows(uploads, ptDays)) {
    if (Date.now() - startedMs > VIDEO_WINDOW_BUDGET_MS) {
      errors.push("動画の48時間・7日の値: 時間の上限で残りを次の起動へ回した");
      return;
    }
    let row;
    try {
      [row] = await yt.report({
        startDate: w.start,
        endDate: w.end,
        metrics: VIDEO_WINDOW_METRICS.join(","),
        filters: `video==${w.videoId}`,
      });
    } catch (error) {
      errors.push(
        `動画の${w.window.key}の値（${w.videoId}）: ${error.message}`,
      );
      continue;
    }
    const hours =
      (Date.parse(ptMidnightUtc(addDays(w.end, 1))) -
        Date.parse(w.publishedAt)) /
      3600000;
    for (const metric of [...VIDEO_WINDOW_METRICS, "windowHours"]) {
      const value =
        metric === "windowHours" ? Math.round(hours * 10) / 10 : row?.[metric];
      const ok = Number.isFinite(value) && value >= 0;
      push({
        day: w.start,
        channel: "youtube",
        utm_content: w.videoId,
        source: "youtube-analytics",
        metric_name: metric,
        metric_value: ok ? value : null,
        missing_reason: ok ? null : YT_MISSING,
        definition: videoWindowDef(metric, w.window),
      });
    }
  }
}
