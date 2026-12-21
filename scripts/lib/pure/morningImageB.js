// 毎朝の X 投稿の画像の HTML（型3 今日走る新人の全員・型4 優勝戦の6艇）を、値を受けて文字列で返す純関数。
// 設計 #5320（docs/design/morning-post-rebuild/plan.md §6）。撮るのは api/_lib/snsHeadless.js の screenshotHtml。
// 外部の読み込み（フォント・画像・URL）は入れない。値は全て HTML エスケープする。幅 1080px。
import { debutSpan } from "../../../src/pure/outerAlertRookieToday.js";

/**
 * @typedef {object} RookiesView 型3
 * @property {string} dateLabel 題の日付（例 "12/21（月）"）
 * @property {string} today 期間の基準の日（"YYYY-MM-DD"、JST）
 * @property {string} cheer 応援の一言（日ごとに回すのは呼ぶ側）
 * @property {Array<{name:string, grade:string, firstRunDate:string,
 *   races:Array<{boat:number, venue:string, raceNo:number, closeAt:string}>}>} rookies
 *   表示の順（デビューが新しい順）に並べて渡す。左の列の上から右の列へ。firstRunDate は記録にある最初の走の日
 */

/**
 * @typedef {object} FinalView 型4
 * @property {string} venue 会場名（例 "尼崎"）
 * @property {number} raceNo 優勝戦の R
 * @property {string} closeAt 締切（例 "16:03"）
 * @property {string} title 節の名。40字を超えると「…」で1行に収める（目安、根拠なし）
 * @property {string} dateLabel 日付（例 "12/21（月）"）。続けて「最終日」を出す
 * @property {Array<{boat:number, name:string, grade:string, p:number, meet:number[]}>} entries
 *   艇番の順。p はその艇の1着の見込み（0〜1）。meet は今節の着順（古い順）
 * @property {{pct:number, label:string}} caution イン崩れ注意度（%と段階の名）
 */

const ENTITY = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ENTITY[c]);

const TITLE_MAX = 40;
/** 節の名が長いとき「…」で TITLE_MAX 字に収める */
export const clipTitle = (t) =>
  [...t].length > TITLE_MAX ? `${[...t].slice(0, TITLE_MAX - 1).join("")}…` : t;

const CSS = `*{box-sizing:border-box;margin:0}
body{width:1080px;background:#f6f1e6;font-family:-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;color:#0f172a;padding:34px 28px 26px}
h1{font-size:38px;line-height:1.25;font-weight:800}h1 em{font-style:normal;color:#c2410c}
.sub{font-size:19px;color:#475569;margin:10px 0 20px;line-height:1.45}
.bt{display:inline-flex;width:30px;height:30px;border-radius:6px;align-items:center;justify-content:center;font-weight:900;font-size:19px;flex:none}
.bt1{background:#fff;color:#111;border:2px solid #111}.bt2{background:#111;color:#fff}.bt3{background:#dc2626;color:#fff}.bt4{background:#2563eb;color:#fff}.bt5{background:#facc15;color:#111}.bt6{background:#16a34a;color:#fff}
.ft{display:flex;justify-content:space-between;align-items:flex-end;margin-top:22px;padding-top:16px;border-top:2px solid #e0d8c4}
.nm{font-size:30px;font-weight:900;color:#0369a1}.nm small{font-size:21px;font-weight:700;color:#475569;margin-left:10px}
.ds{font-size:17px;color:#64748b}
.rw{background:#fbf9f3;border:1px solid #e6e0d0}
.pn small{color:#64748b}`;

const bt = (n) => `<span class="bt bt${Number(n)}">${esc(n)}</span>`;
const footer = (note) =>
  `<div class=ft><div class=nm>龍神レーダー<small>boat-ai.jp</small></div><div class=ds>${esc(note)}</div></div>`;
const page = (css, body) =>
  `<!doctype html><meta charset=utf-8><style>${CSS}\n${css}</style>\n${body}`;

const ROOKIES_CSS = `.cols{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}.col{display:flex;flex-direction:column;gap:6px}
.rw{border-radius:8px;padding:7px 12px;height:76px}
.l1{display:flex;justify-content:space-between;align-items:baseline}
.pn{font-size:24px;font-weight:800}.pn small{font-size:16px;margin-left:8px;font-weight:700}
.sp{font-size:19px;font-weight:700;color:#0369a1}
.chips{display:flex;gap:18px;margin-top:6px}.chip{display:flex;align-items:center;gap:6px;font-size:18px}.chip .bt{width:26px;height:26px;font-size:17px}
.rc{font-weight:800}.tm{color:#64748b;font-size:17px}
.cheer{margin-top:18px;background:#e0f2fe;border:2px solid #0369a1;border-radius:12px;padding:18px 22px;font-size:25px;font-weight:800;color:#0c4a6e;text-align:center;line-height:1.5}`;

