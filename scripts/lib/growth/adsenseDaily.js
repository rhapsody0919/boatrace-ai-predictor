/**
 * AdSense Management API v2 の日別の売上と表示（サイト全体と広告ユニット別）を取り、adsense_daily.json の中身にする。
 * 広告の置き場所を1つずつ足して RPM を比べるため（オーナー 2026-12-07、案B: API で毎朝）。
 * 呼ぶのは scripts/maintenance/google-detail-collect.js（設定に adsense の節があるときだけ）。検証: verify-adsense-daily.js
 * 数字は公開のリポジトリとログに出さない（出力はリポジトリの外の outDir）。
 * 出典: https://developers.google.com/adsense/management/reference/rest/v2/accounts.reports/generate
 *   ESTIMATED_EARNINGS は「昨日までは正確、それより新しいのは見積もり」（Metric の説明）。今日は取らず、days 日を毎回取り直す。
 *   日付は reportingTimeZone の既定（アカウントの時間帯）で切れるので、期間も Account.timeZone の暦日で決める（設定の時間帯は使わない）。
 */
import fs from "node:fs";
import path from "node:path";

export const SCOPE = "https://www.googleapis.com/auth/adsense.readonly";
const DAY = 86400000;
export const METRICS = [
  "ESTIMATED_EARNINGS",
  "PAGE_VIEWS",
  "PAGE_VIEWS_RPM",
  "IMPRESSIONS",
  "CLICKS",
  "AD_REQUESTS_COVERAGE",
];
const UNIT_DIMS = ["DATE", "AD_UNIT_ID", "AD_UNIT_NAME"];
/** 日×広告の形式（アンカー・全画面・ページ内等）×配置（広告ユニット／自動の広告）。コード側の列で言語に依らない */
export const FORMAT_DIMS = ["DATE", "AD_FORMAT_CODE", "AD_PLACEMENT_CODE"];
const LIMIT = 100000; // generate の上限（公式）

/** 取る日（古い順の両端）。末日は timezone（アカウントの時間帯）の昨日 */
export function adsenseRange(now, { timezone, days }) {
  if (!Number.isInteger(days) || days < 1 || days > 400) throw new Error("adsense.days は1〜400の整数");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const end = Date.parse(`${today}T00:00:00Z`) - DAY;
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  return { from: iso(end - (days - 1) * DAY), to: iso(end) };
}

/** reports.generate の引数（googleapis の形。startDate.year 等） */
export function reportParams(account, { from, to }, dimensions) {
  const [sy, sm, sd] = from.split("-").map(Number);
  const [ey, em, ed] = to.split("-").map(Number);
  return {
    account,
    dateRange: "CUSTOM",
    "startDate.year": sy, "startDate.month": sm, "startDate.day": sd,
    "endDate.year": ey, "endDate.month": em, "endDate.day": ed,
    dimensions,
    metrics: METRICS,
    orderBy: dimensions.map((d) => `+${d}`),
    limit: LIMIT,
  };
}

const snake = (name) => name.toLowerCase();

/** ReportResult を行にする。headers が頼んだ列と違う・切れている（totalMatchedRows が多い）なら投げる */
export function toRows(result, dimensions, label) {
  const names = (result.headers ?? []).map((h) => h.name);
  const want = [...dimensions, ...METRICS];
  if (JSON.stringify(names) !== JSON.stringify(want))
    throw new Error(`AdSense ${label}: 列が頼んだ物と違う（${names.join(",")}）`);
  const rows = result.rows ?? [];
  if (Number(result.totalMatchedRows ?? rows.length) > rows.length)
    throw new Error(`AdSense ${label}: ${result.totalMatchedRows} 行のうち ${rows.length} 行しか返らない`);
  return rows.map((r) =>
    Object.fromEntries(
      want.map((name, i) => {
        const v = r.cells?.[i]?.value ?? null;
        return [snake(name), i < dimensions.length ? v : v === null ? null : Number(v)];
      }),
    ),
  );
}

async function call(label, fn) {
  try {
    return (await fn()).data;
  } catch (e) {
    const status = e.response?.status ?? e.code ?? "unknown";
    const hint = String(e.message).includes("invalid_grant")
      ? "（refresh token の失効・取り消し。同意画面が「テスト中」なら7日で切れる。adsense-oauth-consent.js --force を回し直す）"
      : Number(status) === 403
        ? "（GCP のプロジェクトで AdSense Management API が有効か、同意した Google アカウントが AdSense の持ち主かを確かめる）"
        : "";
    throw new Error(`AdSense ${label}: API ${status}: ${e.message}${hint}`);
  }
}

