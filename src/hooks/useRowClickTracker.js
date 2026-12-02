import { createContext, useContext } from "react";
import { trackEvent } from "../utils/analytics";

/**
 * お気に入りの区画（FavoriteRunsSection・FavoritesFallback）の中のリンクの計測。
 * 既定はトップの today_row_click。/my の部品の中では RowClickContext に part_type を入れ、
 * my_part_click（docs/design/my-dashboard/spec.md §6）で送る。/my の効きを GA4 で測るため、トップの数に混ぜない
 */
export const RowClickContext = createContext(null);

export function useRowClickTracker() {
  const partType = useContext(RowClickContext);
  return (params) =>
    partType
      ? trackEvent("my_part_click", { part_type: partType })
      : trackEvent("today_row_click", params);
}
