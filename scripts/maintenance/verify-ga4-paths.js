/**
 * 入口からの動き（ga4Paths.js）が、GA4 の行をページの型に畳み（生の URL を残さず）、referrer の外と中・"(not set)"・同じ型の移りを分け、meta の欠けと形の違う応答で落ちることを守る。
 * API には繋がない（純関数だけ）。時刻に依らない。
 */
import { NOT_SET, OTHER_ROW, OUTSIDE, PATHS_FROM, REST, buildPaths, foldPart, ga4PathsQueries, pathsChunks, typeOfPath, typeOfReferrer } from "../lib/growth/ga4Paths.js";

const failures = [];
let checked = 0;
const check = (name, actual, expected) => {
  checked += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    failures.push(`${name}: 期待 ${JSON.stringify(expected)} 実際 ${JSON.stringify(actual)}`);
};
const throws = (name, fn, pattern) => {
  checked += 1;
  try {
    fn();
    failures.push(`${name}: 投げるはずが投げない`);
  } catch (e) {
    if (!pattern.test(e.message)) failures.push(`${name}: 文が違う（${e.message}）`);
  }
};

const HOST = "www.example.jp";
const q = ga4PathsQueries(HOST);
check("moves の軸", q.moves.dimensions, ["date", "landingPage", "pageReferrer", "pagePath", "sessionDefaultChannelGroup", "newVsReturning"]);
check("moves は PV だけ", q.moves.metrics, ["screenPageViews"]);
check("landings の軸", q.landings.dimensions, ["date", "landingPage", "sessionDefaultChannelGroup"]);
check("landings の指標（人数を取らない）", q.landings.metrics, ["sessions", "engagedSessions", "screenPageViews"]);
for (const name of ["moves", "landings"])
  check(`${name} は host で絞る`, [q[name].dimensionFilter.filter.fieldName, q[name].dimensionFilter.filter.stringFilter], ["hostName", { matchType: "EXACT", value: HOST }]);

check("窓の頭は 2026-10-01", PATHS_FROM, "2026-10-01");
check("7日ずつ、末は末日で切る", pathsChunks("2026-10-01", "2026-10-16").map((w) => [w.startDate, w.endDate]), [["2026-10-01", "2026-10-07"], ["2026-10-08", "2026-10-14"], ["2026-10-15", "2026-10-16"]]);
check("1日だけの窓", pathsChunks("2026-10-01", "2026-10-01").map((w) => [w.startDate, w.endDate]), [["2026-10-01", "2026-10-01"]]);
throws("頭が末日より後", () => pathsChunks("2026-10-02", "2026-10-01"), /より後/);
throws("日付でない窓", () => pathsChunks("20261001", "2026-10-02"), /YYYY-MM-DD/);

check("パスの型", ["/", "/race/2026-10-01/01/1", "/races/2026-10-01", "/racer/4444", "/venue/01", "/blog/x", "/my", "/en/race/x"].map(typeOfPath), ["トップ", "レース詳細", "日付のレース一覧", "選手", "会場", "記事", REST, REST]);
check("クエリと # は見ない", ["/?utm_source=x", "/race/1#top"].map(typeOfPath), ["トップ", "レース詳細"]);
check("(not set)・空・(other) は型にしない", ["(not set)", "", "(other)"].map(typeOfPath), [NOT_SET, NOT_SET, OTHER_ROW]);

const ref = (v) => typeOfReferrer(v, HOST);
check("自分の host の referrer はパスの型", ["https://www.example.jp/", "https://www.example.jp/race/1?x=1", "https://example.jp/venue/01", "https://www.example.jp/analysis"].map(ref), ["トップ", "レース詳細", "会場", REST]);
check("ほかの host は外", ["https://www.google.com/", "https://example.jp.evil.test/race/1", "https://preview.example.jp/race/1", "android-app://com.google.android.gm/"].map(ref), [OUTSIDE, OUTSIDE, OUTSIDE, OUTSIDE]);
check("URL でない referrer は外", ref("not a url"), OUTSIDE);
check("referrer の (not set)・空・(other)", ["(not set)", "", "(other)"].map(ref), [NOT_SET, NOT_SET, OTHER_ROW]);

