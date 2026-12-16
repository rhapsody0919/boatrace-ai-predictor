/**
 * PC（1200px 以上）を考えずに出した CSS を見つける判定（純関数）。ハーネスの層3b（2026-12-16 オーナー「新機能作成時に綺麗な UIUX を実現するハーネスを」）。
 * 12/13 の2節（外枠・新人）は新しい CSS にスマホの縦並びだけを書き、PC で大きな空きを残した（#4867）。
 * 美しさは測らない（ADR-0073）。見るのは「PC を考えたか」だけ: PC の @media の節か、頭の注釈の `pc:` の宣言（使う型の名前か、PC を変えない理由）。
 *
 * 対象（src の .css）:
 *   - 新しいファイル
 *   - 既存のファイルで、足した行に幅の上限（max-width が 480px・30rem 以上）か、画面の高さの min-height（vh・svh・dvh・lvh）があるもの
 * 型と書き方は docs/reference/design-system.md の「PC（1200px 以上）」
 */

/** 1200px 以上の幅を分ける @media があるか（min-width・max-width が 1200px〜9999px。1439px 以下だけに効かせる節も PC を考えた印） */
export const hasPcMedia = (css) => /@media[^{]*(min|max)-width:\s*(1[2-9]\d\d|[2-9]\d{3})px/.test(css);

/** 注釈の中の `pc:` の宣言（中身が空でない物） */
export const hasPcDeclaration = (css) => {
  for (const m of css.matchAll(/\/\*([\s\S]*?)\*\//g)) {
    if (/(^|[\s*])pc[:：]\s*\S/m.test(m[1])) return true;
  }
  return false;
};

/** 足した1行が PC の形に効く指定か（幅の上限か画面の高さの min-height） */
export const isPcSensitiveLine = (line) => {
  const code = line.replace(/\/\*.*?\*\//g, "");
  if (/@media/.test(code)) return false; // 幅の条件の行は指定ではない
  const mw = code.match(/max-width:\s*([\d.]+)(px|rem)/);
  if (mw) {
    const n = Number(mw[1]);
    if ((mw[2] === "px" && n >= 480) || (mw[2] === "rem" && n >= 30)) return true;
  }
  return /min-height:[^;]*\d(s|d|l)?vh/.test(code);
};

/**
 * @param {{ path: string, added: boolean, content: string, addedLines: string[] }[]} files 差分の CSS
 * @param {{ root?: string }} [opts] 対象の根（既定は src/。試験は実在しない根を渡す）
 * @returns {{ path: string, reason: string }[]} PC を考えた印が無い物
 */
export function findPcGaps(files, { root = "src/" } = {}) {
  const gaps = [];
  for (const f of files) {
    if (!f.path.startsWith(root) || !f.path.endsWith(".css")) continue;
    if (hasPcMedia(f.content) || hasPcDeclaration(f.content)) continue;
    if (f.added) gaps.push({ path: f.path, reason: "新しい CSS" });
    else {
      const hit = f.addedLines.find(isPcSensitiveLine);
      if (hit) gaps.push({ path: f.path, reason: `足した行: ${hit.trim()}` });
    }
  }
  return gaps;
}
