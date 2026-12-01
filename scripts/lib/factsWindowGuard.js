/**
 * 前集計の書き手が race_facts（ADR-0113）から数える前の歯止め（レーン F、#3588 §7）。
 * 窓の race_facts の行が races より少なければ（Cron の止まり・夜の埋め直しの途中・窓まるごと書けなかった）、
 * 小さい母数の値や空の集計を「成功」として保存しないよう throw する。古い表を直に読んでいた頃には無かった依存。
 */

/**
 * @param {{ racesCount: number|null, factsCount: number|null, since: string }} counts
 */
export function assertFactsCoverWindow({ racesCount, factsCount, since }) {
  if (!Number.isInteger(racesCount) || !Number.isInteger(factsCount)) {
    throw new Error(
      `件数が読めない（races ${racesCount}・race_facts ${factsCount}、${since}〜）`,
    );
  }
  if (factsCount === 0 || factsCount < racesCount) {
    throw new Error(
      `race_facts が窓を埋めていない（${since}〜: races ${racesCount} 件・race_facts ${factsCount} 件）。race_facts_main の Cron と夜の埋め直しを確かめる`,
    );
  }
}

/**
 * 窓（race_date >= since）の races と race_facts の件数を数えてそろえる。管理者の鍵の client で呼ぶ（RLS に当たらない）
 * @param {import("@supabase/supabase-js").SupabaseClient} client
 * @param {string} since YYYY-MM-DD
 */
export async function checkFactsCoverWindow(client, since) {
  const countOf = async (table) => {
    const { count, error } = await client
      .from(table)
      .select("race_id", { count: "exact", head: true })
      .gte("race_date", since);
    if (error) throw new Error(`${table} の件数: ${error.message}`);
    return count;
  };
  assertFactsCoverWindow({
    racesCount: await countOf("races"),
    factsCount: await countOf("race_facts"),
    since,
  });
}

/**
 * 窓（race_id が since 以降）の run_facts が race_entries を埋めているかを確かめる。艇ごとの列（展示・ST 等）を
 * run_facts から読む書き手が使う。race_facts を書いた後に run_facts の書きが落ちると race_facts の件数だけはそろうので、
 * checkFactsCoverWindow では捕まらない（data-accuracy-verifier、2026-12-01）
 * @param {import("@supabase/supabase-js").SupabaseClient} client
 * @param {string} since YYYY-MM-DD
 */
export async function checkRunFactsCoverWindow(client, since) {
  const countOf = async (table) => {
    const { count, error } = await client
      .from(table)
      .select("race_id", { count: "exact", head: true })
      .gte("race_id", since);
    if (error) throw new Error(`${table} の件数: ${error.message}`);
    return count;
  };
  const entries = await countOf("race_entries");
  const runs = await countOf("run_facts");
  if (!Number.isInteger(entries) || !Number.isInteger(runs)) {
    throw new Error(`件数が読めない（race_entries ${entries}・run_facts ${runs}、${since}〜）`);
  }
  if (runs === 0 || runs < entries) {
    throw new Error(
      `run_facts が窓を埋めていない（${since}〜: race_entries ${entries} 件・run_facts ${runs} 件）。race_facts_main の Cron と夜の埋め直しを確かめる`,
    );
  }
}