/** Account（name・timeZone）。設定に無ければ accounts.list がちょうど1件のときだけ使う */
export async function resolveAccount(adsense, configured) {
  let account;
  if (configured) {
    const name = configured.startsWith("accounts/") ? configured : `accounts/${configured}`;
    account = await call("accounts.get", () => adsense.accounts.get({ name }));
  } else {
    const list = (await call("accounts.list", () => adsense.accounts.list({}))).accounts ?? [];
    if (list.length !== 1) throw new Error(`AdSense: アカウントが ${list.length} 件。設定の adsense.account で選ぶ`);
    [account] = list;
  }
  if (!account?.name || !account.timeZone?.id) throw new Error("AdSense: アカウントの name・timeZone が返らない");
  return account;
}

/** サイト全体（DATE）と広告ユニット別（DATE×AD_UNIT）。1つでも落ちたら投げる（全部取れたときだけ書く） */
export async function collectAdsense(adsense, cfg, now) {
  const { name: account, timeZone } = await resolveAccount(adsense, cfg.account);
  const timezone = timeZone.id;
  const range = adsenseRange(now, { timezone, days: cfg.days ?? 60 });
  const site = await call("DATE", () => adsense.accounts.reports.generate(reportParams(account, range, ["DATE"])));
  const unit = await call("DATE×AD_UNIT", () => adsense.accounts.reports.generate(reportParams(account, range, UNIT_DIMS)));
  const currency = (site.headers ?? []).find((h) => h.currencyCode)?.currencyCode ?? null;
  const meta = {
    ...range,
    days: cfg.days ?? 60,
    collected_at: now.toISOString(),
    account,
    timezone,
    currency,
    warnings: [...(site.warnings ?? []), ...(unit.warnings ?? [])],
  };
  return { meta, site_rows: toRows(site, ["DATE"], "DATE"), ad_unit_rows: toRows(unit, UNIT_DIMS, "DATE×AD_UNIT") };
}

/**
 * 日×広告の形式の行。collectAdsense とは別の呼びにして、落ちても既存の2つを巻き込まない。
 * 落ちたら rows は null・理由は warning（呼び出し側が meta.warnings に足す）。
 * 出典: https://developers.google.com/adsense/management/reference/rest/v2/Dimension（AD_FORMAT_CODE・AD_PLACEMENT_CODE）
 */
export async function collectAdFormatRows(adsense, { account, from, to }) {
  try {
    const res = await call("DATE×AD_FORMAT×AD_PLACEMENT", () =>
      adsense.accounts.reports.generate(reportParams(account, { from, to }, FORMAT_DIMS)));
    return { rows: toRows(res, FORMAT_DIMS, "DATE×AD_FORMAT×AD_PLACEMENT"), warnings: res.warnings ?? [] };
  } catch (e) {
    return { rows: null, warnings: [`ad_format_rows を取れなかった: ${e.message}`] };
  }
}

/** 取って outDir/adsense_daily.json に書く（全部取れたときだけ。ログは件数だけで売上・RPM を出さない） */
export async function writeAdsenseDaily(cfg, outDir, now) {
  const client = await adsenseClient(cfg);
  const data = await collectAdsense(client, cfg, now);
  const fmt = await collectAdFormatRows(client, data.meta);
  data.ad_format_rows = fmt.rows;
  data.meta.warnings = [...data.meta.warnings, ...fmt.warnings];
  fs.writeFileSync(path.join(outDir, "adsense_daily.json"), `${JSON.stringify(data, null, 2)}\n`);
  return `AdSense ${data.meta.from}〜${data.meta.to} 全体 ${data.site_rows.length} 行・広告ユニット別 ${data.ad_unit_rows.length} 行・形式別 ${data.ad_format_rows?.length ?? "取得失敗"} 行`;
}

/** 設定のクライアント（Desktop 型の JSON）と refresh token のファイルから OAuth2 の client（値は出力しない） */
export async function adsenseClient(cfg) {
  for (const key of ["clientFile", "tokenFile"])
    if (!cfg[key]) throw new Error(`設定の adsense.${key} が無い`);
  const { google } = await import("googleapis");
  const c = JSON.parse(fs.readFileSync(cfg.clientFile, "utf8"));
  const { installed } = c;
  if (!installed?.client_id) throw new Error("adsense.clientFile が Desktop app 型の OAuth クライアントの JSON でない（installed が無い）");
  const { refresh_token } = JSON.parse(fs.readFileSync(cfg.tokenFile, "utf8"));
  if (!refresh_token) throw new Error("adsense.tokenFile に refresh_token が無い（adsense-oauth-consent.js を回す）");
  const auth = new google.auth.OAuth2(installed.client_id, installed.client_secret);
  auth.setCredentials({ refresh_token });
  return google.adsense({ version: "v2", auth });
}
