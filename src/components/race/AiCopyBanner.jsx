import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import AiCopyButton from "./AiCopyButton";
import AiCopyBatchButton from "./AiCopyBatchButton";
import AiCopyBannerPreviewBody from "./AiCopyBannerPreviewBody";
import { useAiCopyText } from "../../hooks/useAiCopyText";
import { useAiCopyBets, useAiCopyScope } from "../../hooks/useAiCopyPrefs";
import { AI_COPY_SCOPE } from "../../hooks/useAiCopyResearchRows";
import { AI_COPY_BETS, AI_COPY_BUDGET_RANGE, AI_COPY_PROMPT_TYPES, getAiCopyPromptLabel, getAiCopyPromptOptions } from "../../utils/aiCopyPrompts";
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
  const points = AI_COPY_BETS.points.filter((n) => !(boxFive && n === 5));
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

// 「変える」を開いた中。渡す範囲・質問の型・質問の例（押すとその質問付きでコピー）・展示前の注意・全文・断り
function AiCopyBannerSettings({
  id,
  raceId,
  race,
  venueCode,
  onCopy,
  promptType,
  onPromptTypeChange,
  exhibitionPublished,
  buildText,
  loadResearch,
  copyExample,
}) {
  const { t } = useTranslation();
  const [scope, setScope] = useAiCopyScope();
  const [previewOpen, setPreviewOpen] = useState(false);
  const scopes = [
    { value: AI_COPY_SCOPE.TABLE, label: t("aiCopy.scopeTable") },
    { value: AI_COPY_SCOPE.RYUJIN, label: t("aiCopy.scopeRyujin") },
  ];
  // 承認の画像の並び（1号艇 → 1マーク → 一番気になる）。キーの番号の順とは違う
  const exampleKeys = ["aiCopy.followUp1Material", "aiCopy.followUp3", "aiCopy.followUp2"];
  const questions = getAiCopyPromptOptions(t).map((o) => ({ value: o.type, label: o.label }));

  return (
    <div id={id} className="ai-copy-banner__settings">
      <p className="ai-copy-banner__label">{t("aiCopy.scopeHeading")}</p>
      <Choices label={t("aiCopy.scopeHeading")} options={scopes} value={scope} onChange={setScope} />
      <p className="ai-copy-banner__label">{t("aiCopy.questionHeading")}</p>
      <Choices
        label={t("aiCopy.questionHeading")}
        options={questions}
        value={promptType}
        onChange={onPromptTypeChange}
      />
      {promptType === AI_COPY_PROMPT_TYPES.BETS && <BetsChoices />}
      <p className="ai-copy-banner__label ai-copy-banner__label--divided">{t("aiCopy.chipHeading")}</p>
      <div className="ai-copy-banner__chips">
        {exampleKeys.map((key) => (
          <button key={key} type="button" className="ai-copy-btn-chip" onClick={() => copyExample(t(key))}>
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
      {previewOpen && (
        <AiCopyBannerPreviewBody buildText={buildText} loadResearch={loadResearch} promptType={promptType} />
      )}
      <p className="ai-copy-banner__note">{t("aiCopy.promptDisclaimer")}</p>
      <p className="ai-copy-banner__note">{t("home.aiIntro.ageNotice")}</p>
    </div>
  );
}

// 閉じた形が標準（主ボタン・展示の札・使い方の1行・今の設定の1行）。範囲・質問・質問の例・全文は「変える」を開いた中
export default function AiCopyBanner({
  raceId,
  prediction,
  race,
  venueCode,
  promptType,
  onPromptTypeChange,
  onCopy,
}) {
  const { t } = useTranslation();
  // 開閉は覚えず、毎回閉じた形から（オーナー 2026-12-06「長くてうざい」）
  const [open, setOpen] = useState(false);
  const [scope] = useAiCopyScope();
  const settingsId = useId();
  // AiCopyButton自体もisReadyで自身を隠すが、帯の他の要素だけが先に出て肝心のボタンが無い
  // 壊れて見える状態を避けるため、帯全体をisReadyでゲートする（同じキャッシュ済みフックの再呼び出しのため
  // 追加のデータ取得コストは発生しない）
  const { isReady, exhibitionPublished, buildText, loadResearch, buildTextWithResearch } = useAiCopyText({
    raceId,
    prediction,
    race,
    venueCode,
  });

  if (!isReady) return null;

  // 質問の例は、押したときにだけ文を組む（例ごとに useAiCopyText を mount すると、展示の取得が開くたびに走る）。
  // 取る間に await が挟まるので、Safari のために ClipboardItem に Promise のまま渡す（AiCopyButton と同じ）
  const copyExample = async (question) => {
    const text = buildTextWithResearch(promptType, { question });
    try {
      await (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write
        ? navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((x) => new Blob([x], { type: "text/plain" })) })])
        : text.then((x) => navigator.clipboard.writeText(x)));
      const ev = aiCopyEventOf({ raceId, promptType, place: "banner" });
      if (ev) trackEvent(ev.name, ev.params);
      onCopy?.(t("aiCopy.toastSuccess"), "success");
    } catch {
      onCopy?.(t("aiCopy.toastError"), "error");
    }
  };
  const scopeLabel = t(scope === AI_COPY_SCOPE.TABLE ? "aiCopy.scopeTable" : "aiCopy.scopeRyujin");
  return (
    <div className="ai-copy-banner">
      <div className="ai-copy-banner__head">
        <AiCopyButton
          variant="banner"
          raceId={raceId}
          prediction={prediction}
          race={race}
          venueCode={venueCode}
          promptType={promptType}
          onCopy={onCopy}
        />
        {exhibitionPublished !== null && (
          <span className="ai-copy-banner__badge">
            {t(exhibitionPublished ? "aiCopy.badgeAfter" : "aiCopy.badgeBefore")}
          </span>
        )}
      </div>
      <p className="ai-copy-banner__usage">{t("aiCopy.bannerUsage")}</p>
      <div className="ai-copy-banner__summary">
        <span>
          {t("aiCopy.bannerSummary", { scope: scopeLabel, question: getAiCopyPromptLabel(t, promptType) })}
        </span>
        <button
          type="button"
          className="ai-copy-banner__toggle"
          aria-expanded={open}
          aria-controls={settingsId}
          onClick={() => setOpen(!open)}
        >
          {t("aiCopy.bannerChange")}
          <span aria-hidden="true" className="ai-copy-banner__caret" data-open={open}>
            ▾
          </span>
        </button>
      </div>
      {open && (
        <AiCopyBannerSettings
          id={settingsId}
          raceId={raceId}
          race={race}
          venueCode={venueCode}
          onCopy={onCopy}
          promptType={promptType}
          onPromptTypeChange={onPromptTypeChange}
          exhibitionPublished={exhibitionPublished}
          buildText={buildText}
          loadResearch={loadResearch}
          copyExample={copyExample}
        />
      )}
    </div>
  );
}
