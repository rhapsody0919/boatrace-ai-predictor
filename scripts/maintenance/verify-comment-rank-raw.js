// コメント順位（AI）の原文の行（scripts/lib/commentRankRaw.js）が、文だけを評価と同じ規則で取り出し、版の挿入と戻り（A→B→A）を正しく決めることを守る。
// 取得先・DB に接続しない。文は架空。設計 docs/design/comment-ashi-rank/db-draft.md の段1。
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { MAX_COMMENT_CHARS, buildRawRows, planRawWrites, sha256Hex } from "../lib/commentRankRaw.js";

const ok = (boats) => ({ status: "ok", boats, anomalies: [] });
const tBoat = (boat, racerId, comment) => ({ boat, racerId, grade: "A1", motorNumber: 10, comment, marks: { start: "◎", stretch: "○", turn: "△" } });
const mBoat = (boat, racerId, history) => ({ boat, racerId, grade: "B1", evaluation: "◎", comment: history[0]?.text ?? "", history });
const url = (r) => `https://www.boatrace-tokuyama.jp/modules/yosou/syussou.php?day=20261213&race=${r}&if=1`;

test("徳山: ページの日を文の日付にし、印の鍵を持たない。違う文は若い R を採る", () => {
  const got = buildRawRows({
    venueCode: 18,
    pageDate: "2026-12-13",
    pages: [
      { race: 7, url: url(7), parsed: ok([tBoat(1, "4001", "架空の後の文"), tBoat(2, "4002", "架空B")]) },
      { race: 2, url: url(2), parsed: ok([tBoat(3, "4001", "架空の先の文"), tBoat(4, "4003", "")]) },
    ],
  });
  assert.equal(got.conflicts, 1);
  const a = got.rows.find((r) => r.racer_id === 4001);
  assert.deepEqual(a, {
    venue_code: 18,
    racer_id: 4001,
    comment_date: "2026-12-13",
    text_sha256: sha256Hex("架空の先の文"),
    comment_text: "架空の先の文",
    source_url: url(2),
  });
  assert.equal(got.rows.length, 2, "空の文は行にしない");
  for (const r of got.rows) assert.deepEqual(Object.keys(r).sort(), ["comment_date", "comment_text", "racer_id", "source_url", "text_sha256", "venue_code"]);
});

test("三国: 履歴の1件ずつを行にし、評価の鍵を持たない", () => {
  const got = buildRawRows({
    venueCode: 10,
    pageDate: "2026-12-14",
    pages: [{ race: 1, url: "https://www.boatrace-mikuni.jp/modules/yosou/group-syussou.php?day=20261214&race=1&if=1", parsed: ok([
      mBoat(1, "3001", [{ date: "2026-12-13", text: "架空2" }, { date: "2026-12-12", text: "架空1" }]),
    ]) }],
  });
  assert.deepEqual(got.rows.map((r) => [r.comment_date, r.comment_text]), [["2026-12-13", "架空2"], ["2026-12-12", "架空1"]]);
  assert.ok(got.rows.every((r) => !("evaluation" in r) && !("marks" in r)));
});

test("空のページは飛ばし、想定外のページと長すぎる文は anomalies へ（行にしない）", () => {
  const got = buildRawRows({
    venueCode: 18,
    pageDate: "2026-12-13",
    pages: [
      { race: 1, url: url(1), parsed: { status: "no_data", boats: [], anomalies: [] } },
      { race: 2, url: url(2), parsed: { status: "unrecognized", boats: [tBoat(1, "4001", "架空")], anomalies: ["艇の数が6でない: 5"] } },
      { race: 3, url: url(3), parsed: ok([tBoat(1, "4002", "あ".repeat(MAX_COMMENT_CHARS + 1)), tBoat(2, "4003", "架空")]) },
    ],
  });
  assert.equal(got.rows.length, 1);
  assert.equal(got.anomalies.length, 2);
  assert.match(got.anomalies[0], /^2R: 艇の数/);
});

test("sha256 は DB の check と同じ（UTF-8 の16進）", () => {
  assert.equal(sha256Hex("架空"), crypto.createHash("sha256").update(Buffer.from("架空", "utf8")).digest("hex"));
  assert.match(sha256Hex("x"), /^[0-9a-f]{64}$/);
});

test("版の決め方: 新しい文は挿入、今の最新と同じは書かない、戻り（A→B→A）は更新", () => {
  const k = { venue_code: 18, racer_id: 4001, comment_date: "2026-12-13" };
  const A = { ...k, text_sha256: sha256Hex("A"), comment_text: "A", source_url: url(1) };
  const B = { ...k, text_sha256: sha256Hex("B"), comment_text: "B", source_url: url(1) };
  assert.deepEqual(planRawWrites([], [A]), { inserts: [A], returns: [] });
  const onlyA = [{ ...k, text_sha256: A.text_sha256, became_latest_at: "2026-12-13T12:00:00Z" }];
  assert.deepEqual(planRawWrites(onlyA, [A]), { inserts: [], returns: [] });
  assert.deepEqual(planRawWrites(onlyA, [B]), { inserts: [B], returns: [] });
  const aThenB = [...onlyA, { ...k, text_sha256: B.text_sha256, became_latest_at: "2026-12-13T13:00:00Z" }];
  assert.deepEqual(planRawWrites(aThenB, [B]), { inserts: [], returns: [] });
  assert.deepEqual(planRawWrites(aThenB, [A]), { inserts: [], returns: [{ ...k, text_sha256: A.text_sha256 }] });
});

test("場の外は throw（黙って0行にしない）", () => {
  assert.throws(() => buildRawRows({ venueCode: 7, pageDate: "2026-12-13", pages: [{ race: 1, url: url(1), parsed: ok([tBoat(1, "4001", "x")]) }] }), /対象でない場/);
});
