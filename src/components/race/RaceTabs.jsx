/**
 * RaceTabs - レース詳細ページのタブ切り替え基盤（BOA-305）
 * 「ボートレース日和」風のタブ構成に、日和には無い龍神レーダー独自の
 * 「AI予想」タブ（BOA-346）を乗せる土台。どのタブをどの順で出すかは
 * 呼び出し側（`PredictionPanelTabs.jsx` の buildMainTabs）が決める。並び順の根拠はそちらに書いてある。
 *
 * 非アクティブなタブのcontentはアンマウントする（EmbeddedAnalysisSectionと同じ
 * 遅延マウント方針）。裏側のデータ取得はwithCache（30分TTL）済みのため、
 * タブを行き来しても再取得コストは小さい
 *
 * onActiveTabChangeを渡すと、アクティブタブが変わるたび（初回マウント含む）に
 * 呼ばれる。PredictionPanel.jsxが「結果タブの時はDataRaceTable等の分析ツール群を
 * 隠す」ためにアクティブタブを外部で把握する目的で使う（BOA-305〜312フィードバック#7）。
 * URL の ?tab= への書き戻し（BOA-493）もこれで行う
 *
 * requestedTab（{ id, seq }）を渡すと、seq が変わるたびにそのタブへ切り替える（タブの中のリンクから
 * ほかのタブへ移るため。押したときと同じく race_tab_select を送る）。
 *
 * initialTabIdを渡すと、マウント時にそのタブで開く（共有リンクの ?tab=、BOA-493）。
 * 今のタブ構成に無いID（確定前のレースの "result" 等）なら defaultTabId で開く
 *
 * ## 狭い画面での並び（2026-12-01 オーナーの決め「タブを2段で全部見せる」、visual-designer の案）
 *
 * 以前は横1列で横スクロールし、390px で見えるのは4つだけだった（モーター・オッズが画面の外）。
 * 767px 以下は2段の格子（8つ以上は5列で、確定前の8つは 5＋3・確定後の9つは 5＋4。確定の前後で位置と字の大きさが変わらない）、
 * 768px 以上は1段にし、どのタブも1手で押せるようにした。横スクロール・右端のフェード・「›」は無くした。
 * タブを押しても内容が画面の外になる件は、ユーザーの操作で切り替えたときだけタブの位置まで縦に戻す（以前のまま）
 */
import { useState, useEffect, useRef, useContext } from "react";
import { useTranslation } from "react-i18next";
import { trackEvent } from "../../utils/analytics";
import { useResumeWatcher } from "../../hooks/useResumeRefresh.js";
import InlineFetchError from "../InlineFetchError";
import { useIdlePrefetch } from "./partPrefetch";
import { UnderTabsSlot } from "./tabsSlot.js";
import "./RaceTabs.css";

