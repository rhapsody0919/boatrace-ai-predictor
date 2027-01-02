import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAiCopyText } from "../../hooks/useAiCopyText";
import { AI_COPY_PROMPT_TYPES, getAiCopyPromptLabel } from "../../utils/aiCopyPrompts";
import { trackEvent } from "../../utils/analytics";
import { aiCopyEventOf } from "../../utils/shareEvents";
import { buildResultParts } from "./aiCopyResultText";
import "./AiCopyBanner.css";

// 龍神の集計は押したときに取る。取る間は await が挟まるので、Safari が「押した操作の中」と見なせるよう
// ClipboardItem に Promise のまま渡す（使えない環境は取ってから writeText）
async function writeClipboard(textPromise) {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": textPromise.then((text) => new Blob([text], { type: "text/plain" })),
      }),
    ]);
    return;
  }
  await navigator.clipboard.writeText(await textPromise);
}

const COPY_BUTTON_STYLE = {
  border: "none",
  cursor: "pointer",
  borderRadius: "var(--radius-md)",
  fontWeight: 700,
  color: "#ffffff",
  background: "var(--gradient-primary)",
  whiteSpace: "nowrap",
  padding: "10px 18px",
  fontSize: "1rem",
};

export default function AiCopyButton({
  variant = "inline",
  raceId,
  prediction,
  race,
  venueCode,
  promptType,
  question = null,
  label = null,
  onCopy,
}) {
  const { t } = useTranslation();
  const { buildTextWithResearch, isReady, copyPending } = useAiCopyText({
    raceId,
    prediction,
    race,
    venueCode,
  });

  const [copying, setCopying] = useState(false);

  if (!isReady) return null;

  const handleCopy = async () => {
    if (copying || copyPending) return;
    setCopying(true);
    try {
      await writeClipboard(buildTextWithResearch(promptType, { question }));
      // コピーできたときだけ送る（BOA-822 の計測。展開予測の節を外す前後を比べる）
      // 質問の例（chip）は帯の中のボタンなので、計測の置き場は banner のまま（新しい値を足さない）
      const ev = aiCopyEventOf({ raceId, promptType, place: variant === "chip" ? "banner" : variant });
      if (ev) trackEvent(ev.name, ev.params);
      onCopy?.(t("aiCopy.toastSuccess"), "success", ev);
    } catch {
      onCopy?.(t("aiCopy.toastError"), "error");
    } finally {
      setCopying(false);
    }
  };

  // 上のバナーと下のボタンは同じ機能なので、同じ見た目・同じ文言にそろえる（BOA-770 推奨12）
  const style = {
    ...COPY_BUTTON_STYLE,
    ...(variant === "inline" && { marginTop: "0.75rem" }),
  };

  const button = (
    <button
      type="button"
      className={`ai-copy-btn ai-copy-btn-${variant}`}
      onClick={handleCopy}
      disabled={copying || copyPending}
      aria-busy={copying}
      // chip は帯の側の CSS（.ai-copy-btn-chip）で見た目を決める
      style={variant === "chip" ? undefined : { ...style, ...(copying && { opacity: 0.7, cursor: "progress" }) }}
    >
      {copying ? t("aiCopy.copying") : copyPending ? t("aiCopy.cardPreparing") : (label ?? t("aiCopy.bannerLabel"))}
    </button>
  );

  if (variant !== "inline") return button;

  // ページ末尾のボタンは単独だと SNS 共有の仲間に見え、どの質問が付くかも分からないため、
  // 上のバナーで選んでいる質問を添える（BOA-770 ファン評価）
  return (
    <div className="ai-copy-inline">
      {button}
      <p
        style={{
          margin: "6px 0 0",
          fontSize: "var(--font-size-sm)",
          color: "var(--text-secondary)",
        }}
      >
        {t("aiCopy.inlinePromptCaption", {
          label: getAiCopyPromptLabel(t, promptType),
        })}
      </p>
    </div>
  );
}

