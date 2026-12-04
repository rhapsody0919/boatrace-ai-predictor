/**
 * boatrace.jp 得点率一覧ページ（pointrank）の共通パーサー
 *
 * SG・G1（通常の記念競走、予選勝ち上がり制）の実データでのみテーブルが
 * 描画されることを確認済み。一般戦・特別選抜競走（オールレディース・
 * マスターズ等）ではテーブル自体が存在せず「データはありません」と
 * 表示される（ADR-0053追記参照）。対象グレードを事前に決め打ちせず、
 * テーブルの有無で判定する。
 *
 * 節の前の日の hd ではテーブルが無く、ヘッダーとフッターのみのページ（<title>が「得点率一覧」でない）が返る。
 * 過去の日付の hd で開いても、その日の時点ではなく節の最新の表が返り、予選の後は「４日目１２R終了時点」で
 * 止まる（2026-11-02 尼崎SG で確認。2026-09-19 の「徳山G1 1〜3日目は表なし」は節の前の日の hd だった）。
 *
 * 減点の正確な発生条件・得点率が「-」になる条件は一次情報に明記が無く
 * 完全解明できていない。公式が計算済みの値をそのまま保存する方針のため、
 * 自社でこれらのルールを再現する必要は無い。
 *
 * 利用元: scripts/daily/scrape-point-rank.js
 */

/**
 * 得点率一覧テーブルをパースして選手ごとの行データ配列を返す
 *
 * @param {import('cheerio').CheerioAPI} $
 * @returns {Array<Object>|null} テーブルが存在しないページ（一般戦・特別選抜競走・
 *   節の1〜3日目等）は null。テーブルはあるが行を1件も解析できなかった場合は
 *   空配列（HTML構造変更の疑い。呼び出し側で null と区別して異常扱いにする）
 */
export function parsePointRankTable($) {
  const table = $("table").filter((_, t) =>
    $(t).find("th").text().includes("得点率"),
  );
  if (table.length === 0) return null;
  // 「早見（4日目）」の見出しが指す日目（BOA-784）。見出しに日目が無ければ null
  const nextSeriesDay = parseHayamiSeriesDay(
    table
      .find("th")
      .filter((_, th) => $(th).text().includes("早見"))
      .first()
      .text(),
  );

  const rows = [];
  // 1ページに表が複数ある節で、同じ選手が2つの表に出たら、残す行の優先（小さいほど先）。
  // racer_series_points のキー (venue_code, meet_start_date, racer_id) が1回の upsert に2つ入ると文ごと 21000 で落ち、
  // 同じ夜のほかの会場も書けない（グランプリは トライアル２nd・１st に6人、１st・シリーズ戦に6人が重なる。
  // 2026-12-04 に住之江 GP hd=20251220 の形を手元の PGlite で再現）。th は表ごとに同じなので、表の上の見出し
  // （div.title9 の span.title9_mainLabel）で見分ける。シリーズ戦でない表を先に、次にページの上の表（２nd ＞ １st ＞ シリーズ戦）。
  // 表が1枚の節は今までどおり（同じ表の中で重なったら最初の行）
  const priorityOf = new Map();
  table.each((i, t) => {
    const label = $(t).closest("div.table1").prevAll("div.title9").first().find("span.title9_mainLabel").text();
    priorityOf.set(t, (/シリーズ/u.test(label) ? 100 : 0) + i);
  });
  const keptPriority = new Map();
  table.find("tr.is-p10-0").each((_, tr) => {
    const tds = $(tr).find("td");
    if (tds.length < 11) return;

    const racerId = parseInt($(tds[1]).text().trim(), 10);
    if (isNaN(racerId)) return;
    const priority = priorityOf.get($(tr).closest("table").get(0)) ?? 0;
    if (keptPriority.has(racerId) && keptPriority.get(racerId) <= priority) return;
    if (keptPriority.has(racerId)) rows.splice(rows.findIndex((r) => r.racerId === racerId), 1);
    keptPriority.set(racerId, priority);

    const rankText = $(tds[0]).text().trim();
    const scoreRateText = $(tds[4]).text().trim();
    const totalPoints = parseInt($(tds[6]).text().trim(), 10);
    const penaltyPoints = parseInt($(tds[7]).text().trim(), 10);
    const remarks = $(tds[10]).text().trim();

    rows.push({
      rank: rankText === "-" ? null : parseInt(rankText, 10),
      racerId,
      playerName: $(tds[2]).text().trim() || null,
      grade: $(tds[3]).text().trim() || null,
      scoreRate: scoreRateText === "-" ? null : parseFloat(scoreRateText),
      // 着順の生文字列（1走ごとに1文字、未消化分は全角空白で埋められる）。
      // 空白を詰めると「何走目か」という位置情報を失うためそのまま保存する
      placements: $(tds[5]).text().trim() || null,
      totalPoints: isNaN(totalPoints) ? null : totalPoints,
      penaltyPoints: isNaN(penaltyPoints) ? null : penaltyPoints,
      remarks: remarks || null,
      // 早見: 翌日の1走目・2走目のレース番号（BOA-784）。空欄は null
      nextRace1: parseHayamiRaceNumber($, tds[8]),
      nextRace2: parseHayamiRaceNumber($, tds[9]),
      nextSeriesDay,
      // 空欄でないのに番号を読めないセルがあるか。書式が想定と違うことを取得の報告で知らせる
      nextRaceUnreadable: [tds[8], tds[9]].some(
        (td) =>
          $(td)
            .text()
            .replace(/[\s\u00A0]/gu, "") !== "" &&
          parseHayamiRaceNumber($, td) === null,
      ),
    });
  });

  return rows;
}

