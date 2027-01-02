/**
 * 毎朝の /today の X 投稿の本文（docs/design/morning-post-rebuild/spec.md「本文」、純関数）。
 * 文の型紙はマーケの取りまとめの引き渡し（2026-12-21、オーナーと擦り合わせ済みの4つの全文）と、オーナーの直し（12/21 D72: 型1 の2・3行目、
 * 型2 の1行目、型4 の2行目。Q5「結果の出た」）から写した。言い回しを変えるときは下の TEXT だけを直す。数字・名前・時刻は材料から差し替える。
 * 型4 で AI の1着の見込みの1位が1号艇でない日の文（head4top・body4top）はオーナーの決め（12/22、マーケの取りまとめの推す案）。
 * 1位かどうかは画面に出す丸めた % で比べ、1号艇と同じなら1号艇の文にする（差のしきい値は置かない）
 * 先頭の3行（1行目: 挨拶＋その日の型の主役、2行目: 主役と別の今日の要点、3行目: 全レースの一覧のリンク）は、X のタイムラインで「さらに表示」の前に
 * 見える範囲（オーナーの iPhone 12/23: 7行・全角で約140字）に入れる。4行目から下は今までの中身（headWidth・HEAD_MAX_WIDTH で字数を確かめる）
 * 会場名は options.venueName で受ける（pure の根は src/pure と scripts/lib/pure しか読めない）
 */
import { debutSpan } from "../../../src/pure/outerAlertRookieToday.js";
import { alertsShown, highCount, isAfter, monthsSince, rookiesShown, topCaution, topTies } from "./morningMaterial.js";
import { bigFinal } from "./morningPostType.js";

/** 応援の一言（日ごとに回す。1番はオーナーの文で変えない） */
export const CHEERS = Object.freeze([
  "龍神レーダーは、ボートレース界の期待の新星を応援しております。今日も無事故で。",
  "龍神レーダーは、ボートレース界の若手選手を応援しております。今日も無事故で。",
  "龍神レーダーは、デビューして間もない選手の一走一走を応援しております。どうか無事故で。",
  "龍神レーダーは、デビューしたばかりの選手を応援しております。今日も無事故で。",
  "龍神レーダーは、今日走る新人選手を応援しております。全レースの無事故を祈っております。",
]);
/** 応援の一言の1番の日 */
export const CHEER_EPOCH = "2026-12-21";
export const MORNING_DISCLAIMER = "AI予想は結果を保証するものではありません";

const utcOf = (date) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
/** その日の応援の一言（CHEER_EPOCH を1番に、日ごとに次へ） */
export function cheerOf(date) {
  const days = Math.round((utcOf(date) - utcOf(CHEER_EPOCH)) / 864e5);
  return CHEERS[((days % CHEERS.length) + CHEERS.length) % CHEERS.length];
}
const hm = (start) => start.slice(0, 5);
/** デビューからの期間の言い方（1か月未満は「デビューしたばかり」） */
const debutPhrase = (r, date) => (monthsSince(r.firstRunDate, date) < 1 ? "デビューしたばかり" : `デビューから${debutSpan(r.firstRunDate, date)}`);

const GREETING = "おはようございます。";

/** 言い回しの型紙。lead* は1行目（挨拶＋その日の型の主役を同じ行で言い切る）、body* は4行目から下の段落 */
const TEXT = {
  lead1: (s) => `${GREETING}${s.race}（${s.start}締切）が、今日いちばん1号艇が崩れやすいと出ています。`,
  // 1位と同じ割合のレースが2つ以上ある日（画像に同じ % が並ぶので、1レースだけを「いちばん」と書かない）
  lead1tie: (s) => `${GREETING}今日、1号艇がいちばん崩れやすいと出たのは${s.count}レース。${s.prefix}${s.names}です。`,
  second1tie: (s) => `🤖 ${s.race}の${s.boat}号艇・${s.name} ${s.grade} には、5・6号艇アラートAI予想も出ています`,
  topShortTie: (s) => `⚠️ 今日いちばん1号艇が崩れやすいと出たのは${s.count}レース。最初は${s.race}（${s.start}締切）`,
  topDetailTie: (s) => `⚠️ 今日、1号艇が崩れやすいと出たレースは${s.high}。いちばん高い割合は${s.pct}%で、${s.count}レースあります。`,
  body1: (s) => `同じような勝率差の過去のレースでは、${s.pct}%で1号艇が1着を逃しています。\n今日、崩れやすいと出たレースは${s.high}あります。全レースの割合と締切は画像の早見表にまとめました。`,
  lead3: (s) =>
    `${GREETING}${s.count === 1 ? `${s.phrase}の新人・` : "新人の"}${s.first.name} ${s.first.grade} が、今日${s.race}（${s.start}締切）に走ります。` +
    (s.total > 1 ? `今日走る新人は${s.total}人です。` : ""),
  body3: (s) => (s.total === 1 ? "" : `今日走る新人は、記録上のデビューから2年以内の${s.total}人です。`) + "全員のレースと締切は画像にまとめました。",
  lead4: (s) => `${GREETING}${s.venue}は今日が最終日。優勝戦の${s.rno}R（${s.start}締切）の1号艇は${s.name} ${s.grade} です。`,
  body4: (s) => `龍神レーダーの AI が見る1着の見込みは、${s.name} ${s.grade} が${s.p}%です。6艇の見込みと今節の着順は画像に載せています。`,
  // 主役の文が長いので、2行目を主役の続きに使う（今日の要点の行は出さない）
  lead4top: (s) => `${GREETING}${s.venue}の優勝戦は${s.rno}R（${s.start}締切）。\n🏆 龍神レーダーの AI が見る1着の見込みは、${s.top.boat}号艇の${s.top.name} ${s.top.grade} が${s.top.p}%で最も高く、1号艇の${s.name} ${s.grade} は${s.p}%`,
  body4top: () => "6艇の見込みと今節の着順は画像に載せています。",
};

