import { useSyncExternalStore } from "react";
import {
  layoutKey, parseLayout, normalizeLayout, serializeLayout,
  addItem, removeItem, moveItem,
} from "../pure/indicatorLayout.js";
import { setItemSize } from "../pure/layoutSize.js";
import { setPositions } from "../pure/layoutPos.js";
import { setItemView } from "../pure/layoutView.js";
import { applyBatch } from "../pure/layoutBatch.js";
import { getDaysAgoJST } from "../pure/jstDate.js";

/**
 * 画面の並べ方の保存（docs/design/my-dashboard/plan.md §2）。useFavorites と同じ形:
 * 1つの購読・保存の文字列と日付が同じ間は同じ snapshot・別のタブは storage イベント・typeof window で守る。
 * 読む時は書き戻さない。書くのは add・remove・move・size・place・view の時だけで、押した時に保存を読み直し生の items に書く。
 * 返す result: 純関数の物（added・exists・limit・invalid・removed・moved・sized・placed・viewed・missing）に
 * "locked"（newer・broken は編集させない）・"save_failed"・"storage_full"（容量の超過）を足す
 */
const subscribers = new Set();
const cache = new Map(); // scene → { raw, today, view }
const UNREAD = Object.freeze({ status: "unread", items: [] });
const READ_FAILED = Symbol("read-failed");

const todayJst = () => getDaysAgoJST(0);

function readRaw(scene) {
  return window.localStorage.getItem(layoutKey(scene));
}

/** 描く物（保存の文字列と JST の日付が同じ間は同じ物を返す） */
export function readLayout(scene, catalog) {
  if (typeof window === "undefined") return UNREAD;
  const today = todayJst();
  let raw;
  try {
    raw = readRaw(scene);
  } catch (error) {
    // 読めない端末（保存が止められた等）は壊れた保存と同じく既定を描き、編集させない。記録は1回だけ
    const prev = cache.get(scene);
    if (prev?.raw === READ_FAILED) return prev.view;
    console.error("Layout read failed:", error);
    const view = { status: "broken", items: catalog.defaults.slice() };
    cache.set(scene, { raw: READ_FAILED, today, view });
    return view;
  }
  const prev = cache.get(scene);
  // React は保存が変わるまで同じ snapshot を要る
  if (prev && prev.raw === raw && prev.today === today) return prev.view;
  const view = normalizeLayout(parseLayout(raw, scene), catalog, today);
  cache.set(scene, { raw, today, view });
  return view;
}

function notify() {
  subscribers.forEach((listener) => listener());
}

function onStorage(event) {
  if (event.storageArea !== window.localStorage) return;
  if (event.key === null || event.key.startsWith(layoutKey(""))) notify();
}

function subscribe(listener) {
  if (subscribers.size === 0) window.addEventListener("storage", onStorage);
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
    if (subscribers.size === 0) window.removeEventListener("storage", onStorage);
  };
}

const isQuotaError = (error) =>
  error?.name === "QuotaExceededError" || error?.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
  error?.code === 22 || error?.code === 1014;

// changed・reset は /my の出走表の行の選び（myEntryRows.js の setEntryRow・resetEntryRows。design.md §8 の 4.、取りまとめ 12/19）。
// viewed は部品の切り替えの選び（layoutView.js の setItemView。design.md §6）。batched は＋パネルの決定（layoutBatch.js、§3）
const WRITTEN = new Set(["added", "removed", "moved", "sized", "placed", "changed", "reset", "viewed", "batched"]);

/** 保存を読み直して op（生の items → { items, result }）を当て、変わった時だけ書く */
export function writeLayout(scene, catalog, op) {
  if (typeof window === "undefined") return "save_failed";
  let parsed;
  try {
    parsed = parseLayout(readRaw(scene), scene);
  } catch (error) {
    console.error("Layout read failed:", error);
    return "save_failed";
  }
  if (parsed.status === "newer" || parsed.status === "broken") return "locked";
  const { items, result } = op(parsed.items, todayJst());
  if (!WRITTEN.has(result)) return result;
  try {
    window.localStorage.setItem(layoutKey(scene), serializeLayout(scene, items));
  } catch (error) {
    console.error("Layout save failed:", error);
    return isQuotaError(error) ? "storage_full" : "save_failed";
  }
  notify();
  return result;
}

/**
 * ＋パネルの決定（design.md §3）: 下書き { remove: 鍵[], add: item[] } を1回で書く → { result, undo? }。
 * undo は、決定で書いた文字列と今の保存が同じときだけ決定の前に戻す（"undone"）。ほかで変わっていれば何もしない（"conflict"）
 */
export function commitBatch(scene, catalog, draft) {
  if (typeof window === "undefined") return { result: "save_failed" };
  let before;
  try {
    before = readRaw(scene);
  } catch (error) {
    console.error("Layout read failed:", error);
    return { result: "save_failed" };
  }
  const result = writeLayout(scene, catalog, (raw, today) => applyBatch(raw, draft, catalog, today));
  if (result !== "batched") return { result };
  const after = readRaw(scene);
  return { result, undo: () => undoBatch(scene, before, after) };
}

function undoBatch(scene, before, after) {
  try {
    if (readRaw(scene) !== after) return "conflict";
    if (before === null) window.localStorage.removeItem(layoutKey(scene));
    else window.localStorage.setItem(layoutKey(scene), before);
  } catch (error) {
    console.error("Layout undo failed:", error);
    return isQuotaError(error) ? "storage_full" : "save_failed";
  }
  notify();
  return "undone";
}

/**
 * @param {string} scene 場面（/my は "my"）
 * @param {object} catalog 部品の表（src/pure/myParts.js の MY_CATALOG）。描くたびに同じ物を渡す
 */
export function useIndicatorLayout(scene, catalog) {
  const { status, items } = useSyncExternalStore(subscribe, () => readLayout(scene, catalog), () => UNREAD);
  return {
    status,
    items,
    add: (item) => writeLayout(scene, catalog, (raw, today) => addItem(raw, item, catalog, today)),
    remove: (key) => writeLayout(scene, catalog, (raw, today) => removeItem(raw, key, catalog, today)),
    size: (key, size) => writeLayout(scene, catalog, (raw, today) => setItemSize(raw, key, size, catalog, today)),
    // 置き場（鍵 → { x, y, w, h }）。ドラッグを離した時だけ呼ぶ（ADR-0108 の追記 2026-12-17）
    place: (byKey) => writeLayout(scene, catalog, (raw, today) => setPositions(raw, byKey, catalog, today)),
    // 切り替えの選び（券種・指標）。null で既定に戻す
    view: (key, view) => writeLayout(scene, catalog, (raw, today) => setItemView(raw, key, view, catalog, today)),
    // ＋パネルの決定（外す・足すを1回で）。返す undo で元に戻す
    commit: (draft) => commitBatch(scene, catalog, draft),
    move: (fromKey, toKey) =>
      writeLayout(scene, catalog, (raw, today) => moveItem(raw, fromKey, toKey, catalog, today)),
  };
}
