// 毎朝の X 投稿の画像の HTML（型1 早見表・型2 昨日の答え合わせ）を作る純関数。設計: docs/design/morning-post-rebuild/（#5320）。
// 値は引数で受け、HTML 文字列を返すだけ（DB・時計・外部の読み込みなし）。幅 1080px。Chromium に setContent で渡して撮る。
// 見出しと要の数字は上の 1350px に収める（要の数字の要素には data-key を付ける）。

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
const num = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);
const boat = (n) => (num(n) >= 1 && num(n) <= 6 ? num(n) : 0);
const bt = (n) => `<span class="bt bt${boat(n)}">${boat(n)}</span>`;
const NOTE = "AI予想は結果を保証するものではありません";
const LEVELS = ["low", "mid", "high"];
const RNOS = Array.from({ length: 12 }, (_, i) => i + 1);

const CSS = `*{box-sizing:border-box;margin:0}
body{width:1080px;background:#f6f1e6;font-family:-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;color:#0f172a;padding:34px 28px 26px}
h1{font-size:38px;line-height:1.25;font-weight:800}h1 em{font-style:normal;color:#c2410c}
.sub{font-size:19px;color:#475569;margin:10px 0 20px;line-height:1.45}
.bt{display:inline-flex;width:30px;height:30px;border-radius:6px;align-items:center;justify-content:center;font-weight:900;font-size:19px;flex:none}
.bt1{background:#fff;color:#111;border:2px solid #111}.bt2{background:#111;color:#fff}.bt3{background:#dc2626;color:#fff}.bt4{background:#2563eb;color:#fff}.bt5{background:#facc15;color:#111}.bt6{background:#16a34a;color:#fff}
.ft{display:flex;justify-content:space-between;align-items:flex-end;margin-top:22px;padding-top:16px;border-top:2px solid #e0d8c4}
.nm{font-size:30px;font-weight:900;color:#0369a1}.nm small{font-size:21px;font-weight:700;color:#475569;margin-left:10px}
.ds{font-size:17px;color:#64748b}`;

const footer = (note) =>
  `<div class=ft><div class=nm>龍神レーダー<small>boat-ai.jp</small></div><div class=ds>${esc(note)}</div></div>`;
const page = (css, body) =>
  `<!doctype html><html lang="ja"><meta charset=utf-8><style>${CSS}${css}</style>${body}</html>`;

const SHEET_CSS = `.g{display:grid;grid-template-columns:96px repeat(12,1fr);gap:4px}
.c{height:68px;border-radius:7px;display:flex;flex-direction:column;align-items:center;justify-content:center;position:relative;line-height:1.05}
.vh{height:68px;font-weight:800;font-size:21px;justify-content:center;align-items:flex-start;padding-left:2px}
.rh{height:34px;font-weight:800;font-size:19px;color:#475569}
.c b{font-size:25px;font-weight:500;color:#64748b}.c b i{font-style:normal;font-size:15px}
.c s{text-decoration:none;font-size:16px;color:#64748b;margin-top:4px}
.high{background:#c2410c}.high b{font-weight:900;color:#fff;font-size:27px}.high s{color:#ffe4d3}
.mid{background:#fde4cf}.mid b{color:#7c3a12;font-weight:600}.mid s{color:#8a5a3a}
.low{background:#fbf9f3;border:2px solid #cfc6ad}
.b{position:absolute;top:-8px;right:-7px;width:30px;height:30px;border-radius:50%;background:#0369a1;color:#fff;font-size:19px;font-weight:900;display:flex;align-items:center;justify-content:center;border:2px solid #f6f1e6;z-index:2}
.lg{display:flex;gap:26px;align-items:center;margin-top:22px;font-size:20px;flex-wrap:wrap}
.sw{display:inline-block;width:26px;height:20px;border-radius:5px;vertical-align:-3px;margin-right:8px}
.lg .b{position:static;display:inline-flex;margin-right:8px;vertical-align:-5px}`;

/**
 * 型1 早見表。
 * @typedef {{ rno: number, start: string, pct: number, level: "low"|"mid"|"high", alertBoat: 5|6|null }} SheetCell
 *   rno=レース番号（1〜12）、start=締切 "HH:MM"、pct=1号艇が1着を逃した割合（%）、alertBoat=5・6号艇アラートの艇番
 * @typedef {{ name: string, cells: SheetCell[] }} SheetVenue  name=会場名（呼び出し側が渡す）
 * @typedef {{ date: string, weekday: string, racesTotal: number, highCount: number, venues: SheetVenue[] }} SheetView
 *   date="12/21"、weekday="月"、racesTotal=今日のレース数、highCount=level が high のレース数
 * @param {SheetView} view
 * @returns {string} HTML 文字列
 */