/** 全角の数字を半角にする */
function toHalfWidthDigits(text) {
  return String(text ?? "").replace(/[\uFF10-\uFF19]/gu, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 0xfee0),
  );
}

/**
 * 「早見」の見出しから日目を読む（「早見（４日目）」→ 4、BOA-784）。
 * 予選中の夜より前の取得（2026-09-19 の徳山G1）では見出しは「早見」だけで、日目は無い
 *
 * @param {string} text 見出しの文字列
 * @returns {number|null}
 */
export function parseHayamiSeriesDay(text) {
  const m = toHalfWidthDigits(text).match(/(\d{1,2})\s*日目/u);
  if (!m) return null;
  const day = Number(m[1]);
  return day >= 1 && day <= 9 ? day : null;
}

/**
 * ページの注記「４日目１２R終了時点」（2026-11-25 以降は「２日目終了時点」）から、表がどの時点の値か（節の日目・レース番号）を読む（BOA-1210）。
 * 過去の日付（hd）で開いても、その日の時点ではなく節の最新の表が返るため（2026-11-02、尼崎SG hd=20261027・
 * 20261029 がどちらも「４日目１２R終了時点」）、日ごとの写しはこの値で「その日の値か」を確かめてから書く。
 *
 * @param {import('cheerio').CheerioAPI} $
 * @returns {{seriesDay: number, raceNumber: number}|null} 注記が無い・読めないときは null
 */
export function parsePointRankAsOf($) {
  // 表の上の注記（<ul class="notes2"><li>…終了時点 ※当日の結果が…</li>）だけを見る。ページ全体から拾うと別の欄の文字に
  // 当たりうる。notes2 が無くなったら null（呼び出し側が SG/G1 なら失敗にして知らせる）
  const note = $("ul.notes2 li")
    .filter((_, li) => $(li).text().includes("終了時点"))
    .first()
    .text();
  const m = toHalfWidthDigits(note).match(
    /(初日|\d{1,2}\s*日目)\s*(?:(\d{1,2})\s*[RＲ])?\s*終了時点/u,
  );
  if (!m) return null;
  const seriesDay = m[1] === "初日" ? 1 : Number.parseInt(m[1], 10);
  // 2026-11-25 から公式の注記は「２日目終了時点」とレース番号を書かない（常滑SG、hd=20261124・20261125）。
  // 番号が無い書式は日の終わり（12R 後）として読む。日の途中の書式は未確認（as_of_race は NOT NULL 1〜12）
  const raceNumber = m[2] === undefined ? 12 : Number(m[2]);
  if (seriesDay < 1 || seriesDay > 9 || raceNumber < 1 || raceNumber > 12)
    return null;
  return { seriesDay, raceNumber };
}

/**
 * 「早見」の1セルからレース番号を読む（BOA-784）。
 *
 * 値の入ったページは予選中の夜にしか出ず、過去日のページは確定後の表（早見は空欄）に置き換わるため、
 * 実物のセルの書式は取得前に確かめられていない（issue の記録は「5R」「11R」）。「5R」「５Ｒ」「5」と、
 * 出走表へのリンク（`rno=5`）のどれでも読めるようにする。1〜12 以外・数字が無いものは null
 *
 * @param {import('cheerio').CheerioAPI} $
 * @param {import('domhandler').Element|undefined} td
 * @returns {number|null}
 */
export function parseHayamiRaceNumber($, td) {
  if (!td) return null;
  const cell = $(td);
  const text = toHalfWidthDigits(cell.text())
    .replace(/\s/gu, "")
    .replace(/\uFF32/gu, "R");
  const fromText = text.match(/^(\d{1,2})R?$/iu);
  const fromLink = (cell.find("a").attr("href") ?? "").match(
    /[?&]rno=(\d{1,2})/u,
  );
  const raw = fromText?.[1] ?? fromLink?.[1];
  if (!raw) return null;
  const n = Number(raw);
  return n >= 1 && n <= 12 ? n : null;
}
