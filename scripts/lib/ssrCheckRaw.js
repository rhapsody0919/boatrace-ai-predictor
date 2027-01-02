/**
 * 今の生の HTML（page-html・bot-page）にあって、SSR の HTML に無い物を出す（入口は scripts/maintenance/ssr-check-raw.js）。
 * 読みは e2e の録画（api.har）を返す fetch で、本番には繋がない。
 * 録画に無い REST の読みは空（races だけ録画の予想から作る）で返し、数を残す。
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { JSDOM } from "jsdom";
import { canonicalUrl, harKey } from "../../e2e/har-merge.js";

const json = (body, status = 200) => new Response(body, { status, headers: { "content-type": "application/json" } });
const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));

/** dir が無ければ材料なし（全部空） */
export async function createRecordedData(dir) {
  const meta = dir ? await readJson(path.join(dir, "meta.json")) : { recordedAt: "2027-01-02T03:00:00Z", supabaseOrigin: "http://127.0.0.1:1" };
  const entries = dir ? (await readJson(path.join(dir, "api.har"))).log.entries : [];
  const keyOf = (method, url, body) => decodeURIComponent(harKey(method, canonicalUrl(url), body)).replace(/\.asc(?=[,&\s]|$)/g, "");
  const index = new Map(entries.map((e) => [keyOf(e.request.method, e.request.url, e.request.postData?.text), e.response.content]));
  const status = new Map(entries.map((e) => [e.response.content, e.response.status]));
  const misses = new Set();
  const dayRaces = [];

  // 録画の応答を引く（無ければ null）。HTTP の呼び出しではなくファイルの読み
  async function recorded(url, method = "GET", body) {
    const content = index.get(keyOf(method, url, body));
    if (!content) return null;
    const bytes = content._file ? await readFile(path.join(dir, content._file)) : Buffer.from(content.text ?? "", content.encoding === "base64" ? "base64" : "utf8");
    return json(bytes, status.get(content));
  }

  async function fetch(input, init = {}) {
    const raw = String(input?.url ?? input);
    const url = (raw.startsWith("/") ? `http://localhost:0${raw}` : raw).replace(/^http:\/\/localhost:\d+/, "http://localhost:0");
    const found = await recorded(url, init.method, init.body);
    if (found) return found;
    const { pathname } = new URL(url);
    misses.add(pathname);
    if (pathname === "/rest/v1/races") return json(JSON.stringify(dayRaces));
    return pathname.startsWith("/rest/") ? json("[]") : json("{}", 404);
  }

  const today = new Date(new Date(meta.recordedAt).getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const predictions = (await (await recorded(`http://localhost:0/api/predictions/${today}`))?.json()) ?? {};
  for (const r of predictions.races ?? [])
    dayRaces.push({ race_id: r.raceId, venue_code: r.venueCode, race_number: r.raceNumber, start_time: r.startTime, cancellation_status: r.cancellationStatus ?? null, race_results: null });
  return { fetch, recorded, misses, origin: meta.supabaseOrigin, now: new Date(meta.recordedAt).getTime() };
}

const squash = (text) => (text ?? "").replace(/\s+/g, "");
function factsOf(html) {
  const { document } = new JSDOM(html).window;
  for (const el of document.querySelectorAll("script, style, noscript")) el.remove();
  const all = (selector, read) => [...document.querySelectorAll(selector)].map(read).filter(Boolean);
  return {
    title: all("title", (el) => el.textContent),
    description: all('meta[name="description"]', (el) => el.content),
    canonical: all('link[rel="canonical"]', (el) => el.href),
    h1: all("h1", (el) => squash(el.textContent)),
    リンク: all("a[href]", (el) => el.getAttribute("href").replace("https://www.boat-ai.jp", "")),
    文: all("h2, h3, p, li, th, td", (el) => squash(el.textContent)),
    body: squash(document.body.textContent),
  };
}

/** raw にあって ssr に無い物 */
export function missingFrom(rawHtml, ssrHtml) {
  const raw = factsOf(rawHtml);
  const ssr = factsOf(ssrHtml);
  return ["title", "description", "canonical", "h1", "リンク", "文"].flatMap((kind) =>
    [...new Set(raw[kind])]
      .filter((value) => (kind === "文" ? !ssr.body.includes(value) : !ssr[kind].includes(value)))
      .map((value) => ({ kind, value: value.slice(0, 100) })),
  );
}
