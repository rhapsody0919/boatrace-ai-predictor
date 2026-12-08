/**
 * 蒲郡の公式サイトの「全選手コメント＆モーター評価」のデータ JS のパーサー（純関数。取得・DB に触れない）
 *
 * 目的: 選手コメントの気配の順位（段1 の棚卸し 2026-12-08、窓口の判断 12/8 で蒲郡を先に）の材料として、
 * 選手ごとのコメントと、モーターごとのパワー・出足・伸び・回り足の印を取り出す。
 *
 * データの形（2026-12-08 に実物で確認。2025-12-01・2026-09-01・12-07・12-08 の4日）:
 *   - URL: /asp/gamagori/kyogi/kyogihtml/js/comment{YYYYMMDD}07.js と motor{YYYYMMDD}07.js。開催の無い日は 404 の HTML
 *   - comment: 関数3つ。funcBeforeComment(登番)＝前日のコメント（無い日がある）、funcToDayComment(登番)＝当日のコメント、
 *     funcToDayNewComment(登番, 順番1〜4, レース番号, type)＝当日の新しいコメント（type 1＝文、2＝書き手の印
 *     （1＝記者 comment_kisya.png、2＝JLC comment_JLC.png。ページの描画の JS で確認）、3＝何R の後か（0＝無し））
 *   - motor: funcSujo(モーター番号 2桁)＝パワー（"1"〜"10"、"新"）、funcHyoka(2桁)＝3桁（出足・伸び・回り足の順、
 *     ページの表の見出しの順で確認）。各桁 0＝印なし・1＝◎・2＝○・3＝△・4＝●・5＝×（ページの描画の JS で確認）
 *
 * JS は実行しない（他者の JS を eval しない）。if の連なりを行ごとに読む。想定外の値・関数の欠けは anomalies に残し
 * status = "unrecognized" にする（黙って一部だけを返さない）。コメントの文の解釈（気配の順位）はここでしない。
 */

export const GAMAGORI_PARSER_VERSION = "gamagori-comment-js/v1";

export const GAMAGORI_STATUSES = Object.freeze({
  ok: "ok",
  /** 404 の HTML（開催の無い日） */
  noData: "no_data",
  unrecognized: "unrecognized",
});

const AUTHOR = Object.freeze({ 1: "reporter", 2: "jlc" });
const MARK = Object.freeze({ 0: null, 1: "◎", 2: "○", 3: "△", 4: "●", 5: "×" });
const BASE = "https://www.gamagori-kyotei.com/asp/gamagori/kyogi/kyogihtml/js";

/** 日付（YYYY-MM-DD）から、コメントとモーターの JS の URL を作る */
export function buildGamagoriJsUrls(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date));
  if (!m) throw new Error(`日付の形式が不正です（YYYY-MM-DD）: ${String(date)}`);
  const ymd = `${m[1]}${m[2]}${m[3]}`;
  return {
    comment: `${BASE}/comment${ymd}07.js`,
    motor: `${BASE}/motor${ymd}07.js`,
  };
}

const isHtml = (text) => /^\s*<(!DOCTYPE|html)/i.test(text);

/** JS の単引用符の文字列の中身を戻す */
const unquote = (s) => s.replace(/\\(.)/g, "$1");

/** 関数の名から次の関数の頭までの本文（無ければ null） */
function functionBody(text, name) {
  const start = text.search(new RegExp(`function\\s+${name}\\s*\\(`));
  if (start < 0) return null;
  const rest = text.slice(start + 1);
  const next = rest.search(/\nfunction\s+\w+\s*\(/);
  return next < 0 ? rest : rest.slice(0, next);
}

/** 登番 → 文 の表（funcBeforeComment・funcToDayComment）。空の文は落とす */
function readSimpleComments(body) {
  const re = /strTouban === '(\d{4})'\s*\)\s*\{\s*strComment = '((?:[^'\\]|\\.)*)';/g;
  return [...body.matchAll(re)]
    .map(([, racerId, raw]) => ({ racerId, text: unquote(raw).trim() }))
    .filter((c) => c.text !== "");
}

const FIELD_BY_TYPE = { 1: "text", 2: "author", 3: "race" };

/** 1行の if の条件（登番・順番・type）を今の状態に重ねる */
function advanceState(state, line) {
  const touban = /strTouban === '(\d{4})'/.exec(line);
  const ord = /strOrder === '(\d)'/.exec(line);
  const ty = /strType === '(\d)'/.exec(line);
  return {
    racerId: touban ? touban[1] : state.racerId,
    order: ord ? Number(ord[1]) : state.order,
    type: ty ? ty[1] : state.type,
  };
}

