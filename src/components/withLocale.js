// 訳を取ってから言語を切り替える。取り方は src/i18n.js が登録する（画面の部品が i18n.js の
// import.meta.glob を直に読まずに済むように）。登録が無ければ、そのまま呼ぶ
let loader = (lng, run) => run();

export const setLocaleLoader = (next) => {
  loader = next;
};

export const withLocale = (lng, run) => loader(lng, run);
