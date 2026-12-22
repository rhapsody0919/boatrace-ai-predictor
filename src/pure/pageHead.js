/**
 * 生の HTML の head（JS の前の HTML にページごとの title・description・canonical・JSON-LD を全ての UA に同じに入れる。
 * 設計は docs/adr の「生の HTML にページごとの head」の ADR）。ページのパスから head の種類を読み、外枠（その配備の index.html）へ差し込む。
 * 人の画面・middleware が同じ関数を使う。副作用なし（src/pure なので src/pure の外と ES の組み込みの外を使わない）。
 */
import { formatDate, getDaysAgoJST, getJSTNow } from "./jstDate.js";

const SITE_ORIGIN = "https://www.boat-ai.jp";

/** 差し込んだ要素の印。title の値は外枠の既定の title（起動の後に戻す文） */
export const PAGE_HEAD_ATTR = "data-page-head";

const VENUE_CODE = "(?:[1-9]|1\\d|2[0-4])";
const AI_PREDICTION_PATH = "/ai-prediction";
const PAST_VENUE_PATH = new RegExp(`^/races/(\\d{4}-\\d{2}-\\d{2})/(${VENUE_CODE})$`);

const isText = (v) => typeof v === "string" && v.trim() !== "";

/** 実在する暦日か（2026-02-30 等は外す） */
function isCalendarDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * head を差し込むページか。対象の外（0埋めの会場・実在しない日・言語の接頭辞つき等）は null
 * @param {string} pathname - デコード前のパス（クエリは含めない）
 * @returns {{kind: "pastVenue", date: string, venueCode: number} | {kind: "aiPrediction"} | null}
 */
export function pageHeadRoute(pathname) {
  if (pathname === AI_PREDICTION_PATH) return { kind: "aiPrediction" };
  const m = PAST_VENUE_PATH.exec(pathname);
  if (m && isCalendarDate(m[1])) {
    return { kind: "pastVenue", date: m[1], venueCode: Number(m[2]) };
  }
  return null;
}

const RACES_INDEX_PATH = "/races";
const DATE_LIST_PATH = /^\/races\/(\d{4}-\d{2}-\d{2})$/;

/**
 * 日付なしの結果の入口 /races と、日付の一覧 /races/:date（ja 専用。材料の要らない種類）。
 * pageHeadRoute（会場ページ・/ai-prediction）とは別の関数にして、既存の判定の期待（/races/:date は対象の外）を変えない
 * @param {string} pathname - デコード前のパス（クエリは含めない）
 * @returns {{kind: "racesIndex"} | {kind: "dateList", date: string} | null}
 */
export function pageHeadListRoute(pathname) {
  if (pathname === RACES_INDEX_PATH) return { kind: "racesIndex" };
  const m = DATE_LIST_PATH.exec(pathname);
  if (m && isCalendarDate(m[1])) return { kind: "dateList", date: m[1] };
  return null;
}

/** /api/page-head の JSON の形の版。関数が書き、middleware は違えば素通りにする（配備・Instant Rollback をまたいで CDN に残るため） */
export const PAGE_HEAD_VERSION = 1;

const TODAY_VENUE_PATH = new RegExp(`^/venue/(${VENUE_CODE})$`);
const RACE_PATH = /^\/race\/((\d{4}-\d{2}-\d{2})-(\d{2})-(\d{2}))$/;
const RACER_PATH = /^\/racer\/(\d{4})$/;
const MEET_PATH = new RegExp(`^/venue/(${VENUE_CODE})/meet/(\\d{4}-\\d{2}-\\d{2})$`);

/**
 * head の材料を /api/page-head から取るページか（本日の会場 /venue/{1〜24}、レース詳細 /race/{YYYY-MM-DD-VV-RR}、
 * 選手 /racer/{4桁}、節 /venue/{1〜24}/meet/{実在する初日}。ja だけ）。
 * 対象の外は null。apiPath はその材料の関数のパス
 * @param {string} pathname - デコード前のパス（クエリは含めない）
 * @returns {{kind: "venue"|"race"|"racer"|"meet", apiPath: string} | null}
 */
export function pageHeadApiRoute(pathname) {
  const venue = TODAY_VENUE_PATH.exec(pathname);
  if (venue) return { kind: "venue", apiPath: `/api/page-head/v1/venue/${venue[1]}` };
  const racer = RACER_PATH.exec(pathname);
  if (racer) return { kind: "racer", apiPath: `/api/page-head/v1/racer/${racer[1]}` };
  const meet = MEET_PATH.exec(pathname);
  if (meet && isCalendarDate(meet[2])) {
    return { kind: "meet", apiPath: `/api/page-head/v1/meet/${meet[1]}-${meet[2]}` };
  }
  const race = RACE_PATH.exec(pathname);
  if (race && isCalendarDate(race[2])) {
    const venueCode = Number(race[3]);
    const raceNo = Number(race[4]);
    if (venueCode >= 1 && venueCode <= 24 && raceNo >= 1 && raceNo <= 12) {
      return { kind: "race", apiPath: `/api/page-head/v1/race/${race[1]}` };
    }
  }
  return null;
}

