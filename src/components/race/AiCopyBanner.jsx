import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import AiCopyBatchButton from "./AiCopyBatchButton";
import AiCopyBannerPreviewBody from "./AiCopyBannerPreviewBody";
import FlyingRowsMissing from "./FlyingRowsMissing";
import { useFlyingRowsFailed } from "../../hooks/flyingRowsStore.js";
import { useAiCopyText } from "../../hooks/useAiCopyText";
import { useAiCopyBets, useAiCopyScope } from "../../hooks/useAiCopyPrefs";
import { AI_COPY_SCOPE } from "../../hooks/useAiCopyResearchRows";
import { AI_COPY_BETS, AI_COPY_BETS_MAX_POINTS, AI_COPY_BUDGET_RANGE, AI_COPY_PROMPT_TYPES, getAiCopyPromptOptions } from "../../utils/aiCopyPrompts";
import { trackEvent } from "../../utils/analytics";
import { aiCopyEventOf } from "../../utils/shareEvents";
import "./AiCopyBanner.css";

// 2〜5個の選択肢を、押せる高さ（44px）のラジオとして並べる。wide は短い札（券種・点数・狙い）を幅に応じて並べる
function Choices({ label, options, value, onChange, wide = false }) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`ai-copy-banner__choices${wide ? " ai-copy-banner__choices--short" : ""}`}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className="ai-copy-banner__choice"
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const capKey = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// 買い目の相談の選び（オーナー 2026-12-08: 券種・形・点数・狙い）。単勝は形を選ばない（文にも入れない）。
// 3連単のボックスは3艇で6点なので、5点はボックスと両立せず選べなくする（wording-editor 12/8）
function BetsChoices() {
  const { t } = useTranslation();
  const [bets, setBets] = useAiCopyBets();
  const group = (heading, field, values, labelOf, wide = true) => (
    <>
      <p className="ai-copy-banner__label">{t(`aiCopy.betsHeading${heading}`)}</p>
      <Choices
        label={t(`aiCopy.betsHeading${heading}`)}
        options={values.map((v) => ({ value: v, label: labelOf(v) }))}
        value={bets[field]}
        onChange={(v) => setBets({ [field]: v })}
        wide={wide}
      />
    </>
  );
  const boxFive = bets.ticket === "trifecta" && bets.shape === "box";
  const points = AI_COPY_BETS.points.filter((n) => !(boxFive && n === 5) && !(n === 16 && AI_COPY_BETS_MAX_POINTS[bets.ticket] < 16));
  return (
    <>
      {group("Ticket", "ticket", AI_COPY_BETS.tickets, (v) => t(`aiCopy.betsTicket${capKey(v)}`))}
      {bets.ticket !== "win" &&
        group("Shape", "shape", AI_COPY_BETS.shapes, (v) => t(`aiCopy.betsShape${capKey(v)}`), false)}
      {group("Points", "points", points, (n) => t("aiCopy.betsPoints", { n }))}
      {group("Aim", "aim", AI_COPY_BETS.aims, (v) => t(`aiCopy.betsAim${capKey(v)}`))}
      {group("Budget", "budget", AI_COPY_BETS.budgets, (n) => t("aiCopy.betsBudget", { amount: n.toLocaleString("ja-JP") }), false)}
      <BudgetInput value={bets.budget} onCommit={(budget) => setBets({ budget })} />
      {group("Alloc", "alloc", AI_COPY_BETS.allocs, (v) => t(`aiCopy.betsAlloc${capKey(v)}`), false)}
      {bets.alloc !== "none" && (
        <p className="ai-copy-banner__note">
          {t(bets.alloc === "payout" ? "aiCopy.betsAllocPayoutNote" : "aiCopy.betsAllocEvenNote")}
        </p>
      )}
    </>
  );
}

// 置き場の CSS は帯の見た目の作り直し（目的のカード）で移す。今は5ファイルの線のために置き場の style
const BUDGET_INPUT_STYLE = {
  width: 110,
  minHeight: 44,
  padding: "0 8px",
  border: "1px solid var(--color-primary-alpha-30)",
  borderRadius: "var(--radius-sm)",
  background: "var(--surface-card)",
  color: "var(--text-primary)",
  font: "inherit",
  fontWeight: 700,
  textAlign: "right",
};

