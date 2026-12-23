// /today の下書きの Slack の知らせを「通」に分ける（スマホで本文の通を長押しでコピーし、そのまま X に貼れる形）。
// 純粋関数だけ。送る側（notify は1通ずつ text を送る）は snsTodayPlannerDraft.js の sendNotice。
// 通の順: 1 説明（頭の行・注記・X を開くリンク） → 2 本文だけ → 3 返信だけ（あるときだけ） → 4 画像の署名つき URL（1枚1通）

import { HEAD_MAX_ROWS } from "./pure/morningPost.js";

// X の投稿画面を開く Web Intent（公式: https://docs.x.com/x-for-websites/post-button/guides/web-intent の
// https://x.com/intent/tweet?text=）。公式は text を 280 字までと書く。Premium の長文が Intent で通るかは未検証
const INTENT_BASE = "https://x.com/intent/tweet";
// URL が長すぎるとブラウザ・Slack で切れうるので、これを超えたらリンクを付けない（目安・根拠なし）
// 日本語は URL エンコードで約9倍になる（2000 だと約220字で付かなくなる）ので 4000 とした。X・Slack 側の上限は未検証
export const INTENT_URL_MAX = 4000;

/**
 * 投稿の本文を組む所。朝の挨拶を本文の頭に足すなら、ここで1行足す（Intent と本文の通の両方に効く）。
 * DB の caption_text には入れない（挨拶は送る側の事情で、下書きの記録・検査の対象を変えないため）。
 */
export const composeBody = (caption) => caption;

export function xIntentUrl(body) {
  const url = `${INTENT_BASE}?text=${encodeURIComponent(body)}`;
  return url.length <= INTENT_URL_MAX ? url : null;
}

const explanation = ({
  date,
  head,
  slotNote,
  bFallback,
  imageMissing,
  hasReply,
  imageCount,
  headRows,
  intent,
}) =>
  [
    `SNS /today（${date}）: ${head}`,
    slotNote,
    bFallback ? `（型 b の日だったが型 a で送る: ${bFallback}）` : null,
    imageMissing
      ? `（画像なし: 撮れなかったので本文だけ。理由 ${imageMissing}）`
      : null,
    headRows > HEAD_MAX_ROWS
      ? `（本文の先頭が ${headRows} 行で、X の「さらに表示」の前（${HEAD_MAX_ROWS} 行まで）に収まらない恐れ。リンクが折りたたみの後ろに隠れる）`
      : null,
    "次の通が本文だけ。長押しでコピーして X に貼る",
    intent
      ? `<${intent}|X を開く（本文が入る）> ※画像はリンクでは付かない。${imageCount ? "画像は下の URL から保存して添える" : ""}`
      : "（本文が長く X を開くリンクは付けない。コピーして貼る）",
    hasReply
      ? "（自分への返信）本文を投稿した後、その投稿への返信として次の通を貼る"
      : null,
  ]
    .filter(Boolean)
    .join("\n");

/** 通のテキストの配列（送る順）。本文・返信の通は、頭の行・札・URL を混ぜず前後の空行も付けない */
export function buildNoticeMessages({
  date,
  head,
  slotNote,
  bFallback,
  imageMissing,
  caption,
  reply,
  images,
  headRows = null,
}) {
  const body = composeBody(caption);
  const urls = images.filter(Boolean);
  return [
    explanation({
      date,
      head,
      slotNote,
      bFallback,
      imageMissing,
      hasReply: Boolean(reply),
      imageCount: urls.length,
      headRows,
      intent: xIntentUrl(body),
    }),
    body.trim(),
    ...(reply ? [reply.trim()] : []),
    // Slack が URL だけの通を画像として展開するかは未検証。展開されなくてもリンクから開ける
    ...urls,
  ];
}

/** 通を順に1通ずつ送る（並べ替えを避けて直列）。失敗は通ごとに onError へ渡し、残りも送る。送れた通の数を返す */
export async function sendInOrder(notify, messages, onError) {
  let sent = 0;
  for (const [i, text] of messages.entries()) {
    try {
      await notify(text);
      sent += 1;
    } catch (error) {
      onError(i + 1, messages.length, error);
    }
  }
  return sent;
}