/** 昨日の答え合わせの1行目と段落（数えるアラート・数える崩れやすいレースだけ。0件の文は出さない） */
function answerLines(y) {
  const alerts = y.alerts.filter((a) => !a.excluded && Number.isInteger(a.rank));
  const top3 = alerts.filter((a) => a.rank <= 3).length;
  const head =
    alerts.length === 1
      ? `${GREETING}昨日の5・6号艇アラートAI予想は、結果の出た1件で、${alerts[0].rank}着でした。`
      : `${GREETING}昨日の5・6号艇アラートAI予想は、結果の出た${alerts.length}件のうち3着以内${top3}件・4着以下${alerts.length - top3}件でした。`;
  const out = [];
  const races = y.caution.filter((r) => r.counted && Number.isInteger(r.boat1Rank));
  if (races.length) {
    const missed = races.filter((r) => r.boat1Rank > 1).length;
    const out3 = races.filter((r) => r.boat1Rank > 3).length;
    let s = `「1号艇が崩れやすい」と出したレースのうち、結果の出た${races.length}レースでは、${missed}レースで1号艇が1着を逃し、${races.length - missed}レースは1号艇が1着でした。`;
    if (missed && out3) s += `1着を逃した${missed}レースのうち${out3}レースでは、1号艇は3着以内にも入っていません。`;
    out.push(`${s}1レースごとの結果は画像に載せています。`);
  }
  return { head, lines: out };
}

/** 3行目（リンク。前置きは付けない。オーナー 2026-12-23） */
const linkLine = (url) => `👉 ${url}`;

/**
 * 本文。返り値 { text, picks }。picks は送る直前に欠場・中止を読み直す対象（艇のある行は艇番つき、レースだけの行は null）
 * 組み: 先頭3行（挨拶＋主役／今日の要点／リンク）→ 4行目から下の段 → 断りとタグ
 * @param {import("./morningMaterial.js").MorningMaterial} material
 * @param {{type: 1|2|3|4, url: string, venueName: (code: number) => string}} options
 */
export function buildMorningPost(material, { type, url, venueName }) {
  const build = BUILDERS[type];
  if (!build) throw new RangeError(`型が 1〜4 でない: ${type}`);
  const cx = sectionsOf(material, venueName);
  const { lead, second = null, blocks, tagVenue = null } = build(cx, material);
  const tags = `#ボートレース${tagVenue ? ` #ボートレース${venueName(tagVenue)}` : ""}`;
  const top3 = [lead, second, linkLine(url)].filter(Boolean).join("\n");
  return { text: [top3, ...blocks, [MORNING_DISCLAIMER, tags].join("\n")].filter(Boolean).join("\n\n"), picks: cx.picks() };
}

const URL_WIDTH = 14;
/** タイムラインの「さらに表示」の前に見える範囲（全角換算。7行×約21字で約140字、最後の行は「さらに表示」で短い。オーナーの iPhone 12/23 の1枚。目安） */
export const HEAD_MAX_WIDTH = 135;
/** 先頭3行を折り返した行数の上限。見える7行のうち、最後の1行は「さらに表示」に使われるので6行までに収める */
export const HEAD_MAX_ROWS = 6;
const ROW_WIDTH = 21;