/**
 * 会場ページ（過去日付、/races/:date/:code。ja 専用）。画面には終わったレースの結果の行（着順・決まり手・3連単の配当）が出るので、
 * 「{会場}＋結果」の検索の語で拾われるよう title の頭に「結果・配当」を置く（BOA-1723）。尾は e2e/venue-seo-meta.spec.js が固定
 *
 * @param {string} venueName - 会場名
 * @param {string} date - YYYY-MM-DD
 * @param {number|string} venueCode - 1〜24
 * @returns {{title: string, description: string, canonical: string}}
 */
export function getPastVenuePageMeta(venueName, date, venueCode) {
  const day = formatDate(date);
  return {
    title: `${venueName}競艇の結果・配当 ${day}のレース一覧・AIデータ分析 - 龍神レーダー`,
    description: `${venueName}競艇（ボートレース${venueName}）の${day}の全レースの結果。着順・決まり手・3連単の配当と、各レースの出走表・AIデータ分析を無料で確認できます。`,
    canonical: `${SITE_ORIGIN}/races/${date}/${venueCode}`,
  };
}

/** 先の日（JST の本日より後）か。本日は一部のレースに結果があるので先の日に含めない */
export function isFutureRaceDate(date, now = new Date()) {
  return date > getJSTNow(now).toISOString().slice(0, 10);
}

/**
 * 会場ページ（先の日、/races/:date/:code）。まだ結果が無いので「結果・配当」と言わず「出走表」と言う。
 * title・meta の暫定の例外の語は、許可の行を増やさないため使わず「ボートレース」と書く（取りまとめ 12/10）
 */
export function getFutureVenuePageMeta(venueName, date, venueCode) {
  const day = formatDate(date);
  return {
    title: `ボートレース${venueName}の出走表 ${day}のレース一覧・AIデータ分析 - 龍神レーダー`,
    description: `ボートレース${venueName}の${day}の全レースの出走表と、各レースのAIデータ分析を無料で確認できます。`,
    canonical: `${SITE_ORIGIN}/races/${date}/${venueCode}`,
  };
}

/** 会場ページ（日付つき）の meta。先の日は出走表、本日・過去日は結果・配当。画面と生の head が同じ判定を使う */
export function getDatedVenuePageMeta(venueName, date, venueCode, now = new Date()) {
  return isFutureRaceDate(date, now)
    ? getFutureVenuePageMeta(venueName, date, venueCode)
    : getPastVenuePageMeta(venueName, date, venueCode);
}

/** 日付の一覧（先の日、/races/:date）の title・description。生の head は無く、JS の実行の後にだけ効く */
export function getFutureDateListMeta(date) {
  const day = formatDate(date);
  return {
    title: `${day}のボートレース出走表｜全場のレース一覧・AIデータ分析 - 龍神レーダー`,
    description: `${day}のボートレース全場の出走表一覧。各レース場の1R〜12Rの出走表と、AIデータ分析を確認できます。`,
  };
}

/**
 * 日付の一覧（本日・過去日、/races/:date）の title・description。画面と生の head が同じ関数を使う（BOA-1723）。
 * 「結果 昨日」等の検索の語を受ける。中身はページ下の全場の結果・配当の一覧
 */
export function getPastDateListMeta(date) {
  const day = formatDate(date);
  return {
    title: `${day}の競艇結果・配当｜ボートレース全場の3連単・決まり手 - 龍神レーダー`,
    description: `${day}の競艇（ボートレース）全場のレース結果と配当の一覧。各レース場の1R〜12Rの3連単の組番・払戻金・人気・決まり手と、AI予想データを確認できます。`,
  };
}

/** 日付の一覧の meta。先の日は出走表、本日・過去日は結果・配当 */
export function getDateListMeta(date, now = new Date()) {
  return isFutureRaceDate(date, now) ? getFutureDateListMeta(date) : getPastDateListMeta(date);
}

/** 結果の入口の名前（パンくず・画面の h1 と同じ。オーナー決め 2026-12-01、e2e/races-past-results-name.spec.js が固定） */
export const RACES_INDEX_NAME = "過去のレース結果";

/**
 * 結果の入口（/races）の title・description。「昨日」の語を受ける（画面は昨日の全場の結果を最初に出す）。
 * title は相対語の「昨日」のまま日付を入れない（日替わりで書き換わると評価が積み上がらない）。
 * description は昨日の日付を入れる。範囲は画面と同じ直近90日
 * @param {Date} [now]
 */
