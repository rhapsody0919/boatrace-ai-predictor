/**
 * 記事を描く前にそろえた材料（本文・図・描画の関数）。build の時の描画（src/entry-prerender.jsx）が入れ、
 * BlogPost が最初の描画の値に使う。何も入れなければ（今の SPA）BlogPost は今までどおり自分で取る。
 * 持つのは1記事だけなので、描画は1本ずつ行う
 */
let current = null;

/** @param {{ mdPath: string, content: string, charts: Map<string, object>, renderBody: Function } | null} data */
export const setArticleInitialData = (data) => {
  current = data;
};

export const getArticleInitialData = (mdPath) => (current?.mdPath === mdPath ? current : null);
