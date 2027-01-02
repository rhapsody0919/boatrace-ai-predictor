import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useRootClass } from "../../hooks/useRootClass";
import { trackEvent } from "../../utils/analytics";
import {
  feedbackPageType,
  isFeedbackHiddenPath,
} from "../../pure/siteFeedback";
import { OPEN_SITE_FEEDBACK_EVENT } from "./openEvent";
import { useSiteFeedbackForm } from "./useSiteFeedbackForm";
import SiteFeedbackPanel from "./SiteFeedbackPanel";
import "./SiteFeedback.css";

// 吹き出しの絵は AI の入口と取り違えられた（出走表の文が届いた）ので、書く物の絵と「ご意見」の文字にする
function PencilIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20l1-5L16 4l4 4L9 19l-5 1Z" />
      <path d="M13.5 6.5l4 4" />
    </svg>
  );
}

/**
 * 下へ読み進めている間は小さく（アイコンだけに）し、上へ戻すか先頭の近く・最下部の近くで元に戻す
 * （最下部: 1439px 以下は下へ読む間は隠すので、フッターに入口の無いページで読み終えた所に入口が無くなる、2026-12-11）。
 * 向きが変わった位置（turn）からの移動量で決める: 読み込みで本文の高さが変わると
 * スクロール位置が数px 上下するので、1回のイベントの差では決めない（小さく→元に→小さく、とちらつく）。
 * 移動量は scrollY の差でなく、画面の中ほどの要素が画面の上で動いた量で測る: 読み進めた後に上の中身が
 * 描き直されると、ブラウザは見えている所を保ったまま scrollY だけを数百px 動かす（e2e-live の / で 600→270）。
 * それを利用者が戻したと数えると、読んでいる人にボタンを出し直してしまう。
 */
const SHRINK_AFTER_DOWN = 8;
const RESTORE_AFTER_UP = 40;
const NEAR_TOP = 40;
const SHRINK_BELOW = 80;
const NEAR_BOTTOM = 40;

/** 画面の中ほどにある、ページと一緒に動く要素（固定表示の中の物・html・body は除く） */
function pickAnchor() {
  const els = document.elementsFromPoint(
    window.innerWidth / 2,
    window.innerHeight / 2,
  );
  return (
    els.find((el) => {
      if (el === document.body || el === document.documentElement) return false;
      let p = el;
      while (p.offsetParent) p = p.offsetParent;
      return p === document.body;
    }) ?? null
  );
}

function useShrinkOnScroll() {
  const [mini, setMini] = useState(false);
  useEffect(() => {
    // pos は利用者が動かした量だけを足した位置。turn・向きはこれで決める
    let lastY = window.scrollY;
    let pos = 0;
    let lastPos = 0;
    let turn = 0;
    let down = true;
    // 目印とその祖先（body の手前まで）と、選んだときの上端。目印が差し替わっても、残った一番近い祖先で測る
    let chain = [];
    let height = 0;
    const repick = () => {
      lastY = window.scrollY;
      height = document.documentElement.scrollHeight;
      chain = [];
      for (let el = pickAnchor(); el && el !== document.body; el = el.parentElement)
        chain.push({ el, top: el.getBoundingClientRect().top });
    };
    // 目印が描き直しで消えていたら、残った一番近い祖先が動いた量で測る（祖先の上端は、中の差し替えでは動かない。
    // トップの 768px で締切の仮の枠が差し替わる直後に読んだ分を捨て、隠れなかった。2026-12-07）。
    // 祖先も無ければ: 選んだ後に中身の高さが変わっていれば、その間の scrollY の動きはずれと見なす
    // （利用者の分は数えない）。変わっていなければ scrollY の差で代える。高さの変化の通知（byLayout）と
    // スクロールの通知のどちらが先に来ても同じに数える（#3911 の CI では通知の順で落ちた）
    const update = (byLayout) => {
      const y = window.scrollY;
      const kept = chain.find((c) => c.el.isConnected);
      if (kept) pos += kept.top - kept.el.getBoundingClientRect().top;
      else if (
        byLayout !== true &&
        document.documentElement.scrollHeight === height
      )
        pos += y - lastY;
      repick();
      const atEnd =
        y + window.innerHeight >= document.documentElement.scrollHeight - NEAR_BOTTOM;
      // 数字の表が右端まで届くページ（site-fb-quiet）は、読み終えた所だけで出す。印は CSS が読む
      document.body.classList.toggle("site-fb-at-end", atEnd);
      if (y < NEAR_TOP || atEnd) setMini(false);
      if (pos === lastPos) return;
      const nowDown = pos > lastPos;
      if (nowDown !== down) {
        down = nowDown;
        turn = lastPos;
      }
      lastPos = pos;
      if (y < NEAR_TOP || atEnd || turn - pos >= RESTORE_AFTER_UP) setMini(false);
      else if (y > SHRINK_BELOW && pos - turn >= SHRINK_AFTER_DOWN)
        setMini(true);
    };
    repick();
    // 中身の高さが変わったら、その時点までの利用者の動きを数えて要素を選び直す
    const ro = new ResizeObserver(() => update(true));
    ro.observe(document.body);
    const onScroll = () => update(false);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      document.body.classList.remove("site-fb-at-end");
    };
  }, []);
  return mini;
}