// 選択中のタブIDの状態と、その初回計測・defaultTabId 変化時のリセット
function useActiveTabId(tabs, defaultTabId, initialTabId, resumeTick) {
  // 戻った時の取り直しで結果が出ても、見ているタブ・開いている節・縦の位置は変えない
  const mountedTick = useRef(resumeTick);
  const [activeId, setActiveId] = useState(() =>
    tabs.some((tab) => tab.id === initialTabId)
      ? initialTabId
      : (defaultTabId ?? tabs[0]?.id),
  );
  // ?tab= のリンクでタブを開いたことを、マウント時に1回残す（龍神ソナーの反応の計測、2026-10-08）。
  // race_tab_select は「押した」だけを数えるので、SNS 等から AI予想タブへ直行した人が数えられない。
  // アプリ内のレースへのリンクは ?tab= を付けないので、これは共有リンク・外部からの来訪と再読み込み
  // 開発時の StrictMode は effect を2回走らせるので ref で1回に絞る
  const initialSent = useRef(false);
  useEffect(() => {
    if (initialSent.current) return;
    initialSent.current = true;
    if (tabs.some((tab) => tab.id === initialTabId))
      trackEvent("race_tab_initial", { tab_id: initialTabId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // レース遷移・結果確定でdefaultTabIdが変わった時だけ選択をリセットする
  // （タブを自分でクリックした後、無関係な再レンダーで勝手に戻らないようにする）
  const prevDefaultRef = useRef(defaultTabId);
  useEffect(() => {
    if (prevDefaultRef.current !== defaultTabId) {
      prevDefaultRef.current = defaultTabId;
      if (resumeTick === mountedTick.current)
        setActiveId(defaultTabId ?? tabs[0]?.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultTabId]);
  return [activeId, setActiveId];
}

// タブの名前。lead（読み上げだけの頭）と sub（2行目の小さい字、括弧は読み上げだけ）は無くてもよい
function TabName({ tab }) {
  return (
    <>
      <span className="race-tabs-btn-main">
        {tab.lead && <span className="race-tabs-sr-only">{tab.lead}</span>}
        {tab.label}
      </span>
      {tab.alertDot && (
        <span className="race-tabs-alert-dot" data-testid={`race-tab-alert-dot-${tab.id}`} role="img" aria-label={tab.alertDot}>
          !
        </span>
      )}
      {tab.badge && (
        <span className="race-tabs-badge" data-testid={`race-tab-badge-${tab.id}`}>
          {tab.badge}
        </span>
      )}
      {tab.sub && (
        <span className="race-tabs-btn-sub">
          <span className="race-tabs-sr-only">{tab.sub.open}</span>
          {tab.sub.text}
          <span className="race-tabs-sr-only">{tab.sub.close}</span>
        </span>
      )}
    </>
  );
}

function TabBar({ tabs, activeTab, barRef, onSelect }) {
  // 列の数は CSS の変数で渡す（767px 以下は2段、768px 以上は1段＝タブ数）。2段の列は、確定の前（8つ）と後（9つ）で
  // タブの位置と字の大きさが変わらないよう、8つ以上なら5列にそろえる（オーナー 12/1、案A）。それより少なければ÷2の切り上げ
  const cols = tabs.length >= 8 ? 5 : Math.ceil(tabs.length / 2);
  const empty = cols * Math.ceil(tabs.length / cols) - tabs.length;
  const style = {
    "--race-tab-count": tabs.length,
    "--race-tab-cols": cols,
  };
  return (
    <div
      className="race-tabs-bar"
      role="tablist"
      ref={barRef}
      style={style}
      data-cols={style["--race-tab-cols"]}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          data-tab-id={tab.id}
          aria-selected={tab.id === activeTab?.id}
          className={`race-tabs-btn${tab.id === activeTab?.id ? " is-active" : ""}`}
          onClick={() => onSelect(tab.id)}
          onPointerDown={tab.prefetch}
          onFocus={tab.prefetch}
        >
          <TabName tab={tab} />
        </button>
      ))}
      {/* 2段目の空き（5＋3・5＋4）を地の色で埋める。線の色の地が灰色の塊に見えないように（1段の幅では CSS で消す） */}
      {empty > 0 && (
        <span
          className="race-tabs-filler"
          aria-hidden="true"
          style={{ "--race-tab-empty": empty }}
        />
      )}
    </div>
  );
}

// タブの中からの切り替えの依頼（{ id, seq }）。押したときと同じ扱いにする（計測・縦の位置合わせも同じ）
// マウント時点で既にある依頼は前のレースのもの（RaceTabs はレースごとに作り直す）なので使わない
function useRequestedTab(tabs, requestedTab, handleSelect) {
  const seenRequest = useRef(requestedTab?.seq ?? null);
  useEffect(() => {
    if (!requestedTab || requestedTab.seq === seenRequest.current) return;
    seenRequest.current = requestedTab.seq;
    if (!tabs.some((tab) => tab.id === requestedTab.id)) return;
    handleSelect(requestedTab.id, requestedTab.scroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedTab?.seq]);
}

function RaceTabs({
  tabs,
  defaultTabId,
  initialTabId,
  onActiveTabChange,
  requestedTab,
}) {
  const { t } = useTranslation();
  const resume = useResumeWatcher();
  const underTabs = useContext(UnderTabsSlot);
  const [activeId, setActiveId] = useActiveTabId(
    tabs,
    defaultTabId,
    initialTabId,
    resume.tick,
  );
  const activeTab = tabs.find((tab) => tab.id === activeId) ?? tabs[0];

  useEffect(() => {
    onActiveTabChange?.(activeTab?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab?.id]);

  const barRef = useRef(null);
  useIdlePrefetch(tabs);

  const handleSelect = (id, forceScroll = false) => {
    // どのタブが実際に押されているかを残す（BOA-454）。並び順を決めた根拠は
    // 8人パネルの仮説でしかなく、検証する手立てがこれまで何も無かった。
    // 初回マウント・レース遷移では送らない（ユーザーが選んだものだけ数える）。
    // `source` などGA4の予約語と衝突するパラメータ名は使わない
    // （PR #656 で、カスタムイベントの `source` がセッション流入元を汚染した）
    trackEvent("race_tab_select", {
      tab_id: id,
      from_tab_id: activeTab?.id ?? null,
      tab_count: tabs.length,
    });
    setActiveId(id);
    // タブバーはページ上から600px超の位置にあり、切り替えても縦位置が
    // 変わらないため「押した先が画面外」になる。**ユーザーの操作のときだけ**
    // バーの位置まで上げる（初回マウント・レース遷移では動かさない）
    const barEl = barRef.current;
    // 見出しの札など、タブの外から開く依頼（scroll）は、帯が画面の下にあっても帯まで動かす（押しても動かないように見えた、ファン評価）
    if (barEl && (forceScroll || barEl.getBoundingClientRect().top < 0)) {
      window.scrollTo({
        top: barEl.getBoundingClientRect().top + window.scrollY - 8,
      });
    }
  };

  useRequestedTab(tabs, requestedTab, handleSelect);

  return (
    <div className="race-tabs">
      {resume.failed && (
        <InlineFetchError
          message={t("home.resumeFailed")}
          onRetry={resume.retry}
        />
      )}
      <TabBar
        tabs={tabs}
        activeTab={activeTab}
        barRef={barRef}
        onSelect={handleSelect}
      />
      {underTabs?.node && (
        <div hidden={underTabs.tabId && activeTab?.id !== underTabs.tabId}>
          {underTabs.node}
        </div>
      )}
      <div className="race-tabs-panel" role="tabpanel">
        {activeTab?.content}
      </div>
    </div>
  );
}

export default RaceTabs;
