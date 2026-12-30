// 塊を待つ間は前の画面が残るので、同じリンクを続けて押すと押した回数だけ履歴が増え、「戻る」が回数分要る。
// 待ちの印（lazyPage.js の data-chunk-loading）がある間、今の URL と同じ行き先は履歴に足さない
export const installOnePendingPush = (win = window) => {
  const push = win.history.pushState.bind(win.history);
  win.history.pushState = (state, unused, url) => {
    const waiting = win.document.documentElement.hasAttribute("data-chunk-loading");
    if (waiting && url != null && new URL(url, win.location.href).href === win.location.href) return;
    push(state, unused, url);
  };
};
