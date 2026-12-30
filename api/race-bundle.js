/** レース詳細の読みをまとめて返す口（ADR-0122）。中身は api/_lib/raceBundleHandler.js */
import { currentRequest, runBundleRequest } from "./_lib/raceBundleContext.js";
import { createRaceBundleHandler, DEADLINE_MS, selfOrigin } from "./_lib/raceBundleHandler.js";
import { loadRaceDetail, setRequestScope } from "./_lib/raceBundleLoad.js";

export const config = { maxDuration: 15 };

setRequestScope(currentRequest);

const handle = createRaceBundleHandler({
  today: () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10),
  build: (raceId, part, origin) =>
    runBundleRequest(
      {
        origin,
        supabaseOrigin: new URL(process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL).origin,
        deadlineMs: DEADLINE_MS,
      },
      () => loadRaceDetail(raceId, part),
    ),
});

export default async function handler(req, res) {
  const mark = req.url.indexOf("?");
  const { status, cache, body } = await handle(
    req.method,
    mark < 0 ? "" : req.url.slice(mark),
    selfOrigin(req.headers.host, process.env),
  );
  res.statusCode = status;
  res.setHeader("Cache-Control", cache);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(body ?? "{}");
}
