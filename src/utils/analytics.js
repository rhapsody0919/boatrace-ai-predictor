import { VISIT_DAYS_KEY, nextVisitDays, favHolder } from "../pure/visitDays.js";
import { FAVORITES_KEY, parseFavorites } from "../pure/favorites.js";
import {
  FIRST_DAY_KEY, RETURN_EFFECT_KEY, firstDayToWrite, parseReturnEffect, startReturnEffect, visitReturnEffect,
} from "../pure/returnReason.js";
import { MY_EFFECT_KEY, openMyEffect, addMyEffect, visitMyEffect, myUserOf } from "../pure/myEffect.js";
import { INTERNAL_TRAFFIC_TYPE, readInternalDevice } from "../pure/internalDevice.js";
import { getDaysAgoJST } from "../pure/jstDate.js";
import { MY_ARM_KEY, assignMyArm, parseMyArm } from "../pure/myArm.js";
import { resourceCacheKind, perfEventName, lcpValue } from "../pure/perfTiming.js";
import { MY_DASHBOARD_PUBLIC, MY_ARM_UNTIL } from "../config/featureFlags.js";

// Cookie同意管理
const CONSENT_KEY = "boatai:cookie-consent";

export const getCookieConsent = () => localStorage.getItem(CONSENT_KEY);
export const setCookieConsent = (value) =>
  localStorage.setItem(CONSENT_KEY, value);

// 手元と CI（localhost）では本物の広告を読み込まない。E2E Live と録画は外部通信を止めないので、
// 同意ありの試験が本番の広告ユニットを要求していた（2026-12-25）
const isLocalHost = (host) =>
  ["localhost", "127.0.0.1", "[::1]"].includes(host) || host.endsWith(".localhost");

// AdSense動的ロード
export const initAdSense = () => {
  if (isLocalHost(window.location.hostname)) return;
  if (document.querySelector('script[src*="adsbygoogle"]')) return;
  const script = document.createElement("script");
  script.async = true;
  script.src =
    "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4942038531343866";
  script.crossOrigin = "anonymous";
  document.head.appendChild(script);
};

// 同意済みならGA+AdSenseを初期化
export const initTrackingIfConsented = () => {
  if (getCookieConsent() === "accepted") {
    initGA();
    initAdSense();
  }
};

// Google Analytics utility
export const initGA = () => {
  const GA_MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID;

  // 開発環境またはGA IDが設定されていない場合はスキップ
  if (!GA_MEASUREMENT_ID || import.meta.env.DEV) {
    console.log("Google Analytics is disabled in development mode");
    return;
  }

  // 管理画面から開いたときは gtag 自体を読み込まない。page_view を止めるだけでは、
  // session_start・user_engagement・scroll が /admin のURLで送られ続けるため（BOA-531）
  if (isExcludedFromPageView(window.location.pathname)) return;

  // GA4スクリプトを動的に読み込み
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  document.head.appendChild(script);

  // dataLayerとgtagを初期化
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    window.dataLayer.push(arguments);
  };
  window.gtag("js", new Date());
  // 運営の端末の印があれば traffic_type を付ける（GA4 のデータフィルタで外す）。同意の経路が2つあるので、読み込み時でなく毎回ここで読む
  if (readInternalDevice(window.location.search, window.localStorage)) {
    window.gtag("set", { traffic_type: INTERNAL_TRAFFIC_TYPE });
  }
  // page_view は trackPageView の1経路だけで送る（BOA-531）。
  // config の自動送信を残すと、初回表示を AppRouter の PageViewTracker と二重に数える
  window.gtag("config", GA_MEASUREMENT_ID, { send_page_view: false });
};

// 運営者の管理画面は計測しない（/admin/sns-hub だけで30日104PVが実需に混ざっていた）。
// 言語プレフィックス付き（/en/admin/...）も対象にする
export const isExcludedFromPageView = (pathname) =>
  /^(\/[a-z]{2}(-[A-Za-z]{2})?)?\/admin(\/|$)/.test(pathname);

