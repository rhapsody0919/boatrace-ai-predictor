/**
 * コメント順位（AI）の原文（comment_rank_raw）の Vercel Cron。
 *
 * 対象日 D の朝に、徳山（D−1 のページ）・三国（D のページ）の出走表から選手コメントの文だけを取り、
 * comment_rank_raw_comments へ版で積む。実装: scripts/lib/commentRankRawJob.js。
 * 設計: docs/design/comment-ashi-rank/daily-llm-rank.md §3 段1・§4、db-draft.md の段1
 *
 * モード（scrape_job_state.mode の job='comment_rank_raw'。DB の更新だけで切り替える）:
 *   off（または行なし）  何も取得せず、何も書かない
 *   shadow              取得・解析だけ（表へ書かない。原文の表のマイグレーションの適用前でも動く）
 *   live                comment_rank_raw_comments へ書く（原文の表のマイグレーションの適用後）
 *
 * cron 式（vercel.json、オーナーの別の chore の PR で足す）は UTC。JST 換算:
 *   `40 20 * * *`  05:40 JST（races_init が D を済ませていなければ待ち。指定は 05:30）
 *   `10 21 * * *`  06:10 JST（補足）
 *   `40 21 * * *`  06:40 JST（最後＝06:35 以後。まだ待ち・取り残しなら error → scrape-monitor の Slack）
 *
 * maxDuration はレジストリ（comment_rank_raw.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { runCommentRankRawJob } from "../../scripts/lib/commentRankRawJob.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: "comment_rank_raw",
  run: (ctx) => runCommentRankRawJob(ctx),
});
