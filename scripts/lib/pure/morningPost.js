/**
 * 毎朝の /today の X 投稿の本文（docs/design/morning-post-rebuild/spec.md「本文」、純関数）。
 * 文の型紙はマーケの取りまとめの引き渡し（2026-12-21、オーナーと擦り合わせ済みの4つの全文）と、オーナーの直し（12/21 D72: 型1 の2・3行目、
 * 型2 の1行目、型4 の2行目。Q5「結果の出た」）から写した。言い回しを変えるときは下の TEXT だけを直す。数字・名前・時刻は材料から差し替える。
 * 型4 で AI の1着の見込みの1位が1号艇でない日の文（head4top・body4top）はオーナーの決め（12/22、マーケの取りまとめの推す案）。
 * 1位かどうかは画面に出す丸めた % で比べ、1号艇と同じなら1号艇の文にする（差のしきい値は置かない）
 * 会場名は options.venueName で受ける（pure の根は src/pure と scripts/lib/pure しか読めない）
 */
import { debutSpan } from "../../../src/pure/outerAlertRookieToday.js";
import { alertsShown, highCount, isAfter, monthsSince, rookiesShown, topCaution } from "./morningMaterial.js";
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
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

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
const monthDay = (date) => {
  const [, m, d] = date.split("-").map(Number);
  return `${m}月${d}日（${WEEKDAYS[new Date(utcOf(date)).getUTCDay()]}）`;
};
/** デビューからの期間の言い方（1か月未満は「デビューしたばかり」） */
const debutPhrase = (r, date) => (monthsSince(r.firstRunDate, date) < 1 ? "デビューしたばかり" : `デビューから${debutSpan(r.firstRunDate, date)}`);

/** 言い回しの型紙（Q4・Q5 の答えでここを直す） */
const TEXT = {
  head1: (s) => `🚤 ${s.race}（${s.start}締切）は、今日の${s.total}レースでいちばん1号艇が崩れやすいレースです。`,
  body1: (s) =>
    `同じような勝率差の過去のレースでは、${s.pct}%で1号艇が1着を逃しています。` +
    (s.lead ? `${s.lead.boat}号艇の${s.lead.name} ${s.lead.grade} には 5・6号艇アラートAI予想も出ています。` : "") +
    `\n今日、崩れやすいと出たレースは${s.high}あります。全レースの割合と締切は画像の早見表にまとめました。`,
  head3: (s) =>
    s.count === 1
      ? `🔰 今日は、${s.phrase}の新人・${s.first.name} ${s.first.grade} が${s.race}（${s.start}締切）に走ります。`
      : `🔰 今日は、${s.phrase}の新人が${s.count}人走ります。`,
  body3: (s) =>
    (s.count === 1 ? "" : `いちばん早いのは${s.race}（${s.start}締切）の${s.first.name} ${s.first.grade}。`) +
    `今日走る新人は、記録上のデビューから2年以内の${s.total}人です。全員のレースと締切は画像にまとめました。`,
  head4: (s) => `🏆 ${s.venue}は今日が最終日。優勝戦の${s.rno}R（${s.start}締切）、1号艇は${s.name} ${s.grade} です。`,
  body4: (s) => `龍神レーダーの AI が見る1着の見込みは、${s.name} ${s.grade} が${s.p}%です。6艇の見込みと今節の着順は画像に載せています。`,
  head4top: (s) => `🏆 ${s.venue}は今日が最終日。優勝戦の${s.rno}R（${s.start}締切）、1号艇は${s.name} ${s.grade} ですが、AI の1着の見込みがいちばん高いのは${s.top.boat}号艇の${s.top.name} ${s.top.grade} です。`,
  body4top: (s) => `龍神レーダーの AI が見る1着の見込みは、${s.top.name} ${s.top.grade} が${s.top.p}%、1号艇の${s.name} ${s.grade} が${s.p}%です。6艇の見込みと今節の着順は画像に載せています。`,
};