/** 1行の見える幅（全角を1、半角を0.5、絵文字を1、URL を14と数える。URL の14は X の表示（短縮）の目安） */
function lineWidth(line) {
  const urls = (line.match(/https?:\/\/\S+/g) ?? []).length;
  let w = urls * URL_WIDTH;
  for (const ch of line.replace(/https?:\/\/\S+/g, "")) {
    if (ch === "\uFE0F") continue;
    w += ch.charCodeAt(0) < 0x80 ? 0.5 : 1;
  }
  return w;
}
const headLines = (text) => text.split("\n").slice(0, 3);
/** 先頭3行の見える幅の合計 */
export const headWidth = (text) => headLines(text).reduce((sum, l) => sum + lineWidth(l), 0);
/** 先頭3行を1行約21字で折り返した行数（折り返しも1行に数える。目安） */
export const headRows = (text) => headLines(text).reduce((sum, l) => sum + Math.max(1, Math.ceil(lineWidth(l) / ROW_WIDTH)), 0);

/** 型に共通の節（アラート・崩れやすさの1位の行・新人）と、送る直前に読み直す picks を集める道具 */
function sectionsOf(material, venueName) {
  const { date, sendAt } = material;
  const raceOf = (x) => `${venueName(x.venue)}${x.rno}R`;
  const seen = new Map();
  const pick = (race_id, boat_number = null) => seen.set(`${race_id}:${boat_number}`, { race_id, boat_number });
  const top = topCaution(material);
  const ties = topTies(material);
  const high = highCount(material.races);
  const rookies = rookiesShown(material);
  return {
    venueName,
    raceOf,
    pick,
    top,
    ties,
    high,
    rookies,
    picks: () => [...seen.values()],
    liveAlerts: material.alerts.filter((a) => isAfter(a.start, sendAt)),
    alertBlock(heading, leadRaceId = null) {
      const lines = alertsShown(material, { leadRaceId }).map((a) => {
        pick(a.race_id, a.boat);
        return `${raceOf(a)} ${a.boat}号艇 ${a.name} ${a.grade} ${hm(a.start)}締切`;
      });
      return lines.length ? [[heading, ...lines].join("\n")] : [];
    },
    /** 2行目の候補: 今日いちばん1号艇が崩れやすいと出たレース */
    topShort() {
      if (!top) return null;
      pick(top.race_id);
      if (ties.length > 1) return TEXT.topShortTie({ count: ties.length, race: raceOf(top), start: hm(top.start) });
      return `⚠️ 今日いちばん1号艇が崩れやすいと出たのは、${raceOf(top)}（${hm(top.start)}締切）`;
    },
    /** 4行目から下の、崩れやすいレースの件数と割合 */
    topDetail({ afterShort = false } = {}) {
      if (!top) return [];
      pick(top.race_id);
      if (ties.length > 1) return [TEXT.topDetailTie({ high, pct: top.pct, count: ties.length })];
      // 2行目と同じレースの話なので、言い回しを繰り返さず件数と割合だけにする
      return [afterShort ? `⚠️ 今日、1号艇が崩れやすいと出たレースは${high}。${raceOf(top)}は${top.pct}%です。` : `⚠️ 今日、1号艇が崩れやすいと出たレースは${high}。割合がいちばん高いのは${raceOf(top)}の${top.pct}%です。`];
    },
    /** 2行目の候補: 今日走る新人（人数と、先頭の1人） */
    rookieShort() {
      const r = rookies[0];
      if (!r) return null;
      pick(r.next.race_id, r.next.boat);
      return `🔰 今日走る新人は${material.rookies.length}人。${raceOf(r.next)}に${r.name} ${r.grade}`;
    },
    rookieBlock(withSpan) {
      if (!rookies.length) return [];
      const lines = rookies.map((r) => {
        pick(r.next.race_id, r.next.boat);
        const tail = withSpan ? `（${debutPhrase(r, date)}）` : "";
        return `${r.name} ${r.grade} ${raceOf(r.next)} ${r.next.boat}号艇 ${hm(r.next.start)}締切${tail}`;
      });
      const heading = withSpan ? `🔰 今日走る新人（記録上のデビューから2年以内の${material.rookies.length}人）` : material.rookies.length === 1 ? "🔰 今日走る新人（1人）" : `🔰 デビューが新しい${rookies.length}人`;
      return [[heading, ...lines, cheerOf(date)].join("\n")];
    },
  };
}

