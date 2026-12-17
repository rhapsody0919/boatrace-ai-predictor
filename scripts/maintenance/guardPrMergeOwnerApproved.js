/**
 * guard-pr-merge.js の部品: OWNER_APPROVED=1 の印を読む純関数。
 * 検証: scripts/maintenance/verify-owner-approved-guard-weakening.js
 */

/**
 * コマンドの頭に環境変数 OWNER_APPROVED=1 が付いているか。オーナーがチャットで承認した反転だけ guard-weakening の赤を通す印
 * （窓口の window-pr.js と同じ合図。誰でも付けられるので、機械の保証ではなく窓口の運用の約束。docs/operation/guard-weakening-unrequire-owner-steps.md）
 */
export const hasOwnerApproved = (command) =>
  /(?:^|[\s;&|])OWNER_APPROVED=1\s/.test(command);
