/**
 * race-ai-copy機能の質問の型（G1 の AI用にコピー 2/5）。
 * 軸・展開は材料を並べさせる相談の型。買い目の相談は、券種・形・点数・狙いを指定して買い目の一覧まで出させる
 * （11/27 の「予想を出さない」は 12/6 にオーナーが取り消し。12/8 にファン役4人の結論をオーナーが承認）。
 * 予算（既定2,000円）と配分（均等払戻・均等・金額を出さない）も選ぶ（オーナー 2026-12-13。12/2 の「予算の欄なし」と
 * 「払い戻しをそろえる計算はさせない」を上書き）。均等払戻はオッズが文に無いと計算できないので、無いときは配分を出させない
 */

export const AI_COPY_PROMPT_TYPES = {
  // 軸の相談
  AXIS: "axis",
  // 買い目の相談。券種・形・点数・狙いを指定して買い目の一覧まで出させる（AI_COPY_BETS）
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
    promptKey: "aiCopy.promptBetsPicks",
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

/**
 * 買い目の相談で選べる物（表示の順）。拡連複は外した（ファン役の議論、オーナー 2026-12-08）。
 * 形は単勝では選ばせず文にも入れない。点数は「N点以内」で渡す（単勝・2連複で点が足りなくても文が破れない）
 */
export const AI_COPY_BETS = {
  tickets: ["trifecta", "trio", "exacta", "quinella", "win"],
  shapes: ["auto", "box", "nagashi", "formation"],
  points: [5, 8, 12, 16],
  aims: ["any", "safe", "longshot"],
  budgets: [1000, 2000, 3000, 5000],
  allocs: ["payout", "even", "none"],
};
// 16点は組の数がそれ以上ある券種だけで選べる（3連単120・3連複20・2連単30。2連複は15・単勝は6で届かない）
export const AI_COPY_BETS_MAX_POINTS = { trifecta: 120, trio: 20, exacta: 30, quinella: 15, win: 6 };
export const AI_COPY_BETS_DEFAULT = { ticket: "trifecta", shape: "auto", points: 8, aim: "any", budget: 2000, alloc: "payout" };
// 自由に打てる予算の幅（100円単位。上は打ち間違いの歯止めで、根拠なしの目安）
export const AI_COPY_BUDGET_RANGE = { min: 100, max: 1000000 };

const pick = (list, value, fallback) => (list.includes(value) ? value : fallback);

/** 保存や引数から来た選びを、知らない値は既定に倒して揃える */
export function normalizeAiCopyBets(bets) {
  const b = bets && typeof bets === "object" ? bets : {};
  const d = AI_COPY_BETS_DEFAULT;
  const ticket = pick(AI_COPY_BETS.tickets, b.ticket, d.ticket);
  const points = pick(AI_COPY_BETS.points, Number(b.points), d.points);
  return {
    ticket,
    shape: pick(AI_COPY_BETS.shapes, b.shape, d.shape),
    // 組の数が16に届かない券種へ替えたとき、帯に札が無い16点が残らないよう12点へ寄せる
    points: points === 16 && AI_COPY_BETS_MAX_POINTS[ticket] < 16 ? 12 : points,
    aim: pick(AI_COPY_BETS.aims, b.aim, d.aim),
    budget: normalizeBudget(b.budget, d.budget),
    alloc: pick(AI_COPY_BETS.allocs, b.alloc, d.alloc),
  };
}

/** 予算は100円単位に切り下げ、幅の外は端に寄せる（50円→100円）。数でない値・空は既定に倒す */
function normalizeBudget(value, fallback) {
  if (value === "" || value == null) return fallback;
  const n = Math.floor(Number(value) / 100) * 100;
  const { min, max } = AI_COPY_BUDGET_RANGE;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** 買い目の相談の依頼の文（書き出しの lead を含む。断りは含まない） */
function betsBody(t, lead, bets) {
  const b = normalizeAiCopyBets(bets);
  const body = t("aiCopy.promptBetsPlan", {
    lead,
    ticket: t(`aiCopy.betsTicket${cap(b.ticket)}`),
    shape: b.ticket === "win" ? "" : t(`aiCopy.betsShapeText${cap(b.shape)}`),
    points: b.points,
    aim: b.aim === "any" ? "" : t(`aiCopy.betsAimText${cap(b.aim)}`),
  });
  return `${body}${t(`aiCopy.betsMoney${cap(b.alloc)}`, { budget: b.budget.toLocaleString("ja-JP") })}`;
}

/** 質問の型の選択肢（表示の順）。どのレースでも同じ4つ */
export function getAiCopyPromptOptions(t) {
  return Object.entries(PROMPT_KEY_MAP).map(([type, { labelKey }]) => ({
    type,
    label: t(labelKey),
  }));
}

/**
 * 質問の文。書き出し（何を渡したか）＋型ごとの依頼＋末尾の断り（全部の型に付ける）
 * @param {{research?: boolean, question?: string|null}} [options]
 *   research が false（出走表データだけを渡す範囲・集計を入れなかったとき）なら、書き出しから龍神レーダーの集計を外す。
 *   question があれば、型の依頼の代わりにその質問を付ける（帯の「この質問でコピー」の例）
 *   bets は買い目の相談の選び（無ければ既定 AI_COPY_BETS_DEFAULT）
 */
export function getAiCopyPromptText(t, promptType, { research = true, question = null, bets = null } = {}) {
  const type = PROMPT_KEY_MAP[promptType] ? promptType : FALLBACK_TYPE;
  const entry = PROMPT_KEY_MAP[type];
  const lead = t(research ? "aiCopy.promptLead" : "aiCopy.promptLeadTable");
  const body = question
    ? t("aiCopy.promptQuestion", { lead, question })
    : type === AI_COPY_PROMPT_TYPES.BETS
      ? betsBody(t, lead, bets)
      : t(entry.promptKey, { lead });
  return `${body}\n\n${t("aiCopy.promptDisclaimer")}`;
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