/** funcToDayNewComment の if の連なりを行ごとに読み、登番×順番の文・書き手・何R の枠を組む */
function collectNewCommentCells(body) {
  const cells = new Map();
  let state = { racerId: null, order: null, type: null };
  for (const line of body.split("\n")) {
    state = advanceState(state, line);
    const value = /strComment = '((?:[^'\\]|\\.)*)';/.exec(line);
    const { racerId, order, type } = state;
    // type の if と文の代入は別の行。代入を読んだら type を戻し、else の枝の空の代入を拾わない
    if (!value || type === null || racerId === null || order === null) continue;
    const key = `${racerId}/${order}`;
    const cell = cells.get(key) ?? { racerId, order, text: "", author: "", race: "" };
    cell[FIELD_BY_TYPE[type]] = unquote(value[1]).trim();
    cells.set(key, cell);
    state = { ...state, type: null };
  }
  return [...cells.values()];
}

/** 1枠を出す形にし、未知の書き手の印・範囲の外の何R を anomalies に積む */
function toNewComment(c, anomalies) {
  const author = c.author === "" ? null : AUTHOR[c.author];
  if (author === undefined) anomalies.push(`書き手の印が未知: ${c.racerId}/${c.order} = ${c.author}`);
  const race = Number(c.race);
  if (!Number.isInteger(race) || race < 0 || race > 12)
    anomalies.push(`何R が不正: ${c.racerId}/${c.order} = ${c.race}`);
  return { racerId: c.racerId, order: c.order, text: c.text, author: author ?? null, afterRace: race > 0 ? race : null };
}

/** 当日の新しいコメント（文の無い枠は落とす） */
function readNewComments(body, anomalies) {
  return collectNewCommentCells(body)
    .filter((c) => c.text !== "")
    .map((c) => toNewComment(c, anomalies));
}

/** コメントの JS を読む */
export function parseGamagoriCommentJs(text) {
  if (isHtml(text)) return { status: GAMAGORI_STATUSES.noData, before: [], today: [], todayNew: [], anomalies: [] };
  const anomalies = [];
  const bodies = Object.fromEntries(
    ["funcBeforeComment", "funcToDayComment", "funcToDayNewComment"].map((n) => [n, functionBody(text, n)]),
  );
  // 前日のコメントの関数は無い日がある（2025-12-01）。当日の2つは必須
  for (const name of ["funcToDayComment", "funcToDayNewComment"])
    if (bodies[name] === null) anomalies.push(`関数が無い: ${name}`);
  const result = {
    before: bodies.funcBeforeComment ? readSimpleComments(bodies.funcBeforeComment) : [],
    today: bodies.funcToDayComment ? readSimpleComments(bodies.funcToDayComment) : [],
    todayNew: bodies.funcToDayNewComment ? readNewComments(bodies.funcToDayNewComment, anomalies) : [],
  };
  const status = anomalies.length > 0 ? GAMAGORI_STATUSES.unrecognized : GAMAGORI_STATUSES.ok;
  return { status, ...result, anomalies };
}

/** モーター番号 → 値（funcSujo・funcHyoka の `strMotor === "NN"){ strX = "V"`） */
function readMotorValues(body, varName) {
  const re = new RegExp(`strMotor === "(\\d+)"\\s*\\)\\s*\\{\\s*${varName} = "([^"]*)"`, "g");
  return [...body.matchAll(re)].map(([, motor, value]) => ({ motorNumber: Number(motor), value }));
}

/** モーターの JS を読む */
export function parseGamagoriMotorJs(text) {
  if (isHtml(text)) return { status: GAMAGORI_STATUSES.noData, motors: [], anomalies: [] };
  const anomalies = [];
  const sujo = functionBody(text, "funcSujo");
  const hyoka = functionBody(text, "funcHyoka");
  if (sujo === null) anomalies.push("関数が無い: funcSujo");
  if (hyoka === null) anomalies.push("関数が無い: funcHyoka");
  const motors = new Map();
  const motor = (n) => motors.get(n) ?? motors.set(n, { motorNumber: n, power: null, isNew: false, marks: null }).get(n);
  for (const { motorNumber, value } of sujo ? readMotorValues(sujo, "strSujo") : []) {
    const m = motor(motorNumber);
    if (value === "新") m.isNew = true;
    else if (/^(10|[1-9])$/.test(value)) m.power = Number(value);
    else anomalies.push(`パワーが未知: ${motorNumber} = ${value}`);
  }
  for (const { motorNumber, value } of hyoka ? readMotorValues(hyoka, "strHyoka") : []) {
    if (!/^[0-5]{3}$/.test(value)) {
      anomalies.push(`評価が未知: ${motorNumber} = ${value}`);
      continue;
    }
    const [start, stretch, turn] = [...value].map((d) => MARK[d]);
    motor(motorNumber).marks = value === "000" ? null : { start, stretch, turn };
  }
  const list = [...motors.values()].sort((a, b) => a.motorNumber - b.motorNumber);
  const status = anomalies.length > 0 ? GAMAGORI_STATUSES.unrecognized : GAMAGORI_STATUSES.ok;
  return { status, motors: list, anomalies };
}