/** 昨日の答え合わせの1行目と段落（数えるアラート・数える崩れやすいレースだけ。0件の文は出さない） */
function answerLines(y) {
  const alerts = y.alerts.filter((a) => !a.excluded && Number.isInteger(a.rank));
  const top3 = alerts.filter((a) => a.rank <= 3).length;
  const head =
    alerts.length === 1
      ? `📝 昨日の5・6号艇アラートAI予想は1件で、${alerts[0].rank}着でした。`
      : `📝 昨日の5・6号艇アラートAI予想は${alerts.length}件。3着以内は${top3}件、4着以下は${alerts.length - top3}件でした。`;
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

/**
 * 本文。返り値 { text, picks }。picks は送る直前に欠場・中止を読み直す対象（艇のある行は艇番つき、レースだけの行は null）
 * @param {import("./morningMaterial.js").MorningMaterial} material
 * @param {{type: 1|2|3|4, url: string, venueName: (code: number) => string}} options
 */
export function buildMorningPost(material, { type, url, venueName }) {
  const build = BUILDERS[type];
  if (!build) throw new RangeError(`型が 1〜4 でない: ${type}`);
  const cx = sectionsOf(material, venueName);
  const { blocks, tagVenue = null } = build(cx, material);
  const tags = `#ボートレース${tagVenue ? ` #ボートレース${venueName(tagVenue)}` : ""}`;
  blocks.push([`👉 ${monthDay(material.date)}の全レースは、龍神レーダーの「本日のデータ一覧」で → ${url}`, MORNING_DISCLAIMER, tags].join("\n"));
  return { text: blocks.filter(Boolean).join("\n\n"), picks: cx.picks() };
}

/** 型に共通の節（アラート・崩れやすさの1位の行・新人）と、送る直前に読み直す picks を集める道具 */
function sectionsOf(material, venueName) {
  const { date, sendAt } = material;
  const raceOf = (x) => `${venueName(x.venue)}${x.rno}R`;
  const seen = new Map();
  const pick = (race_id, boat_number = null) => seen.set(`${race_id}:${boat_number}`, { race_id, boat_number });
  const top = topCaution(material);
  const high = highCount(material.races);
  const rookies = rookiesShown(material);
  return {
    venueName,
    raceOf,
    pick,
    top,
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
    topLine(prefix) {
      if (!top) return [];
      pick(top.race_id);
      return [`⚠️ ${prefix}1号艇が崩れやすいレースは${high}。割合がいちばん高いのは${raceOf(top)}（${hm(top.start)}締切）の${top.pct}%です。`];
    },
    rookieBlock(withSpan) {
      if (!rookies.length) return [];
      const lines = rookies.map((r) => {
        pick(r.next.race_id, r.next.boat);
        const tail = withSpan ? `（${debutPhrase(r, date)}）` : "";
        return `${r.name} ${r.grade} ${raceOf(r.next)} ${r.next.boat}号艇 ${hm(r.next.start)}締切${tail}`;
      });
      const heading = withSpan ? `🔰 今日走る新人（記録上のデビューから2年以内の${material.rookies.length}人）` : `🔰 デビューが新しい${rookies.length}人`;
      return [[heading, ...lines, cheerOf(date)].join("\n")];
    },
  };
}

const need = (ok, type) => {
  if (!ok) throw new RangeError(`型${type} の材料が無い`);
};
const alertHeading = (m) => `🤖 5・6号艇アラートAI予想（今日は${m.alerts.length}件）`;

/** 型ごとの段（返り値 { blocks, tagVenue }） */
const BUILDERS = {
  1(cx, m) {
    const { top } = cx;
    need(top, 1);
    cx.pick(top.race_id);
    const lead = cx.liveAlerts.find((a) => a.race_id === top.race_id) ?? null;
    const s = { race: cx.raceOf(top), start: hm(top.start), total: m.racesTotal, pct: top.pct, lead, high: cx.high };
    return { blocks: [TEXT.head1(s), TEXT.body1(s), ...cx.alertBlock(alertHeading(m), lead?.race_id), ...cx.rookieBlock(true)], tagVenue: top.venue };
  },
  2(cx, m) {
    need(m.yesterday, 2);
    const answer = answerLines(m.yesterday);
    const head = [answer.head, answer.lines.join("\n")];
    return { blocks: [...head, ...cx.alertBlock(`🤖 今日の 5・6号艇アラートAI予想は${m.alerts.length}件`), ...cx.topLine("今日の"), ...cx.rookieBlock(true)] };
  },
  3(cx, m) {
    const first = cx.rookies[0];
    need(first, 3);
    const count = rookiesShown(m, { limit: Infinity }).filter((r) => r.months === first.months).length;
    const s = { phrase: debutPhrase(first, m.date), count, first, race: cx.raceOf(first.next), start: hm(first.next.start), total: m.rookies.length };
    const blocks = [TEXT.head3(s), TEXT.body3(s), ...cx.rookieBlock(false)];
    const early = cx.liveAlerts.reduce((b, a) => (!b || a.start < b.start ? a : b), null);
    const tail = [];
    if (early) {
      cx.pick(early.race_id, early.boat);
      tail.push(`🤖 5・6号艇アラートAI予想は今日${m.alerts.length}件。いちばん早い締切は${cx.raceOf(early)}（${hm(early.start)}）です。`);
    }
    tail.push(...cx.topLine(""));
    if (tail.length) blocks.push(tail.join("\n"));
    return { blocks };
  },
  4(cx, m) {
    const fin = bigFinal(m);
    need(fin, 4);
    const pct = (b) => ({ boat: b.boat, name: b.name, grade: b.grade, p: Math.round(b.pWin * 100) });
    const one = fin.boats.find((b) => b.boat === 1);
    const best = fin.boats.reduce((a, b) => (b.pWin > a.pWin ? b : a), one);
    cx.pick(fin.race_id);
    const s = { venue: cx.venueName(fin.venue), rno: fin.rno, start: hm(fin.start), ...pct(one), top: pct(best) };
    const lead = s.top.p > s.p ? [TEXT.head4top(s), TEXT.body4top(s)] : [TEXT.head4(s), TEXT.body4(s)];
    return { blocks: [...lead, ...cx.alertBlock(alertHeading(m)), ...cx.rookieBlock(true)], tagVenue: fin.venue };
  },
};