let lastPageLocation = null;

// ページビューを送信する。GA4 への page_view はこの関数だけが送る（BOA-531）。
// - 以前は gtag('config', id, { page_path }) を再送していたが、GA4 は URL が変わらない
//   config の再送では何も送らず、SPA の page_view は拡張計測「ブラウザの履歴イベント」任せに
//   なっていた。その結果、会場・レース詳細の閲覧が page_location="/" で記録され、
//   トップ（/）のPVに混ざっていた（9/20〜28 の "/" 8,854PV のうち、トップのタイトルは2,324件）
// - page_location を明示し、AdSense の vignette 広告が付ける #google_vignette 等の
//   ハッシュは含めない。page_title は渡さず、gtag が送信時点の document.title を使う
// - GA4 管理画面で拡張計測の「ブラウザの履歴イベントに基づくページの変更」をOFFにすること。
//   ONのままだと、この関数と履歴イベントで二重に数える
export const trackPageView = (pathWithSearch) => {
  if (!window.gtag) return;
  const pathname = pathWithSearch.split("?")[0];
  if (isExcludedFromPageView(pathname)) return;

  if (lastPageLocation === null) {
    trackAnalogyReturnVisit();
    // 読み込みの最初の page_view にも組が付くよう、送る前に付ける（イベントの時点の値で報告される場合に備える）
    setReturnArm();
    setMyUser();
    setMyArm();
  }
  const pageLocation = `${window.location.origin}${pathWithSearch}`;
  window.gtag("event", "page_view", {
    page_location: pageLocation,
    // 初回は document.referrer（外部の流入元）をそのまま使わせる
    ...(lastPageLocation ? { page_referrer: lastPageLocation } : {}),
  });
  if (lastPageLocation === null) {
    trackVisitDay();
    trackMyEffect("visit");
    trackReturnEffect("visit");
    perfReady = true;
    sendPerfTiming();
  }
  lastPageLocation = pageLocation;
};

// 実利用者の速さ。起動までの時間（perf_start_*）と LCP（perf_lcp_*）を、1回の読み込みで各1件送る。
// 値は同意の前にもメモリに持つが、保存はせず、送るのは最初の page_view の後（＝gtag がある時）だけ。
// 画面を移った後やその場の同意の後に送っても、最初に開いたページ（landingPath）に付ける
let perf = null;
let perfReady = false;

const sendPerfTiming = () => {
  if (!perfReady || !perf || isExcludedFromPageView(perf.landingPath.split("?")[0])) return;
  const pageLocation = `${window.location.origin}${perf.landingPath}`;
  for (const metric of ["start", "lcp"]) {
    if (perf[metric] === null) continue;
    trackEvent(perfEventName(metric, perf.kind), { value: perf[metric], page_location: pageLocation });
    perf[metric] = null;
  }
};

// main.jsx が動き出した時に呼ぶ。scriptUrl は main の JS。LCP は最初の操作か画面が隠れた時の早い方で確定する
export const recordPerfTiming = (scriptUrl, landingPath) => {
  try {
    // 読み込みの時に隠れていたタブは、描くのが後回しになるので測らない
    const wasHidden = performance.getEntriesByType("visibility-state").some((e) => e.name === "hidden");
    if (document.visibilityState === "hidden" || wasHidden) return;
    perf = {
      landingPath,
      kind: resourceCacheKind(performance.getEntriesByName(scriptUrl)[0]),
      start: Math.round(performance.now()),
      lcp: null,
    };
    if (!window.PerformanceObserver?.supportedEntryTypes?.includes("largest-contentful-paint")) return;

    const entries = [];
    const observer = new PerformanceObserver((list) => entries.push(...list.getEntries()));
    observer.observe({ type: "largest-contentful-paint", buffered: true });
    const listening = new AbortController();
    const finish = (hiddenAt) => {
      entries.push(...observer.takeRecords());
      observer.disconnect();
      listening.abort();
      perf.lcp = lcpValue(entries, hiddenAt);
      sendPerfTiming();
    };
    const options = { capture: true, signal: listening.signal };
    for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, () => finish(), options);
    document.addEventListener(
      "visibilitychange",
      () => document.visibilityState === "hidden" && finish(performance.now()),
      options,
    );
  } catch {
    // 測る API が使えないブラウザでは送らない
  }
};

