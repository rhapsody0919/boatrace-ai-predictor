import { useEffect, useId, useRef, useState } from "react";
import { isInCautionEnabled } from "../../config/featureFlags";
import { TAB_GROUPS } from "./analysisTabGroups";

// BOA-822（機能フラグの側）: volatility タブのラベルは新しいキー。analysisPage.tabs.volatility を上書きすると
// ボット向けの静的ページ（generate-ai-snapshots.js）が公開前に変わる（plan「URL」、design-reviewer 指摘9）
const tabLabelKey = (key) =>
  key === "volatility" && isInCautionEnabled() ? "volatilityInCaution" : key;

const groupOfTab = (key) =>
  TAB_GROUPS.find((group) => group.tabs.includes(key)) ?? TAB_GROUPS[0];

// 道具の選び方（オーナー 11/30: 横スクロールで端が切れる UI は不可）。
// PC は分類ごとの段に20個を折り返して全部出す。スマホは「今の道具」の札だけを出し、押すと全20個の一覧を開く。
// 20個のボタンは DOM に常に置く（?tab= のリンクと既存の E2E がどの道具も直接押せるように）
function useSheetFocus(open, panelRef, toggleRef) {
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) panelRef.current?.querySelector(".analysis-tab-btn.active")?.focus();
    else if (wasOpen.current) toggleRef.current?.focus();
    wasOpen.current = open;
    if (!open) return undefined;
    // 開いている間は後ろのページを動かさない
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open, panelRef, toggleRef]);
}

// 一覧が開いている間は Tab を一覧の中で回す
function trapTab(event, panel) {
  if (event.key !== "Tab" || !panel) return;
  const items = panel.querySelectorAll("button");
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function GroupRow({ t, group, activeTab, onPick }) {
  const isActive = group.tabs.includes(activeTab);
  const labelId = useId();
  return (
    <div className="analysis-group-row" role="group" aria-labelledby={labelId}>
      {/* 分類名は見出しを兼ねる。押すとその分類の最初の道具へ（aria-pressed は E2E が見る） */}
      <button
        id={labelId}
        type="button"
        className={`analysis-group-chip ${isActive ? "active" : ""}`}
        aria-pressed={isActive}
        onClick={() => onPick(isActive ? activeTab : group.tabs[0])}
      >
        {t(`analysisPage.groups.${group.key}`)}
      </button>
      <div className="analysis-group-tools">
        {group.tabs.map((key) => (
          <button
            key={key}
            type="button"
            className={`analysis-tab-btn ${activeTab === key ? "active" : ""}`}
            aria-current={activeTab === key ? "true" : undefined}
            onClick={() => onPick(key)}
          >
            {t(`analysisPage.tabs.${tabLabelKey(key)}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function AnalysisTabs({ t, activeTab, setActiveTab }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const panelRef = useRef(null);
  const toggleRef = useRef(null);
  useSheetFocus(open, panelRef, toggleRef);
  const group = groupOfTab(activeTab);
  const pick = (key) => {
    setOpen(false);
    if (key !== activeTab) setActiveTab(key);
  };
  return (
    <nav className="analysis-tab-nav" aria-label={t("analysisPage.groupsLabel")}>
      <div className="analysis-tabs">
        <button
          type="button"
          ref={toggleRef}
          className="analysis-nav-current"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(true)}
        >
          <span className="analysis-nav-current-text">
            <small>{t(`analysisPage.groups.${group.key}`)}</small>
            <strong>{t(`analysisPage.tabs.${tabLabelKey(activeTab)}`)}</strong>
          </span>
          <span className="analysis-nav-change">{t("analysisPage.changeTool")}</span>
        </button>
        <div
          id={panelId}
          ref={panelRef}
          className={`analysis-nav-panel ${open ? "is-open" : ""}`}
          role={open ? "dialog" : undefined}
          aria-modal={open ? "true" : undefined}
          aria-labelledby={open ? `${panelId}-title` : undefined}
          onKeyDown={(e) => (e.key === "Escape" ? setOpen(false) : open && trapTab(e, panelRef.current))}
        >
          <div className="analysis-nav-sheet-head">
            <span id={`${panelId}-title`}>{t("analysisPage.pickTool")}</span>
            <button type="button" className="analysis-nav-close" onClick={() => setOpen(false)}>
              {t("analysisPage.closeToolList")}
            </button>
          </div>
          {TAB_GROUPS.map((g) => (
            <GroupRow key={g.key} t={t} group={g} activeTab={activeTab} onPick={pick} />
          ))}
        </div>
      </div>
    </nav>
  );
}
