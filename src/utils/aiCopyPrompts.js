/**
 * race-ai-copy機能の質問の型（G1 の AI用にコピー 2/5）。
 * 龍神はサイトで予想を出さない（オーナー 2026-11-27）ので、AI に1着や買い目を答えさせず、
 * 使う人が自分で決めるための材料を並べさせる相談の型にする。
 */

export const AI_COPY_PROMPT_TYPES = {
  // 軸の相談
  AXIS: "axis",
  // 買い目の相談。予算・点数の欄は文に置かない（金額を主役にしない）。使う人が貼った後に自分で書き足す
  BETS: "bets",
  // 1マークの展開と注目艇を聞く
  TURN: "turn",
  // 質問を付けずデータだけ渡す。貼ってから自分で聞く人向け
  DATA_ONLY: "dataOnly",
};

const PROMPT_KEY_MAP = {
  [AI_COPY_PROMPT_TYPES.AXIS]: {
    promptKey: "aiCopy.promptAxis",
    labelKey: "aiCopy.promptSelectorAxis",
  },
  [AI_COPY_PROMPT_TYPES.BETS]: {
    promptKey: "aiCopy.promptBets",
    labelKey: "aiCopy.promptSelectorBets",
  },
  [AI_COPY_PROMPT_TYPES.TURN]: {
    promptKey: "aiCopy.promptFlow",
    labelKey: "aiCopy.promptSelectorFlow",
  },
  [AI_COPY_PROMPT_TYPES.DATA_ONLY]: {
    promptKey: "aiCopy.promptData",
    labelKey: "aiCopy.promptSelectorDataOnly",
  },
};

const FALLBACK_TYPE = AI_COPY_PROMPT_TYPES.AXIS;

/** 質問の型の選択肢（表示の順）。どのレースでも同じ4つ */
export function getAiCopyPromptOptions(t) {
  return Object.entries(PROMPT_KEY_MAP).map(([type, { labelKey }]) => ({
    type,
    label: t(labelKey),
  }));
}

/**
 * 質問の文。書き出し（何を渡したか）＋型ごとの依頼＋末尾の断り（全部の型に付ける）
 * @param {{research?: boolean}} [options] research が false（出走表データだけを渡す範囲）なら、書き出しから龍神レーダーの集計を外す
 */
export function getAiCopyPromptText(t, promptType, { research = true } = {}) {
  const entry = PROMPT_KEY_MAP[promptType] ?? PROMPT_KEY_MAP[FALLBACK_TYPE];
  const lead = t(research ? "aiCopy.promptLead" : "aiCopy.promptLeadTable");
  return `${t(entry.promptKey, { lead })}\n\n${t("aiCopy.promptDisclaimer")}`;
}

/** 質問の種別の表示名（ページ末尾のボタンに、どの質問付きでコピーするかを添える） */
export function getAiCopyPromptLabel(t, promptType) {
  const entry = PROMPT_KEY_MAP[promptType] ?? PROMPT_KEY_MAP[FALLBACK_TYPE];
  return t(entry.labelKey);
}

/** 「貼ったあとの質問の例」のキー。引数は旧い呼び出しとの互換のため受けて使わない（展開予測に触れない文に一本化した） */
export function aiCopyFollowUpKeys() {
  return ["aiCopy.followUp1Material", "aiCopy.followUp2", "aiCopy.followUp3"];
}
