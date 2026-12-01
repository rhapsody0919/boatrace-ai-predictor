/**
 * 画面の並べ方の保存（ADR-0108 決定2、docs/design/my-dashboard/spec.md §3）。
 *
 * 場面（scene）ごとに `boatai-user:layout:<scene>` へ `{ version, scene, items }` を置く。
 * 部品の表（catalog）は呼び手が渡す（/my は src/pure/myParts.js の MY_CATALOG）。
 * catalog の形: { defaults: item[], aliases: {旧id: 新id}, isKnown(card), isValid(item), subjectKey(item),
 *                 pruneItem(item, today) → item|null, drawItem(item, today) → item|null }
 *
 * - 読む（parseLayout・normalizeLayout）は書き戻さない。書くのはユーザーの操作の時だけ
 * - 書く操作（addItem・removeItem・moveItem）は保存の「生の items」を受けて生の items を返す。
 *   知らない card は位置を保って残す（古い版で並べ替えても、新しい版で足した部品を消さない）
 * - 上限と重複は生の items で数える
 * - today は JST の YYYY-MM-DD（呼び手が渡す。ここでは時計を読まない）
 */

export const LAYOUT_VERSION = 1;
export const LAYOUT_LIMIT = 12;

/** 保存のキー（`boatai:` はキャッシュの全削除で消えるので使わない） */
export function layoutKey(scene) {
  return `boatai-user:layout:${scene}`;
}

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * 保存の文字列 → { status, items }。
 * status: "default"（保存が無い）・"saved"・"newer"（自分より新しい版）・"broken"（読めない）。
 * items は saved の時だけ生の items（card が文字列の物だけ）、ほかは null
 */
export function parseLayout(raw, scene) {
  if (raw === null || raw === undefined) return { status: "default", items: null };
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return { status: "broken", items: null };
  }
  if (!isPlainObject(value) || !Number.isInteger(value.version) || value.version < 1)
    return { status: "broken", items: null };
  if (value.version > LAYOUT_VERSION) return { status: "newer", items: null };
  if (value.scene !== scene || !Array.isArray(value.items)) return { status: "broken", items: null };
  const items = value.items.filter((it) => isPlainObject(it) && typeof it.card === "string");
  return { status: "saved", items };
}

/** 保存する文字列 */
export function serializeLayout(scene, items) {
  return JSON.stringify({ version: LAYOUT_VERSION, scene, items });
}

/** 改名を読み替えた item（保存の中の id は書き換えない。描く時と数える時だけ使う） */
function resolveAlias(item, catalog) {
  const to = catalog.aliases[item.card];
  return to ? { ...item, card: to } : item;
}

/** 重複を見る鍵。知らない card は card と params の文字列（知らない物どうしも重ねない） */
function keyOf(item, catalog) {
  const it = resolveAlias(item, catalog);
  if (catalog.isKnown(it.card) && catalog.isValid(it)) return catalog.subjectKey(it);
  return `?${it.card}:${JSON.stringify(it.params ?? null)}`;
}

/** 部品の鍵（画面の部品と生の items を結ぶ。並べ替え・外すはこの鍵で指す） */
export function itemKey(item, catalog) {
  return keyOf(item, catalog);
}

/**
 * 描く物を決める → { status, items }。
 * status は parseLayout の物に "empty"（全部外した・知っている card が1つも無い）を足す。
 * default・newer・broken は既定を描く（newer・broken は画面が編集を止める）
 */
export function normalizeLayout(parsed, catalog, today) {
  if (parsed.status !== "saved") return { status: parsed.status, items: catalog.defaults.slice() };
  const seen = new Set();
  const items = [];
  for (const raw of parsed.items) {
    const it = resolveAlias(raw, catalog);
    if (!catalog.isKnown(it.card) || !catalog.isValid(it)) continue;
    const drawn = catalog.drawItem(it, today);
    if (!drawn) continue;
    const key = catalog.subjectKey(drawn);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(drawn);
    if (items.length === LAYOUT_LIMIT) break;
  }
  return { status: items.length === 0 ? "empty" : "saved", items };
}

/** 過ぎた物を落とした生の items（知らない card はそのまま） */
export function pruneItems(items, catalog, today) {
  return items.flatMap((raw) => {
    const it = resolveAlias(raw, catalog);
    if (!catalog.isKnown(it.card) || !catalog.isValid(it)) return [raw];
    const kept = catalog.pruneItem(it, today);
    if (!kept) return [];
    return [kept === it ? raw : { ...raw, params: kept.params }]; // 保存の中の旧 id は書き換えない
  });
}

/**
 * 足す → { items, result }。result: "added"・"exists"（同じ部品と主語がある）・"limit"（12個）・"invalid"。
 * items が null（保存が無い）なら既定の上に足す（最初の1回で既定が消えないように、spec §4）
 */
export function addItem(items, item, catalog, today) {
  if (!catalog.isKnown(item.card) || !catalog.isValid(item)) return { items, result: "invalid" };
  const base = pruneItems(items ?? catalog.defaults, catalog, today);
  const key = keyOf(item, catalog);
  if (base.some((it) => keyOf(it, catalog) === key)) return { items: base, result: "exists" };
  if (base.length >= LAYOUT_LIMIT) return { items: base, result: "limit" };
  return { items: [...base, item], result: "added" };
}

/** 外す（鍵で指す）→ { items, result: "removed"|"missing" } */
export function removeItem(items, key, catalog, today) {
  const base = pruneItems(items ?? catalog.defaults, catalog, today);
  const next = base.filter((it) => keyOf(it, catalog) !== key);
  return { items: next, result: next.length === base.length ? "missing" : "removed" };
}

/**
 * 並べ替え: from の鍵の部品を to の鍵の部品の位置へ動かす（ドラッグの落とし先・⋯の上へ下へ）。
 * 知っている部品の並びの中だけで動かし、知らない card と描かない物は元の位置（添え字）に残す。
 * → { items, result: "moved"|"missing" }
 */
export function moveItem(items, fromKey, toKey, catalog, today) {
  const base = pruneItems(items ?? catalog.defaults, catalog, today);
  const slots = base.flatMap((it, i) => (catalog.isKnown(resolveAlias(it, catalog).card) ? [i] : []));
  const order = slots.map((i) => base[i]);
  const keys = order.map((it) => keyOf(it, catalog));
  const from = keys.indexOf(fromKey);
  const to = keys.indexOf(toKey);
  if (from < 0 || to < 0) return { items: base, result: "missing" };
  const [moving] = order.splice(from, 1);
  order.splice(to, 0, moving);
  const next = base.slice();
  slots.forEach((slot, n) => {
    next[slot] = order[n];
  });
  return { items: next, result: "moved" };
}
