/**
 * 徳山・三国の公式サイトの出走表のページ（/modules/yosou/）の選手コメントと印のパーサー（純関数。取得・DB に触れない）
 *
 * 目的: 選手コメントの効き目の検証（docs/design/comment-ashi-rank の段4）を蒲郡から2場へ広げる材料。
 *
 * データの形（2026-12-08 のライブのページで確認）:
 *   - 徳山 `/modules/yosou/syussou.php?day=YYYYMMDD&race=R&if=1`: 艇ごとに 3行。`col2 waku`＝枠、`com-toban`＝級/登番、
 *     `col8` の `motor_no=`＝モーター番号、`col10 comment`＝選手コメント、`col11`・`col11-2`・`col11-3`＝モーター評価の
 *     出足・伸足・回足（画像 ico-mark-0N。凡例「モーター評価は◎,○,△の順」→ 01◎・02○・03△。画像なし＝印なし）。
 *     `col1 icon_mark` は予想の印（凡例「◎,○,▲,△の順」）で、モーター評価ではない
 *   - 三国 `/modules/yosou/group-syussou.php?day=YYYYMMDD&race=R&if=1`: 艇ごとに `<tbody>`。`col10` の頭の文＝選手コメント
 *     （注記「前日に取材した内容」）、その中の `comment_history` に日付つきの履歴。`col1 icon_mark` の icon_N＝評価
 *     （注記「◎、〇、△、×、空欄の順」「前日夜に作成」→ 1◎・2〇・3△・4×）
 *
 * 想定外（艇が6でない・登番が読めない・知らない画像）は anomalies に残し status = "unrecognized"（黙って一部を返さない）。
 */

export const VENUE_YOSOU_PARSER_VERSION = "venue-yosou-page/v1";

export const VENUE_YOSOU_STATUSES = Object.freeze({ ok: "ok", noData: "no_data", unrecognized: "unrecognized" });

const TOKUYAMA_MOTOR_MARK = Object.freeze({ "01": "◎", "02": "○", "03": "△" });
const MIKUNI_EVAL_MARK = Object.freeze({ 1: "◎", 2: "〇", 3: "△", 4: "×" });

const decode = (s) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** 艇の塊（`col1 icon_mark` の td から次の艇の同じ td の前まで）に分ける */
function boatBlocks(html, anomalies) {
  const starts = [...html.matchAll(/<td class='col1 icon_mark/g)].map((m) => m.index);
  return starts.map((s, i) => {
    const body = html.slice(s, i + 1 < starts.length ? starts[i + 1] : html.length);
    const waku = /<td class='col2 waku[^']*'[^>]*>\s*(\d)\s*<\/td>/.exec(body);
    if (!waku) anomalies.push(`${i + 1}番目の塊に枠が無い`);
    return { boat: waku ? Number(waku[1]) : null, body };
  });
}

function readToban(body) {
  const m = /<li class='com-toban'>(?:<span[^>]*>)?(A1|A2|B1|B2)(?:<\/span>)?\/(\d{4})<\/li>/.exec(body);
  return m ? { grade: m[1], racerId: m[2] } : null;
}

function finish(boats, anomalies) {
  if (boats.length !== 6) anomalies.push(`艇の数が6でない: ${boats.length}`);
  const status = anomalies.length ? VENUE_YOSOU_STATUSES.unrecognized : VENUE_YOSOU_STATUSES.ok;
  return { status, boats, anomalies };
}

const hasTable = (html) => /class='col2 waku/.test(html);

/** 徳山の出走表のページ */
export function parseTokuyamaSyussou(html) {
  if (!hasTable(html)) return { status: VENUE_YOSOU_STATUSES.noData, boats: [], anomalies: [] };
  const anomalies = [];
  const boats = boatBlocks(html, anomalies).map(({ boat, body }) => {
    const toban = readToban(body);
    if (!toban) anomalies.push(`${boat}号艇の登番が読めない`);
    const comment = /<td class='col10 comment'[^>]*>([\s\S]*?)<\/td>/.exec(body);
    const mark = (cls) => {
      const m = new RegExp(`<td class='${cls}'>[^<]*(?:<img src="[^"]*ico-mark-(\\d\\d)\\.png">)?`).exec(body);
      if (!m) {
        anomalies.push(`${boat}号艇の ${cls} が無い`);
        return null;
      }
      if (m[1] === undefined) return null;
      if (!TOKUYAMA_MOTOR_MARK[m[1]]) anomalies.push(`${boat}号艇の ${cls} に知らない印 ${m[1]}`);
      return TOKUYAMA_MOTOR_MARK[m[1]] ?? null;
    };
    const motor = /motor_no=(\d+)/.exec(body);
    return {
      boat,
      racerId: toban?.racerId ?? null,
      grade: toban?.grade ?? null,
      motorNumber: motor ? Number(motor[1]) : null,
      comment: comment ? decode(comment[1]) : "",
      marks: { start: mark("col11"), stretch: mark("col11-2"), turn: mark("col11-3") },
    };
  });
  return finish(boats, anomalies);
}

/** 三国の出走表（group-syussou）のページ */
export function parseMikuniGroupSyussou(html) {
  if (!hasTable(html)) return { status: VENUE_YOSOU_STATUSES.noData, boats: [], anomalies: [] };
  const anomalies = [];
  const boats = boatBlocks(html, anomalies).map(({ boat, body }) => {
    const toban = readToban(body);
    if (!toban) anomalies.push(`${boat}号艇の登番が読めない`);
    const evalImg = /<td class='col1 icon_mark[^']*'[^>]*>\s*(?:<img src="[^"]*icon_(\d+)\.png">)?/.exec(body);
    const evalNo = evalImg?.[1];
    if (evalNo !== undefined && !MIKUNI_EVAL_MARK[evalNo]) anomalies.push(`${boat}号艇の評価に知らない印 ${evalNo}`);
    const cell = /<td class='col10'[^>]*>([\s\S]*?)(?:<div class='comment_history'>|<\/td>)/.exec(body);
    const history = [...body.matchAll(/<th class='col1'>(\d{4})\/(\d{2})\/(\d{2})<\/th>\s*<td class='col2'\s*><p>([\s\S]*?)<\/p>/g)].map(
      (h) => ({ date: `${h[1]}-${h[2]}-${h[3]}`, text: decode(h[4]) }),
    );
    return {
      boat,
      racerId: toban?.racerId ?? null,
      grade: toban?.grade ?? null,
      evaluation: evalNo !== undefined ? (MIKUNI_EVAL_MARK[evalNo] ?? null) : null,
      comment: cell ? decode(cell[1]) : "",
      history,
    };
  });
  return finish(boats, anomalies);
}
