// 毎朝の /today の X 投稿が、崩れやすさの1位が同じ割合で2つ以上ある日に1レースだけを「今日いちばん」と書かず（単独1位の日の文は変えない）、画像の総数と締切を races の今の値（中止を除いた数・変わった後の時刻）で出す
// 2027-01-02 の朝に見つけた3つの誤りの再現。本文は scripts/lib/pure/morningPost.js、材料は scripts/lib/snsMorningMaterial.js、画像の view は morningViews.js。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { HEAD_MAX_ROWS, HEAD_MAX_WIDTH, buildMorningPost, headRows, headWidth } from "../lib/pure/morningPost.js";
import { sheetViewOf } from "../lib/pure/morningViews.js";
import { loadMorningMaterial } from "../lib/snsMorningMaterial.js";
import { checkMorningPost } from "../lib/snsMorningPostCheck.js";

const V = { 3: "江戸川", 4: "平和島", 6: "浜名湖", 11: "びわこ", 14: "鳴門", 18: "徳山", 23: "唐津" };
const venueName = (c) => V[c];
const D = "2027-01-02";
const url = `https://www.boat-ai.jp/x/today?d=${D}-m1`;
const id = (v, r) => `${D}-${String(v).padStart(2, "0")}-${String(r).padStart(2, "0")}`;
const race = (venue, rno, start, pct = 82, alertBoats = []) => ({ race_id: id(venue, rno), venue, rno, start, pct, level: "high", alertBoats });
const alertOf = (r) => ({ race_id: r.race_id, venue: r.venue, rno: r.rno, start: r.start, boat: 5, name: "松田 大志郎", grade: "A1" });
const rookie = { racer_id: 1, name: "倉持 幸太郎", grade: "B2", firstRunDate: "2026-11-15", races: [{ race_id: id(11, 11), venue: 11, rno: 11, start: "15:17", boat: 6 }] };
const material = (races, extra = {}) => ({
  date: D, sendAt: "08:15", racesTotal: 204, races, alerts: [], rookies: [rookie],
  yesterday: {
    date: "2027-01-01", complete: true, caution: [],
    alerts: [...Array(16).fill(2), ...Array(5).fill(5)].map((rank, i) => ({ race_id: `y${i}`, venue: 3, rno: 1, boat: 6, name: "x", grade: "A1", rank, excluded: false })),
  },
  finals: [{ race_id: id(11, 12), venue: 11, rno: 12, start: "16:43", kind: "g3", title: "t", boats: [{ boat: 1, name: "松田 大志郎", grade: "A1", pWin: 0.5, meet: [] }] }],
  ...extra,
});
const FOUR = [race(18, 6, "10:50"), race(6, 8, "14:10"), race(23, 5, "10:44"), race(4, 9, "15:02"), race(3, 2, "11:00", 65)];
const post = (m, type) => buildMorningPost(m, { type, url, venueName });
const head = (races) => post(material(races), 1).text.split("\n")[0];

test("同率1位が4レースの日の型1: 数を言い、午前の2レースを名指しして、両方を送る直前に読み直す", () => {
  const { text, picks } = post(material(FOUR), 1);
  assert.equal(text.split("\n")[0], "おはようございます。今日、1号艇がいちばん崩れやすいと出たのは4レース。午前は唐津5R（10:44締切）と徳山6R（10:50締切）です。");
  for (const r of [id(23, 5), id(18, 6)]) assert.ok(picks.some((p) => p.race_id === r && p.boat_number === null), r);
});

test("同率1位の名指しの言い方: 2レースだけなら全部、午前が2つでなければ「締切が早いのは」", () => {
  assert.match(head([FOUR[0], FOUR[2]]), /出たのは2レース。唐津5R（10:44締切）と徳山6R（10:50締切）です。$/);
  assert.match(head(FOUR.slice(1)), /出たのは3レース。締切が早いのは唐津5R（10:44締切）と浜名湖8R（14:10締切）です。$/);
  assert.match(head([...FOUR, race(11, 1, "10:55")]), /出たのは5レース。締切が早いのは唐津5R/);
  assert.match(head([race(14, 1, "08:10"), FOUR[2], FOUR[1]]), /出たのは3レース。締切が早いのは唐津5R（10:44締切）と浜名湖8R/, "締切を過ぎたレースも数に入れ、名指しはしない");
});

