/**
 * 朝の投稿の型の履歴（今日より前の7日、docs/design/morning-post-rebuild）。chooseMorningType（pure/morningPostType.js）が型2・型3 を交互に選ぶのに使う。
 * call は snsTodayPlannerStore.js の PostgREST の呼び出し（失敗は投げる）。返り値 [{ date, type }]
 */
import { jstDate } from "./snsTodayPlannerParts.js";

export const morningHistoryOf = (call) => async (date) => {
  const since = jstDate(new Date(Date.parse(`${date}T00:00:00+09:00`) - 7 * 864e5));
  const rows = await call(
    `sns_drafts?send_lane=eq.A&format=eq.today_digest&status=neq.archived&source_data->morning=not.is.null&source_data->digest->>date=gte.${since}&source_data->digest->>date=lt.${date}&select=day:source_data->digest->>date,type:source_data->morning->>type&order=id`,
  );
  return rows.map((r) => ({ date: r.day, type: Number(r.type) }));
};