const move = (landingPage, pageReferrer, pagePath, screenPageViews, extra = {}) => ({ date: "20261001", landingPage, pageReferrer, pagePath, sessionDefaultChannelGroup: "Organic Search", newVsReturning: "new", screenPageViews, ...extra });
const part = foldPart(
  "moves",
  [
    move("/", "https://www.google.com/", "/", 5),
    move("/", "https://www.example.jp/", "/race/2026-10-01/01/1", 3),
    move("/", "https://www.example.jp/", "/race/2026-10-01/01/2", 2),
    move("/", "https://www.example.jp/race/2026-10-01/01/1", "/race/2026-10-01/01/2", 4),
    move("(not set)", "", "/racer/4444", 1, { newVsReturning: "" }),
    move("(other)", "(other)", "(other)", 7),
  ],
  HOST,
);
const row = (landing_type, prev_type, page_type, views, new_vs_returning = "new") => ({ date: "2026-10-01", landing_type, prev_type, page_type, channel: "Organic Search", new_vs_returning, views });
check("型に畳んで足す（同じ型の移りは別の行）", part.rows, [
  row("トップ", OUTSIDE, "トップ", 5),
  row("トップ", "トップ", "レース詳細", 5),
  row("トップ", "レース詳細", "レース詳細", 4),
  row(NOT_SET, NOT_SET, "選手", 1, NOT_SET),
  row(OTHER_ROW, OTHER_ROW, OTHER_ROW, 7),
]);
check("生の行と (other) の行の数", [part.raw_rows, part.other_rows], [6, 1]);
check("生の URL を残さない", JSON.stringify(part).includes("/race/2026"), false);

const land = foldPart("landings", [
  { date: "20261001", landingPage: "/race/a", sessionDefaultChannelGroup: "Direct", sessions: 10, engagedSessions: 4, screenPageViews: 30 },
  { date: "20261001", landingPage: "/race/b", sessionDefaultChannelGroup: "Direct", sessions: 5, engagedSessions: 1, screenPageViews: 6 },
], HOST);
check("landings を型に畳む", land.rows, [{ date: "2026-10-01", landing_type: "レース詳細", channel: "Direct", sessions: 15, engaged_sessions: 5, views: 36 }]);

throws("軸の欠けた行", () => foldPart("moves", [{ date: "20261001", landingPage: "/" }], HOST), /pageReferrer が無い/);
throws("指標が数でない行", () => foldPart("moves", [move("/", "", "/", Number.NaN)], HOST), /screenPageViews が数でない/);
throws("行が配列でない", () => foldPart("moves", undefined, HOST), /配列でない/);
throws("知らない要求", () => foldPart("x", [], HOST), /知らない要求/);

const info = { from: "2026-10-01", to: "2026-10-08", host: HOST, property: "properties/1", collectedAt: "2026-10-10T00:00:00.000Z", metadatas: [{ currencyCode: "JPY" }, { subjectToThresholding: true }] };
const next = foldPart("moves", [move("/", "https://www.example.jp/", "/race/x", 1), { ...move("/", "", "/", 2), date: "20261008" }], HOST);
const built = buildPaths([part, land, next], info);
check("窓をまたいで同じキーを足し、日付の順に並べる", built.rows.map((r) => [r.date, r.landing_type, r.prev_type, r.page_type, r.views]), [
  ["2026-10-01", NOT_SET, NOT_SET, "選手", 1],
  ["2026-10-01", OTHER_ROW, OTHER_ROW, OTHER_ROW, 7],
  ["2026-10-01", "トップ", "トップ", "レース詳細", 6],
  ["2026-10-01", "トップ", "レース詳細", "レース詳細", 4],
  ["2026-10-01", "トップ", OUTSIDE, "トップ", 5],
  ["2026-10-08", "トップ", NOT_SET, "トップ", 2],
]);
check("landing_rows", built.landing_rows, land.rows);
check("meta の鍵がそろう", Object.keys(built.meta), ["from", "to", "collected_at", "property", "host", "measurement_breaks", "subject_to_thresholding", "sampled", "data_loss_from_other_row", "other_rows", "raw_rows", "same_type_views", "note"]);
check("meta の印と行数", [built.meta.subject_to_thresholding, built.meta.sampled, built.meta.data_loss_from_other_row, built.meta.other_rows, built.meta.raw_rows], [true, false, false, { moves: 1, landings: 0 }, { moves: 8, landings: 2 }]);
check("同じ型の移りの合計（(other) 同士・(not set) 同士は数えない）", built.meta.same_type_views, 4);
check("計測の切れ目（10-01）を meta に出す", built.meta.measurement_breaks, ["2026-10-01"]);
const flags = (metadatas) => { const m = buildPaths([part], { ...info, metadatas }).meta; return [m.subject_to_thresholding, m.sampled, m.data_loss_from_other_row]; };
check("metadata の無い応答が混じれば印は null（false にしない）", flags([{ currencyCode: "JPY" }, null]), [null, null, null]);
check("sampling と (other) の印", flags([{ samplingMetadatas: [{ samplesReadCount: "1" }], dataLossFromOtherRow: true }]), [false, true, true]);
throws("moves が0行", () => buildPaths([land], info), /moves が0行/);
for (const key of ["from", "to", "host", "property", "collectedAt", "metadatas"])
  throws(`meta の ${key} の欠け`, () => buildPaths([part], { ...info, [key]: undefined }), /欠けている/);

if (failures.length > 0) {
  console.error(`verify-ga4-paths: ${failures.length} 件の失敗`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-ga4-paths: ${checked} 項目 OK`);
