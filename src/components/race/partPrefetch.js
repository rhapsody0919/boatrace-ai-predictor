/**
 * 後から読む部品を先に取る（押してから取ると、遅い回線では図が出るまで数秒かかる）。
 * 画面の取得と取り合わないよう、通信が静かになって手が空いてから取る。タブに指が触れた時は待たない。
 */
import { useEffect } from "react";

export const loadExhibitionBarChart = () => import("./ExhibitionBarChart");

// 取れなくてもここでは何もしない。図を出す時に LazyChart の枠が失敗を出し、取り直す
export const prefetchExhibitionChart = () => loadExhibitionBarChart().catch(() => {});

// この長さだけ新しい取得が終わらなければ静かとみなす・それでも静かにならない時の上限（どちらも目安・根拠なし）
const QUIET_MS = 1500;
const MAX_WAIT_MS = 10000;

// 通信を節約する設定と 2g では、押されるまで取らない
const savesData = (connection) =>
  connection?.saveData === true || /2g$/.test(connection?.effectiveType ?? "");

function whenQuiet(run) {
  let quiet;
  let observer;
  const stop = () => {
    observer?.disconnect();
    clearTimeout(quiet);
    clearTimeout(limit);
  };
  const fire = () => {
    stop();
    if (window.requestIdleCallback) window.requestIdleCallback(run);
    else setTimeout(run, 0);
  };
  const arm = () => {
    clearTimeout(quiet);
    quiet = setTimeout(fire, QUIET_MS);
  };
  const limit = setTimeout(fire, MAX_WAIT_MS);
  if (window.PerformanceObserver) {
    observer = new PerformanceObserver(arm);
    observer.observe({ type: "resource" });
  }
  arm();
  return stop;
}

/** tabs の prefetch を、手が空いたら1回呼ぶ */
export function useIdlePrefetch(tabs) {
  const wanted = tabs.some((tab) => tab.prefetch);
  useEffect(() => {
    if (!wanted || savesData(navigator.connection)) return undefined;
    return whenQuiet(() => {
      if (navigator.onLine !== false) tabs.forEach((tab) => tab.prefetch?.());
    });
    // タブの並びは取得のたびに作り直されるので、先読みの有無だけを見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
}