export function sheetHtml(view) {
  const head =
    `<div class="c vh" style="height:34px"></div>` +
    RNOS.map((n) => `<div class="c rh" style="height:34px">${n}R</div>`).join("");
  const body = view.venues
    .map((v) => {
      const cells = RNOS.map((n) => {
        const x = v.cells.find((c) => num(c.rno) === n);
        if (!x) return `<div class="c low"></div>`;
        const lv = LEVELS.includes(x.level) ? x.level : "low";
        const badge = boat(x.alertBoat) ? `<span class="b">${boat(x.alertBoat)}</span>` : "";
        return `<div class="c ${lv}">${badge}<b>${num(x.pct)}<i>%</i></b><s>${esc(x.start)}</s></div>`;
      }).join("");
      return `<div class="c vh">${esc(v.name)}</div>${cells}`;
    })
    .join("");
  return page(
    SHEET_CSS,
    `<h1>${esc(view.date)}（${esc(view.weekday)}）<em>1号艇が崩れやすい</em>レース 早見表</h1>
<div class=sub>勝率の差が同じくらいだった全国の過去のレースで、1号艇が1着を逃した割合（今日は${num(view.racesTotal)}R中<b data-key style="color:#c2410c">${num(view.highCount)}R</b>が崩れやすい）</div>
<div class=g>${head}${body}</div>
<div class=lg><span><i class=sw style="background:#c2410c"></i>崩れやすい（太字）</span><span><i class=sw style="background:#fde4cf"></i>中くらい</span><span><i class=sw style="background:#fbf9f3;border:1px solid #d9d2bd"></i>堅め</span><span><span class=b>5</span>5・6号艇アラートAI予想あり（数字は艇番）</span></div>
${footer(`${NOTE}。マス下の時刻は締切`)}`,
  );
}

const ANSWER_CSS = `.h2{font-size:25px;font-weight:800;margin:6px 0 12px}.h2 b{color:#c2410c;font-size:30px}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:0 26px}.col{display:flex;flex-direction:column;gap:5px}
.ar{display:flex;align-items:center;gap:10px;height:46px;background:#fbf9f3;border:1px solid #e6e0d0;border-radius:8px;padding:0 10px}
.rc{width:100px;font-weight:800;font-size:20px}.pn{flex:1;font-size:20px;font-weight:600}.pn small{font-size:15px;color:#64748b;margin-left:6px;font-weight:700}
.fp{width:74px;height:32px;border-radius:16px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:19px}
.fp.ok{background:#0369a1;color:#fff}.fp.ng{background:#fff;color:#0369a1;border:2px solid #0369a1}
.sep{height:2px;background:#e0d8c4;margin:20px 0 14px}
.gg{display:grid;grid-template-columns:76px repeat(12,1fr);gap:3px}.gh{font-size:17px;font-weight:800;color:#475569;text-align:center}
.gv{font-size:18px;font-weight:800;display:flex;align-items:center}
.gc{height:50px;border-radius:6px;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1}
.gc s{text-decoration:none;font-size:15px;font-weight:600}.gc b{font-size:20px;font-weight:800}
.none{background:#fbf9f3;border:1px solid #e6e0d0}.w{background:#fde4cf;color:#7c3a12;border:2px solid #c2410c}.m{background:#e8833a;color:#fff}.k{background:#8f2a08;color:#fff}
.ex{background:#fff;color:#94a3b8;border:1px dashed #94a3b8}.ex b{font-size:16px}
.lg{display:flex;gap:18px;margin-top:12px;font-size:17px;flex-wrap:wrap;color:#334155}.sw{display:inline-block;width:22px;height:16px;border-radius:4px;vertical-align:-2px;margin-right:6px}`;

const inTop3 = (p) => p !== null && p !== undefined && p >= 1 && p <= 3;

