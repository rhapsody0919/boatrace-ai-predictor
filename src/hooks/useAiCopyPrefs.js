/**
 * 「AI用にコピー」の帯の設定（渡す範囲・「変える」を開いたか）を覚える。
 * キーは boatai-user: 接頭辞（キャッシュの全削除 boatai:* で消えないユーザー保存の名前空間、BOA-665）。
 * 帯・全文・ページ末尾のボタンが同じ値を見るので、モジュールの値を useSyncExternalStore で共有する。
 */
import { useSyncExternalStore } from "react";
import { AI_COPY_SCOPE } from "./useAiCopyResearchRows";

export const AI_COPY_SCOPE_KEY = "boatai-user:ai-copy-scope";
export const AI_COPY_OPEN_KEY = "boatai-user:ai-copy-open";

const memory = new Map();
const listeners = new Set();

function readValue(key, fallback, isValid) {
  if (!memory.has(key)) {
    let stored = null;
    try {
      stored = localStorage.getItem(key);
    } catch {
      // 保存が使えない環境（プライベートウィンドウ等）は、覚えずに既定の値で動く
    }
    memory.set(key, isValid(stored) ? stored : fallback);
  }
  return memory.get(key);
}

function writeValue(key, value) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // 同上。この画面を開いている間だけ覚える
  }
  listeners.forEach((notify) => notify());
}

const subscribe = (notify) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};

const isScope = (v) => v === AI_COPY_SCOPE.TABLE || v === AI_COPY_SCOPE.RYUJIN;
const isFlag = (v) => v === "open" || v === "closed";

/** 渡す範囲。既定は龍神の集計も（ファン評価 12/2 の一番の不足） */
export function useAiCopyScope() {
  const scope = useSyncExternalStore(
    subscribe,
    () => readValue(AI_COPY_SCOPE_KEY, AI_COPY_SCOPE.RYUJIN, isScope),
    () => AI_COPY_SCOPE.RYUJIN, // サーバー描画（verify の renderToString 等）は保存を読めないので既定
  );
  return [scope, (next) => isScope(next) && writeValue(AI_COPY_SCOPE_KEY, next)];
}

/** 「変える」を開いているか。既定は閉じた形（高さを抑え、タブを押し下げない） */
export function useAiCopyBandOpen() {
  const flag = useSyncExternalStore(
    subscribe,
    () => readValue(AI_COPY_OPEN_KEY, "closed", isFlag),
    () => "closed",
  );
  return [flag === "open", (open) => writeValue(AI_COPY_OPEN_KEY, open ? "open" : "closed")];
}
