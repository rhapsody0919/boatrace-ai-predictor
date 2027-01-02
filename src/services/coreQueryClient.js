// TanStack Query の控えの入れ物。サーバーは要求ごと、画面はタブに1つ作る。
// 既定のままにしない設定は、今の画面の動きに合わせる物だけ
import { QueryClient } from "@tanstack/react-query";
import { onClearCache } from "./cacheQueries.js";

export function createAppQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false, // 失敗はすぐ画面に出す
        networkMode: "always", // 圏外でも取りに行き、失敗にする（既定は止めたまま待つ）
        gcTime: Infinity, // 離れた画面の値を捨てない（既定は5分で捨てる）
      },
    },
  });
}

/** 更新の操作（clearCache）で、画面の控えも読み直す（タブと同じ寿命。外さない） */
export function refreshOnClearCache(client) {
  // 知らせは控えを消す前に来る。消えた後に読み直さないと、古い値をもう一度読む
  onClearCache(() => queueMicrotask(() => client.invalidateQueries()));
}
