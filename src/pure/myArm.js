/**
 * ヘッダの「マイボード」の出し分け my_arm（docs/design/my-dashboard/spec.md §6 の (c)）の純関数。
 *
 * 公開の後の端末の最初の読み込みで、一様の乱数を1回引いて組を決め、端末に保存する（同意に依らない。送るのは同意の後）。
 * 窓は全端末で共通の「公開の日から28日」で、終わりの日 until（YYYY-MM-DD）は公開の PR（T6）で入れる。
 * 窓の後に初めて来た端末は組を作らない（my_arm は付けない）。窓の後は off の端末にもヘッダを出す（measurement-planner 2026-12-06）。
 * 時計と乱数は読まない（today は JST の YYYY-MM-DD、rand は [0,1) を呼び手が渡す）
 */
export const MY_ARM_KEY = "boatai-user:my-arm";
/** off（ヘッダを出さない）の割合。オーナー 2026-12-01 の1割 */
export const MY_ARM_OFF_RATE = 0.1;
const ARMS = ["on", "off"];

/** 保存の文字列 → "on" | "off" | null（無い・壊れた） */
export function parseMyArm(raw) {
  if (raw == null) return null;
  try {
    const v = JSON.parse(raw);
    return v?.v === 1 && ARMS.includes(v.arm) ? v.arm : null;
  } catch {
    return null;
  }
}

/**
 * 組を決める → { arm, save }。保存済みならそのまま（save は null）。窓が無い（公開の前）・窓の後なら組を作らない。
 * save は保存する文字列（保存できなかった端末は組を持たない扱いにするため、呼び手が保存に成功した時だけ使う）
 */
export function assignMyArm(raw, { today, until, rand }) {
  const kept = parseMyArm(raw);
  if (kept) return { arm: kept, save: null };
  if (!until || today > until) return { arm: null, save: null };
  const arm = rand < MY_ARM_OFF_RATE ? "off" : "on";
  return { arm, save: JSON.stringify({ v: 1, arm }) };
}

/** ヘッダに「マイボード」を出すか。off の端末に窓の中（today ≤ until）だけ出さない。組の無い端末には出す */
export function showMyHeader(arm, { today, until }) {
  return !(arm === "off" && until && today <= until);
}

/** ヘッダの「マイボード」の入口を描くか（spec §4: ja だけ。公開の前は出さない。公開の後は showMyHeader に従う） */
export function myBoardLinkVisible({ isPublic, lng, arm, today, until }) {
  return Boolean(isPublic) && lng === "ja" && showMyHeader(arm, { today, until });
}
