import { lazy } from "react";
import { CHUNK_RELOAD_KEY, shouldReloadForChunk } from "../pure/chunkReload.js";

// 塊（動的 import）の取得。失敗した import はブラウザが覚えるので、回復はページの読み直しだけ。
// 読み直さない時は ChunkLoadError を投げ、ChunkBoundary が失敗の画面を出す
export const loadChunk = (load) => {
  const startPath = window.location.pathname;
  return load().catch((cause) => {
    try {
      const now = Date.now();
      const lastReloadAt = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY));
      const state = { startPath, path: window.location.pathname, online: navigator.onLine !== false, lastReloadAt, now };
      if (shouldReloadForChunk(state)) {
        window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
        window.location.reload();
        return new Promise(() => {}); // 読み直すまで前の画面を残す
      }
    } catch {
      // 印を書けないと輪を止められないので、読み直さず失敗の画面にする
    }
    const error = new Error("画面の読み込みに失敗しました", { cause });
    error.name = "ChunkLoadError";
    throw error;
  });
};

export const lazyPage = (load) => lazy(() => loadChunk(load));
