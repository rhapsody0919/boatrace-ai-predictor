/**
 * 画面の塊が取れなかった時（配備で古い塊が消えた等）に、ページを読み直すかを決める純関数。
 */
export const CHUNK_RELOAD_KEY = "boatai-chunk-reload";
export const CHUNK_RELOAD_GUARD_MS = 60 * 1000; // 目安（根拠なし）

// 読み直すのは、つながっていて、行き先にまだ居て、直前に読み直していない時だけ（輪にしない）
export const shouldReloadForChunk = ({ startPath, path, online, lastReloadAt, now }) =>
  online && path === startPath && !(lastReloadAt > 0 && now - lastReloadAt < CHUNK_RELOAD_GUARD_MS);
