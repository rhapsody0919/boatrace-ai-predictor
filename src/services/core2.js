// 領域をまたぐ共通の読み。選手の最新の1走は racer と motor の両方が使う（領域の間の import は core*.js を通す）
import { supabase } from "./supabaseClient";
import { withCache } from "./core.js";

// 同じ画面を開いた分の呼び出しだけを束ねる（各関数の結果のキャッシュは今まで通り）
const LATEST_ROW_TTL = 60 * 1000;

/**
 * 選手の最新の出走表の行（race_id が一番大きい1走）。級と開催日・勝率・2連率・F・モーター番号を、
 * 同じ画面の関数が1回の読みで使う。走が無ければ null。失敗は throwOnError で throw（保存しない）
 */
export function getRacerLatestRow(racerId) {
  return withCache(
    `racer-latest-row-v1-${racerId}`,
    async () => {
      const { data } = await supabase
        .from("race_entries")
        .select("grade, race_id, win_rate, local_win_rate, global_2rate, f_count, motor_number")
        .eq("racer_id", racerId)
        .order("race_id", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data ?? null;
    },
    LATEST_ROW_TTL,
  );
}
