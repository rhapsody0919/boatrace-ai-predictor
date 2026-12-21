/**
 * 生の HTML の head の材料: 節のページ（/venue/:code/meet/:startDate）。GET /api/page-head/v1/meet/{1〜24}-{YYYY-MM-DD}
 *
 * middleware が人の節のページの外枠に差し込む title・description・canonical・JSON-LD を JSON で返す。
 * 中身は api/_lib/pageHeadMeet.js。リージョン・訳の同梱は vercel.json の api/page-head/**（syd1）
 */
import { createMeetHeadHandler } from "../../../_lib/pageHeadMeet.js";

export const config = {
  maxDuration: 10,
};

export default createMeetHeadHandler();
