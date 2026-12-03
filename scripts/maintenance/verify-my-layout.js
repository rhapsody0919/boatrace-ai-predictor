/**
 * verify-my-layout.js - /my の並べ方の保存（src/pure/indicatorLayout.js・myParts.js）が spec §3 の決まりどおりに読み書きするかを守る。
 *
 * 照らす物（docs/design/my-dashboard/spec.md §2・§3、plan.md §7、ADR-0108 決定2）:
 * 保存が無い・壊れた JSON・知らない card・新しい version・空の items・上限12・同じ主語の重複・過ぎたレース、
 * 知らない card を含む保存に足す・外す・並べ替えても残る、保存が無い人が足すと既定（6つ）＋1つ、旧 id の読み替え。
 */
import {
  LAYOUT_LIMIT, addItem, itemKey, layoutKey, moveItem, normalizeLayout, parseLayout,
  pruneItems, removeItem, serializeLayout,
} from "../../src/pure/indicatorLayout.js";
import { MY_CATALOG, MY_DEFAULT_ITEMS, MY_PARTS, MY_SCENE } from "../../src/pure/myParts.js";

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failures.push(label);
};
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const cards = (items) => items.map((it) => it.card);
const TODAY = "2026-12-01";
const save = (items, extra = {}) => JSON.stringify({ version: 1, scene: MY_SCENE, items, ...extra });
const read = (raw) => normalizeLayout(parseLayout(raw, MY_SCENE), MY_CATALOG, TODAY);
// 既定の6つ（オーナー 2026-12-02「デフォルトが4つだが、もっとあった方が良い」→ 6つを選んだ、spec §2）
const DEFAULT_CARDS = ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.formRanking", "my.venuesToday"];

// キーと既定
check("キーは boatai-user:layout:my（boatai: でない）", layoutKey(MY_SCENE) === "boatai-user:layout:my");
check("上限は12", LAYOUT_LIMIT === 12);
check("既定は 締切→注意度→SG・G1→☆選手の出走→勝率の変化→今日の開催", equal(cards(MY_DEFAULT_ITEMS), DEFAULT_CARDS));
// 10種: spec §2 の8種＋今日の SG・G1・今日の開催（既定を6つにするオーナーの決め 2026-12-02、tasks の T3c）
check("部品は10種", Object.keys(MY_PARTS).length === 10);
check("見立ては注意度だけ", equal(Object.keys(MY_PARTS).filter((c) => MY_PARTS[c].judgement), ["my.todayInCaution"]));

// 読む: 5つの状態＋空
const none = read(null);
check("保存が無い → default で既定（6つ）", none.status === "default" && equal(cards(none.items), DEFAULT_CARDS));
for (const raw of ["{bad", "null", "[]", '{"version":"1","scene":"my","items":[]}', '{"version":1,"scene":"my","items":{}}', '{"version":0,"scene":"my","items":[]}']) {
  const r = read(raw);
  check(`壊れた保存 → broken で既定: ${raw}`, r.status === "broken" && equal(cards(r.items), DEFAULT_CARDS));
}
check("別の場面の保存 → broken", read(JSON.stringify({ version: 1, scene: "myRace", items: [] })).status === "broken");
const newer = read(save([{ card: "my.formRanking" }], { version: 2 }));
check("自分より新しい version → newer で既定（parse は items を返さない）",
  newer.status === "newer" && equal(cards(newer.items), DEFAULT_CARDS) && parseLayout(save([], { version: 2 }), MY_SCENE).items === null);
check("全部外した保存 → empty（既定に戻さない）", read(save([])).status === "empty" && read(save([])).items.length === 0);
const onlyUnknown = read(save([{ card: "future.part" }, { card: "racer.courseStats", params: { racerId: "x" } }]));
check("知っている card が1つも無い → empty", onlyUnknown.status === "empty");