// 予算の自由入力（既定の札の他の額）。打っている途中の値で既定へ倒さないよう、確定（外す・Enter）で渡す。
// 100円単位への切り下げと幅の外の扱いは normalizeAiCopyBets
function BudgetInput({ value, onCommit }) {
  const { t } = useTranslation();
  const commit = (e) => onCommit(e.target.value);
  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-primary)" }}>
      {t("aiCopy.betsBudgetOther")}
      <input
        key={value}
        type="number"
        inputMode="numeric"
        min={AI_COPY_BUDGET_RANGE.min}
        max={AI_COPY_BUDGET_RANGE.max}
        step={100}
        defaultValue={value}
        aria-label={t("aiCopy.betsBudgetInput")}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit(e)}
        style={BUDGET_INPUT_STYLE}
      />
      {t("aiCopy.betsYen")}
    </label>
  );
}

// 「ほかのコピー」を開いた中。質問の例（押すとその質問付きでコピー）・展示前の注意・まとめてコピー・全文
function AiCopyBannerSettings({ id, raceId, race, venueCode, onCopy, promptType, exhibitionPublished, buildText, loadResearch, copyWith, preparing }) {
  const { t } = useTranslation();
  const [previewOpen, setPreviewOpen] = useState(false);
  // 承認の画像の並び（1号艇 → 1マーク → 一番気になる）。キーの番号の順とは違う
  const exampleKeys = ["aiCopy.followUp1Material", "aiCopy.followUp3", "aiCopy.followUp2"];

  return (
    <div id={id} className="ai-copy-banner__settings">
      <p className="ai-copy-banner__label">{t("aiCopy.chipHeadingCards")}</p>
      <div className="ai-copy-banner__chips">
        {exampleKeys.map((key) => (
          <button key={key} type="button" className="ai-copy-btn-chip" disabled={preparing} style={preparing ? { opacity: 0.5 } : undefined} onClick={() => copyWith(promptType, t(key))}>
            {t(key)}
          </button>
        ))}
      </div>
      {exhibitionPublished === false && <p className="ai-copy-banner__note">{t("aiCopy.exhibitionBeforeNote")}</p>}
      <AiCopyBatchButton raceId={raceId} venueCode={venueCode} race={race} onCopy={onCopy} />
      <button
        type="button"
        className="ai-copy-banner__toggle ai-copy-banner__preview-toggle"
        aria-expanded={previewOpen}
        onClick={() => setPreviewOpen((prev) => !prev)}
      >
        {t("aiCopy.previewToggleLabel")}
        <span aria-hidden="true" className="ai-copy-banner__caret" data-open={previewOpen}>
          ▾
        </span>
      </button>
      {/* F・L の読みが終わるまでは全文も出さない（F の無い文が断り無しで出る） */}
      {previewOpen && preparing && <p className="ai-copy-banner__note ai-copy-banner__preview-pending" role="status">{t("aiCopy.cardPreparing")}</p>}
      {previewOpen && !preparing && (
        <AiCopyBannerPreviewBody buildText={buildText} loadResearch={loadResearch} promptType={promptType} />
      )}
    </div>
  );
}

// カードの2行目。買い目の相談は今の条件（券種・形・点数・予算と配分）を出す
const CARD_DESC = {
  [AI_COPY_PROMPT_TYPES.AXIS]: "aiCopy.cardDescAxis",
  [AI_COPY_PROMPT_TYPES.TURN]: "aiCopy.cardDescTurn",
  [AI_COPY_PROMPT_TYPES.DATA_ONLY]: "aiCopy.cardDescData",
};

function betsSummaryOf(t, b) {
  const parts = [t(`aiCopy.betsTicket${capKey(b.ticket)}`)];
  if (b.ticket !== "win") parts.push(t(`aiCopy.betsShape${capKey(b.shape)}`));
  parts.push(t("aiCopy.cardBetsPoints", { n: b.points }));
  if (b.alloc !== "none") {
    const amount = t("aiCopy.betsBudget", { amount: b.budget.toLocaleString("ja-JP") });
    parts.push(`${amount} ${t(`aiCopy.betsAlloc${capKey(b.alloc)}`)}`);
  }
  return parts.join(t("listSeparator"));
}

