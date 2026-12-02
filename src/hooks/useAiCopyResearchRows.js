/**
 * useAiCopyResearchRows - 「AI用にコピー」の「## 龍神レーダーの集計の値」の節を組み立てる関数（G1 の作り直し 1/5、
 * オーナー承認 2026-12-02）。DB・DOM に触れず、i18next の t と取得済みの値だけを受け取る。
 * 入れる値は画面が既に出している集計だけ（イン崩れ注意度のカード・龍神ソナーの差がつく材料・直前情報の進入コース・
 * 今節タブの6艇の表）。新しい取得も計算も作らず、画面と同じ純関数・同じ訳のキーを呼ぶ。元の走の一覧は入れない。
 * 各節は文字列の配列（値が無ければ null）。取得に失敗した節は null にして、失敗の名前を buildResearchSection へ渡す
 * （「データなし」に倒さず、取れなかったことを1行で断る）。
 */
import { IN_CAUTION_CONFIG } from "../constants/inCautionConfig";
import { bandRange, signedText, slashDate } from "../utils/inCautionLevel";
import { boatScopeKey, factRows, hidesSeriesScoreLine, rateOf, seriesScoreNote, todayLine, todayValueRank, todayValues, uniformClass, usualOf } from "../utils/analogyFacts";
import { factRankText, fmtCount, fmtDate, fmtFactValue, fmtPct, scopeName } from "../utils/analogyFormat";
import { computeFrameEntryDistribution } from "../pure/basicInfoStats.js";
import { buildRankingModel } from "../pure/meetRows.js";
import { FINISH_ABSENT, MEET_SMALL_SAMPLE_RUNS, countsForSeriesScore, meetRateHidden } from "../pure/seriesPoints.js";

/**
 * 渡す範囲の2段。TABLE は出走表データだけ、RYUJIN は龍神の集計も（既定）。
 * 帯で切り替える UI は後の PR（この PR は文を作る側の引数だけ）
 */
export const AI_COPY_SCOPE = Object.freeze({ TABLE: "table", RYUJIN: "ryujin" });

const DASH = "—";
const FACTS = "aiPredictionTab.analogy.facts";
// 「値（補足）」。括弧は言語ごと（日本語・繁体字は全角、英語・韓国語は半角）
const withNote = (t, main, note) => t("aiCopy.researchParen", { main, note });
const boatLabel = (t, p) => [t("analysis.boatN", { n: p.number }), p.name].filter(Boolean).join(" ");

/** イン崩れ注意度（InCautionCardMain と同じ値・同じ訳）。ic は prediction.inCaution。値が無ければ null */
export function inCautionLines(t, ic) {
  const range = ic ? bandRange(ic.band) : null;
  if (!range) return null;
  const band =
    range.from === null
      ? t("inCaution.bandBelow", { v: signedText(range.to, 1) })
      : range.to === null
        ? t("inCaution.bandAbove", { v: signedText(range.from, 1) })
        : t("inCaution.bandRange", {
            from: signedText(range.from, 1),
            to: signedText(range.to, 1),
          });
  const n = ic.n.toLocaleString("ja-JP");
  const notes = [
    ic.round === "junyu" && t("inCaution.noteJunyu"),
    ic.round === "yusho" && t("inCaution.noteYusho"),
    ic.absentBoats?.length > 0 &&
      t("inCaution.noteAbsent", { boats: 6 - ic.absentBoats.length }),
    ic.lowSample && t("inCaution.noteLowSample", { n }),
  ].filter(Boolean);
  const range1 = t("inCaution.range", {
    band,
    n,
    from: slashDate(IN_CAUTION_CONFIG.from),
    through: slashDate(ic.through),
  });
  return [
    `### ${t("inCaution.title")}: ${t(`inCaution.level.${ic.level}`)}`,
    `- ${range1}`,
    `- ${t("inCaution.lead")} ${withNote(t, `${ic.pct}%`, t("inCaution.base", { p: ic.basePct }))}`,
    ...notes.map((note) => `- ${note}`),
  ];
}

// 今日の値（単位つき）。ConditionFactsTab の FactCard と同じ書き方
function factValueText(t, key, v) {
  const s = fmtFactValue(key, v);
  return s === DASH || s.endsWith("%") ? s : `${s}${t(`${FACTS}.units.${key}`, "")}`;
}

