/**
 * PredictionPanel の状態フック（URL の艇・タブ、枠別情報の期間、AI用コピーのトースト）
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import {
  OPEN_RACE_TAB_EVENT,
  RACE_BOAT_PARAM,
  RACE_TAB_PARAM,
  parseBoatParam,
} from "../../utils/raceUrlState";
import { MEET_FORM_ANCHOR } from "./meetFormTrend";
import { isThinkingAssistEnabled } from "../../config/featureFlags";
import { useToast } from "../Toast";
import { trackEvent } from "../../utils/analytics";

/**
 * 「今どの艇を見ているか」を基本情報・枠別情報・今節・モータ情報の4タブで共有する（BOA-492、モータ情報は BOA-494）。
 * 各タブが自前で持っていた頃は、基本情報で4号艇を開いてから枠別へ移ると1号艇に
 * 戻って選び直しが要った。RaceTabsは非アクティブタブをアンマウントするため、
 * 枠別→今節→枠別と戻っただけでも消えていた。
 * null は「まだどの艇も選んでいない」。基本情報タブは null なら何も展開せず、
 * 枠別・今節は null なら従来どおり1号艇にフォールバックする（初回表示は3タブとも
 * 現状のまま変わらない）。モータ情報は一覧のまま選んだ艇の行を示し、ドリルダウンは
 * 自動で開かない（BOA-494 案A。一覧が主役）
 *
 * 選択は URL の ?boat=（タブは ?tab=）に置く（BOA-493）。選ぶたびに history.replace で
 * 書き戻すので、アドレスバーのコピーや共有シートで送ったリンクが同じ艇・タブで開く。
 * レースが変われば選択は無効（次のレースの4号艇は別人）だが、前後のレースへのリンクは
 * クエリの無い /race/:raceId なので、移動すれば自然に消える
 */
export function useRaceUrlState() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pathname, search } = useLocation();
  const focusedBoat = parseBoatParam(searchParams.get(RACE_BOAT_PARAM));
  // 値が変わるときだけ書き戻す（同じ値で navigate しない）。push ではなく replace にして、
  // 戻るボタンが艇・タブの選択を1つずつ巻き戻さないようにする
  //
  // 土台は描画時点の searchParams ではなく、その時点の実際の URL（window.location.search）。
  // react-router の setSearchParams は関数形式でも描画時点の値を渡すため、艇を押した直後
  // （書き戻しが画面に反映される前）にタブを押すと、古い値を土台にして boat を消していた
  const setRaceParam = (key, value) => {
    const next = value == null ? null : String(value);
    const params = new URLSearchParams(window.location.search);
    if (params.get(key) === next) return;
    if (next == null) params.delete(key);
    else params.set(key, next);
    setSearchParams(params, { replace: true });
  };
  const handleFocusBoat = (boat) => setRaceParam(RACE_BOAT_PARAM, boat);
  return {
    searchParams,
    pathname,
    search,
    focusedBoat,
    setRaceParam,
    handleFocusBoat,
  };
}

/**
 * 枠別情報タブの6艇の表の期間（直近3期／当地、BOA-1294）。RaceTabs は非アクティブなタブを
 * アンマウントするので、タブを移っても選んだ期間が残るようここで持つ。URL・保存には置かない
 * レースが変われば既定（直近3期）に戻す（選んだレースとセットで持つ）
 */
export function useSixBoatPeriod(analysisRaceId) {
  const [sixBoatPeriodState, setSixBoatPeriodState] = useState(null);
  const sixBoatPeriod =
    sixBoatPeriodState?.raceId === analysisRaceId
      ? sixBoatPeriodState.period
      : "recent3";
  const setSixBoatPeriod = (period) =>
    setSixBoatPeriodState({ raceId: analysisRaceId, period });
  return { sixBoatPeriod, setSixBoatPeriod };
}

/**
 * AI用にコピーした後の知らせ。成功は閉じるまで残る箱（AiCopyNextStep）、失敗はトースト。
 * 箱の中の思考アシストへの1行（BOA-832、2026-10-11 ユーザー選択）は ja・フラグありのとき。
 * 移っても表示の選択は残さない（上部の切り替えとは違う）。履歴に積むので戻るでレース詳細へ
 */
