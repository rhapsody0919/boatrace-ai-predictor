import { test as base, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  canonicalUrl,
  DROP_RESPONSE_HEADERS,
  harKey,
  LOCAL_ORIGIN_PLACEHOLDER,
} from "./har-merge.js";
import { liveApiHeaders } from "./live-api-key.js";

/**
 * E2Eの通信と時計を「録画時点」に固定する共通fixture（BOA-466、ADR-0077）。
 *
 * ## なぜ要るか
 *
 * E2Eは本番Supabase（/rest/v1/*）と /api/*（vite のプロキシで本番へ転送）に
 * 直結していたため、同じコードでも当日のデータと実行時刻で結果が変わった
 * （PRごとの実行で直近30回中14回失敗）。フロントは new Date() を約70箇所で使い、
 * 「本日開催中の未終了レース」が無い時間帯はテストが skip していた。
 *
 * ## 3つのモード
 *
 *   replay（既定）  e2e/recordings/api.har から応答を返し、ブラウザ時計を録画時刻に固定する。
 *                   録画は GitHub Release から global-setup が取得する（e2e/recording.json がポインタ）。
 *                   録画に無い /rest/v1/*・/api/* は本番へ素通しし、一覧に残す（A改）。
 *                   E2E_REPLAY_STRICT=1 なら abort する。
 *                   それ以外の外部ホスト（GA・フォント等）は abort する
 *   record          E2E_RECORD=1。本番へ繋いだまま、テストごとに応答を HAR に書き出す。
 *                   時計は global-setup が決めた録画時刻に固定する（replay と同じURLになるように）
 *   live            E2E_LIVE=1。従来どおり本番データ・実時刻で実行する（定期実行用）
 *
 * ## 個別の page.route との関係
 *
 * HAR の再生は context に登録する。spec 側の page.route は page に登録されるため
 * context より先に評価され、そちらが優先される（Playwright の仕様）。
 * page.route で route.fallback() した場合は context の HAR に落ちる。
 * route.continue() と route.fetch() は context のルートを飛ばして本番へ直接出るため、
 * 使わない（実応答を加工したいときは fetchRecorded を使う）。
 * 録画時も同じ順序なので、page.route が差し替えた応答は録画に入らない。
 *
 * ## page のルートを途中で0件にしない
 *
 * page.unroute・page.unrouteAll・`times:` 付きの page.route は使わない。
 * page のルートが0件になった瞬間に処理中の要求があると、Playwright（1.59）は
 * それを context 側（この fixture の録画の再生）へ送り直す。同じ要求が
 * page→context の経路でも処理され、「Route is already handled!」で落ちる。
 * 2回起きた（BOA-466: smoke の afterEach の unrouteAll、BOA-661: smoke と
 * ga-pageview の途中の unroute）。差し替えをやめたいときは、
 *   - 上に page.route を重ねる（後から登録したものが先に評価される）
 *   - フラグを倒して route.fallback() に回す（録画の再生へ落ちる）
 * のどちらかにする。scripts/maintenance/verify-e2e-no-unroute.js が検出する
 * （正当な例外は e2e-no-unroute-allowlist.json に理由つきで載せる）。
 */

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export const RECORDINGS_DIR = path.join(repoRoot, "e2e", "recordings");
export const HAR_PATH = path.join(RECORDINGS_DIR, "api.har");
export const META_PATH = path.join(RECORDINGS_DIR, "meta.json");
/** 応答本文（内容の sha1 を名前にしたファイル）。api.har の content._file から参照する */
export const BODIES_DIR = path.join(RECORDINGS_DIR, "bodies");
/** record モードで global-setup が今回の録画時刻を入れる環境変数（ワーカーに引き継がれる） */
export const RECORDED_AT_ENV = "E2E_RECORDED_AT";
/** record モードで、対象を絞った実行（部分録画）かどうか（global-setup が入れる） */
export const RECORD_PARTIAL_ENV = "E2E_RECORD_PARTIAL";
/**
 * record モードで、取った応答を1件ずつ置く場所（全ワーカーで共有）。
 * 同じリクエストは最初に取った応答を以降の全テストに返し、ここに残ったものを
 * global-teardown が束ねる
 */