/**
 * サイト全体のご意見ボックス。右下の小さなボタンと、押すと開く入力パネル。
 * ログインなし・匿名で、欲しい機能や使いにくいところを送ってもらう（設計: docs/design/site-feedback-box/spec.md）。
 * - 既存の固定表示とは重ねない（置き場所の決まりは SiteFeedback.css の冒頭、パネルは SiteFeedbackPanel.css）
 * - 管理画面・共有用の画面・思考アシストでは出さない（isFeedbackHiddenPath）
 * - フッターの入口は OPEN_SITE_FEEDBACK_EVENT で同じパネルを開く
 */
export default function SiteFeedback() {
  const { t, i18n } = useTranslation();
  const { pathname } = useLocation();
  // 開いた画面のパス。別の画面へ移ったら閉じる（書きかけは残る）。描画の中で自分の状態を直すので、
  // 戻る→進むで同じパスへ戻っても開き直さない
  const [openAt, setOpenAt] = useState(null);
  if (openAt !== null && openAt !== pathname) setOpenAt(null);
  const open = openAt === pathname;
  const btnRef = useRef(null);
  // 開いた入口（フッターのボタン等）。利用者が閉じたらそこへフォーカスを戻す
  const openerRef = useRef(null);
  const restoreFocus = useRef(false);
  const mini = useShrinkOnScroll();
  const form = useSiteFeedbackForm({
    pathname,
    lang: i18n.resolvedLanguage ?? i18n.language,
  });
  const hidden = isFeedbackHiddenPath(pathname);
  // ボタンを出すページだけ末尾に余白を足す印（SiteFeedback.css）
  useRootClass("body", "site-fb-shown", !hidden);

  const openPanel = (opener) => {
    // 送った後に ×・閉じる 以外で閉じていた（画面を移った・送っている間に閉じた）なら、空の入力から始める
    if (form.status === "sent") form.reset();
    restoreFocus.current = false;
    openerRef.current = opener ?? null;
    setOpenAt(pathname);
    trackEvent("site_feedback_open", {
      feedback_entry: opener ? "footer" : "button",
      feedback_page_type: feedbackPageType(pathname),
    });
  };

  const closePanel = () => {
    restoreFocus.current = true;
    setOpenAt(null);
    // 送った後に閉じたら、次に開いたときは空の入力から始める
    if (form.status === "sent") form.reset();
  };

  // 利用者が閉じたら、開いた入口（無ければ右下のボタン）へフォーカスを戻す。ボタンは閉じた後に描かれるので effect で行う。
  // 画面を移って閉じたときは戻さない（移った先のフォーカスを横取りしない）
  useEffect(() => {
    if (open || !restoreFocus.current) return;
    restoreFocus.current = false;
    const opener = openerRef.current;
    (opener?.isConnected ? opener : btnRef.current)?.focus();
  }, [open]);

  // フッターの入口。購読は付けっぱなしにし、呼ぶ中身だけ毎回の描画の物に替える
  const openPanelRef = useRef(openPanel);
  useEffect(() => {
    openPanelRef.current = openPanel;
  });
  useEffect(() => {
    if (hidden) return undefined;
    const onOpen = (e) =>
      openPanelRef.current(e.detail?.opener ?? document.activeElement);
    window.addEventListener(OPEN_SITE_FEEDBACK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SITE_FEEDBACK_EVENT, onOpen);
  }, [hidden]);

  if (hidden) return null;

  return createPortal(
    <div className="site-fb">
      {!open && (
        <button
          type="button"
          ref={btnRef}
          className={`site-fb-btn${mini ? " is-mini" : ""}`}
          aria-haspopup="dialog"
          aria-label={t("siteFeedback.openAria")}
          data-testid="site-feedback-button"
          onClick={() => openPanel(null)}
        >
          <PencilIcon />
          <span className="site-fb-btn-label">{t("siteFeedback.open")}</span>
        </button>
      )}
      {/* スマホ幅のレース詳細だけ CSS が出す、本文の末尾の入口（浮かせると右端の数字に重なる） */}
      <button
        type="button"
        className="site-fb-inline"
        data-testid="site-feedback-inline"
        aria-haspopup="dialog"
        onClick={(e) => openPanel(e.currentTarget)}
      >
        {t("siteFeedback.footer")}
      </button>
      {open && <SiteFeedbackPanel form={form} onClose={closePanel} />}
    </div>,
    document.body,
  );
}
