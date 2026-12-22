/**
 * verify-my-layout.js - /my の並べ方の保存（src/pure/indicatorLayout.js・myParts.js）が spec §3 の決まりどおりに読み書きするかを守る。
 *
 * 照らす物（docs/design/my-dashboard/spec.md §2・§3、plan.md §7、ADR-0108 決定2）:
 * 保存が無い・壊れた JSON・知らない card・新しい version・空の items・上限12・同じ主語の重複・過ぎたレース、
 * 知らない card を含む保存に足す・外す・並べ替えても残る、保存が無い人が足すと既定（6つ）＋1つ、旧 id の読み替え。
 */
import {
  addItem, itemKey, layoutKey, moveItem, normalizeLayout, parseLayout,
  pruneItems, removeItem, serializeLayout,
} from "../../src/pure/indicatorLayout.js";
import { MY_CATALOG, MY_DEFAULT_ITEMS, MY_PARTS, MY_PART_PICS, MY_SCENE } from "../../src/pure/myParts.js";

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
check("既定は 締切→注意度→SG・G1→☆選手の出走→勝率の変化→今日の開催", equal(cards(MY_DEFAULT_ITEMS), DEFAULT_CARDS));
// 27種: spec §2 の8種＋今日の SG・G1・今日の開催（既定を6つにするオーナーの決め 2026-12-02、tasks の T3c）＋今日の会場の傾向（design.md §8 の9、12/20）＋AI予想の2部品（外枠が絡みやすいレース・今日走る新人、12/20）＋選手の部品6つ（順位・今節・期別の推移・直近10走・調子・近況ニュース、12/20）＋会場の部品4つ（決まり手・風と1コース・今節のモーター・今節の得点率と勝負駆け、12/21）＋今日のデータ一覧の3部品（逃げが堅い・まくりが利く・逃がしやすい、12/21）＋水神祭の新人の部品（12/22）
check("部品は27種", Object.keys(MY_PARTS).length === 27);
// 足す板の見本の棒（部品ごとに違う形で、足す板が見せる）
check("会場の部品5つ（1コース1着率＋今回の4つ）の主語は会場で、見立てではない", ["venue.courseFirstRate", "venue.technique", "venue.wind", "venue.meetMotors", "venue.meet"].every((c) => MY_PARTS[c]?.subject === "venue" && MY_PARTS[c].judgement === false));
check("足す板の見本の棒は全部品の高さのとおり（12/21 会場の部品4つの行を含め固定）", equal(MY_PART_PICS, {
  "my.upcomingDeadline": [40, 60, 50, 70],
  "my.todayInCaution": [80, 50, 30],
  "my.gradeRacesToday": [70, 50, 60],
  "my.formRanking": [90, 75, 60, 50, 40],
  "my.venuesToday": [50, 50, 50, 50, 50, 50],
  "my.venueTrendToday": [67, 38, 100, 50],
  "race.pins": [30, 70, 50],
  "my.favoriteRuns": [60, 40, 70],
  "my.favoriteVenuesToday": [60, 40, 80],
  "racer.courseStats": [90, 50, 40, 30, 20, 10],
  "racer.rank": [10, 30, 70, 90, 60, 30],
  "racer.meetStanding": [90, 80, 70, 60, 40, 30, 20],
  "racer.periodTrend": [50, 60, 55, 70, 65, 80],
  "racer.recentRuns": [60, 30, 50, 20, 70, 40],
  "racer.form": [40, 50, 60, 75, 90],
  "racer.news": [80, 50, 80, 50],
  "venue.courseFirstRate": [95, 35, 25, 20, 12, 6],
  "venue.technique": [90, 30, 40, 25, 12],
  "venue.wind": [60, 50, 65, 55, 40],
  "venue.meetMotors": [90, 70, 55, 40, 30],
  "venue.meet": [90, 75, 60, 50, 40],
  "my.digestNige": [85, 80, 75, 70],
  "my.digestMakuri": [32, 26, 12, 8],
  "my.digestNigashi": [77, 74, 60, 50],
  "my.suijinsai": [70, 55, 40],
  "my.aiOuterAlert": [80, 65, 50, 40],
  "my.aiRookie": [30, 45, 40, 60],
}));
check("見本の棒は部品の種類に対応し、高さは1〜100", Object.keys(MY_PART_PICS).every((c) => c in MY_PARTS && MY_PART_PICS[c].every((n) => Number.isInteger(n) && n >= 1 && n <= 100)));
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
const savedRaw = read(save([{ card: "my.formRanking" }]));
check("読んでも保存の文字列を作り直さない（parse は生の items をそのまま）",
  equal(parseLayout(save([{ card: "future.part", params: { z: [1] } }]), MY_SCENE).items, [{ card: "future.part", params: { z: [1] } }]) && savedRaw.status === "saved");

// 書く: 足す
const added = addItem(null, { card: "racer.courseStats", params: { racerId: 4320 } }, MY_CATALOG, TODAY);
check("保存が無い人が足すと既定（6つ）＋1つ", added.result === "added" && equal(cards(added.items), [...DEFAULT_CARDS, "racer.courseStats"]));
check("同じ部品と主語は足さない（exists）", addItem(added.items, { card: "racer.courseStats", params: { racerId: 4320 } }, MY_CATALOG, TODAY).result === "exists");
check("形の違う item は足さない（invalid）", addItem([], { card: "venue.courseFirstRate", params: { venueCode: 0 } }, MY_CATALOG, TODAY).result === "invalid" &&
  addItem([], { card: "future.part" }, MY_CATALOG, TODAY).result === "invalid");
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