// 読む: 描く物の絞り
const mixed = read(save([
  { card: "future.part", params: { a: 1 } },
  { card: "racer.courseStats", params: { racerId: 4320 } },
  { card: "racer.courseStats", params: { racerId: 4320 } },
  { card: "racer.courseStats", params: { racerId: 3940 } },
  { card: "venue.courseFirstRate", params: { venueCode: 25 } },
  { card: "my.favoriteRuns", params: { extra: 1 } },
  "not-an-item",
  { card: "my.favoriteRuns" },
]));
check("知らない card・形の違う params・重複を描かない（同じ部品でも主語が違えば別）", mixed.status === "saved" && equal(mixed.items, [
  { card: "racer.courseStats", params: { racerId: 4320 } },
  { card: "racer.courseStats", params: { racerId: 3940 } },
  { card: "my.favoriteRuns" },
]));
const pins = read(save([{ card: "race.pins", params: { raceIds: ["2026-11-30-12-07", "2026-12-01-01-03", "2026-12-02-05-12"] } }]));
check("気になるレースは今日より前を描かない", equal(pins.items[0].params.raceIds, ["2026-12-01-01-03", "2026-12-02-05-12"]));
check("気になるレースが全部過ぎたら部品ごと描かない → empty",
  read(save([{ card: "race.pins", params: { raceIds: ["2026-11-30-12-07"] } }])).status === "empty");
for (const raceIds of [[], ["2026-12-01-25-01"], ["2026-12-01-01-13"], ["2026-12-01-01-03", "2026-12-01-01-03"], Array.from({ length: 11 }, (_, i) => `2026-12-01-01-${String(i + 1).padStart(2, "0")}`)]) {
  check(`気になるレースの形が違えば描かない: ${raceIds.length}件`, read(save([{ card: "race.pins", params: { raceIds } }])).status === "empty");
}
const thirteen = Array.from({ length: 13 }, (_, i) => ({ card: "racer.courseStats", params: { racerId: 4000 + i } }));
check("13個の保存でも描くのは12個", read(save(thirteen)).items.length === 12);
const savedRaw = read(save([{ card: "my.formRanking" }]));
check("読んでも保存の文字列を作り直さない（parse は生の items をそのまま）",
  equal(parseLayout(save([{ card: "future.part", params: { z: [1] } }]), MY_SCENE).items, [{ card: "future.part", params: { z: [1] } }]) && savedRaw.status === "saved");

// 書く: 足す
const added = addItem(null, { card: "racer.courseStats", params: { racerId: 4320 } }, MY_CATALOG, TODAY);
check("保存が無い人が足すと既定（6つ）＋1つ", added.result === "added" && equal(cards(added.items), [...DEFAULT_CARDS, "racer.courseStats"]));
check("同じ部品と主語は足さない（exists）", addItem(added.items, { card: "racer.courseStats", params: { racerId: 4320 } }, MY_CATALOG, TODAY).result === "exists");
check("形の違う item は足さない（invalid）", addItem([], { card: "venue.courseFirstRate", params: { venueCode: 0 } }, MY_CATALOG, TODAY).result === "invalid" &&
  addItem([], { card: "future.part" }, MY_CATALOG, TODAY).result === "invalid");
const twelveRaw = [{ card: "future.part" }, ...thirteen.slice(0, 11)];
const limited = addItem(twelveRaw, { card: "my.formRanking" }, MY_CATALOG, TODAY);
check("上限は生の items で数える（知らない card を含めて12なら足さない）", limited.result === "limit" && limited.items.length === 12);
const withUnknown = [{ card: "future.part", params: { a: 1 } }, { card: "my.favoriteRuns" }];
const addedKeep = addItem(withUnknown, { card: "my.formRanking" }, MY_CATALOG, TODAY);
check("知らない card を含む保存に足しても残る", equal(addedKeep.items, [...withUnknown, { card: "my.formRanking" }]));
const frozen = Object.freeze([Object.freeze({ card: "my.favoriteRuns" })]);
check("引数を変えない", addItem(frozen, { card: "my.formRanking" }, MY_CATALOG, TODAY).items !== frozen && frozen.length === 1);