// 再訪の計測（GS03）。その日の最初の来訪で1回、直近7日・今の ISO 週に来た日数と☆の有無を送る。
// gtag は Cookie に同意した後にしか無いので、同意していない人の来訪日は保存も送信もしない
export const trackVisitDay = (now = new Date()) => {
  try {
    const next = nextVisitDays(localStorage.getItem(VISIT_DAYS_KEY), now);
    if (!next.send) return;
    // 保存できなければ同じ日に何度も送るので、送らない
    localStorage.setItem(VISIT_DAYS_KEY, JSON.stringify(next.days));
    trackEvent("visit_day", {
      active_days_7d: next.activeDays7d,
      active_days_iso_week: next.activeDaysIsoWeek,
      fav_holder: favHolder(localStorage.getItem(FAVORITES_KEY)),
    });
  } catch {
    // ストレージが使えない環境では送らない
  }
};

// /my の効きの記録（spec §6 の my_effect_start・my_effect、src/pure/myEffect.js）。
// kind: "open"（/my を開いた。entry は入口）・"add"（部品を足した）・"visit"（読み込みの最初のページ表示）。
// visit_day と同じく gtag が無い（Cookie に同意していない）ときは保存も送信もせず、保存できなければ送らない
export const trackMyEffect = (kind, { entry, now = new Date() } = {}) => {
  if (!window.gtag) return;
  try {
    const raw = localStorage.getItem(MY_EFFECT_KEY);
    const today = getDaysAgoJST(0, now);
    const next =
      kind === "open"
        ? openMyEffect(raw, { today, visitDaysRaw: localStorage.getItem(VISIT_DAYS_KEY), entry })
        : kind === "add"
          ? addMyEffect(raw, today)
          : visitMyEffect(raw, today);
    if (next.state) {
      const value = JSON.stringify(next.state);
      localStorage.setItem(MY_EFFECT_KEY, value);
      // 組が変わったら（初めて開いた・窓の中で足した）その場で付け直す。続く /my のイベントを none で送らない
      if (myUserOf(value) !== myUserOf(raw)) window.gtag("set", "user_properties", { my_user: myUserOf(value) });
    }
    if (next.event) trackEvent(next.event.name, next.event.params);
  } catch {
    // ストレージが使えない環境では送らない
  }
};

// 初回の訪問者への案内（src/pure/returnReason.js）。読み込みの最初（main.jsx）に、同意に依らず初めて来た日を端末に書く。
// 送らない、端末の中だけの印（オーナー 2026-12-03）。トップの訪問の印などが書かれる前に呼ぶ（後だと新規を既存と見誤る）
export const recordFirstDay = (now = new Date()) => {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    const value = firstDayToWrite(localStorage.getItem(FIRST_DAY_KEY), keys, getDaysAgoJST(0, now));
    if (value) localStorage.setItem(FIRST_DAY_KEY, value);
  } catch {
    // ストレージが使えない環境では書かない（案内も出さない）
  }
};