// 展示・進入などの取得が終わらないときに、押したままにしない（ボタンを戻して失敗を知らせる）
const RESULT_WAIT_MS = 20000;

// 押したあとにだけ mount する。useAiCopyText が展示・進入などの取得を始めるのは、このとき（ページを開いただけでは取らない）。
// 取れたら結果つきの全文を組み、押した操作の中で渡してある Promise に返す
function ResultTextRunner({ raceId, prediction, race, venueCode, job }) {
  const { t } = useTranslation();
  const { buildTextWithResearch, isReady, copyPending } = useAiCopyText({ raceId, prediction, race, venueCode });
  const started = useRef(false);
  useEffect(() => {
    if (!isReady || copyPending || started.current) return;
    started.current = true;
    const resultParts = buildResultParts(t, { result: prediction?.result, players: prediction?.allPlayers ?? [] });
    buildTextWithResearch(AI_COPY_PROMPT_TYPES.DATA_ONLY, { resultParts }).then(job.resolve, job.reject);
  });
  return null;
}

/**
 * 結果が確定したレース（中止でない）で、帯の代わりに出す「結果つきでコピー」（G1 作り直し 5/5）。閉じた形が標準（開くとボタン・説明・断り）。
 * コピーの文は、押したときの範囲の選択に従う出走表データ＋結果と払戻金＋「材料と結果を見比べる」質問＋断り。
 * 取得は押したときだけ
 */
export function AiCopyResultButton({ raceId, prediction, race, venueCode, onCopy }) {
  const { t } = useTranslation();
  const [job, setJob] = useState(null);
  // 開いているか。既定は閉じた形。締切前の帯の「変える」とは別で、保存もしない（片方を開くともう片方も開く、を避ける）
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  const handleCopy = async () => {
    if (job) return;
    const settle = {};
    const text = new Promise((resolve, reject) => Object.assign(settle, { resolve, reject }));
    const timer = setTimeout(() => settle.reject(new Error("結果つきのコピーの材料が時間内にそろわなかった")), RESULT_WAIT_MS);
    setJob(settle);
    try {
      // Safari のために、押した操作の中で ClipboardItem に Promise のまま渡す（上の AiCopyButton と同じ）
      await writeClipboard(text);
      const ev = aiCopyEventOf({ raceId, promptType: "result", place: "banner" });
      if (ev) trackEvent(ev.name, ev.params);
      onCopy?.(t("aiCopy.toastSuccess"), "success", ev);
    } catch (error) {
      console.error("[aiCopy] 結果つきのコピーに失敗:", error);
      onCopy?.(t("aiCopy.toastError"), "error");
    } finally {
      clearTimeout(timer);
      setJob(null);
    }
  };

  return (
    <div className="ai-copy-result">
      <button
        type="button"
        className="ai-copy-banner__toggle ai-copy-result__toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen(!open)}
      >
        {t("aiCopy.resultToggle")}
        <span aria-hidden="true" className="ai-copy-banner__caret" data-open={open}>
          ▾
        </span>
      </button>
      {open && (
        <div id={bodyId} className="ai-copy-banner__settings">
          <button
            type="button"
            onClick={handleCopy}
            disabled={Boolean(job)}
            aria-busy={Boolean(job)}
            style={{ ...COPY_BUTTON_STYLE, minHeight: 44, ...(job && { opacity: 0.7, cursor: "progress" }) }}
          >
            {job ? t("aiCopy.copying") : t("aiCopy.resultBannerButton")}
          </button>
          <p className="ai-copy-banner__note">{t("aiCopy.resultBannerNote")}</p>
          <p className="ai-copy-banner__note">{t("home.aiIntro.ageNotice")}</p>
        </div>
      )}
      {job && (
        <ResultTextRunner raceId={raceId} prediction={prediction} race={race} venueCode={venueCode} job={job} />
      )}
    </div>
  );
}
