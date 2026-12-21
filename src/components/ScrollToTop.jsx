import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/**
 * ルート（pathname）が変わったら、ページの頭へ戻す。画面を移っても前のページのスクロール位置が残る不具合の直し。
 * - 戻る・進む（POP）は動かさない（ブラウザ・VenueRaceListPageScroll の位置の復元に任せる）
 * - #hash 付きは、その要素が既にあればそこへ。無ければ頭（遅れて出る節は各ページの着地の仕組みが合わせる）
 * - ?tab= など search だけの変化は pathname が同じなので動かさない
 * 最初の表示も動かさない（リロードの位置の復元を壊さない）
 */
export default function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const mounted = useRef(false);

  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (navigationType === "POP") return;
    const id = hash ? decodeURIComponent(hash.slice(1)) : "";
    const target = id ? document.getElementById(id) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
    // hash の変化だけ（同じページ内のリンク）でも、その要素へ動かす
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, hash]);

  return null;
}
