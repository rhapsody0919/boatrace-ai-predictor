/**
 * 「AI用にコピー」の帯の渡す範囲と、買い目の相談の選び（券種・形・点数・狙い）を覚える。
 * 「変える」の開閉は覚えない（一度開くとどのレースでも開いた形になり、帯が長くなる。オーナー 2026-12-06）。
 * 前に覚えた boatai-user:ai-copy-open は読まない。
 * キーは boatai-user: 接頭辞（キャッシュの全削除 boatai:* で消えないユーザー保存の名前空間、BOA-665）。
 * 帯・全文・ページ末尾のボタンが同じ値を見るので、モジュールの値を useSyncExternalStore で共有する。
 */
import { useSyncExternalStore } from "react";
import { AI_COPY_SCOPE } from "./useAiCopyResearchRows";
import { AI_COPY_BETS_DEFAULT, normalizeAiCopyBets } from "../utils/aiCopyPrompts";

export const AI_COPY_SCOPE_KEY = "boatai-user:ai-copy-scope";
export const AI_COPY_BETS_KEY = "boatai-user:ai-copy-bets";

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

const DEFAULT_BETS = JSON.stringify(AI_COPY_BETS_DEFAULT);
const isBetsJson = (v) => {
  try {
    return typeof v === "string" && JSON.parse(v) !== null && typeof JSON.parse(v) === "object";
  } catch {
    return false; // 壊れた保存は読まずに既定へ（形の揃えは normalizeAiCopyBets）
  }
};

/** 買い目の相談の選び。値は normalizeAiCopyBets で揃え、知らない値は既定に倒す */
export function useAiCopyBets() {
  const json = useSyncExternalStore(
    subscribe,
    () => readValue(AI_COPY_BETS_KEY, DEFAULT_BETS, isBetsJson),
    () => DEFAULT_BETS,
  );
  const bets = normalizeAiCopyBets(JSON.parse(json));
  const set = (patch) => {
    const next = normalizeAiCopyBets({ ...bets, ...patch });
    // 3連単のボックスは3艇で6点なので5点以内に収まらない。帯では5点を選べなくし、残った5点は8点へ寄せる
    if (next.ticket === "trifecta" && next.shape === "box" && next.points === 5) next.points = 8;
    writeValue(AI_COPY_BETS_KEY, JSON.stringify(next));
  };
  return [bets, set];
}
