/**
 * オーナーの言葉（質問カードの答えと、手で打った文）を、会話記録（jsonl）から読み出す純関数。
 * カードの答えはユーザーの文（text）ではなく、`type:"user"` の行の `toolUseResult.answers` に残る（uuid つき）。
 * 読むだけ。承認かどうか（その答えが PR の差分を承認しているか）は判定しない。人が原文を読んで決める。
 */

const REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;

/** 作業中に送った文は user の行でなく attachment（queued_command）に残る。user の行と同じ形にそろえる */
const unqueue = (d) =>
  d?.type === "attachment" && d.attachment?.type === "queued_command"
    ? { ...d, type: "user", origin: d.attachment.origin, message: { content: d.attachment.prompt } }
    : d;

/** 人が手で打った文か。origin.kind=human の user 行だけ（tool_result・他セッションの転送・要約・通知・サブエージェント内は除く）。 */
function typedText(d) {
  if (d.type !== "user" || d.origin?.kind !== "human") return null;
  if (d.isMeta === true || d.isSidechain === true || d.isCompactSummary === true) return null;
  if (d.toolUseResult !== undefined || d.sourceToolAssistantUUID !== undefined) return null;
  const c = d.message?.content;
  const blocks = typeof c === "string" ? [c] : Array.isArray(c) ? c.filter((b) => b?.type === "text").map((b) => b.text) : [];
  const text = blocks.map((t) => String(t).replace(REMINDER, "").trim()).filter(Boolean).join("\n");
  return text || null;
}

const baseOf = (d) => ({
  uuid: d?.uuid ?? null,
  sessionId: d?.sessionId ?? null,
  timestamp: d?.timestamp ?? null,
  cwd: d?.cwd ?? null,
  gitBranch: d?.gitBranch ?? null,
  sidechain: d?.isSidechain === true,
});

const joinAnswer = (a) => (Array.isArray(a) ? a.join("、") : String(a));

/** カードの答えの行なら qa を、でなければ null */
function cardQa(d) {
  const answers = d?.toolUseResult?.answers;
  if (d?.type !== "user" || answers === null || typeof answers !== "object" || Array.isArray(answers)) return null;
  return Object.entries(answers).map(([question, answer]) => ({ question, answer: joinAnswer(answer) }));
}

/** 1行（パース済み）をオーナーの言葉の行に。該当しなければ null。 */
export function rowOf(line) {
  const d = unqueue(line);
  const qa = cardQa(d);
  if (qa) return { ...baseOf(d), kind: "card", qa };
  const text = typedText(d ?? {});
  return text ? { ...baseOf(d), kind: "typed", qa: [{ question: "", answer: text }] } : null;
}

/**
 * jsonl の本文から、オーナーの言葉の行を取り出す。2種類:
 *   card  = 質問カードの答え（toolUseResult.answers）
 *   typed = 手で打った文（origin.kind=human）
 * 壊れた行は数えて返す（握りつぶさない）。
 */
export function parseApprovalRows(jsonlText) {
  const rows = [];
  let malformed = 0;
  for (const line of String(jsonlText).split("\n")) {
    if (!line.includes('"answers"') && !line.includes('"human"')) continue;
    try {
      const row = rowOf(JSON.parse(line));
      if (row) rows.push(row);
    } catch {
      malformed += 1;
    }
  }
  return { rows, malformed };
}

/** 本文が PR 番号 n を指すか（`#n`・`/pull/n`・`PR n`・`PR#n`。数字が続くものは別の番号）。 */
export function mentionsPr(text, n) {
  const num = String(n);
  if (!/^\d+$/.test(num)) throw new Error(`PR 番号は数字で渡す（受け取った値: ${num}）`);
  return new RegExp(`(?:#|/pull/|\\bPR\\s*#?\\s*)${num}(?!\\d)`).test(text);
}

/** 条件（pr・session・since）を全部満たす行だけ。条件が1つも無いときは例外（全件を出さない）。 */
export function filterRows(rows, { pr, session, since } = {}) {
  if (pr == null && !session && !since) {
    throw new Error("--pr・--session・--since のどれかが要る");
  }
  const sinceMs = since ? Date.parse(since) : null;
  if (since && Number.isNaN(sinceMs)) throw new Error(`--since は日付で渡す（受け取った値: ${since}）`);
  return rows.filter((r) => {
    if (session && r.sessionId !== session) return false;
    if (sinceMs !== null && !(Date.parse(r.timestamp) >= sinceMs)) return false;
    if (pr != null && !r.qa.some((x) => mentionsPr(`${x.question}\n${x.answer}`, pr))) return false;
    return true;
  });
}

/** 窓口が原文を読むための表示。uuid と session で会話記録の行に戻れる。 */
export function formatRow(r) {
  const head = `${r.timestamp} [${r.kind === "typed" ? "手で打った文" : "カードの答え"}] session=${r.sessionId} uuid=${r.uuid} branch=${r.gitBranch ?? "-"}${
    r.sidechain ? " [サブエージェント内の答え。オーナーの答えではない]" : ""
  }`;
  return [head, ...r.qa.map((x) => (r.kind === "typed" ? `  文: ${x.answer}` : `  問: ${x.question}\n  答: ${x.answer}`))].join("\n");
}

/** 会話記録の本文（複数）から条件に合う行を集める。読み込みは呼び出し側（ファイルを読まないので、試験は文字列を渡せる）。 */
export function scanTexts(texts, cond) {
  filterRows([], cond); // 条件の検査だけ先に行う
  const found = [];
  let malformed = 0;
  for (const text of texts) {
    const parsed = parseApprovalRows(text);
    malformed += parsed.malformed;
    found.push(...filterRows(parsed.rows, cond));
  }
  found.sort((x, y) => String(x.timestamp).localeCompare(String(y.timestamp)));
  return { found, malformed };
}

/** 窓口に見せる全文（切らない）。 */
export function renderFound({ found, malformed }) {
  const lines = found.length ? found.map(formatRow) : ["見つからない（オーナーの言葉の行は無い）"];
  if (malformed) lines.push(`注意: 読めない行が ${malformed} 行あった`);
  return lines.join("\n\n");
}