function factRowCells(t, row, values, sf) {
  const v = values[row.key] ?? null;
  const rank = v ? todayValueRank(v, row.hib, 1) : null;
  const line = v ? todayLine(row, v, 1, sf, 1) : null;
  return [
    t(`${FACTS}.items.${row.key}.label`),
    rank
      ? withNote(t, factValueText(t, row.key, rank.value), factRankText(t, rank, row.bad))
      : DASH,
    line
      ? withNote(
          t,
          fmtPct(line.rate),
          t(`${FACTS}.pairCount`, { hits: fmtCount(line.hit[0]), n: fmtCount(line.hit[1]) }),
        )
      : DASH,
  ];
}

/** その範囲全体の1号艇の1着率の行（七角形の横の大きい数字と同じ値） */
function usualLine(t, scopeKey, sf, rateName) {
  const usual = usualOf(sf, 1, 1);
  if (!usual) return null;
  const period = t("aiPredictionTab.analogy.period", { from: fmtDate(sf.period?.[0]), to: fmtDate(sf.period?.[1]) });
  const label = t(`${FACTS}.bigLabel`, { scope: scopeName(scopeKey, t, { short: true }), boat: 1, rate: rateName });
  const count = t(`${FACTS}.bigCount`, { hits: fmtCount(usual[0]), n: fmtCount(usual[1]), period });
  return `- ${label}: ${fmtPct(rateOf(usual), 1)} ${count}`;
}

/**
 * 龍神ソナーの差がつく材料（1号艇が1着のとき、ConditionFactsTab の既定の範囲）。data は /api/analogy/facts の応答。
 * 今日の値が無い項目は「—」。今節の平均着順点は、節の初日と準優・優勝戦の日に画面が出さないので入れない
 */
export function factsLines(t, data, exhibitionStage) {
  const { today, facts, exhibition } = data ?? {};
  const keys = today?.scope_keys?.["1"];
  if (!keys || !facts) return null;
  const { key: scopeKey } = boatScopeKey(keys, (k) => facts[k]?.n ?? null, null);
  const sf = facts[scopeKey];
  if (!sf) return null;
  const values = todayValues(today, exhibition);
  const dropSeries =
    seriesScoreNote(today) === "first" || hidesSeriesScoreLine(today);
  const rows = factRows(sf, 1, 1, exhibitionStage).filter(
    (r) => !(dropSeries && r.key === "series_score"),
  );
  const rateName = t("aiPredictionTab.analogy.rateName.1");
  const cls = uniformClass(today);
  const header = [
    t("aiCopy.tableItemHeader"),
    t("aiCopy.researchFactsToday", { boat: 1 }),
    t("aiCopy.researchFactsHit", { boat: 1, rate: rateName }),
  ];
  const line = (cells) => `| ${cells.join(" | ")} |`;
  const body = rows.length
    ? [
        `\n${line(header)}`,
        line(header.map(() => "---")),
        ...rows.map((r) => line(factRowCells(t, r, values, sf))),
      ]
    : [];
  const out = [
    usualLine(t, scopeKey, sf, rateName),
    cls && `- ${t(`${FACTS}.classLine`, { cls })}`,
    ...body,
  ].filter(Boolean);
  return out.length
    ? [`### ${t("aiCopy.researchFactsHeading")}`, ...out]
    : null;
}

// 1艇の進入の字（EntryCourseDistributionRow の要約と同じ。前づけは0より大きいときだけ）
function entryCell(t, p, records, raceId) {
  if (!p.racerId || !records) return DASH;
  const dist = computeFrameEntryDistribution(records, p.number, raceId);
  if (dist.n === 0) return t("beforeInfo.entryDistNoRuns");
  return [
    t("beforeInfo.entryDistWaku", { rate: dist.wakuRate.toFixed(0) }),
    dist.inwardRate > 0 &&
      t("beforeInfo.entryDistMovedIn", { rate: dist.inwardRate.toFixed(0) }),
    t("beforeInfo.entryDistRuns", { frame: p.number, n: dist.n }),
  ]
    .filter(Boolean)
    .join(" / ");
}

/** 進入の割合（直前情報の「この枠からの進入コース」と同じ値）。recordsByRacer は選手ID → getRacerScopedRaceStats の行 */
export function entryLines(t, players, recordsByRacer, raceId) {
  const cells = players.map((p) =>
    entryCell(t, p, recordsByRacer?.[p.racerId], raceId),
  );
  if (cells.every((c) => c === DASH)) return null;
  return [
    `### ${t("aiCopy.researchEntryHeading")}`,
    `- ${t("beforeInfo.entryDistNote")}`,
    ...players.map((p, i) => `- ${boatLabel(t, p)}: ${cells[i]}`),
  ];
}

