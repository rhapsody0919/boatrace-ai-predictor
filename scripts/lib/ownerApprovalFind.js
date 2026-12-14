/**
 * 質問カード（AskUserQuestion）へのオーナーの答えを、会話記録（jsonl）から読み出す純関数。
 * 答えはユーザーの文（text）ではなく、`type:"user"` の行の `toolUseResult.answers` に残る（uuid つき）。
 * 読むだけ。承認かどうか（その答えが PR の差分を承認しているか）は判定しない。人が原文を読んで決める。
 */

/** jsonl の本文から、カードの答えの行を取り出す。壊れた行は数えて返す（握りつぶさない）。 */
export function parseApprovalRows(jsonlText) {
  const rows = [];
  let malformed = 0;
  for (const line of String(jsonlText).split("\n")) {
    if (!line.includes('"answers"')) continue;
    let d;
    try {
      d = JSON.parse(line);
    } catch {
      malformed += 1;
      continue;
    }
    const answers = d?.toolUseResult?.answers;
    if (d?.type !== "user" || answers === null || typeof answers !== "object" || Array.isArray(answers)) continue;
    rows.push({
      uuid: d.uuid ?? null,
      sessionId: d.sessionId ?? null,
      timestamp: d.timestamp ?? null,
      cwd: d.cwd ?? null,
      gitBranch: d.gitBranch ?? null,
      sidechain: d.isSidechain === true,
      qa: Object.entries(answers).map(([question, answer]) => ({
        question,
        answer: Array.isArray(answer) ? answer.join("、") : String(answer),
      })),
    });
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
  const head = `${r.timestamp} session=${r.sessionId} uuid=${r.uuid} branch=${r.gitBranch ?? "-"}${
    r.sidechain ? " [サブエージェント内の答え。オーナーの答えではない]" : ""
  }`;
  return [head, ...r.qa.map((x) => `  問: ${x.question}\n  答: ${x.answer}`)].join("\n");
}
