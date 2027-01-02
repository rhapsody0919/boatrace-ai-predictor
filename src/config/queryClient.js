// TanStack Query の控えの入れ物。サーバーは要求ごと、画面はタブに1つ作る。
// 既定のままにしない設定は、今の画面の動きに合わせる物だけ。
// 読みの定義の決まり: queryFn は withCache を通さない中の関数を呼び（控えを二層にしない）、staleTime は定義の1か所に読みごとに書く
import { QueryClient } from "@tanstack/react-query";

export function createAppQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false, // 失敗はすぐ画面に出す
        networkMode: "always", // 圏外でも取りに行き、失敗にする（既定は止めたまま待つ）
        gcTime: Infinity, // 離れた画面の値を捨てない（既定は5分で捨てる）
        // 今の画面は、タブに戻った時・回線が戻った時に読み直さない（要る画面は useResumeRefresh が読み直す）。
        // 回線の方は networkMode "always" の既定で切れている
        refetchOnWindowFocus: false,
      },
    },
  });
}

/** 更新の操作（clearCache）で、画面の控えも読み直す（タブと同じ寿命。外さない） */
export function refreshOnClearCache(client, onClearCache) {
  // 知らせは控えを消す前に来る。消えた後に読み直さないと、古い値をもう一度読む
  onClearCache(() => queueMicrotask(() => client.invalidateQueries()));
}