// 書く: 外す・並べ替え
const raw = [{ card: "my.upcomingDeadline" }, { card: "future.a" }, { card: "my.favoriteRuns" }, { card: "future.b" }, { card: "my.formRanking" }];
const key = (it) => itemKey(it, MY_CATALOG);
const removed = removeItem(raw, key({ card: "my.favoriteRuns" }), MY_CATALOG, TODAY);
check("外しても知らない card は残る", removed.result === "removed" && equal(cards(removed.items), ["my.upcomingDeadline", "future.a", "future.b", "my.formRanking"]));
check("無い鍵を外すと missing", removeItem(raw, "my.todayInCaution", MY_CATALOG, TODAY).result === "missing");
const moved = moveItem(raw, key({ card: "my.formRanking" }), key({ card: "my.upcomingDeadline" }), MY_CATALOG, TODAY);
check("並べ替えは知っている部品の中だけ、知らない card は元の位置に残る",
  moved.result === "moved" && equal(cards(moved.items), ["my.formRanking", "future.a", "my.upcomingDeadline", "future.b", "my.favoriteRuns"]));
const down = moveItem(raw, key({ card: "my.upcomingDeadline" }), key({ card: "my.favoriteRuns" }), MY_CATALOG, TODAY);
check("下へ1つ（⋯の下へ）", equal(cards(down.items), ["my.favoriteRuns", "future.a", "my.upcomingDeadline", "future.b", "my.formRanking"]));
check("知らない鍵の並べ替えは missing", moveItem(raw, "future.a", key({ card: "my.formRanking" }), MY_CATALOG, TODAY).result === "missing");
const movedDefault = moveItem(null, "my.formRanking", "my.upcomingDeadline", MY_CATALOG, TODAY);
check("保存が無い人の並べ替えは既定の上で", equal(cards(movedDefault.items), ["my.formRanking", ...DEFAULT_CARDS.filter((c) => c !== "my.formRanking")]));

// 書く: 過ぎたレースは書く時に落とす
const pinRaw = [{ card: "race.pins", params: { raceIds: ["2026-11-30-12-07", "2026-12-01-01-03"] } }, { card: "future.a" }];
check("書く時に過ぎたレースを落とす（知らない card は残す）",
  equal(pruneItems(pinRaw, MY_CATALOG, TODAY), [{ card: "race.pins", params: { raceIds: ["2026-12-01-01-03"] } }, { card: "future.a" }]));
check("全部過ぎた気になるレースは部品ごと落とす",
  equal(cards(removeItem([{ card: "race.pins", params: { raceIds: ["2026-11-30-12-07"] } }, { card: "my.formRanking" }], "x", MY_CATALOG, TODAY).items), ["my.formRanking"]));

// 旧 id の読み替え（表に aliases がある場合）
const aliased = { ...MY_CATALOG, aliases: { "my.oldRuns": "my.favoriteRuns" } };
const readAliased = normalizeLayout(parseLayout(save([{ card: "my.oldRuns" }, { card: "my.favoriteRuns" }]), MY_SCENE), aliased, TODAY);
check("旧 id は新 id として描き、重複は1つ", equal(readAliased.items, [{ card: "my.favoriteRuns" }]));
const movedAliased = moveItem([{ card: "my.formRanking" }, { card: "my.oldRuns" }], "my.favoriteRuns", "my.formRanking", aliased, TODAY);
check("書いても保存の中の旧 id は書き換えない", equal(cards(movedAliased.items), ["my.oldRuns", "my.formRanking"]));

// 保存の文字列
check("保存は { version: 1, scene, items }", serializeLayout(MY_SCENE, [{ card: "my.formRanking" }]) === save([{ card: "my.formRanking" }]));

if (failures.length > 0) {
  console.error(`\n❌ verify-my-layout: ${failures.length}件の失敗`);
  process.exit(1);
}
console.log("\n✅ verify-my-layout: OK");