// 押した後の「コピー済み」は少しの間だけ出す（目安、根拠なし）
const DONE_MS = 4000;

// 目的のカード（オーナー承認 2026-12-13「目的のカードで1タップ」）。押すとすぐその相談の文をコピーし、選んだ型として覚える。
// 今の型のカードが帯の主のボタン（.ai-copy-btn-banner。ページ末尾のボタンも同じ型でコピーする）
function AiCopyCards({ promptType, betsSummary, busy, done, onCard }) {
  const { t } = useTranslation();
  return (
    <div className="ai-copy-banner__cards">
      {getAiCopyPromptOptions(t).map(({ type, label }) => {
        const isDone = done === type;
        return (
          <button
            key={type}
            type="button"
            className={`ai-copy-card${type === promptType ? " ai-copy-btn-banner" : ""}`}
            data-done={isDone}
            style={busy === "pending" ? { opacity: 0.5 } : undefined}
            aria-busy={busy === type}
            disabled={busy !== null}
            onClick={() => onCard(type)}
          >
            <span className="ai-copy-card__title">{isDone ? `✓ ${label}` : label}</span>
            <span className="ai-copy-card__desc">{type === AI_COPY_PROMPT_TYPES.BETS ? betsSummary : t(CARD_DESC[type])}</span>
            <span className="ai-copy-card__pill">{t(busy === "pending" ? "aiCopy.cardPreparing" : isDone ? "aiCopy.cardDone" : "aiCopy.cardCopy")}</span>
          </button>
        );
      })}
    </div>
  );
}

// 開閉の1行（買い目の条件・ほかのコピー）。開いた中と aria-controls で結ぶ。
// ほかのコピーは前の「変える」と同じ .ai-copy-banner__toggle（全文・まとめてコピーの試験が辿る）、買い目の条件は __link
function Disclosure({ open, controls, onClick, children, className }) {
  return (
    <button type="button" className={className} aria-expanded={open} aria-controls={controls} onClick={onClick}>
      {children}
      <span aria-hidden="true" className="ai-copy-banner__caret" data-open={open}>▾</span>
    </button>
  );
}

// 龍神の集計を入れるかの切替（前の「渡す範囲」の2択）。値は覚える
function ScopeSwitch() {
  const { t } = useTranslation();
  const [scope, setScope] = useAiCopyScope();
  const ryujin = scope === AI_COPY_SCOPE.RYUJIN;
  return (
    <label className="ai-copy-banner__switch">
      <input type="checkbox" role="switch" checked={ryujin} onChange={() => setScope(ryujin ? AI_COPY_SCOPE.TABLE : AI_COPY_SCOPE.RYUJIN)} />
      <span>
        {t("aiCopy.scopeSwitch")}
        <span className="ai-copy-banner__switch-note">{t("aiCopy.scopeSwitchNote")}</span>
      </span>
    </label>
  );
}

// 押したときにだけ文を組む（カードごとに useAiCopyText を mount すると、展示の取得が押すたびに走る）。
// 取る間に await が挟まるので、Safari のために ClipboardItem に Promise のまま渡す（AiCopyButton と同じ）
async function writeClipboard(text) {
  await (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write
    ? navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((x) => new Blob([x], { type: "text/plain" })) })])
    : text.then((x) => navigator.clipboard.writeText(x)));
}

// F・L の本数が読めなかった時だけ、カードの上に出す
function FlyingNotice({ raceId }) {
  const { t } = useTranslation();
  if (!useFlyingRowsFailed(raceId)) return null;
  return (
    <p className="ai-copy-banner__note">
      {t("aiCopy.flyingMissingNotice")} <FlyingRowsMissing raceId={raceId} />
    </p>
  );
}