export function getRacesIndexMeta(now = new Date()) {
  const yesterday = getDaysAgoJST(1, now);
  return {
    title: "ボートレース結果 昨日の全場一覧・過去90日の日付別 - 龍神レーダー",
    description: `昨日（${formatDate(yesterday)}）の競艇（ボートレース）全場の結果と払戻金の一覧。各レースの着順・3連単・決まり手と、過去90日の開催日ごとの結果も確認できます。`,
    canonical: `${SITE_ORIGIN}${RACES_INDEX_PATH}`,
  };
}

/**
 * 日付の一覧（/races/:date）までのパンくず（ホーム › 過去のレース結果 › 日付）。本日・先の日（明日の出走表を前の晩に見る等）は
 * まだ終わっていないので「過去のレース結果」を挟まない（ホーム › 日付）。日付の一覧・会場の一覧・生の head の JSON-LD が同じ値を使う
 *
 * @param {string} homeName
 * @param {string} date - YYYY-MM-DD
 * @param {Date} [now] - 本日の判定の基準時刻（既定は現在時刻。試験で固定する）
 */
export function getDateListBreadcrumbItems(homeName, date, now = new Date()) {
  const today = getJSTNow(now).toISOString().slice(0, 10);
  return [
    { name: homeName, url: "/" },
    ...(date < today ? [{ name: RACES_INDEX_NAME, url: RACES_INDEX_PATH }] : []),
    { name: formatDate(date), url: `/races/${date}` },
  ];
}

/**
 * 会場ページ（日付つき）のパンくず（ホーム › 過去のレース結果 › 日付 › 会場名。本日・先の日は「過去のレース結果」を挟まない）。
 * 画面の Breadcrumb と生の head の JSON-LD が同じ値を使う
 */
export function getPastVenueBreadcrumbItems(homeName, date, venueCode, venueName, now = new Date()) {
  return [
    ...getDateListBreadcrumbItems(homeName, date, now),
    { name: venueName, url: `/races/${date}/${venueCode}` },
  ];
}

// サイトの中のパスで、URL の解決と字のつなぎが同じ結果になる字だけの物（英数字と - . _ ~ /）
const PLAIN_PATH = /^\/[A-Za-z0-9\-._~/]*$/;
const DOT_SEGMENT = /\/\.\.?(?:\/|$)/; // /./・/../ は URL の解決で縮むので受けない

/**
 * BreadcrumbList。src/utils/breadcrumbLd.js の toBreadcrumbListLd と同じ値（src/pure では URL を使えないので、
 * 解決の要らないパスだけを受ける。一致は verify で見る）。受けられない項目があれば null
 * @param {{name: string, url: string}[]} items
 */
