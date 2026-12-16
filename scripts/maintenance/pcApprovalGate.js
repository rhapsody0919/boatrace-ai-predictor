/**
 * 承認の記録（docs/design/<slug>/approved.md・mock/approved.md）に、スマホの画像だけで承認を足した差分を見つける判定（純関数）。
 * ハーネスの層3a（2026-12-16 オーナー「新機能作成時に綺麗な UIUX を実現するハーネスを」）。12/10 の AI予想・外枠の承認（f91c88395）は
 * 375px の画像だけをオーナーに見せて記録し、PC の空きが公開まで残った（#4867）。
 * 見るのは足した行だけ: 画像へのリンクを足したなら、その中に PC の画像（名前に 1440・1920・pc）か、「PC: 対象外（理由）」の印がいる。
 */

const IMAGE_LINK = /\]\(([^)\s]+\.(?:jpe?g|png|webp|gif))\)/gi;

/** 承認の記録のパスか（root の下の <slug>/…/approved.md。既定は docs/design/。試験は実在しない根を渡す） */
export const isApprovalRecord = (path, root = "docs/design/") =>
  path.startsWith(root) && /^.+\/approved\.md$/i.test(path.slice(root.length));

/** 行から画像のリンク先を取り出す */
export const imageLinks = (line) => [...line.matchAll(IMAGE_LINK)].map((m) => m[1]);

/** PC の画像の名前か（1440・1920・pc を語として含む） */
export const isPcImage = (src) => /(^|[^a-z0-9])(1440|1920|pc)([^a-z0-9]|$)/i.test(src.split("/").pop());

/** PC を対象外にした印（理由つき） */
export const hasPcExemption = (line) => /PC[:：]\s*対象外（[^）]+）/.test(line);

/**
 * @param {{ path: string, addedLines: string[] }[]} files 差分のファイル
 * @param {{ root?: string }} [opts] 承認の記録の根（既定は docs/design/）
 * @returns {{ path: string, images: string[] }[]} 画像を足したのに PC の画像も対象外の印も無い記録
 */
export function findMobileOnlyApprovals(files, { root = "docs/design/" } = {}) {
  const gaps = [];
  for (const f of files) {
    if (!isApprovalRecord(f.path, root)) continue;
    const images = f.addedLines.flatMap(imageLinks);
    if (images.length === 0) continue;
    if (images.some(isPcImage) || f.addedLines.some(hasPcExemption)) continue;
    gaps.push({ path: f.path, images });
  }
  return gaps;
}
