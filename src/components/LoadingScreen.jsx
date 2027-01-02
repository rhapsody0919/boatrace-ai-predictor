import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useHydrated } from "../hooks/useHydrated.js";

const tips = [
  "1号艇の1着率は全国平均で約55%です",
  "モーター2連対率40%以上が狙い目です",
  // 追い風4m以上は1コースの1着率が会場平均より −3.9pt（向かい風は会場による。docs/design/weather-in-escape/results.md、stat-findings 2026-11-02）。「外側が有利」とは一律に言えない
  "追い風4m以上のレースは、多くの会場で1コースの1着率が会場の平均より約4ポイント下がります",
  "A1級選手は全体の20%しかいません",
  "展示航走で調子を最終確認しましょう",
  "複勝は的中率50%超えも可能です",
  "徳山・下関・芦屋など、1号艇の1着率が約6割の会場もあります",
  "トリガミを避けるため購入額を調整しましょう",
];

const styles = {
  container: {
    padding: "3rem 2rem",
    textAlign: "center",
    background: "var(--surface-card)",
    border: "1px solid var(--border-hairline)",
    borderRadius: "12px",
    color: "var(--text-primary)",
    minHeight: "300px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
  },
  spinner: {
    marginBottom: "1.5rem",
  },
  title: {
    fontSize: "1.3rem",
    marginBottom: "1rem",
    color: "var(--text-primary)",
  },
  description: {
    fontSize: "0.95rem",
    marginBottom: "1rem",
    color: "var(--text-secondary)",
  },
  tipContainer: {
    marginTop: "1.5rem",
    padding: "1rem 1.5rem",
    background: "var(--surface-page)",
    border: "1px solid var(--border-hairline)",
    borderRadius: "8px",
    maxWidth: "400px",
  },
  tipText: {
    fontSize: "0.9rem",
    margin: 0,
    color: "var(--text-secondary)",
  },
};

// CSS keyframesをhead に注入
const injectKeyframes = () => {
  if (
    typeof document !== "undefined" &&
    !document.getElementById("loading-screen-keyframes")
  ) {
    const style = document.createElement("style");
    style.id = "loading-screen-keyframes";
    style.textContent = `
      @keyframes radar-sweep {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
    `;
    document.head.appendChild(style);
  }
};

export default function LoadingScreen({ title, description }) {
  const { t, i18n } = useTranslation();
  // keyframesを注入
  injectKeyframes();

  // ランダムなTipを選択（再レンダリングで変わらないように初期化）。乱数はサーバーと端末で合わないので
  // hydrate の後に出す（createRoot の画面では最初の描画から出る）
  const hydrated = useHydrated();
  const [randomTip] = useState(() => {
    return tips[Math.floor(Math.random() * tips.length)];
  });

  return (
    <div style={styles.container}>
      <svg
        width="56"
        height="56"
        viewBox="0 0 56 56"
        style={styles.spinner}
        role="img"
        aria-label={t("loadingScreen.ariaLabel")}
      >
        <circle
          cx="28"
          cy="28"
          r="24"
          fill="none"
          stroke="var(--border-hairline)"
          strokeWidth="2"
        />
        <line
          x1="28"
          y1="28"
          x2="28"
          y2="6"
          stroke="var(--brand-accent-primary)"
          strokeWidth="2"
          strokeLinecap="round"
          style={{
            transformOrigin: "28px 28px",
            animation: "radar-sweep 3.5s linear infinite",
          }}
        />
      </svg>
      <h3 style={styles.title}>{title || t("loadingScreen.title")}</h3>
      <p style={styles.description}>
        {description || t("loadingScreen.description")}
      </p>
      {/* 豆知識は日本語だけで持つ（翻訳対象のページでは出さない、BOA-654） */}
      {hydrated && i18n.language === "ja" && (
        <div style={styles.tipContainer}>
          <p style={styles.tipText}>💡 {randomTip}</p>
        </div>
      )}
    </div>
  );
}
