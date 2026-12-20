import { useEffect, useState } from "react";
import { gridMetrics, pastDragStart, snapMove, snapResize } from "../pure/layoutGrid.js";
import { moveTo, resizeTo } from "../pure/layoutMove.js";

/** PC の幅（1200px 以上。格子が効く幅）か。広さが変わると追う */
export function useWideScreen() {
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(min-width: 1200px)").matches === true);
  useEffect(() => {
    const mq = window.matchMedia?.("(min-width: 1200px)");
    if (!mq) return undefined;
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

/**
 * PC（1200px 以上）の格子（12列×1段 40px、ADR-0108 の追記 2026-12-17）で、部品を動かす・大きさを変える。
 * ⠿ か右下の取っ手を押し、6px 動いたら掴む（押しただけ・キーの操作は今までどおり）。
 * 動く間は next（ほかの部品が押された後の置き場）を返し、離した時に onCommit(next) を1回だけ呼ぶ。Esc・pointercancel は取り消す。
 * positions・keys は押した時の物で計算する（動く間に保存が変わっても、離すまで混ぜない）。onPress は押した時に呼ぶ（初めの高さを測る）
 */
export function useGridDrag({ boardRef, keys, positions, limitsOf, onCommit, onPress }) {
  const [press, setPress] = useState(null); // { key, mode: "move"|"resize", x0, y0 }
  const [drag, setDrag] = useState(null); // { dx, dy, cell, next }

  useEffect(() => {
    if (!press) return undefined;
    const i = keys.indexOf(press.key);
    const from = positions[i];
    const m = gridMetrics(boardRef.current?.clientWidth ?? 0);
    let cur = null;
    const onMove = (e) => {
      const dx = e.clientX - press.x0;
      const dy = e.clientY - press.y0;
      if (!cur && !pastDragStart(dx, dy)) return;
      e.preventDefault();
      const cell = press.mode === "move" ? snapMove(from, dx, dy, m, cur?.cell) : snapResize(from, dx, dy, m, cur?.cell);
      const next = press.mode === "move" ? moveTo(positions, i, cell) : resizeTo(positions, i, cell, limitsOf(i));
      cur = { dx, dy, cell, next };
      setDrag(cur);
    };
    const finish = (commit) => {
      if (commit && cur) onCommit(cur.next);
      setPress(null);
      setDrag(null);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (e) => e.key === "Escape" && finish(false);
    const noSelect = (e) => e.preventDefault(); // 動かす間に見出しや本文の字を選ばない
    const opts = { passive: false };
    window.addEventListener("pointermove", onMove, opts);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    document.addEventListener("selectstart", noSelect);
    return () => {
      window.removeEventListener("pointermove", onMove, opts);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("selectstart", noSelect);
    };
  }, [press]); // eslint-disable-line react-hooks/exhaustive-deps

  const pressProps = (key, mode) => ({
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); // 字の選択と、タッチのスクロールを始めない
      onPress?.();
      setPress({ key, mode, x0: e.clientX, y0: e.clientY });
    },
  });
  return {
    gridDrag: press && drag ? { key: press.key, mode: press.mode, ...drag } : null,
    moveProps: (key) => pressProps(key, "move"),
    resizeProps: (key) => pressProps(key, "resize"),
  };
}