// 帯: 見出し・展示の札・使い方・目的のカード4つ・龍神の集計の切替・買い目の条件とほかのコピーの開閉・断り
export default function AiCopyBanner({ raceId, prediction, race, venueCode, promptType, onPromptTypeChange, onCopy }) {
  const { t } = useTranslation();
  // 開閉は覚えず、毎回閉じた形から（オーナー 2026-12-06「長くてうざい」）
  const [open, setOpen] = useState(false);
  const [betsOpen, setBetsOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState(null);
  const doneTimer = useRef(null);
  const [bets] = useAiCopyBets();
  const settingsId = useId();
  const betsId = useId();
  const titleId = useId();
  useEffect(() => () => clearTimeout(doneTimer.current), []);
  // 帯の中の要素だけが先に出て、押す物が無い壊れた形を避けるため、帯全体を isReady でゲートする
  const { isReady, copyPending, exhibitionPublished, buildText, loadResearch, buildTextWithResearch } = useAiCopyText({
    raceId,
    prediction,
    race,
    venueCode,
  });

  if (!isReady) return null;

  // カード・この条件でコピーは、選んだ型として覚える（質問の例は今の型のまま）
  const copyWith = async (type, question = null) => {
    if (copyPending) return;
    if (!question) onPromptTypeChange?.(type);
    setBusy(type);
    try {
      await writeClipboard(buildTextWithResearch(type, { question }));
      const ev = aiCopyEventOf({ raceId, promptType: type, place: "banner" });
      if (ev) trackEvent(ev.name, ev.params);
      // 質問の例は型でなく押した質問を見出しにする
      onCopy?.(t("aiCopy.toastSuccess"), "success", question ? { ...ev, label: question } : ev);
      if (question) return;
      setDone(type);
      clearTimeout(doneTimer.current);
      doneTimer.current = setTimeout(() => setDone(null), DONE_MS);
    } catch {
      onCopy?.(t("aiCopy.toastError"), "error");
    } finally {
      setBusy(null);
    }
  };
  const betsSummary = betsSummaryOf(t, bets);
  // 押せない間も並びは動かさない
  const locked = copyPending ? "pending" : busy;
  return (
    <section className="ai-copy-banner" aria-labelledby={titleId}>
      <div className="ai-copy-banner__head">
        <h3 id={titleId} className="ai-copy-banner__title">{t("aiCopy.cardsTitle")}</h3>
        {exhibitionPublished !== null && (
          <span className="ai-copy-banner__badge">
            {t(exhibitionPublished ? "aiCopy.badgeAfter" : "aiCopy.badgeBefore")}
          </span>
        )}
      </div>
      <p className="ai-copy-banner__usage">{t("aiCopy.cardsUsage")}</p>
      <FlyingNotice raceId={raceId} />
      <AiCopyCards promptType={promptType} betsSummary={betsSummary} busy={locked} done={done} onCard={copyWith} />
      <ScopeSwitch />
      <div className="ai-copy-banner__summary">
        <small className="ai-copy-banner__band-note" aria-hidden="true">{t("aiCopy.bandDisclaimer")}</small>
        <Disclosure className="ai-copy-banner__link" open={betsOpen} controls={betsId} onClick={() => setBetsOpen(!betsOpen)}>
          {t("aiCopy.betsChange")}
        </Disclosure>
        <Disclosure className="ai-copy-banner__toggle" open={open} controls={settingsId} onClick={() => setOpen(!open)}>
          {t("aiCopy.otherCopies")}
        </Disclosure>
      </div>
      {betsOpen && (
        <div id={betsId} className="ai-copy-banner__settings">
          <BetsChoices />
          <button type="button" className="ai-copy-banner__bets-copy" disabled={locked !== null} onClick={() => copyWith(AI_COPY_PROMPT_TYPES.BETS)}>
            {t("aiCopy.betsCopy")}
            <small>{betsSummary}</small>
          </button>
        </div>
      )}
      {open && (
        <AiCopyBannerSettings
          id={settingsId}
          raceId={raceId}
          race={race}
          venueCode={venueCode}
          onCopy={onCopy}
          promptType={promptType}
          exhibitionPublished={exhibitionPublished}
          buildText={buildText}
          loadResearch={loadResearch}
          copyWith={copyWith}
          preparing={copyPending}
        />
      )}
      <p className="ai-copy-banner__note">{t("aiCopy.promptDisclaimer")}</p>
      <p className="ai-copy-banner__note">{t("home.aiIntro.ageNotice")}</p>
    </section>
  );
}