const finishText = (t, f) =>
  f === FINISH_ABSENT ? t("meetTab.finishAbsent") : (f ?? t("meetTab.finishDq"));

// 順位の対象外（途中帰郷・賞典除外）の名前。RaceMeetTabCompare の RankCell と同じ理由の分け方
const excludedText = (t, reason) =>
  t(`meetTab.excludedReason_${reason === "officialWithdrawn" ? "withdrawn" : (reason ?? "withdrawn")}`);

// 得点率と節内順位の字（RaceMeetTabCompare の RateCell・RankCell と同じ。3走未満は画面と同じ ⚠ を得点率の前に付ける）
function meetScoreCell(t, row, tiedCount) {
  const hidden = meetRateHidden(row);
  const rank =
    row.rank === null
      ? excludedText(t, row.excludedReason)
      : tiedCount(row.rank) > 1
        ? t("meetTab.rankTied", { rank: row.rank })
        : t("meetTab.rankPlain", { rank: row.rank });
  const warn = !hidden && row.runs < MEET_SMALL_SAMPLE_RUNS ? "⚠" : "";
  return `${warn}${withNote(t, hidden ? DASH : row.rate.toFixed(2), rank)}`;
}

/**
 * 今節の走（今節タブの「6艇の今節」と同じ buildRankingModel の値）。board は getMeetScoreboard の戻り値。
 * 節の初日で6艇とも走が無いとき（値が無い）は null
 */
export function meetLines(t, players, board, raceId) {
  if (!board) return null;
  const { ranking, absentOnly, notYetRun } = buildRankingModel(board, players);
  if (ranking.length === 0 && absentOnly.length === 0) return null;
  const tiedCount = (rank) =>
    ranking.filter((r) => r.rank !== null && r.rank === rank).length;
  const prelimOver = !countsForSeriesScore(
    board.currentStage ?? "",
    raceId,
    board.prelimEndRaceId ?? null,
  );
  const finishesText = (finishes) =>
    finishes?.length
      ? finishes.map((f) => finishText(t, f)).join(t("meetTab.finishSeparator"))
      : DASH;
  // 行 = [着順の並び, 得点率（節内順位）]。順位の対象 → 欠場だけの選手 → 今節初戦 → 艇の選手が取れない、の順
  const cells = (p) => {
    const row = ranking.find((r) => r.racerId === p.racerId);
    if (row) return [finishesText(row.finishes), meetScoreCell(t, row, tiedCount)];
    const absent = absentOnly.find((r) => r.racerId === p.racerId);
    if (absent) return [finishesText(absent.finishes), t("meetTab.absent")];
    const first = notYetRun.some((n) => n.racerId === p.racerId);
    return [first ? t("meetTab.notYetRun") : DASH, DASH];
  };
  const line = (c) => `| ${c.join(" | ")} |`;
  const header = [
    t("meetTab.colBoat"),
    t(prelimOver ? "meetTab.finishLabelPrelim" : "meetTab.finishLabel"),
    withNote(t, t("meetTab.colScore"), t("meetTab.colRank")),
  ];
  return [
    `### ${t("aiCopy.researchMeetHeading")}`,
    line(header),
    line(header.map(() => "---")),
    ...players.map((p) => line([boatLabel(t, p), ...cells(p)])),
    // ⚠ の説明（表に ⚠ が出ているときだけ。今節タブの凡例と同じ文）
    ...(ranking.some((r) => players.some((p) => p.racerId === r.racerId) && !meetRateHidden(r) && r.runs < MEET_SMALL_SAMPLE_RUNS)
      ? [`- ${t("meetTab.smallSampleLegend")}`]
      : []),
  ];
}

/**
 * 節をつなげて「## 龍神レーダーの集計の値」にする。parts は { name, lines, failed }（lines が null の節は出さない）。
 * 取得に失敗した節は名前を1行で断る。入れる値が何も無く失敗も無ければ空（節ごと出さない）
 */
export function buildResearchSection(t, parts) {
  const shown = parts.filter((p) => p.lines);
  const failed = parts.filter((p) => p.failed).map((p) => p.name);
  if (shown.length === 0 && failed.length === 0) return "";
  return [
    `## ${t("aiCopy.researchHeading")}`,
    failed.length > 0 &&
      t("aiCopy.researchFailedNote", { items: failed.join(t("listSeparator")) }),
    ...shown.map((p) => p.lines.join("\n")),
    shown.length > 0 && `※${t("inCaution.disclaimer")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
