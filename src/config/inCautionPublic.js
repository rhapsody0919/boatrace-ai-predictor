/**
 * イン崩れ注意度（BOA-822）を公開しているか。featureFlags.js が読み直して出す（説明はそちら）。
 * ボット向け HTML のモデル（botPageModel、Node で動く）が window・localStorage を触る featureFlags.js の木を
 * 持ち込まずに読めるよう、定数だけをここに置く（verify-bot-page-model.js の §1）
 */
export const IN_CAUTION_PUBLIC = true;
