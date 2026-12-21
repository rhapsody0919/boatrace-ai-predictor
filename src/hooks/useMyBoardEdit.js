import { useEffect, useRef, useState } from "react";
import { itemKey } from "../pure/indicatorLayout.js";
import { trackEvent } from "../utils/analytics.js";

/**
 * /my の部品の並び（今日のボード・レースボード）を編集する操作（docs/design/my-dashboard/screens.md §3、race-board.md §5）。
 * useLayoutActions: 足す・外す（元に戻す）・動かす・最初の並びに戻す、と書けなかった時の知らせ。
 * useDragOrder: ⠿ のドラッグとキー。どちらも並びの表（catalog）を引数で受け、今日とレースのタブで同じ操作にする
 */
export const TOAST_MS = 6000;
const LONG_PRESS_MS = 400; // 目安・根拠なし（screens §3）
const MOVE_CANCEL_PX = 8; // 長押しの間にこれより動いたらスクロールとみなす
const FAILED = {
  save_failed: "myBoard.toast.saveFailed",
  storage_full: "myBoard.toast.storageFull",
  locked: "myBoard.toast.locked",
};

/** ドラッグ中の見かけの並び（from を over の位置へ。落とすと moveItem が同じ並びにする） */
export const previewOrder = (keys, from, over) => {
  const next = keys.filter((k) => k !== from);
  next.splice(keys.indexOf(over), 0, from);
  return next;
};

/** 書く操作と、その知らせ（書けなかった・外した後の「元に戻す」） */
export function useLayoutActions(layout, keys, { showToast, hide }, t, { catalog, nameOf, removedNameOf = nameOf, onAdded, removedKey = "myBoard.toast.removed" }) {
  const report = (result) => {
    if (FAILED[result]) showToast(t(FAILED[result]), "error", { duration: TOAST_MS });
    return result;
  };
  const moveTo = (fromKey, toKey) => report(layout.move(fromKey, toKey));
  // 部品の大きさ（PC の格子。幅 span・高さ rows、null で既定に戻す）
  const sizePart = (key, size) => report(layout.size(key, size));

  const removePart = (i) => {
    const item = layout.items[i];
    const key = keys[i];
    const nextKey = keys[i + 1] ?? null;
    if (report(layout.remove(key)) !== "removed") return;
    trackEvent("my_part_remove", { part_type: item.card, my_entry: "my_page" });
    // 元に戻す: 末に足してから、外す前に後ろにいた部品の位置へ戻す
    const undo = () => {
      hide();
      if (report(layout.add(item)) === "added" && nextKey) report(layout.move(key, nextKey));
    };
    showToast(t(removedKey, { name: removedNameOf(item) }), "success", {
      duration: TOAST_MS,
      action: { label: t("myBoard.toast.undo"), onClick: undo },
    });
  };

  const resetDefaults = () => {
    if (!window.confirm(t("myBoard.resetConfirm"))) return;
    for (const it of catalog.defaults) if (report(layout.add(it)) !== "added") return;
  };
  // 部品を足す（板から）。足せたら板を閉じる（my_part_add・効きの記録 spec §6）
  // 足せたら「◯◯を足した」と「見る」（足したパネルは末尾に入り、スマホでは画面の外になる。ファン評価 P2）。
  // 結果を返し、板は上限を板の中に出す（トーストは板の下に隠れた）
  const addPart = (item, done) => {
    const result = report(layout.add(item));
    if (result !== "added") return result; // 上限は板の中に出す（トーストと二重に読まれない）
    trackEvent("my_part_add", { part_type: item.card, my_entry: "my_page" });
    onAdded?.();
    done();
    const key = itemKey(item, catalog);
    const show = () => document.querySelector(`[data-part-key="${CSS.escape(key)}"]`)?.scrollIntoView({ block: "center" });
    showToast(t("myBoard.toast.added", { name: nameOf(item) }), "success",
      { duration: TOAST_MS, action: { label: t("myBoard.toast.show"), onClick: show } });
    return result;
  };
  return { moveTo, sizePart, removePart, resetDefaults, addPart };
}

/** ⠿ のドラッグとキー。動かしている間は見かけの並び（order）だけを替え、落とした時に moveTo を1回呼ぶ */
export function useDragOrder(keys, moveTo, onHoldHint, rowAttr = "part") {
  const rowSel = `[data-${rowAttr}-key]`; // 落とす先の行を引く印（板の下書きは data-row-key。ボードの data-part-key と混ぜない）
  const [drag, setDrag] = useState(null); // { key, over }
  const [grabbed, setGrabbed] = useState(null); // キーボードで掴んだ部品の鍵
  const press = useRef(null);
  const grips = useRef(new Map());

  // キーで動かした後も ⠿ に留まる（並べ替えで部品の DOM が動くと focus が外れるため）
  useEffect(() => {
    if (grabbed) grips.current.get(grabbed)?.focus();
  }, [grabbed, keys.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const startDrag = (key) => setDrag({ key, over: key });

  // 掴んだ後は window で受ける（並びが替わると ⠿ の DOM が動き、pointer の捕まえが外れて離した事象が届かないため）
  useEffect(() => {
    if (!drag) return undefined;
    const onMove = (e) => {
      e.preventDefault();
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest(rowSel)?.dataset[`${rowAttr}Key`];
      // 掴んだ部品自身の上では落とす先を変えない（見かけの並びで自身が指の下に来ると、元の位置へ戻ってしまう）
      if (over && over !== drag.key && over !== drag.over && keys.includes(over)) setDrag({ ...drag, over });
    };
    const onUp = (e) => {
      setDrag(null);
      if (e.type === "pointerup" && drag.over !== drag.key) moveTo(drag.key, drag.over);
    };
    const noScroll = (e) => e.preventDefault();
    const opts = { passive: false };
    window.addEventListener("pointermove", onMove, opts);
    window.addEventListener("touchmove", noScroll, opts);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove, opts);
      window.removeEventListener("touchmove", noScroll, opts);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [drag, keys, moveTo, rowAttr, rowSel]);

  // ⠿ を押す。マウスはすぐ掴み、タッチは長押しで掴む（長押しの間に動いたらスクロールとみなす）
  const gripProps = (key, i) => ({
    ref: (el) => (el ? grips.current.set(key, el) : grips.current.delete(key)),
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (e.pointerType === "mouse") return startDrag(key);
      const timer = setTimeout(() => {
        press.current = null;
        startDrag(key);
      }, LONG_PRESS_MS);
      press.current = { timer, x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e) => {
      const p = press.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_CANCEL_PX) {
        clearTimeout(p.timer);
        press.current = null;
      }
    },
    onPointerUp: () => {
      if (!press.current) return;
      clearTimeout(press.current.timer);
      press.current = null;
      onHoldHint();
    },
    onPointerCancel: () => {
      if (press.current) clearTimeout(press.current.timer);
      press.current = null;
    },
    onKeyDown: (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setGrabbed((g) => (g === key ? null : key));
        return;
      }
      if (e.key === "Escape") setGrabbed(null);
      if (grabbed !== key) return;
      const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[
        e.key
      ];
      if (!step || !keys[i + step]) return;
      e.preventDefault();
      moveTo(key, keys[i + step]);
    },
  });

  const order = drag ? previewOrder(keys, drag.key, drag.over) : keys;
  return { drag, grabbed, order, gripProps };
}
