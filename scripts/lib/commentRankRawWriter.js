/**
 * コメント順位（AI）の原文の表（comment_rank_raw_comments）への書き込み（DB を読む・書く殻。決め方は commentRankRaw.js の planRawWrites）。
 *
 * 鍵の既存の版を fetchAll の .range() の輪で読み（1000行で黙って切らない）、新しい文は ignore-duplicates で挿入、
 * 戻り（A→B→A）は主キーで絞った UPDATE で became_latest_at だけを書き換える。読み・書きの失敗は throw（全行を書かない）。
 * 挿入は first_seen_at・became_latest_at を送らず DB の既定 now() に任せる（全行の鍵の集合をそろえる。省いた列が NULL に戻る罠を避ける）。
 * 戻りの時刻は書き手の時計（挿入は DB の時計）。順は鍵ごとの比べにしか使わず、ずれは秒の内（目安（根拠なし））。
 * 設計: docs/design/comment-ashi-rank/db-draft.md の段1
 */
import { planRawWrites } from "./commentRankRaw.js";
import { fetchAll } from "./supabaseClient.js";

export const COMMENT_RANK_RAW_TABLE = "comment_rank_raw_comments";

/** 鍵（場・選手・文の日付）の既存の版を読む */
async function readVersions(client, rows) {
  const existing = [];
  for (const v of [...new Set(rows.map((r) => r.venue_code))]) {
    const mine = rows.filter((r) => r.venue_code === v);
    const got = await fetchAll(
      COMMENT_RANK_RAW_TABLE,
      "venue_code, racer_id, comment_date, text_sha256, became_latest_at",
      (q) =>
        q
          .eq("venue_code", v)
          .in("comment_date", [...new Set(mine.map((r) => r.comment_date))])
          .in("racer_id", [...new Set(mine.map((r) => r.racer_id))])
          .order("racer_id")
          .order("comment_date")
          .order("text_sha256"),
      { client, throwOnError: true },
    ).catch((e) => {
      throw new Error(`コメント順位の原文: 既存の版の読みに失敗（全行を書かない）: ${e.message}`);
    });
    existing.push(...got);
  }
  return existing;
}

/**
 * @param {import("@supabase/supabase-js").SupabaseClient} client
 * @param {object[]} rows buildRawRows の rows
 * @param {{ now?: () => Date }} [opts]
 * @returns {Promise<{ inserted: number, returned: number }>}
 */
export async function writeRawRows(client, rows, { now = () => new Date() } = {}) {
  if (rows.length === 0) return { inserted: 0, returned: 0 };
  const { inserts, returns } = planRawWrites(await readVersions(client, rows), rows);
  if (inserts.length) {
    const { error } = await client
      .from(COMMENT_RANK_RAW_TABLE)
      .upsert(inserts, { onConflict: "venue_code,racer_id,comment_date,text_sha256", ignoreDuplicates: true });
    if (error) throw new Error(`コメント順位の原文: 挿入に失敗: ${error.message}`);
  }
  for (const key of returns) {
    const { data, error } = await client
      .from(COMMENT_RANK_RAW_TABLE)
      .update({ became_latest_at: now().toISOString() })
      .match(key)
      .select("text_sha256");
    if (error) throw new Error(`コメント順位の原文: 戻りの更新に失敗: ${error.message}`);
    if (data?.length !== 1) throw new Error(`コメント順位の原文: 戻りの更新が ${data?.length ?? 0} 行（1行のはず）: ${JSON.stringify(key)}`);
  }
  return { inserted: inserts.length, returned: returns.length };
}
