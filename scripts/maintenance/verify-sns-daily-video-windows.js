// sns_daily がチャンネルの全動画（手で予約したショートを含む）の公開から48時間・7日の値を、チャンネルから引いた一覧で取り込むこと。
// 一覧は公開済みだけ・窓は PT の暦日で窓の終わりが D−14〜D−1 の間は毎日取り直す（終わりの古い順）・2回目は変わらない行を書かない・
// scope 不足の 403 は失敗にせず知らせ、ほかの 403（クォータ）は失敗にする。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";

import { runSnsDaily } from "../lib/snsDailyRunner.js";
import {
  dueVideoWindows,
  listRecentUploads,
} from "../lib/snsDailyRunnerVideos.js";

// 2026-12-09 10:05 JST（= 12-08 17:05 PST）。取り直す PT の日は 12-05〜07、動画の窓は終わりが 11-24〜12-07
const NOW = new Date("2026-12-09T01:05:00Z");
const PT_DAYS = ["2026-12-05", "2026-12-06", "2026-12-07"];
const ctx = { mode: "live", now: () => NOW, targetDate: "2026-12-09" };
// 18:00 JST の公開（= PST 01:00 の同じ日）
const UPLOADS = [
  { videoId: "vid48h", publishedAt: "2026-12-05T09:00:00Z" }, // 48h の終わり 12-06
  { videoId: "vid7d", publishedAt: "2026-11-30T09:00:00Z" }, // 48h の終わり 12-01・7d の終わり 12-06
  { videoId: "vidEdge", publishedAt: "2026-11-17T09:00:00Z" }, // 48h は 11-18 で範囲の外・7d の終わり 11-23 も外
  { videoId: "vidNew", publishedAt: "2026-12-07T09:00:00Z" }, // 48h の終わり 12-08（まだ）
  { videoId: "vidOld", publishedAt: "2026-11-01T09:00:00Z" }, // どの窓も過ぎた
];

function fakeStore() {
  const table = new Map();
  const key = (r) =>
    [
      r.day,
      r.channel,
      r.draft_id,
      r.utm_content,
      r.source,
      r.metric_name,
      r.definition,
    ].join("|");
  const writes = [];
  return {
    table,
    writes,
    youtubeVideos: async () => [],
    engagedObservations: async () => [],
    existing: async (from, to) =>
      [...table.values()].filter((r) => r.day >= from && r.day <= to),
    upsert: async (rows) => {
      writes.push(...rows);
      for (const r of rows) table.set(key(r), r);
    },
  };
}

function fakeYoutube({ uploads = async () => UPLOADS, perVideo = {} } = {}) {
  const calls = [];
  return {
    calls,
    client: {
      uploads,
      report: async (params) => {
        calls.push(params);
        if (params.dimensions === "day") return [];
        const id = params.filters.replace("video==", "");
        return id in perVideo
          ? perVideo[id]
          : [
              {
                views: 100,
                engagedViews: 60,
                averageViewPercentage: 72.5,
                subscribersGained: 2,
              },
            ];
      },
    },
  };
}

test("一覧: 公開済みだけを返し、トークンを Bearer で送る。403 は理由で scope 不足を見分ける", async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, auth: init.headers.Authorization });
    const body = url.includes("/channels?")
      ? {
          items: [{ contentDetails: { relatedPlaylists: { uploads: "UU1" } } }],
        }
      : url.includes("/playlistItems?")
        ? {
            items: [
              { contentDetails: { videoId: "a" } },
              { contentDetails: { videoId: "b" } },
            ],
          }
        : {
            items: [
              {
                id: "a",
                snippet: { publishedAt: "2026-12-05T09:00:00Z" },
                status: { privacyStatus: "public" },
              },
              {
                id: "b",
                snippet: { publishedAt: "2026-12-04T00:00:00Z" },
                status: { privacyStatus: "private" },
              },
            ],
          };
    return { ok: true, status: 200, json: async () => body };
  };
  assert.deepEqual(await listRecentUploads({ accessToken: "t", fetchImpl }), [
    { videoId: "a", publishedAt: "2026-12-05T09:00:00Z" },
  ]);
  assert.ok(seen.every((s) => s.auth === "Bearer t"));
  assert.ok(seen[1].url.includes("playlistId=UU1"));
  assert.ok(seen[2].url.includes("id=a,b"));
  const failWith = (reason) => async () => ({
    ok: false,
    status: 403,
    json: async () => ({ error: { errors: [{ reason }] } }),
  });
  await assert.rejects(
    listRecentUploads({
      accessToken: "t",
      fetchImpl: failWith("insufficientPermissions"),
    }),
    (e) => e.scopeMissing === true,
  );
  await assert.rejects(
    listRecentUploads({
      accessToken: "t",
      fetchImpl: failWith("quotaExceeded"),
    }),
    (e) => e.scopeMissing === false,
  );
});