test("同率1位の型1 のアラートの行は、どのレースの艇かを書く", () => {
  const top = race(23, 5, "10:44", 82, [5]);
  const { text } = post(material([FOUR[0], top], { alerts: [alertOf(top)] }), 1);
  assert.equal(text.split("\n")[1], "🤖 唐津5Rの5号艇・松田 大志郎 A1 には、5・6号艇アラートAI予想も出ています");
});

test("型2・3・4 の2行目と下の段も、同率の日は1レースだけを「いちばん」にしない", () => {
  for (const type of [2, 3, 4]) {
    const { text } = post(material(FOUR), type);
    assert.equal(text.split("\n")[1], "⚠️ 今日いちばん1号艇が崩れやすいと出たのは4レース。最初は唐津5R（10:44締切）", `型${type}`);
    if (type !== 4) assert.match(text, /崩れやすいと出たレースは5。いちばん高い割合は82%で、4レースあります。/, `型${type}`);
  }
});

test("同率の文も、長い会場名・2桁のレースで先頭の見える範囲と検査を通る", () => {
  const top = race(11, 10, "13:44", 82, [5]);
  const long = [top, race(6, 11, "13:50"), ...[4, 3].flatMap((v) => [7, 8, 9, 10].map((n) => race(v, n, "15:00")))];
  assert.match(head(long), /出たのは10レース。締切が早いのはびわこ10R（13:44締切）です。$/, "2つ名指しすると3行を超える日は1つにする");
  for (const alerts of [[], [alertOf(top)]]) {
    for (const type of [1, 2, 3, 4]) {
      const { text } = post(material(long, { alerts }), type);
      assert.ok(headRows(text) <= HEAD_MAX_ROWS && headWidth(text) <= HEAD_MAX_WIDTH, `型${type}: ${headRows(text)}行 幅${headWidth(text)}\n${text}`);
      assert.deepEqual(checkMorningPost(text, { url }), []);
    }
  }
});

test("単独1位の日の文は変わらない", () => {
  const one = FOUR.slice(2).map((r, i) => (i ? { ...r, pct: 60 } : r));
  assert.equal(head(one), "おはようございます。唐津5R（10:44締切）が、今日いちばん1号艇が崩れやすいと出ています。");
  const t2 = post(material(one), 2).text;
  assert.equal(t2.split("\n")[1], "⚠️ 今日いちばん1号艇が崩れやすいと出たのは、唐津5R（10:44締切）");
  assert.match(t2, /崩れやすいと出たレースは3。唐津5Rは82%です。/);
});

test("画像の総数は中止が確定したレースを除き、締切は朝の一覧でなく races の今の時刻", async () => {
  const noted = [[14, 2, "09:10:00"], [14, 3, "09:40:00"], [23, 3, "09:45:00"]];
  const rows = {
    morning_digest_days: [{ generated_at: "2027-01-01T20:30:00Z", notes: { inCaution: { racesTotal: 4, races: noted.map(([v, n, start_time]) => ({ race_id: id(v, n), venue_code: v, race_number: n, start_time, pct: 60, level: "high" })) } } }],
    outer_alert_predictions: [{ race_id: id(14, 2), p_win: [], alert5_band: null, alert6_band: null }],
    outer_alert_daily: [{ generated_at: "2027-01-01T22:43:00Z", alerts: [] }],
    // 鳴門2R は3分遅れ、唐津3R は中止。鳴門4R は注意度の無いレース（総数には入る）
    races: [[14, 2, "09:13:00", null], [14, 3, "09:40:00", "tentative"], [14, 4, "10:10:00", null], [23, 3, "09:45:00", "confirmed"]].map(([v, n, start_time, cancellation_status]) => ({ race_id: id(v, n), venue_code: v, race_number: n, start_time, cancellation_status })),
  };
  const db = async (path) => rows[path.split("?")[0]] ?? [];
  const { material: m } = await loadMorningMaterial(db, { date: D, sendAt: "08:15" });
  const view = sheetViewOf(m, { venueName });
  assert.deepEqual([view.racesTotal, view.highCount], [3, 2], "分母も分子も中止を除く");
  assert.deepEqual(view.venues.map((v) => [v.name, v.cells.map((c) => c.start)]), [["鳴門", ["09:13", "09:40"]]]);
  assert.match(post(m, 1).text, /鳴門2R（09:13締切）/);
});