// 案内の効きの記録。kind: "start"（出す条件を初めて満たした。arm は組）・"visit"（読み込みの最初のページ表示）。
// visit_day と同じく gtag が無い（Cookie に同意していない）ときは保存も送信もせず、保存できなければ送らない
export const trackReturnEffect = (kind, { arm, now = new Date() } = {}) => {
  if (!window.gtag) return;
  try {
    const raw = localStorage.getItem(RETURN_EFFECT_KEY);
    const today = getDaysAgoJST(0, now);
    const { racers, venues } = parseFavorites(localStorage.getItem(FAVORITES_KEY));
    const next =
      kind === "start"
        ? startReturnEffect(raw, { today, arm })
        : visitReturnEffect(raw, { today, favoriteCount: racers.length + venues.length });
    if (!next.state) return;
    localStorage.setItem(RETURN_EFFECT_KEY, JSON.stringify(next.state));
    if (kind === "start") window.gtag("set", "user_properties", { return_arm: arm });
    trackEvent(next.event?.name, next.event?.params);
  } catch {
    // ストレージが使えない環境では送らない
  }
};

// 案内の組（return_arm、ユーザー範囲）を読み込みのたびに付け直す。GA4 の web で後の読み込みのイベントに
// 残るかに頼らない（my_user と同じ）。効きの記録がある端末（開始のときに同意していた）だけで、窓を閉じた後も付ける
export const setReturnArm = () => {
  if (!window.gtag) return;
  try {
    const recorded = parseReturnEffect(localStorage.getItem(RETURN_EFFECT_KEY));
    if (recorded) window.gtag("set", "user_properties", { return_arm: recorded.arm });
  } catch {
    // ストレージが使えない環境では付けない
  }
};

// /my の組（my_user、ユーザー範囲、spec §6 の (b)）を読み込みのたびに付ける。同意した端末には none も付け、
// (not set)（同意なし・古い版）と分ける。読み込みの最初の page_view より前に呼ぶ（setReturnArm と同じ）
export const setMyUser = () => {
  if (!window.gtag) return;
  try {
    window.gtag("set", "user_properties", { my_user: myUserOf(localStorage.getItem(MY_EFFECT_KEY)) });
  } catch {
    // ストレージが使えない環境では付けない
  }
};

// ヘッダの出し分けの組（my_arm、src/pure/myArm.js）を、公開の後の読み込みの最初（main.jsx）に決めて端末に保存する。
// 同意に依らない・送らない。保存できない端末（プライベートモード等）は組を持たない（読み込みのたびに組が変わるので比べに入れない）
export const recordMyArm = (now = new Date(), { isPublic = MY_DASHBOARD_PUBLIC, until = MY_ARM_UNTIL, rand = Math.random() } = {}) => {
  if (!isPublic) return;
  try {
    const { save } = assignMyArm(localStorage.getItem(MY_ARM_KEY), { today: getDaysAgoJST(0, now), until, rand });
    if (save) localStorage.setItem(MY_ARM_KEY, save);
  } catch {
    // ストレージが使えない環境では組を持たない（ヘッダは出す）
  }
};

// 組を持つ端末だけ、読み込みの最初の page_view より前に my_arm を付ける（窓の後も付け続ける。比べるときは期間を窓に絞る）
export const setMyArm = () => {
  if (!window.gtag) return;
  try {
    const arm = parseMyArm(localStorage.getItem(MY_ARM_KEY));
    if (arm) window.gtag("set", "user_properties", { my_arm: arm });
  } catch {
    // ストレージが使えない環境では付けない
  }
};

// GA4 がセッションの流入元（source / medium / campaign 等）として読むパラメータ名。
// カスタムイベントに付けると、そのセッションの流入元が値で上書きされる（PR #656 で
// deep_link_click の source が data_race_table 等の流入元になった）。上書きは同じ人の
// 後の直接の訪問にも引き継がれる（BOA-996）。導線の区別は link_source のような別名にする
export const GA4_RESERVED_EVENT_PARAMS = Object.freeze([
  "source",
  "medium",
  "campaign",
  "term",
  "content",
  "id",
  "campaign_id",
  "campaign_source",
  "campaign_medium",
  "campaign_name",
  "campaign_term",
  "campaign_content",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "gad_source",
]);
const isReservedEventParam = (key) =>
  GA4_RESERVED_EVENT_PARAMS.includes(key) || key.startsWith("utm_");

