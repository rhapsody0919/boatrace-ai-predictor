/**
 * 外枠（/index.html）と、それを HTTP で取るコード（api/_lib の page-html の関数・head の差し込みの middleware）の版の照合。
 * 配備の切り替わりの直後は、公開のドメインの /index.html が1つ前の版を返すことがある。前の版の JS は新しい配備に無い（404）ので、
 * その HTML を返すと画面が動かず、CDN に置くと全員に残る（2026-12-28 の障害）。
 * ビルドで外枠に配備の ID を入れ（vite.config.js）、取った側が自分の VERCEL_DEPLOYMENT_ID と照らす。
 */
const META_NAME = "ryujin-deployment";

/** 合わないときの戻り先に付ける印。付いていれば middleware は本文の関数へ rewrite しない（戻り続けない） */
export const STATIC_SHELL_PARAM = "shell";

/** vite の transformIndexHtml が返すタグ。配備の ID が無い所（手元・CI）では何も足さない */
export function shellVersionTags(env) {
  const id = env?.VERCEL_DEPLOYMENT_ID;
  return id ? [{ tag: "meta", attrs: { name: META_NAME, content: id }, injectTo: "head" }] : [];
}

/**
 * 取った外枠が自分の配備の物か。Vercel の上（env.VERCEL）では印が一致したときだけ true（印が無い・自分の ID が読めない＝分からないは false。
 * ログイン画面など外枠でない 200 もここで落ちる）。Vercel の外（手元・CI。配備の切り替わりが無い）は照らさない
 */
export function isOwnShell(html, env) {
  if (!env?.VERCEL) return true;
  const own = env.VERCEL_DEPLOYMENT_ID;
  return Boolean(own) && new RegExp(`<meta name="${META_NAME}" content="([^"]*)"`).exec(html)?.[1] === own;
}