export function breadcrumbListLd(items) {
  const ok = items.every((x) => isText(x?.name) && PLAIN_PATH.test(x?.url ?? "") && !DOT_SEGMENT.test(x.url));
  if (items.length === 0 || !ok) return null;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${SITE_ORIGIN}${item.url}`,
    })),
  };
}

/**
 * 過去日付の会場ページの head 一式。JSON-LD は画面の Breadcrumb が出す BreadcrumbList と同じ
 * @param {{date: string, venueCode: number, venueName: string, homeName: string}} input
 */
export function pastVenuePageHead({ date, venueCode, venueName, homeName, now = new Date() }) {
  const ld = breadcrumbListLd(getPastVenueBreadcrumbItems(homeName, date, venueCode, venueName, now));
  return {
    ...getDatedVenuePageMeta(venueName, date, venueCode, now),
    jsonLd: ld ? [ld] : [],
  };
}

/** 結果の入口 /races の head 一式。JSON-LD は画面の Breadcrumb と同じ（ホーム › 過去のレース結果） */
export function racesIndexPageHead({ homeName, now = new Date() }) {
  const ld = breadcrumbListLd([
    { name: homeName, url: "/" },
    { name: RACES_INDEX_NAME, url: RACES_INDEX_PATH },
  ]);
  return { ...getRacesIndexMeta(now), jsonLd: ld ? [ld] : [] };
}

/** 日付の一覧 /races/:date の head 一式。JSON-LD は画面の Breadcrumb と同じ */
export function dateListPageHead({ date, homeName, now = new Date() }) {
  const ld = breadcrumbListLd(getDateListBreadcrumbItems(homeName, date, now));
  return {
    ...getDateListMeta(date, now),
    canonical: `${SITE_ORIGIN}/races/${date}`,
    jsonLd: ld ? [ld] : [],
  };
}

/**
 * /ai-prediction（AI予想の仕組みと成績。ja 専用、材料の要らない種類）の head 一式。title・description は画面と同じ値
 * （呼び手が src/pure/aiPredictionPage.js から渡す）。JSON-LD は画面の Breadcrumb と同じ BreadcrumbList
 * @param {{title: string, description: string, homeName: string}} input
 */
export function aiPredictionPageHead({ title, description, homeName }) {
  const ld = breadcrumbListLd([
    { name: homeName, url: "/" },
    { name: "AI予想の仕組みと成績", url: AI_PREDICTION_PATH },
  ]);
  return {
    title,
    description,
    canonical: `${SITE_ORIGIN}${AI_PREDICTION_PATH}`,
    jsonLd: ld ? [ld] : [],
  };
}

/**
 * トップ（/、ja、材料の要らない種類）の head 一式。title・description は画面（getTopPageMeta＝ja の meta.title・meta.description）と同じ値を
 * 呼び手が渡す。canonical は ja の / 。JSON-LD は外枠の共通の物だけで、ページ固有の物は無い（画面も出さない）
 * @param {{title: string, description: string}} input
 */
export function topPageHead({ title, description }) {
  return { title, description, canonical: `${SITE_ORIGIN}/`, jsonLd: [] };
}

const TODAY_PATH = "/today";

/**
 * /today（本日のデータ一覧、ja、材料の要らない種類）の head 一式。title・description は画面と同じ値（src/data/morningDigestCopy.js の
 * MORNING_DIGEST_META。呼び手が渡す）。canonical は ?date= の有無にかかわらず /today（画面と同じ）。JSON-LD は画面の Breadcrumb と同じ BreadcrumbList
 * @param {{title: string, description: string, homeName: string, pageName: string}} input - pageName は画面の Breadcrumb の「本日のデータ一覧」
 */
export function todayPageHead({ title, description, homeName, pageName }) {
  const ld = breadcrumbListLd([
    { name: homeName, url: "/" },
    { name: pageName, url: TODAY_PATH },
  ]);
  return { title, description, canonical: `${SITE_ORIGIN}${TODAY_PATH}`, jsonLd: ld ? [ld] : [] };
}

const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

// <script> の中の JSON。</script> や <!-- で抜けないよう < を、JS の行末として読まれうる U+2028・U+2029 を逃がす
const jsonForScript = (value) =>
  JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(" ", "\\u2028")
    .replaceAll(" ", "\\u2029");

/** 差し込める head か。欠けた値・サイトの外の canonical は差し込まない（素通りにする） */
function isValidHead(head) {
  return (
    isText(head?.title) &&
    isText(head?.description) &&
    isText(head?.canonical) &&
    head.canonical.startsWith(`${SITE_ORIGIN}/`) &&
    Array.isArray(head.jsonLd) &&
    head.jsonLd.every((x) => x !== null && typeof x === "object")
  );
}

/**
 * 外枠の HTML に head を差し込む。title は外枠の1つを置き換え（値に既定の title を持たせる）、description・canonical・
 * JSON-LD は </head> の前に足す。外枠の head に title がちょうど1つでない・description か canonical が既にある・
 * head の値が欠ける、のどれかなら null（呼び手は素通りして今の外枠を返す）
 *
 * @param {string} shellHtml - 配備の index.html
 * @param {{title: string, description: string, canonical: string, jsonLd: object[]}} head
 * @returns {string | null}
 */
export function injectPageHead(shellHtml, head) {
  if (typeof shellHtml !== "string" || !isValidHead(head)) return null;
  const headEnd = shellHtml.indexOf("</head>");
  if (headEnd < 0) return null;
  const headPart = shellHtml.slice(0, headEnd);
  const titles = [...headPart.matchAll(/<title>([^<]*)<\/title>/g)];
  if (titles.length !== 1 || /<title[\s>]/g.exec(headPart.replace(titles[0][0], ""))) return null;
  if (/<link[^>]+rel=["']canonical["']/i.test(headPart)) return null;
  if (/<meta[^>]+name=["']description["']/i.test(headPart)) return null;

  const [titleTag, defaultTitle] = titles[0];
  const attr = (value = "") => `${PAGE_HEAD_ATTR}="${escapeHtml(value)}"`;
  const tags = [
    `<meta name="description" content="${escapeHtml(head.description)}" ${attr()} />`,
    `<link rel="canonical" href="${escapeHtml(head.canonical)}" ${attr()} />`,
    ...head.jsonLd.map(
      (ld) => `<script type="application/ld+json" ${attr()}>${jsonForScript(ld)}</script>`,
    ),
  ];
  const newHead =
    headPart.replace(titleTag, () => `<title ${attr(defaultTitle)}>${escapeHtml(head.title)}</title>`) +
    `${tags.join("\n")}\n`;
  return newHead + shellHtml.slice(headEnd);
}