/**
 * 型2 昨日の答え合わせ。
 * @typedef {{ name: string, rno: number, boat: 5|6, player: string, grade: string, place: number|null }} AnswerAlert
 *   name=会場名、place=その艇の着順（着なしは null）。返還のあったレースは呼び出し側が除いて渡す
 * @typedef {{ rno: number, pct: number, place: number|null, remark?: string, refunded?: boolean }} AnswerCell
 *   pct=朝に出ていた割合（%）、place=1号艇の着順（着なしは null、remark は着なしの理由）、refunded=返還あり（件数から除く）
 * @typedef {{ name: string, cells: AnswerCell[] }} AnswerVenue  「崩れやすい」と出たレースがある会場だけ
 * @typedef {{ date: string, weekday: string, alerts: AnswerAlert[], venues: AnswerVenue[] }} AnswerView
 *   date="12/20"、weekday="日"。件数（件中・レース中・完飛び・内訳）は view から求め直す
 * @param {AnswerView} view
 * @returns {string} HTML 文字列
 */
export function answerHtml(view) {
  const hit = view.alerts.filter((a) => inTop3(a.place)).length;
  const row = (a) => {
    const label = a.place === null ? "着外" : `${num(a.place)}着`;
    return `<div class=ar><span class=rc>${esc(a.name)}${num(a.rno)}R</span>${bt(a.boat)}<span class=pn>${esc(a.player)}<small>${esc(a.grade)}</small></span><span class="fp ${inTop3(a.place) ? "ok" : "ng"}">${label}</span></div>`;
  };
  const half = Math.ceil(view.alerts.length / 2);
  const col = (xs) => `<div class=col>${xs.map(row).join("")}</div>`;

  let total = 0;
  let missed = 0;
  let refunded = 0;
  const cnt = { 1: 0, 2: 0, 3: 0, low: 0 };
  const cell = (x) => {
    if (x.refunded) {
      refunded++;
      return `<div class="gc ex"><s>${num(x.pct)}%</s><b>返</b></div>`;
    }
    total++;
    const p = x.place;
    const none = p === null || p === undefined;
    if (!none && p === 1) cnt[1]++;
    else {
      missed++;
      if (inTop3(p)) cnt[p]++;
      else cnt.low++;
    }
    const cls = none || p > 3 ? "k" : p === 1 ? "w" : "m";
    const txt = none ? x.remark || "着なし" : `${num(p)}着`;
    return `<div class="gc ${cls}"><s>${num(x.pct)}%</s><b>${esc(txt)}</b></div>`;
  };
  const grid = view.venues
    .map((v) => {
      const cells = RNOS.map((n) => {
        const x = v.cells.find((c) => num(c.rno) === n);
        return x ? cell(x) : `<div class="gc none"></div>`;
      }).join("");
      return `<div class=gv>${esc(v.name)}</div>${cells}`;
    })
    .join("");
  const head = `<div class=gh></div>${RNOS.map((n) => `<div class=gh>${n}R</div>`).join("")}`;
  return page(
    ANSWER_CSS,
    `<h1>${esc(view.date)}（${esc(view.weekday)}）の<em>答え合わせ</em></h1>
<div class=sub>昨日の朝に出した龍神の見立てが、実際のレースでどうだったか。外れた行も同じ大きさで並べる</div>
<div class=h2>5・6号艇アラートAI予想&emsp;<b data-key>${view.alerts.length}件中${hit}件</b>が3着以内</div>
<div class=cols>${col(view.alerts.slice(0, half))}${col(view.alerts.slice(half))}</div>
<div class=sep></div>
<div class=h2>「1号艇が崩れやすい」と出たレース&emsp;結果の出た<b data-key>${total}レース中${missed}レース</b>で1号艇が1着を逃した（うち<b>完飛び${cnt.low}レース</b>）</div>
<div class=sub style="margin:0 0 12px">内訳: 2着 ${cnt[2]}・3着 ${cnt[3]}・4着以下 ${cnt.low}（逃げ切り ${cnt[1]}）。マスの上の%は朝に出ていた割合、下は1号艇の着順</div>
<div class=gg>${head}${grid}</div>
<div class=lg><span><i class=sw style="background:#fde4cf;border:2px solid #c2410c"></i>1着（逃げ切り）</span><span><i class=sw style="background:#e8833a"></i>2〜3着（1着は逃したが3着以内）</span><span><i class=sw style="background:#8f2a08"></i>4着以下＝完飛び（1号艇が3着以内に入らなかった）</span><span>空白＝崩れやすいと出ていないレース</span>${refunded ? `<span>破線「返」＝返還のため除いています（${refunded}）</span>` : ""}</div>
${footer(NOTE)}`,
  );
}
