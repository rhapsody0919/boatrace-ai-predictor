/**
 * BOA-271 Storage の版の扱いの規則（純粋関数）。storage.js が使い、
 * scripts/maintenance/verify-analogy-storage.js が固定データで検証する。
 */

/** 版のフォルダ名（YYYY-MM-DD で始まるもの）だけを新しい順に */
const datedVersions = (names) =>
  names
    .filter((n) => /^\d{4}-\d{2}-\d{2}/.test(n))
    .sort()
    .reverse();

/**
 * 消してよい版。新しい順に keep 個と、表示中の版（is_active）と、守る版（参照版など）は残す。
 * 書き込み（db.py）が何週か続けて失敗しても、表示中の版のモデルを消さない
 * （消すと次の週の品質ゲートで比べられず、学習が止まる）。参照版は品質ゲートの比較の相手なので消さない
 */
export function versionsToPrune(
  names,
  activeVersion,
  keep,
  protectedVersions = [],
) {
  return datedVersions(names)
    .slice(keep)
    .filter((v) => v !== activeVersion && !protectedVersions.includes(v));
}

/**
 * 今回の版をアップロードしてよいか。表示中の版と同じ名前なら上書きしない
 * （同じ日の再実行で表示中のモデルが入れ替わり、DB の寄与度と食い違うため）
 */
export function assertUploadable(version, activeVersion) {
  if (version === activeVersion) {
    throw new Error(
      `版 ${version} は表示中のため Storage のモデルを上書きしない（ANALOGY_MODEL_VERSION で別の版名にする）`,
    );
  }
}

/**
 * 長期データのキャッシュ（CSV、先頭行が列名）の列名が、今のコードの列と一致するか。
 * 列を変えてキャッシュの版を上げ忘れると、列がずれたまま黙って読まれるため
 */
export function assertCachedHeader(csv, expectedColumns, key) {
  const header = csv.slice(
    0,
    csv.indexOf("\n") === -1 ? csv.length : csv.indexOf("\n"),
  );
  if (header !== expectedColumns.join(",")) {
    throw new Error(
      `${key} の列が今のコードと違う（キャッシュ: ${header} / コード: ${expectedColumns.join(",")}）。KB_CACHE_VERSION を上げる`,
    );
  }
}

/**
 * Storage のダウンロードのエラーが「ファイルが無い」か。参照版に無くてよいファイル（この版で足したモデル）は
 * 無いときだけ飛ばし、通信・権限のエラーでは失敗させる（飛ばすと参照版との比較が黙って省かれる）
 */
export function isNotFound(error) {
  const status = String(error?.statusCode ?? error?.status ?? "");
  return status === "404" || /not found/i.test(error?.message ?? "");
}

/**
 * フォルダの一覧（storage.list の data）に、そのファイル名があるか。Supabase Storage は無いファイルの download を
 * 400（StorageUnknownError、message は "{}"）で返し isNotFound では見分けられないので、一覧で無いことを確かめる
 */
export function listingHas(entries, fileName) {
  if (!Array.isArray(entries))
    throw new Error("Storage の一覧が配列でない（一覧の取得に失敗）");
  return entries.some((e) => e?.name === fileName);
}

/**
 * Storage の download のエラーが「その物が無い」か。無いときだけ控えが無いと扱い、
 * それ以外（通信・5xx・時間切れ）は「無い」にしない。2026-11-30 の v16 の朝のバッチで、
 * 実在する source/v3/kb_venue_days/2025-10.csv.gz の読みの一時の失敗を「ありません」と出して落ちた
 */
export function isMissingObjectError(error) {
  if (!error) return false;
  const code = String(error.statusCode ?? "");
  if (code === "404" || error.status === 404) return true;
  return /not[\s_-]?found/i.test(String(error.message ?? ""));
}

/**
 * 控えの download が失敗したときの扱い。「無い」と見分けられれば控えなし（作り直す）、一覧で無いと確かめられても控えなし、
 * それ以外（一覧に有る・一覧をまだ見ていない）は読み直す。無いファイルの download は 400・message "{}"
 * （StorageUnknownError）で返り isMissingObjectError では見分けられない（2026-12-01、月が締まった 2026-10 の控えが
 * まだ無く、v16 の朝とイン崩れ注意度の夜が落ちた。#3857 の後戻り）
 * @param {unknown} error download のエラー
 * @param {boolean|undefined} listed 一覧にそのファイルがあるか（まだ見ていなければ undefined）
 * @returns {"missing"|"retry"}
 */
export function cacheReadDecision(error, listed) {
  if (isMissingObjectError(error)) return "missing";
  if (listed === false) return "missing";
  return "retry";
}