test("窓: 終わりの日が D−14〜D−1（PT）に入る組だけを、終わりの古い順に", () => {
  const due = dueVideoWindows(UPLOADS, PT_DAYS).map(
    (w) => `${w.videoId}:${w.window.key}:${w.start}~${w.end}`,
  );
  assert.deepEqual(due.slice(0, 1), ["vid7d:48h:2026-11-30~2026-12-01"]);
  assert.deepEqual(due.slice(1).sort(), [
    "vid48h:48h:2026-12-05~2026-12-06",
    "vid7d:7d:2026-11-30~2026-12-06",
  ]);
  const edge = [{ videoId: "e", publishedAt: "2026-11-23T09:00:00Z" }];
  assert.deepEqual(
    dueVideoWindows(edge, PT_DAYS).map((w) => w.end),
    ["2026-11-24", "2026-11-29"],
  );
});

test("取り込み: 動画 ID と公開日で入れ、窓ごとに1回引き、2回目は変わらない行を書かない", async () => {
  const store = fakeStore();
  const yt = fakeYoutube({ perVideo: { vid7d: [] } });
  const first = await runSnsDaily(ctx, {
    store,
    youtube: async () => yt.client,
    ga4: null,
  });
  assert.equal(first.outcome, undefined, first.error);

  const windowCalls = yt.calls.filter((c) => c.dimensions === undefined);
  assert.deepEqual(
    windowCalls.map((c) => `${c.filters}:${c.startDate}~${c.endDate}`).sort(),
    [
      "video==vid48h:2026-12-05~2026-12-06",
      "video==vid7d:2026-11-30~2026-12-01",
      "video==vid7d:2026-11-30~2026-12-06",
    ],
  );
  const videoRows = [...store.table.values()].filter((r) => r.utm_content);
  const v48 = videoRows.filter((r) => r.utm_content === "vid48h");
  assert.equal(v48.length, 5);
  // 18:00 JST（PST 01:00）の公開から 12-07 0:00 PST まで
  assert.equal(
    v48.find((r) => r.metric_name === "windowHours").metric_value,
    47,
  );
  assert.ok(
    v48.every(
      (r) =>
        r.day === "2026-12-05" &&
        r.draft_id === null &&
        r.channel === "youtube",
    ),
  );
  assert.equal(
    v48.find((r) => r.metric_name === "averageViewPercentage").metric_value,
    72.5,
  );
  assert.ok(v48[0].definition.includes("公開日から2日の和"));
  // 行が返らない窓は値なしで理由を持つ
  const v7 = videoRows.filter(
    (r) =>
      r.utm_content === "vid7d" &&
      r.definition.includes("公開日から7日の和") &&
      r.metric_name !== "windowHours",
  );
  assert.equal(v7.length, 4);
  assert.ok(
    v7.every(
      (r) =>
        r.metric_value === null && r.missing_reason && r.day === "2026-11-30",
    ),
  );

  const before = store.writes.length;
  const second = await runSnsDaily(ctx, {
    store,
    youtube: async () => yt.client,
    ga4: null,
  });
  assert.equal(second.rowsWritten, 0);
  assert.equal(store.writes.length, before);
});

test("scope 不足の 403 は日次を失敗にせず alerts で知らせ、チャンネル全体の日次は書く", async () => {
  const store = fakeStore();
  const forbidden = Object.assign(new Error("HTTP 403"), {
    scopeMissing: true,
  });
  const yt = fakeYoutube({ uploads: async () => Promise.reject(forbidden) });
  const result = await runSnsDaily(ctx, {
    store,
    youtube: async () => yt.client,
    ga4: null,
  });
  assert.equal(result.outcome, undefined, result.error);
  assert.ok(
    result.report.alerts.some((a) => a.key === "youtube_uploads_scope"),
  );
  assert.ok(
    [...store.table.values()].some(
      (r) => r.utm_content === null && r.metric_name === "views",
    ),
  );
  assert.ok(![...store.table.values()].some((r) => r.utm_content));
});

test("一覧のほかの失敗（クォータの 403 等）は errors に入れる（補足の起動がやり直す）", async () => {
  const store = fakeStore();
  const yt = fakeYoutube({
    uploads: async () =>
      Promise.reject(
        Object.assign(new Error("HTTP 403 quotaExceeded"), {
          scopeMissing: false,
        }),
      ),
  });
  const result = await runSnsDaily(ctx, {
    store,
    youtube: async () => yt.client,
    ga4: null,
  });
  assert.equal(result.outcome, "error");
  assert.match(result.error, /チャンネルの動画の一覧/);
});
