/**
 * 部品の「画面に入ったら取る」の判定（React・ブラウザに依らない純関数。見張り本体は src/hooks/useFetchOnEnter.js）。
 */

/** 少し先（上下 200px）から取り始める（取る前の枠の最小の高さが見えるころ） */
export const ENTER_ROOT_MARGIN = "200px 0px";

/** IntersectionObserver の通知の中に、画面に入った物があるか */
export function hasEntered(entries) {
  return (entries ?? []).some((e) => e?.isIntersecting === true);
}
