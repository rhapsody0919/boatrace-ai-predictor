/**
 * /my のレースボードの「今節の得点率と準優の目安」が、どの状態を出すかを決める（純関数、R3b の直し）。
 * 出走表（6人の選手）の取得失敗を、永久の読み込み中や「今節の走はまだ無い」にしない（AGENTS「失敗を『データなし』にしない」）。
 *
 * 順: 節の取得の失敗 → 出走表の取得の失敗 → 読み込み中（節か出走表） → 1日分だけ → 走なし（線にならない・出走表にそのレースが無い） → 図
 *
 * @param {{boardStatus: string, playersError: string|null, playersLoading: boolean, playersFetchFailedError: string, days: number, hasLine: boolean}} input
 *   boardStatus は useAnalogyResource の状態（"error"・"ready" 等）。playersFetchFailedError は取得失敗を表す error の値
 * @returns {"board-error"|"players-error"|"loading"|"one-day"|"empty"|"chart"}
 */
export function meetScoreState({ boardStatus, playersError, playersLoading, playersFetchFailedError, days, hasLine }) {
  if (boardStatus === "error") return "board-error";
  if (playersError === playersFetchFailedError) return "players-error";
  if (boardStatus !== "ready" || playersLoading) return "loading";
  if (days === 1) return "one-day";
  if (!hasLine) return "empty";
  return "chart";
}
