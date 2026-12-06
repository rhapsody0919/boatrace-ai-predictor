/**
 * 「AI用にコピー」の帯の渡す範囲を覚える。
 * 「変える」の開閉は覚えない（一度開くとどのレースでも開いた形になり、帯が長くなる。オーナー 2026-12-06）。
 * 前に覚えた boatai-user:ai-copy-open は読まない。
 * キーは boatai-user: 接頭辞（キャッシュの全削除 boatai:* で消えないユーザー保存の名前空間、BOA-665）。
 * 帯・全文・ページ末尾のボタンが同じ値を見るので、モジュールの値を useSyncExternalStore で共有する。
 */
import { useSyncExternalStore } from "react";
import { AI_COPY_SCOPE } from "./useAiCopyResearchRows";

export const AI_COPY_SCOPE_KEY = "boatai-user:ai-copy-scope";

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

/** 渡す範囲。既定は龍神の集計も（ファン評価 12/2 の一番の不足） */
export function useAiCopyScope() {
  const scope = useSyncExternalStore(
    subscribe,
    () => readValue(AI_COPY_SCOPE_KEY, AI_COPY_SCOPE.RYUJIN, isScope),
    () => AI_COPY_SCOPE.RYUJIN, // サーバー描画（verify の renderToString 等）は保存を読めないので既定
  );
  return [scope, (next) => isScope(next) && writeValue(AI_COPY_SCOPE_KEY, next)];
}
