import { useSyncExternalStore } from "react";

// F・L の本数の読み（useRaceEntryFlyingRows）の、取り直しの合図と失敗の印。
// 同じ読みを使う場所が画面に複数あるので、どこか1か所で取り直したら全部が取り直し、失敗はどこからでも分かる。
// DB を読む物をここに足さない（文面の検査はフックを差し替えて走り、この置き場は実物のまま動く）
let retryCount = 0;
let retrying = false;
const failedRaceIds = new Set();
const failedAgainRaceIds = new Set(); // 押した取り直しがまた失敗したレース。読めたら消える
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const notify = () => {
  for (const listener of listeners) listener();
};

export const retryFlyingRows = () => {
  retrying = true;
  retryCount += 1;
  notify();
};
// 失敗の後にどこか1か所が読めたら、全部が読み直す。印だけ消えて、失敗した場所が「F なし」のまま残らないように
export const setFlyingRowsFailed = (raceId, failed) => {
  const wasRetrying = retrying;
  retrying = false;
  if (!failed) failedAgainRaceIds.delete(raceId);
  else if (wasRetrying && failedRaceIds.has(raceId)) failedAgainRaceIds.add(raceId);
  if (failed === failedRaceIds.has(raceId)) {
    if (wasRetrying) notify();
    return;
  }
  if (failed) failedRaceIds.add(raceId);
  else {
    failedRaceIds.delete(raceId);
    retryCount += 1;
  }
  notify();
};
export const useFlyingRowsRetryCount = () =>
  useSyncExternalStore(
    subscribe,
    () => retryCount,
    () => 0,
  );
/** 失敗を「F なし」に見せないため、呼び手は true のとき欠けている事を出す */
export const useFlyingRowsFailed = (raceId) =>
  useSyncExternalStore(
    subscribe,
    () => failedRaceIds.has(raceId),
    () => false,
  );
/** 押した取り直しの返事がまだ無いあいだ true */
export const useFlyingRowsRetrying = () =>
  useSyncExternalStore(
    subscribe,
    () => retrying,
    () => false,
  );
/** 取り直してもまた失敗した */
export const useFlyingRowsFailedAgain = (raceId) =>
  useSyncExternalStore(
    subscribe,
    () => failedAgainRaceIds.has(raceId),
    () => false,
  );