/** 型3 今日走る新人の全員 @param {RookiesView} v */
export function rookiesHtml(v) {
  const item = (x) => {
    const chips = x.races
      .map(
        (r) =>
          `<span class=chip>${bt(r.boat)}<span class=rc>${esc(r.venue)}${esc(r.raceNo)}R</span><span class=tm>${esc(r.closeAt)}</span></span>`,
      )
      .join("");
    return `<div class=rw><div class=l1><span class=pn translate=no>${esc(x.name)}<small>${esc(x.grade)}</small></span><span class=sp>${esc(debutSpan(x.firstRunDate, v.today))}</span></div><div class=chips>${chips}</div></div>`;
  };
  const half = Math.ceil(v.rookies.length / 2);
  const col = (a) => `<div class=col>${a.map(item).join("")}</div>`;
  return page(
    ROOKIES_CSS,
    `<h1>${esc(v.dateLabel)}<em>今日走る新人 ${v.rookies.length}人</em></h1>
<div class=sub>デビューから2年以内の選手。デビューが新しい順（左の列の上から右の列へ）。右上はデビューからの期間</div>
<div class=cols>${col(v.rookies.slice(0, half))}${col(v.rookies.slice(half))}</div>
<div class=cheer>${esc(v.cheer)}</div>
${footer("デビューは記録にある最初の走の日。公式のデビュー日とは違うことがあります")}`,
  );
}

const FINAL_CSS = `.ev{font-size:21px;color:#475569;margin:8px 0 22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hd{display:flex;gap:14px;padding:0 16px;font-size:16px;font-weight:700;color:#64748b;margin-bottom:6px}
.rw{display:flex;align-items:center;gap:14px;height:86px;border-radius:10px;padding:0 16px;margin-bottom:8px}
.rw.fv{border:3px solid #0369a1;background:#f0f9ff}
.rw .bt{width:46px;height:46px;font-size:28px;border-radius:9px}
.pn{width:250px;font-size:29px;font-weight:800}.pn small{font-size:19px;margin-left:8px}
.bar{flex:1;height:26px;background:#ece6d6;border-radius:13px;overflow:hidden}.bar i{display:block;height:100%;background:#0ea5e9;border-radius:13px}
.fv .bar i{background:#0369a1}
.pc2{width:84px;text-align:right;font-size:36px;font-weight:900;color:#0c4a6e}.pc2 small{font-size:20px}
.ms{width:250px;display:flex;gap:4px;justify-content:flex-end}
.pc{width:22px;height:30px;border-radius:5px;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:800}
.p1{background:#0369a1;color:#fff}.p3{background:#dbeafe;color:#0c4a6e}.px{background:#fff;color:#64748b;border:1px solid #cbd5e1}
.cau{margin-top:14px;display:flex;align-items:center;gap:16px;background:#fbf9f3;border:1px solid #e6e0d0;border-radius:10px;padding:14px 18px;font-size:21px}
.cau b{font-size:34px;font-weight:900;color:#0c4a6e}.cau .lv{background:#fbf9f3;border:2px solid #cfc6ad;border-radius:7px;padding:2px 12px;font-weight:800}
.cau small{display:block;font-size:16px;color:#64748b;margin-top:3px}
.lgd{font-size:16px;color:#64748b;margin-top:10px}`;

/** 型4 優勝戦の6艇 @param {FinalView} v */
export function finalHtml(v) {
  const top = Math.max(...v.entries.map((e) => e.p));
  const fav = v.entries.find((e) => e.p === top)?.boat;
  const rows = v.entries
    .map((e) => {
      const pct = Math.round(e.p * 100);
      const chips = e.meet
        .map(
          (pl) =>
            `<span class="pc p${pl <= 1 ? "1" : pl <= 3 ? "3" : "x"}">${esc(pl)}</span>`,
        )
        .join("");
      return `<div class="rw${e.boat === fav ? " fv" : ""}">${bt(e.boat)}<span class=pn translate=no>${esc(e.name)}<small>${esc(e.grade)}</small></span><span class=bar><i style="width:${pct}%"></i></span><b class=pc2>${pct}<small>%</small></b><span class=ms>${chips}</span></div>`;
    })
    .join("");
  return page(
    FINAL_CSS,
    `<h1><em>${esc(v.venue)} 優勝戦 ${esc(v.raceNo)}R</em>&emsp;${esc(v.closeAt)}締切</h1>
<div class=ev>${esc(clipTitle(v.title))}&emsp;${esc(v.dateLabel)}最終日</div>
<div class=hd><span style="width:46px"></span><span style="width:250px">選手（艇番の順）</span><span style="flex:1">龍神のAIの「1着の見込み」</span><span style="width:84px"></span><span style="width:250px;text-align:right">今節の着順（古い順）</span></div>
${rows}
<div class=cau><div>このレースの<br>イン崩れ注意度</div><b>${esc(v.caution.pct)}%</b><span class=lv>${esc(v.caution.label)}</span><div style="flex:1"><small>勝率の差が同じくらいだった全国の過去のレースで、1号艇が1着を逃した割合</small></div></div>
<div class=lgd>枠で囲んだ行が1着の見込みがいちばん高い艇。着順の色: 濃い＝1着、薄い＝2〜3着、白＝4着以下</div>
${footer("AI予想は結果を保証するものではありません")}`,
  );
}