const need = (ok, type) => {
  if (!ok) throw new RangeError(`型${type} の材料が無い`);
};
/** 型1 の1行目（1位が同じ割合で2つ以上の日）。締切が送る時刻より後の早い順に2つまで名指しし、3行（先頭の見える範囲の半分）に収まらなければ1つにする */
function tieLead(cx, sendAt) {
  const { ties } = cx;
  const line = (shown) => {
    const allMorning = ties.every((r) => shown.includes(r) === r.start < "12:00");
    const prefix = shown.length === ties.length ? "" : allMorning ? "午前は" : "締切が早いのは";
    return TEXT.lead1tie({ count: ties.length, prefix, names: shown.map((r) => `${cx.raceOf(r)}（${hm(r.start)}締切）`).join("と") });
  };
  const two = ties.filter((r) => isAfter(r.start, sendAt)).slice(0, 2);
  const shown = lineWidth(line(two)) <= ROW_WIDTH * 3 ? two : two.slice(0, 1);
  shown.forEach((r) => cx.pick(r.race_id));
  return line(shown);
}
const alertHeading = (m) => `🤖 5・6号艇アラートAI予想（今日は${m.alerts.length}件）`;

/** 型ごとの段（返り値 { lead, second, blocks, tagVenue }）。second は2行目（無ければ出さない） */
const BUILDERS = {
  1(cx, m) {
    const { top } = cx;
    need(top, 1);
    cx.pick(top.race_id);
    const lead = cx.liveAlerts.find((a) => a.race_id === top.race_id) ?? null;
    const s = { race: cx.raceOf(top), start: hm(top.start), pct: top.pct, high: cx.high };
    if (lead) cx.pick(lead.race_id, lead.boat);
    const tie = cx.ties.length > 1;
    const withAlert = lead && tie ? TEXT.second1tie({ race: s.race, boat: lead.boat, name: lead.name, grade: lead.grade }) : lead && `🤖 ${lead.boat}号艇の${lead.name} ${lead.grade} には、5・6号艇アラートAI予想も出ています`;
    const second = withAlert || cx.rookieShort();
    return { lead: tie ? tieLead(cx, m.sendAt) : TEXT.lead1(s), second, blocks: [TEXT.body1(s), ...cx.alertBlock(alertHeading(m), lead?.race_id), ...cx.rookieBlock(true)], tagVenue: top.venue };
  },
  2(cx, m) {
    need(m.yesterday, 2);
    const answer = answerLines(m.yesterday);
    const second = cx.topShort() ?? cx.rookieShort();
    return { lead: answer.head, second, blocks: [...answer.lines, ...cx.alertBlock(`🤖 今日の 5・6号艇アラートAI予想は${m.alerts.length}件`), ...cx.topDetail({ afterShort: true }), ...cx.rookieBlock(true)] };
  },
  3(cx, m) {
    const first = cx.rookies[0];
    need(first, 3);
    const count = rookiesShown(m, { limit: Infinity }).filter((r) => r.months === first.months).length;
    const s = { phrase: debutPhrase(first, m.date), count, first, race: cx.raceOf(first.next), start: hm(first.next.start), total: m.rookies.length };
    const blocks = [TEXT.body3(s), ...cx.rookieBlock(false)];
    const early = cx.liveAlerts.reduce((b, a) => (!b || a.start < b.start ? a : b), null);
    const tail = [];
    if (early) {
      cx.pick(early.race_id, early.boat);
      tail.push(`🤖 5・6号艇アラートAI予想は今日${m.alerts.length}件。いちばん早い締切は${cx.raceOf(early)}（${hm(early.start)}）です。`);
    }
    tail.push(...cx.topDetail({ afterShort: true }));
    if (tail.length) blocks.push(tail.join("\n"));
    return { lead: TEXT.lead3(s), second: cx.topShort(), blocks };
  },
  4(cx, m) {
    const fin = bigFinal(m);
    need(fin, 4);
    const pct = (b) => ({ boat: b.boat, name: b.name, grade: b.grade, p: Math.round(b.pWin * 100) });
    const one = fin.boats.find((b) => b.boat === 1);
    const best = fin.boats.reduce((a, b) => (b.pWin > a.pWin ? b : a), one);
    cx.pick(fin.race_id);
    const s = { venue: cx.venueName(fin.venue), rno: fin.rno, start: hm(fin.start), ...pct(one), top: pct(best) };
    const upset = s.top.p > s.p;
    const second = upset ? null : (cx.topShort() ?? cx.rookieShort());
    return { lead: upset ? TEXT.lead4top(s) : TEXT.lead4(s), second, blocks: [upset ? TEXT.body4top(s) : TEXT.body4(s), ...cx.alertBlock(alertHeading(m)), ...cx.rookieBlock(true)], tagVenue: fin.venue };
  },
};
