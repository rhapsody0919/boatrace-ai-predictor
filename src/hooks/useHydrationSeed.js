// サーバーが HTML を描くのに使った値（種）。サーバーの描画と hydrate の1回目だけに渡し、その後に出る部品には渡さない
// （ADR-0126 の決定2。画面の中で移った先で、開いた時の古い値を初期値にしない）。SPA では Provider が無いので常に null
import { createContext, useContext } from "react";
import { useHydrated } from "./useHydrated";

export const HydrationSeedContext = createContext(null);

export function useHydrationSeed() {
  const seed = useContext(HydrationSeedContext);
  return useHydrated() ? null : seed;
}
