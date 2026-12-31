import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

export default function AiCopyBannerPreviewBody({ buildText, loadResearch, promptType }) {
  const { t } = useTranslation();
  // 龍神の集計は全文を開いたときに取る（ページを開いただけでは取らない）。取れるまでは集計の節なしで出す
  const [research, setResearch] = useState(null);
  useEffect(() => {
    let alive = true;
    loadResearch().then((r) => alive && setResearch(r));
    return () => {
      alive = false;
    };
    // 開いたときに1回（同じ条件の取得は services のキャッシュを共有する）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      {/* コピーされる全文（表・注記・出典を含む、BOA-770 推奨9）。表も含めて折り返し、375px で横に切れないようにする */}
      <div
        data-testid="ai-copy-preview"
        style={{
          margin: "8px 0 0",
          padding: "10px 12px",
          background: "#ffffff",
          border: "1px solid var(--color-primary-alpha-30)",
          borderRadius: "var(--radius-sm)",
          fontSize: "var(--font-size-xs)",
          color: "var(--color-gray-700)",
          lineHeight: 1.6,
          maxHeight: "320px",
          overflowY: "auto",
        }}
      >
        {buildText(promptType, { research })
          .split("\n\n")
          .map((block, i) => (
            <pre
              key={i}
              style={{
                margin: i === 0 ? 0 : "8px 0 0",
                fontFamily: "inherit",
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
              }}
            >
              {block}
            </pre>
          ))}
      </div>
      {!research && (
        <p role="status" style={{ margin: "8px 0 0", fontSize: "var(--font-size-sm)", color: "var(--text-secondary)" }}>
          {t("aiCopy.researchLoading")}
        </p>
      )}
    </>
  );
}