export const RECORD_CACHE_DIR = path.join(
  repoRoot,
  "test-results",
  ".e2e-record-cache",
);
/** record モードで、replay 時に止められる外部通信を書き出すファイル名の接頭辞 */
export const RAW_EXTERNAL_PREFIX = "external-requests-";
let recordSeq = 0;

/**
 * E2E_REPLAY_STRICT=1: 録画に無いリクエストを本番へ素通しせず abort する。
 * 自動撮り直し（e2e-rerecord.yml）が、撮り直した録画だけで全件通るかを確かめるのに使う
 */
export const STRICT_REPLAY = process.env.E2E_REPLAY_STRICT === "1";

export const E2E_MODE =
  process.env.E2E_LIVE === "1"
    ? "live"
    : process.env.E2E_RECORD === "1"
      ? "record"
      : "replay";

/** 録画・再生の対象。Supabase REST と、ローカルdevサーバー経由の /api/* */
export const RECORDED_URL =
  /^https:\/\/[^/]+\.supabase\.co\/rest\/v1\/|^http:\/\/localhost:\d+\/api\//;

const isLocal = (url) => /^http:\/\/localhost:\d+\//.test(url);
const isNonNetwork = (url) => /^(data|blob|about|chrome-extension):/.test(url);

function readJson(file, hint) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${file} を読めません（${hint}）: ${error.message}`);
  }
}

let cachedNow;
/**
 * テストが「今」として扱う時刻。replay/record では録画時刻、live では実時刻。
 * spec 側で当日の日付を組み立てるときは new Date() ではなくこれを使う
 * （ブラウザ側の時計と Node 側の時計がずれると、別の日付を見に行ってしまう）。
 */
export function e2eNow() {
  if (E2E_MODE === "live") return new Date();
  if (!cachedNow) {
    const recordedAt =
      E2E_MODE === "record"
        ? process.env[RECORDED_AT_ENV]
        : readJson(
            META_PATH,
            "録画がありません。npm run test:e2e:record で撮り直してください",
          ).recordedAt;
    cachedNow = new Date(recordedAt);
    if (Number.isNaN(cachedNow.getTime())) {
      throw new Error(
        `録画時刻が不正です: ${recordedAt}（record モードは global-setup が設定する）`,
      );
    }
  }
  return cachedNow;
}

/** JST の YYYY-MM-DD（e2eNow 基準） */
export function e2eTodayJST() {
  return new Date(e2eNow().getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];
}

/** 再生用の HAR のコピーの置き場所（api.har と同じディレクトリ。理由は replayHar の説明） */
export function replayHarPath(pid) {
  return path.join(RECORDINGS_DIR, `.replay-api-${pid}.har`);
}

let cachedReplayHar;
/**
 * 録画はローカルのオリジンを LOCAL_ORIGIN_PLACEHOLDER で保存している
 * （devサーバーのポートはworktreeごとに変わるため）。今回の baseURL に置き換えた
 * コピーを api.har と同じ場所（RECORDINGS_DIR）に作り、routeFromHAR にはそれを渡す。
 *
 * 本文は content._file（api.har からの相対パス）のまま渡す。Playwright 1.64 の routeFromHAR は
 * _file が HAR のある場所の外を指すと「HAR entry _file escapes base directory」で応答を返さない
 * （絶対パスも外とみなす）。1.59 までは絶対パスで読めたので、コピーを test-results 配下に置いて
 * _file を絶対パスに直していた。外に置くと全ての録画の応答が失敗し、画面が空になる（#2102 で
 * 実測: トップの会場がすべて「本日開催なし」寄りに変わり、BOA-152 の導線のテストが落ちた）。
 * e2e/recordings/ は .gitignore 済みで、録画の公開（e2e-recording.js publish）は
 * api.har・meta.json・bodies だけを固めるので、コピーは混ざらない。
 */
function replayHar(testInfo) {
  if (cachedReplayHar) return cachedReplayHar;
  const baseURL = testInfo.project.use.baseURL;
  if (!baseURL)
    throw new Error("playwright.config.js の use.baseURL が未設定です");
  let text;
  try {
    text = readFileSync(HAR_PATH, "utf8");
  } catch (error) {
    throw new Error(
      `${HAR_PATH} を読めません（録画がありません。npm run test:e2e:record で撮り直してください）: ${error.message}`,
    );
  }
  const file = replayHarPath(process.pid);
  const har = JSON.parse(
    text.replaceAll(LOCAL_ORIGIN_PLACEHOLDER, new URL(baseURL).origin),
  );
  writeFileSync(file, JSON.stringify(har));
  const keys = new Map(
    har.log.entries.map((e) => [
      harKey(e.request.method, e.request.url, e.request.postData?.text),
      e,
    ]),
  );
  cachedReplayHar = { file, keys };
  return cachedReplayHar;
}

/** 録画・再生した応答を、route.fulfill と spec の両方で使える形にする */
function toResponse(status, headersArray, body) {
  const headers = Object.fromEntries(
    headersArray
      // 本文は展開済みなので、圧縮・長さのヘッダーは実体と食い違う
      .filter((h) => !DROP_RESPONSE_HEADERS.has(h.name.toLowerCase()))
      .map((h) => [h.name.toLowerCase(), h.value]),
  );
  return {
    status: () => status,
    headers: () => headers,
    body: async () => body,
    text: async () => body.toString("utf8"),
    json: async () => JSON.parse(body.toString("utf8")),
    /**
     * route.fulfill に渡す引数。本文を差し替えるときは { json } を渡す（状態・ヘッダーは元の応答のまま）。
     * route.fulfill({ response }) には渡さない。Playwright は APIResponse でない response を黙って
     * 無視し、空の200を返す（録画・再生でだけ壊れ、live では通る。BOA-929）
     */
    fulfillOptions: (overrides = {}) => {
      if (!Object.hasOwn(overrides, "json")) return { status, headers, body };
      // 加工の関数が値を返し忘れると json: undefined になり、加工前の録画を黙って返してしまう
      if (overrides.json === undefined) {
        throw new Error(
          "fulfillOptions({ json }) の json が undefined です（加工の関数が値を返していない）",
        );
      }
      return { status, headers, json: overrides.json };
    },
  };
}

/** route.fetch() の APIResponse を、録画・再生の応答と同じ形にする（どのモードでも fulfillOptions を持たせる） */
async function fromApiResponse(response) {
  return toResponse(
    response.status(),
    response.headersArray(),
    await response.body(),
  );
}

function entryToResponse(entry) {
  const content = entry.response.content;
  const body = content._file
    ? readFileSync(path.join(RECORDINGS_DIR, content._file))
    : Buffer.from(
        content.text ?? "",
        content.encoding === "base64" ? "base64" : "utf8",
      );
  return toResponse(entry.response.status, entry.response.headers, body);
}

/**
 * record モード: そのリクエストの応答を返す。同じリクエスト（メソッド + 正規化したURL +
 * POST本文）は、録画の中で最初に取った応答を以降の全テストに返す。
 *
 * テストごとに本番から取り直すと、録画に20分かかる間にデータが変わり（レースが終わる等）、
 * 束ねた録画は「一覧は古い時点・詳細は取っていない」という食い違いを持つ。
 * 再生では一覧に出たレースを開いても詳細が録画に無く、abort された（実測: イン崩れ
 * 演出のテスト2件）。録画中も「1つのURLには1つの応答」に揃えておけば、
 * 録画時に通った経路と再生時の経路が一致する。
 */
async function recordThrough(request, fetchResponse) {
  const key = harKey(
    request.method(),
    canonicalUrl(request.url()),
    request.postData(),
  );
  const file = path.join(
    RECORD_CACHE_DIR,
    `${createHash("sha1").update(key).digest("hex")}.har`,
  );
  const readCached = () =>
    entryToResponse(JSON.parse(readFileSync(file, "utf8")).log.entries[0]);
  if (existsSync(file)) return readCached();

  const response = await fetchResponse();
  const body = await response.body();
  // 本番DBの一時的な失敗（statement timeout の500等）と、関門・認証の拒否（401・403。合言葉の
  // 付け忘れ・鍵の入れ替え中、BOA-1436）は録画に固定しない。
  // このテストにはそのまま返し、次に同じリクエストが来たら取り直す
  const status = response.status();
  if (status >= 500 || status === 401 || status === 403) {
    return toResponse(response.status(), response.headersArray(), body);
  }
  const mimeType = response.headers()["content-type"] ?? "";
  const isText = /json|text|javascript/.test(mimeType);
  const entry = {
    startedDateTime: new Date().toISOString(),
    request: {
      method: request.method(),
      url: request.url(),
      headers: [],
      ...(request.postData() ? { postData: { text: request.postData() } } : {}),
    },
    response: {
      status: response.status(),
      headers: response.headersArray(),
      content: isText
        ? { mimeType, text: body.toString("utf8") }
        : { mimeType, text: body.toString("base64"), encoding: "base64" },
    },
  };
  // 別のワーカーが同じリクエストを同時に取っていることがある。一時ファイルから
  // link で置く（既にあれば EEXIST で失敗する＝先に置かれた応答を正とする）
  mkdirSync(RECORD_CACHE_DIR, { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify({ log: { entries: [entry] } }));
  try {
    linkSync(tmp, file);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    return readCached();
  } finally {
    rmSync(tmp, { force: true });
  }
  return entryToResponse(entry);
}

/**
 * route.fetch の options に、本番の /api/ の合言葉（BOA-1110）を足す（live・record、BOA-1436）。
 * 付けない要求（/rest/v1・本番以外の host・replay）は options をそのまま返す。route.fetch の headers は
 * 元のヘッダを丸ごと差し替え、request.headers() は cookie 等を返さないため、付けない要求のヘッダは触らない
 */
function keyedFetchOptions(request, url, options = {}) {
  const base = { ...request.headers(), ...options.headers };
  const headers = liveApiHeaders(url, base, { mode: E2E_MODE });
  return headers === base ? options : { ...options, headers };
}

/**
 * spec の page.route で「実応答を取ってから加工する」ときに route.fetch() の代わりに使う。
 *
 * route.fetch() はブラウザの通信経路を通らずに直接ネットワークへ出るため、
 * context の routeFromHAR では再生されない（再生時に本番へ出ようとする）。
 * 録画時は取った応答を録画に入れ、再生時は録画から同じ応答を返す。
 *
 * 戻り値は status() / headers() / body() / text() / json() / fulfillOptions() を持つ（どのモードでも同じ形）。
 * APIResponse そのものではないので、route.fulfill には { response } ではなく
 * response.fulfillOptions()（本文を差し替えるときは fulfillOptions({ json })）を渡すこと。
 * { response } で渡すと Playwright は黙って無視し、空の200を返す。live と素通しでだけ
 * 通り、撮り直した録画の strict 再生で落ちて採用を止めていた（BOA-929。
 * scripts/maintenance/verify-e2e-recorded-network.js が検出する）
 */
export async function fetchRecorded(route, options = {}) {
  const request = route.request();
  // options.url で取り先を差し替えられる（route.fetch({ url }) と同じ）
  const url = options.url ?? request.url();
  // live・record は本番の /api/ の関門（BOA-1110）の合言葉を付ける（replay は変えない、BOA-1436）
  if (E2E_MODE === "live" || E2E_MODE === "record") {
    options = keyedFetchOptions(request, url, options);
  }
  if (E2E_MODE === "live") return fromApiResponse(await route.fetch(options));
  if (E2E_MODE === "record") {
    return recordThrough(
      {
        method: () => request.method(),
        url: () => url,
        postData: () => request.postData(),
      },
      () => route.fetch(options),
    );
  }

  const key = harKey(request.method(), canonicalUrl(url), request.postData());
  const entry = replayHar(test.info()).keys.get(key);
  if (entry) return entryToResponse(entry);
  // 録画に無い: strict なら失敗、既定は本番へ素通しして一覧に残す（A改）
  if (STRICT_REPLAY) {
    throw new Error(
      `録画に無いリクエストです（E2E_REPLAY_STRICT=1）: ${request.method()} ${url}`,
    );
  }
  notePassthrough(test.info(), request.method(), url);
  return fromApiResponse(await route.fetch(options));
}

/**
 * テストが終わった後（context・page が閉じた後）に route の操作が投げる失敗。
 * 画面はテストの終わりの後にも要求を出す（例: レース詳細の racer_period_stats）。その要求の
 * ハンドラが route.fetch / route.fulfill / route.fallback を呼ぶと、Playwright は
 * 「route.fetch: Test ended.」「Target page, context or browser has been closed」で投げ、
 * 「while running route callback」として実行全体を失敗にする（テスト自体は通っていても）。
 */
// 「Test ended.」「Test timeout of Nms exceeded.」は Playwright がテストの終わりで context を閉じる理由
// （playwright/lib/index.js の closeReason）で、閉じた後の操作の失敗の文言になる
const ROUTE_AFTER_END =
  /Test ended|Test timeout of \d+ms exceeded|Target closed|has been closed/;

export function isRouteAfterEndError(error) {
  return ROUTE_AFTER_END.test(String(error?.message ?? error));
}

function guardRouteHandler(handler) {
  return async (route, request) => {
    try {
      return await handler(route, request);
    } catch (error) {
      // テストの終わりの後の失敗だけ捨てる。ほかの失敗（spec の誤り・録画に無い strict 等）は投げ直す
      if (isRouteAfterEndError(error)) return;
      throw error;
    }
  };
}

const guardedRouteTargets = new WeakSet();

/**
 * page・context の route に登録するハンドラを、すべて guardRouteHandler で包む。
 * spec ごとに try/catch を書かずに済むよう、ここ1か所で捨てる（#2281・#2283 の e2e-shard 5/5）。
 * 包んだハンドラは元の関数と別物になるので unroute(url, handler) では外れないが、
 * unroute はそもそも使わない（scripts/maintenance/verify-e2e-no-unroute.js）。
 */
function guardRoutes(target) {
  if (guardedRouteTargets.has(target)) return;
  guardedRouteTargets.add(target);
  const route = target.route.bind(target);
  target.route = (url, handler, options) =>
    route(url, guardRouteHandler(handler), options);
}

/**
 * context に録画の再生（または録画）と時計の固定を適用する。
 * fixture を通らずに browser.newContext() で作った context にも呼ぶこと。
 */
export async function applyRecording(context, testInfo) {
  // live でも、テストの終わりの後の route の失敗は捨てる
  guardRoutes(context);
  context.on("page", guardRoutes);
  for (const page of context.pages()) guardRoutes(page);
  if (E2E_MODE === "live") return;

  // setFixedTime は Date だけを固定し、setTimeout 等のタイマーは実時間で進める。
  // 既存の待機（waitFor・アニメーション・リトライ間隔）はそのまま動く
  await context.clock.setFixedTime(e2eNow());

  if (E2E_MODE === "record") {
    const seq = recordSeq++;
    // replay では止める外部通信を記録し、global-teardown が一覧で報告する
    const external = new Set();
    context.on("request", (request) => {
      const url = request.url();
      if (!isLocal(url) && !isNonNetwork(url) && !RECORDED_URL.test(url)) {
        external.add(new URL(url).origin);
      }
    });
    // テスト終了時にまだ応答を受け取っていないリクエストは、context が閉じると
    // 録画されずに終わる（別のテストがそのURLを必要としても録画に無くなる）。
    // context を閉じる前に受け取り切るのを待つ
    // 値は送った時刻。待ちの打ち切りで、どの URL が何秒届かなかったかを出す（CI02 の 1）
    const inflight = new Map();
    context.on("request", (request) => {
      if (RECORDED_URL.test(request.url())) inflight.set(request, Date.now());
    });
    context.on("requestfinished", (request) => inflight.delete(request));
    context.on("requestfailed", (request) => inflight.delete(request));
    inflightByContext.set(context, inflight);
    context.on("close", () => {
      writeFileSync(
        testInfo.outputPath(`${RAW_EXTERNAL_PREFIX}${seq}.json`),
        JSON.stringify([...external]),
      );
    });
    // 録画は routeFromHAR の update ではなく、context の route で本番から取って書き出す。
    // update は page.route が fulfill した応答（spec が差し替えた 500 や、件数を絞った
    // スタブ）まで録画してしまい、同じURLを見る別のテストの再生を汚した
    // （実測: morning_digest_rows を1枚に絞った応答が、2枚のテストに返った）。
    // context の route は page.route より後に評価されるので、spec が差し替えた
    // リクエストはここに来ない
    await context.route(RECORDED_URL, async (route) => {
      const request = route.request();
      let response;
      try {
        // 本番の /api/ へ出るので合言葉を付ける（BOA-1436。/rest/v1 等はヘッダを変えない）
        response = await recordThrough(request, () =>
          route.fetch(keyedFetchOptions(request, request.url())),
        );
      } catch (error) {
        // 本番側の失敗（切断・タイムアウト）は録画せず、ブラウザにも失敗として返す。
        // テスト終了で context が閉じた場合も同じ経路に来る
        await route.abort().catch(() => {});
        console.warn(
          `[e2e record] 取得に失敗したため録画しません: ${request.method()} ${request.url()} (${error.message})`,
        );
        return;
      }
      await route.fulfill(response.fulfillOptions()).catch(() => {});
    });
    return;
  }

  const { file, keys } = replayHar(testInfo);
  await context.routeFromHAR(file, {
    url: RECORDED_URL,
    // 録画に無いものは、strict なら abort、既定は本番へ素通しする（A改）。
    // 素通しは黙って本番依存に戻らないよう、必ず一覧に残す（notePassthrough）
    notFound: STRICT_REPLAY ? "abort" : "fallback",
  });
  // HAR の対象外で、ローカルdevサーバー以外へ出ていく通信（GA・外部フォント・
  // 外部画像等）は止める。登録順が後の route が先に評価されるため、
  // 対象URLは fallback で HAR 側へ回す
  await context.route(
    (url) =>
      RECORDED_URL.test(url.href) ||
      (!isLocal(url.href) && !isNonNetwork(url.href)),
    (route) => {
      const request = route.request();
      if (!RECORDED_URL.test(request.url())) {
        return route.abort("blockedbyclient");
      }
      // in.(...) の並びを録画側と揃える（har-merge.js の canonicalUrl）。
      // fallback で URL を差し替えると、後ろの routeFromHAR はその URL で引く
      const url = canonicalUrl(request.url());
      const key = harKey(request.method(), url, request.postData());
      if (!keys.has(key)) notePassthrough(testInfo, request.method(), url);
      return url === request.url() ? route.fallback() : route.fallback({ url });
    },
  );
}

/**
 * 再生中に録画に無かったリクエストを書き残す（A改）。
 * 全ワーカー分を test-results/.e2e-passthrough/ に JSON Lines で出し、
 * scripts/maintenance/report-e2e-passthrough.js が集計して step summary と PR コメントに出す
 */
export const PASSTHROUGH_DIR = path.join(
  repoRoot,
  "test-results",
  ".e2e-passthrough",
);
function notePassthrough(testInfo, method, url) {
  const line = {
    method,
    url: url.replace(/^http:\/\/localhost:\d+/, ""),
    test: [path.basename(testInfo.file), ...testInfo.titlePath.slice(1)].join(
      " › ",
    ),
    project: testInfo.project.name,
    strict: STRICT_REPLAY,
  };
  mkdirSync(PASSTHROUGH_DIR, { recursive: true });
  appendFileSync(
    path.join(PASSTHROUGH_DIR, `${process.pid}.jsonl`),
    `${JSON.stringify(line)}\n`,
  );
  if (process.env.E2E_DEBUG_MISSES) {
    console.log(
      `[e2e replay] 録画に無い: ${method} ${line.url}（${line.test}）`,
    );
  }
}

const inflightByContext = new WeakMap();
const INFLIGHT_WAIT_MS = 30000;

/**
 * 待ちを打ち切ったときに出す行。1件1行で、URL ごとに数えられる形にする
 * （`gh run view --log | grep "e2e record] 未着"` で集計する。CI02 の 1）。
 * 照会の文字列は長いので、パスと照会を分けて照会だけ切り詰める
 */
export function describeInflight(entries, now, testTitle) {
  return entries.map(([method, url, startedAt]) => {
    const { pathname, search } = new URL(url);
    const query = search.length > 300 ? `${search.slice(0, 300)}…` : search;
    const waited = ((now - startedAt) / 1000).toFixed(1);
    return `[e2e record] 未着: ${method} ${pathname}${query} 待ち${waited}秒（${testTitle}）`;
  });
}

async function waitForInflight(context, testInfo) {
  const inflight = inflightByContext.get(context);
  if (!inflight) return;
  const deadline = Date.now() + INFLIGHT_WAIT_MS;
  while (inflight.size > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (inflight.size > 0) {
    console.warn(
      `[e2e record] ${inflight.size}件の応答が${INFLIGHT_WAIT_MS / 1000}秒以内に届かず、録画から外れます`,
    );
    const title = [
      path.basename(testInfo.file),
      ...testInfo.titlePath.slice(1),
    ].join(" › ");
    const entries = [...inflight].map(([request, startedAt]) => [
      request.method(),
      request.url(),
      startedAt,
    ]);
    for (const line of describeInflight(entries, Date.now(), title)) {
      console.warn(line);
    }
  }
}

/**
 * E2E_COVERAGE=1（毎晩の全件、.github/workflows/e2e-nightly.yml）のときだけ、test ごとに「動いた src のファイル」を
 * test-results/.e2e-coverage/<pid>.jsonl に1行足す（docs/design/ci-minutes-reduction/design.md 12章）。
 * 束は E2E_SOURCEMAP=1 の build:e2e で作る（dist/assets/*.js.map が要る）。無いときは tests ごと落とさず、
 * 何が足りないかを書いて投げる（黙って空の表にしない）。数え方は scripts/lib/e2eCoverageMap.js
 */
const E2E_COVERAGE = process.env.E2E_COVERAGE === "1";
export const COVERAGE_DIR = path.join(
  repoRoot,
  "test-results",
  ".e2e-coverage",
);
const E2E_DIR = path.join(repoRoot, "e2e");

// 束の source map はワーカーの中でファイルごとに1回だけ読む
const traceMaps = new Map();
async function traceMapFor(bundleFile) {
  if (!traceMaps.has(bundleFile)) {
    traceMaps.set(
      bundleFile,
      (async () => {
        const { TraceMap } = await import("@jridgewell/trace-mapping");
        let text;
        try {
          text = readFileSync(`${bundleFile}.map`, "utf8");
        } catch (error) {
          throw new Error(
            `${bundleFile}.map を読めません（E2E_SOURCEMAP=1 で npm run build:e2e したか）: ${error.message}`,
          );
        }
        return new TraceMap(text);
      })(),
    );
  }
  return traceMaps.get(bundleFile);
}

async function sourcesOfCoverage(entries) {
  const { coveredSources } = await import("../scripts/lib/e2eCoverageMap.js");
  const files = new Set();
  for (const entry of entries) {
    let pathname;
    try {
      pathname = new URL(entry.url).pathname;
    } catch {
      continue;
    }
    if (!/^\/assets\/.+\.js$/.test(pathname)) continue;
    const bundleFile = path.join(repoRoot, "dist", pathname);
    const source = entry.source ?? readFileSync(bundleFile, "utf8");
    for (const f of coveredSources(
      entry,
      source,
      await traceMapFor(bundleFile),
    ))
      files.add(f);
  }
  return files;
}

async function startCoverage(p, options) {
  await p.coverage.startJSCoverage(options);
  await p.coverage.startCSSCoverage(options);
}

/**
 * 使った訳のキーと CSS のファイル（e2e-selected-scope の8章、段 A2）。キーは網羅のビルドが sessionStorage に貯めた分
 * （scripts/lib/e2eCoverageBuild.js）、CSS は境の印で src のファイルへ戻す。読めない page は警告して飛ばす
 */
async function i18nKeysOf(pages) {
  const { I18N_KEYS_STORAGE } =
    await import("../scripts/lib/e2eCoverageBuild.js");
  const keys = new Set();
  for (const p of pages) {
    try {
      const raw = await p.evaluate(
        (k) => sessionStorage.getItem(k),
        I18N_KEYS_STORAGE,
      );
      for (const k of JSON.parse(raw ?? "[]")) keys.add(k);
    } catch (error) {
      console.warn(
        `[e2e coverage] 訳のキーを読めない page があります: ${error.message}`,
      );
    }
  }
  return keys;
}

/**
 * fixture の page と、test の中で context に増えた page（window.open 等）の JS coverage を取る。
 * 増えた page は "page" の出来事で始めるので、最初の遷移に間に合わないことがある（その分は取れない。
 * 取れない spec は、表の組み立てで「常に流す」側に入る）。閉じた page は止められず、その分も取れない
 */
async function provideWithCoverage(page, provide, testInfo) {
  const options = { resetOnNavigation: false };
  await startCoverage(page, options);
  const started = [Promise.resolve(page)];
  const onPage = (extra) => {
    started.push(
      startCoverage(extra, options).then(
        () => extra,
        () => null,
      ),
    );
  };
  page.context().on("page", onPage);
  try {
    await provide(page);
  } finally {
    page.context().off("page", onPage);
    const entries = [];
    const cssFiles = new Set();
    const pages = (await Promise.all(started)).filter(Boolean);
    const i18nKeys = await i18nKeysOf(pages);
    const { cssFilesOfCoverage } =
      await import("../scripts/lib/e2eCoverageBuild.js");
    for (const p of pages) {
      try {
        entries.push(...(await p.coverage.stopJSCoverage()));
        for (const css of await p.coverage.stopCSSCoverage())
          for (const f of cssFilesOfCoverage(css)) cssFiles.add(f);
      } catch (error) {
        console.warn(
          `[e2e coverage] 止められない page があります: ${error.message}`,
        );
      }
    }
    const files = await sourcesOfCoverage(entries);
    mkdirSync(COVERAGE_DIR, { recursive: true });
    appendFileSync(
      path.join(COVERAGE_DIR, `${process.pid}.jsonl`),
      `${JSON.stringify({
        spec: path.relative(E2E_DIR, testInfo.file).split(path.sep).join("/"),
        project: testInfo.project.name,
        title: testInfo.titlePath.slice(1).join(" › "),
        files: [...files].sort(),
        i18nKeys: [...i18nKeys].sort(),
        cssFiles: [...cssFiles].sort(),
      })}\n`,
    );
  }
}

/** Cookie 同意の保存先（src/utils/analytics.js の CONSENT_KEY と同じ） */
export const COOKIE_CONSENT_KEY = "boatai:cookie-consent";

/**
 * Cookie 同意バナーを出さない状態で始める（BOA-502）。
 *
 * バナーは画面下部に position:fixed・z-index:9999 で出て、下の方の要素へのクリックを
 * 遮る。Playwright は要素が隠れている間リトライし続けるため、失敗は「タイムアウト」に
 * なり原因が分かりにくい。以前は spec ごとに同意を入れていたが（smoke 3件・
 * race-detail-mobile・ga-pageview・flying-late-badge の DOM 削除）、入れていない
 * テストはレイアウトが変わるたびに無関係に落ちうるので、全テストで既定にする。
 *
 * value は "rejected"（既定）・"accepted"・null（未回答＝バナーが出る）。
 * 既定を "rejected" にしているのは、"accepted" だと main.jsx が AdSense の
 * スクリプトを読み込み、E2E_LIVE で実際の広告（下部固定のアンカー広告等）が
 * 入りうるため。バナーを消す以外は、従来（未回答）と同じく計測・広告を動かさない。
 * 既に値があるときは上書きしない（テスト中に押した同意・拒否を、遷移で戻さない）。
 *
 * fixture を通らずに browser.newContext() で作った context にも呼ぶこと。
 */
export async function applyCookieConsent(context, value) {
  if (value === null) return;
  await context.addInitScript(
    ({ key, consent }) => {
      // about:blank 等の opaque origin では localStorage に触れると例外になる
      if (!/^https?:$/.test(location.protocol)) return;
      if (localStorage.getItem(key) === null)
        localStorage.setItem(key, consent);
    },
    { key: COOKIE_CONSENT_KEY, consent: value },
  );
}

export const test = base.extend({
  /**
   * Cookie 同意の初期状態（applyCookieConsent）。バナー自体を検証するテストは
   * test.use({ cookieConsent: null }) で未回答から始める。
   * 同意後の挙動（GA の page_view 等）を見るテストは "accepted" を指定する
   */
  cookieConsent: ["rejected", { option: true }],
  context: async ({ context, cookieConsent }, provide, testInfo) => {
    await applyCookieConsent(context, cookieConsent);
    await applyRecording(context, testInfo);
    await provide(context);
    await waitForInflight(context, testInfo);
  },
  // context の "page" でも包むが、fixture の page は念のためここでも包む（二重には包まない）
  page: async ({ page }, provide, testInfo) => {
    guardRoutes(page);
    if (!E2E_COVERAGE) {
      await provide(page);
      return;
    }
    await provideWithCoverage(page, provide, testInfo);
  },
});

export { expect };
