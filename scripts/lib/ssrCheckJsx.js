/**
 * SSR の検査の2回目の描画だけで使う JSX の差し替え。部品の例外をその部品で受けて記録し、隣の部品を描き続ける
 * （React のサーバー描画は最初の例外で木が止まる）。落ちた部品の下は調べられない。製品の束には入らない。
 */
import * as dev from "react/jsx-dev-runtime";
import * as prod from "react/jsx-runtime";

export const Fragment = dev.Fragment;
const cache = new WeakMap();

const guard = (render, name) =>
  function Guarded(...args) {
    try {
      return render(...args);
    } catch (error) {
      // 中断（lazy・use の待ち）は React に返す
      if (typeof error?.then === "function" || String(error?.message).startsWith("Suspense Exception")) throw error;
      globalThis.__ssrCheck.failures.push({ component: name, error });
      return null;
    }
  };

function wrap(type) {
  const { skip } = globalThis.__ssrCheck;
  if (!type || skip.has(type) || type.prototype?.isReactComponent) return type;
  if (cache.has(type)) return cache.get(type);
  let wrapped = type;
  if (typeof type === "function") wrapped = Object.assign(guard(type, type.displayName || type.name), type);
  else if (type.$$typeof === Symbol.for("react.memo")) wrapped = { ...type, type: wrap(type.type) };
  else if (type.$$typeof === Symbol.for("react.forward_ref")) wrapped = { ...type, render: guard(type.render, type.render.name) };
  cache.set(type, wrapped);
  return wrapped;
}

export const jsxDEV = (type, ...rest) => dev.jsxDEV(wrap(type), ...rest);
export const jsx = (type, ...rest) => prod.jsx(wrap(type), ...rest);
export const jsxs = (type, ...rest) => prod.jsxs(wrap(type), ...rest);