// イベントをトラッキング。予約名のパラメータは送らずにエラーを出す（流入元を壊さない）
export const trackEvent = (eventName, eventParams = {}) => {
  if (!window.gtag) return;
  const reserved = Object.keys(eventParams ?? {}).filter(isReservedEventParam);
  if (reserved.length > 0) {
    console.error(
      `trackEvent(${eventName}): GA4 の流入元を上書きするパラメータ名 ${reserved.join(", ")} は送りません。別の名前にしてください`,
    );
  }
  window.gtag(
    "event",
    eventName,
    reserved.length > 0
      ? Object.fromEntries(
          Object.entries(eventParams).filter(([k]) => !isReservedEventParam(k)),
        )
      : eventParams,
  );
};

// 龍神ソナー（BOA-271）を最後に画面で見た時刻。ソナーを見た人の7日以内の再訪を数えるのに使う。
// キャッシュ全削除（boatai: 接頭辞を消す）で消えないよう boatai-user: にする
const ANALOGY_LAST_SEEN_KEY = "boatai-user:analogy-last-seen";
const ANALOGY_RETURN_SENT_KEY = "boatai-user:analogy-return-sent";
const DAY_MS = 24 * 60 * 60 * 1000;
export const ANALOGY_RETURN_DAYS = 7;
// 見てから30分（GA4 のセッションの区切りと同じ）以内は同じ来訪とみなす。
// 見た直後に別のレースを新しいタブで開いただけで「再訪」にしない
const ANALOGY_SAME_VISIT_MS = 30 * 60 * 1000;

export const markAnalogySeen = (now = Date.now()) => {
  try {
    localStorage.setItem(ANALOGY_LAST_SEEN_KEY, String(now));
  } catch {
    // 保存できない環境（プライベートブラウズ等）では再訪を数えないだけ
  }
};

/**
 * 前回ソナーを見てから何日目の来訪か。30分以内（同じ来訪）・7日より後なら null。
 * 純関数にしてテストで境界を固定する
 */
export const analogyReturnDays = (lastSeen, now) => {
  if (!Number.isFinite(lastSeen) || now - lastSeen < ANALOGY_SAME_VISIT_MS)
    return null;
  const days = Math.floor((now - lastSeen) / DAY_MS);
  return days <= ANALOGY_RETURN_DAYS ? days : null;
};

// ページを開いた最初の page_view で、前回ソナーを見たのが7日以内なら1回送る。
// 同じタブの再読み込みでは送らない（sessionStorage）。新しいタブは新しい来訪として数える
const trackAnalogyReturnVisit = () => {
  try {
    if (sessionStorage.getItem(ANALOGY_RETURN_SENT_KEY)) return;
    sessionStorage.setItem(ANALOGY_RETURN_SENT_KEY, "1");
    const days = analogyReturnDays(
      Number(localStorage.getItem(ANALOGY_LAST_SEEN_KEY)),
      Date.now(),
    );
    if (days !== null)
      trackEvent("analogy_return_visit", { analogy_days_since: days });
  } catch {
    // ストレージが使えない環境では送らない
  }
};

// 表示言語をユーザープロパティとして設定（i18n の languageChanged から呼ばれる）
// GA4 側でカスタムディメンション「app_language」として登録すると言語別分析が可能
export const trackLanguage = (lng) => {
  if (window.gtag) {
    window.gtag("set", "user_properties", { app_language: lng });
  }
};

// 言語切替イベント（LanguageSwitcher から呼ばれる）
export const trackLanguageSwitch = (fromLng, toLng) => {
  trackEvent("language_change", {
    from_language: fromLng,
    to_language: toLng,
  });
};

// SPA ルート変更時にAuto Adsを再スキャン
export const refreshAdsOnRouteChange = () => {
  try {
    const adsbygoogle = window.adsbygoogle || [];
    adsbygoogle.push({});
  } catch {
    // AdSense未読み込み時は無視
  }
};