// 次のコピーを始めるボタン。押したら前の「コピーしました」は消す（取っている間に残ると、新しい文が入ったと読める）
const COPY_BUTTONS =
  ".ai-copy-card, .ai-copy-btn-chip, .ai-copy-banner__bets-copy, .ai-copy-btn-inline, .ai-copy-banner__batch-btn, .ai-copy-result button:not([aria-expanded])";

export function useAiCopyToast({ analysisRaceId, i18n, navigate }) {
  const { toast: aiCopyToast, showToast, hide: hideAiCopyToast } = useToast();
  const [notice, setNotice] = useState(null);
  const closeNotice = useCallback(() => setNotice(null), []);
  // 箱を閉じたときにフォーカスを戻す先（最後に押したボタン。コピーの間はボタンが disabled になるので、押した時に覚える）
  const openerRef = useRef(null);
  useEffect(() => {
    const remember = (e) => {
      const button = e.target.closest?.("button");
      if (button && !button.closest(".ai-copy-next")) openerRef.current = button;
      if (button?.matches(COPY_BUTTONS)) setNotice(null);
    };
    document.addEventListener("click", remember, true);
    return () => document.removeEventListener("click", remember, true);
  }, []);
  // copy はコピーの口が渡す ai_copy の計測と同じ中身（見出しと、開くボタンの計測に使う）
  const handleAiCopy = (message, type, copy) => {
    if (type !== "success" || !analysisRaceId) {
      closeNotice();
      showToast(message, type);
      return;
    }
    hideAiCopyToast();
    setNotice({ raceId: analysisRaceId, copy: { ...copy } });
  };
  // 別のレースへ移ったら閉じる（戻っても開き直さない）
  if (notice && notice.raceId !== analysisRaceId) setNotice(null);
  const assist = () => {
    closeNotice();
    trackEvent("assist_view_switch", {
      race_id: analysisRaceId,
      assist_view: "assist",
      assist_entry: "copy_toast",
    });
    navigate(`/race/${analysisRaceId}/assist`);
  };
  const aiCopyNext =
    notice && notice.raceId === analysisRaceId
      ? {
          raceId: notice.raceId,
          copy: notice.copy,
          openerRef,
          onClose: closeNotice,
          onAssist: isThinkingAssistEnabled() && i18n.resolvedLanguage === "ja" ? assist : null,
        }
      : null;
  return { aiCopyToast, aiCopyNext, handleAiCopy };
}

/**
 * ほかのタブの中からタブを切り替える依頼（AI予想タブの「龍神ソナーのタブへ」）。
 * RaceTabs は選択を自分で持つので、seq を増やして同じタブへの依頼も届くようにする
 *
 * 龍神ソナーの展開シナリオから、攻める艇の今節の足（直前情報タブのカード）へ（BOA-885）。
 * 艇・タブ・カードの位置（#meet-form-trend）を1回の書き換えで URL に置き、タブを切り替える。
 * setSearchParams は # を落とすので navigate で書く。カードは出たときに # を見て下がる
 *
 * イン崩れ注意度のカードから龍神ソナーの類似レースへ（BOA-822）。ソナーの節は ?sonar= を最初の描画で読むが、
 * URL の更新はタブの切り替えより遅れて届くので、最初に開く副タブは prop で渡す（ファン評価1周目）
 */
export function useTabRequests(navigate) {
  const [tabRequest, setTabRequest] = useState(null);
  const [sonarInitialTab, setSonarInitialTab] = useState(null);
  // タブの外（見出しの5号艇アラートの札）からの依頼。押したときと同じ扱いで届く
  useEffect(() => {
    const onOpen = (e) => setTabRequest((r) => ({ id: e.detail.id, scroll: true, seq: (r?.seq ?? 0) + 1 }));
    window.addEventListener(OPEN_RACE_TAB_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_RACE_TAB_EVENT, onOpen);
  }, []);
  const openMeetForm = (boat) => {
    const params = new URLSearchParams(window.location.search);
    params.set(RACE_TAB_PARAM, "beforeInfo");
    params.set(RACE_BOAT_PARAM, String(boat));
    navigate(
      { search: `?${params.toString()}`, hash: MEET_FORM_ANCHOR },
      { replace: true },
    );
    setTabRequest((r) => ({ id: "beforeInfo", seq: (r?.seq ?? 0) + 1 }));
  };
  return {
    tabRequest,
    setTabRequest,
    sonarInitialTab,
    setSonarInitialTab,
    openMeetForm,
  };
}
